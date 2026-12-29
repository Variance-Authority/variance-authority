//! What moved below a checkout, and which questions were left beside its index, in the order the system told them.
//! `variance daemon` listens here where no Watchman watches the checkout.
//!
//! The system may lose events, and says so. Then the watch is set anew and everything counts as moved. Where the
//! checkout cannot be watched at all, only the questions are, and everything counts as moved at each of them.

// compass: variance-authority.reach.source-index

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::sync::mpsc::{channel, Receiver, Sender};

use notify::event::{CreateKind, EventKind, ModifyKind, RemoveKind};
use crate::cli::daemon::Kind;
use notify::{Config, ErrorKind, Event, RecommendedWatcher, RecursiveMode, Watcher};

/// Past this many paths heard at once the daemon updates without asking git about each.
pub(crate) const NAMED: usize = 1_000;
/// Events taken together, so that a flood does not keep a question waiting.
const TAKEN: usize = 10_000;

/// What was heard since the last time.
#[derive(Debug, Default, PartialEq)]
pub(crate) struct Told {
    /// The files that moved, relative to the checkout; `None` when nobody can say which.
    pub(crate) files: Option<Vec<String>>,
    /// The questions left after every one of `files` moved.
    pub(crate) asked: Vec<Asked>,
    /// Why the checkout is not watched, the first time.
    pub(crate) said: Option<String>,
}

/// A question: its kind, and its file's name in the folder of that kind.
pub(crate) type Asked = (Kind, String);

enum Wake {
    Event(notify::Result<Event>),
    Again,
    Close,
}

/// A watch that tells until it is dropped.
pub(crate) struct TreeWatch(Sender<Wake>);

impl TreeWatch {
    /// Watch the checkout at `root` and the folders `questions`, all beside one index; without a `root`, the folders alone. Every change made
    /// after this returns is told.
    pub(crate) fn open(root: Option<&Path>, questions: &[(Kind, PathBuf)], tell: impl Fn(Told) + Send + 'static) -> Result<TreeWatch, String> {
        // The system tells real paths, whatever the caller spells.
        let real = |path: &Path| std::fs::canonicalize(path).map_err(|error| format!("{}: {error}", path.display()));
        let (sender, wakes) = channel();
        let questions = questions.iter().map(|(kind, folder)| Ok((*kind, real(folder)?))).collect::<Result<_, String>>()?;
        let mut heard = Heard { root: root.map(real).transpose()?, questions, sender: sender.clone(), watcher: None, blind: None };
        let said = heard.watch()?;
        if said.is_some() {
            tell(Told { said, ..Told::default() });
        }
        std::thread::spawn(move || heard.listen(&wakes, tell));
        Ok(TreeWatch(sender))
    }

    /// Watch anew, because a folder of questions was made again or a question went unheard.
    pub(crate) fn again(&self) {
        let _ = self.0.send(Wake::Again);
    }
}

impl Drop for TreeWatch {
    fn drop(&mut self) {
        let _ = self.0.send(Wake::Close);
    }
}

struct Heard {
    /// The checkout, where its edits are told too.
    root: Option<PathBuf>,
    questions: Vec<(Kind, PathBuf)>,
    sender: Sender<Wake>,
    watcher: Option<RecommendedWatcher>,
    /// Why the checkout is not watched.
    blind: Option<String>,
}

impl Heard {
    /// Set the watches; `Err` when not even the questions can be heard, else why the checkout is not, if that is news.
    fn watch(&mut self) -> Result<Option<String>, String> {
        let was = self.blind.take();
        if let Some(root) = self.root.clone() {
            match self.set(Some(&root)) {
                Ok(()) => return Ok(None),
                Err(error) => self.blind = Some(reason(&error)),
            }
        }
        self.set(None).map_err(|error| format!("the questions cannot be heard: {error}"))?;
        Ok(self.blind.clone().filter(|blind| was.as_ref() != Some(blind)))
    }

    fn set(&mut self, root: Option<&Path>) -> notify::Result<()> {
        // Closed first: the system counts the watches of both.
        self.watcher = None;
        let sender = self.sender.clone();
        let mut watcher = RecommendedWatcher::new(move |event| { let _ = sender.send(Wake::Event(event)); }, Config::default().with_follow_symlinks(false))?;
        if let Some(root) = root {
            watcher.watch(root, RecursiveMode::Recursive)?;
        }
        for (_, folder) in &self.questions {
            if root.is_none_or(|root| !folder.starts_with(root)) {
                watcher.watch(folder, RecursiveMode::NonRecursive)?;
            }
        }
        self.watcher = Some(watcher);
        Ok(())
    }

    /// Whether the system tells an edit before the question left after it. Inotify queues all watches as one, and so
    /// does the one stream of FSEvents for one disk; Windows tells each watch by itself.
    fn in_order(&self, root: &Path) -> bool {
        #[cfg(unix)]
        let one = {
            use std::os::unix::fs::MetadataExt;
            let disk = |path: &Path| std::fs::metadata(path).ok().map(|at| at.dev());
            disk(root).is_some_and(|root| self.questions.iter().all(|(_, folder)| disk(folder) == Some(root)))
        };
        #[cfg(not(unix))]
        let one = false;
        one || self.questions.iter().all(|(_, folder)| folder.starts_with(root))
    }

    /// Wait until the folders just heard of are watched. Inotify sets their watches after it tells of them and never
    /// tells of a file written in between; its reply comes after both. Told later, the folder's name covers that file.
    fn new_folders_watched(&self) -> bool {
        self.watcher.as_ref().is_some_and(|watcher| watcher.watched_paths().is_ok())
    }

    fn listen(&mut self, wakes: &Receiver<Wake>, tell: impl Fn(Told)) {
        while let Ok(first) = wakes.recv() {
            let mut lost = false;
            let mut files = Some(BTreeSet::new());
            let mut asked = Vec::new();
            let mut folder = false;
            for wake in std::iter::once(first).chain(wakes.try_iter().take(TAKEN)) {
                match wake {
                    Wake::Close => return,
                    Wake::Again | Wake::Event(Err(_)) => lost = true,
                    Wake::Event(Ok(event)) if event.need_rescan() => lost = true,
                    Wake::Event(Ok(event)) if matches!(event.kind, EventKind::Access(_)) => {}
                    Wake::Event(Ok(event)) => {
                        folder |= may_add_folder(event.kind);
                        for path in &event.paths {
                            self.sort(path, event.kind, &mut files, &mut asked);
                        }
                    }
                }
            }
            if folder && !lost {
                lost = !self.new_folders_watched();
            }
            // Watched again before anything is told, so what moves meanwhile is in the update or heard.
            let said = if lost { self.watch().unwrap_or_else(Some) } else { None };
            let unsure = !asked.is_empty() && self.root.as_deref().is_some_and(|root| self.blind.is_some() || !self.in_order(root));
            let files = files.filter(|files| !lost && !unsure && files.len() <= NAMED).map(|files| files.into_iter().collect::<Vec<_>>());
            if files.as_ref().is_none_or(|files| !files.is_empty()) || !asked.is_empty() || said.is_some() {
                tell(Told { files, asked, said });
            }
        }
    }

    /// Put `path` with the questions or the files; `files` is `None` once a file has a name git's answer cannot be matched to.
    fn sort(&self, path: &Path, kind: EventKind, files: &mut Option<BTreeSet<String>>, asked: &mut Vec<Asked>) {
        let question = self.questions.iter().find_map(|(asks, folder)| Some((*asks, path.strip_prefix(folder).ok()?)));
        if let Some((asks, question)) = question {
            if !question.as_os_str().is_empty() && !matches!(kind, EventKind::Remove(RemoveKind::File | RemoveKind::Any)) {
                let question = (asks, question.to_string_lossy().into_owned());
                if !asked.contains(&question) {
                    asked.push(question);
                }
            }
        } else if let Some(root) = self.root.as_deref() {
            let Ok(file) = path.strip_prefix(root) else { return };
            // What an update writes beside the questions is no edit, unless the checkout itself is that folder.
            let own = self.questions.iter().filter_map(|(_, folder)| folder.parent()).any(|beside| beside != root && beside.starts_with(root) && path.starts_with(beside));
            if !own && !file.as_os_str().is_empty() {
                match file.to_str() {
                    Some(name) => { files.as_mut().map(|files| files.insert(name.replace(std::path::MAIN_SEPARATOR, "/"))); }
                    None => *files = None,
                }
            }
        }
    }
}

fn may_add_folder(kind: EventKind) -> bool {
    matches!(kind, EventKind::Create(CreateKind::Folder | CreateKind::Any) | EventKind::Modify(ModifyKind::Name(_)))
}

fn reason(error: &notify::Error) -> String {
    match error.kind {
        ErrorKind::MaxFilesWatch => "the checkout has more folders than the system lets one user watch (fs.inotify.max_user_watches)".to_owned(),
        _ => error.to_string(),
    }
}

#[cfg(test)]
#[path = "tree_watch_tests.rs"]
mod tests;
