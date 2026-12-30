//! What `variance daemon` and a question in Node ask of this crate, so neither
//! has a second reading of git's rules, of Watchman's watches or of the wait.

// compass: variance-authority.reach.source-index

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, PoisonError};

use napi::bindgen_prelude::AsyncTask;
use napi::threadsafe_function::{ThreadsafeFunction, ThreadsafeFunctionCallMode};
use napi_derive::napi;

use crate::cli::daemon::{hold, questions, runs, Kind};
use crate::off_thread::{off_thread_on_libuv, OffThread};

/// The folder a list of ignore rules or attributes at `path` is about, empty at the top; `null` for any other file.
#[napi]
pub fn ruled_folder(path: String) -> Option<String> {
    crate::git::worktree_moved::ruled(path.as_bytes()).map(|dir| String::from_utf8_lossy(dir).into_owned())
}

/// How a wait for the daemon ended.
#[napi(object)]
pub struct DaemonWait {
    /// Whether the daemon says the index holds every edit made before the call; absent where none runs.
    pub caught_up: Option<bool>,
    /// Why it does not, where a daemon runs and it does not.
    pub why: Option<String>,
    /// The line that says so on standard error.
    pub said: Option<String>,
}

/// Wait, off the JavaScript thread, until the daemon of the index at `index` has indexed every edit made before the call.
/// `source` waits for the index alone, and not for its follow-ups.
#[napi(ts_return_type = "Promise<DaemonWait>")]
pub fn daemon_caught_up(index: String, source: bool) -> AsyncTask<OffThread<DaemonWait>> {
    off_thread_on_libuv(move || {
        let kept = crate::cli::daemon::caught_up(Path::new(&index), if source { Kind::Source } else { Kind::Index });
        let caught_up = kept.as_ref().map(Result::is_ok);
        let why = kept.and_then(Result::err);
        Ok(DaemonWait { caught_up, said: why.as_deref().map(crate::cli::daemon::said), why })
    })
}

/// The line that dates a source answer read from the generation of `at`, as `cli::snapshot_line` words it.
#[napi]
pub fn snapshot_line(at: String, compared: bool, why: Option<String>) -> String {
    crate::cli::snapshot_line(&at, compared, why.as_deref())
}

/// What `variance daemon` keeps beside an index.
#[napi(object)]
pub struct DaemonPlaces {
    /// The file it holds locked while it keeps the checkout, which only another daemon asks for.
    pub hold: String,
    /// The file it holds locked for questions to find.
    pub runs: String,
    /// The folder questions for the index leave their files in.
    pub questions: String,
    /// The folder questions for the index without its follow-ups leave theirs in.
    pub sources: String,
    /// The folder questions for the changed files leave theirs in.
    pub selections: String,
}

/// Where the daemon of the index at `index` keeps its files.
#[napi]
pub fn daemon_places(index: String) -> DaemonPlaces {
    DaemonPlaces {
        hold: hold(&index),
        runs: runs(&index),
        questions: questions(&index, Kind::Index),
        sources: questions(&index, Kind::Source),
        selections: questions(&index, Kind::Selection),
    }
}

/// Tell questions that a daemon keeps the index at `index`, until released or this process ends. Only the one that holds
/// `DaemonPlaces.hold` calls it, so what it waits for is a question's look.
#[napi]
pub fn daemon_runs(index: String) -> napi::Result<crate::index_turn::IndexTurn> {
    let runs = crate::cli::daemon::runs(&index);
    crate::index_turn::IndexTurn::waited(&runs).map_err(|error| napi::Error::from_reason(format!("{runs}: {error}")))
}

/// How the files git reads before it says what a checkout holds looked at one moment.
#[napi]
pub struct GitState {
    /// Whether the checkout is one folder of a repository, so git reads files above it too.
    #[napi(readonly)]
    pub partial: bool,
    directory: PathBuf,
    was: crate::git_inputs::Looks,
}

#[napi]
impl GitState {
    /// Whether any of them was written, made or removed since: HEAD and the reference it names, the index, the
    /// exclude and attribute files, and the configuration.
    #[napi]
    pub fn moved(&self) -> bool {
        !crate::git_inputs::stand(&self.was, |_| false)
    }

    /// Whether git is rewriting the checkout: it holds one of these files meanwhile.
    #[napi]
    pub fn busy(&self) -> bool {
        ["index.lock", "HEAD.lock", "packed-refs.lock"].iter().any(|lock| self.directory.join(lock).exists())
    }
}

/// How what git reads in the checkout at `root` looks now; `null` outside a repository.
#[napi(ts_return_type = "Promise<GitState | null>")]
pub fn git_state(root: String) -> AsyncTask<OffThread<Option<GitState>>> {
    off_thread_on_libuv(move || {
        Ok(crate::git_inputs::watched(&root).map(|(directory, files)| GitState { directory, partial: crate::git_inputs::partial(Path::new(&root)), was: crate::git_inputs::looks(&files) }))
    })
}

/// Whether the index at `index` is read from any of `paths`, relative to `root`; true when nobody can say which moved.
///
/// bound: the paths heard between two looks of `variance daemon`, a thousand at most each time it is told
#[napi(ts_return_type = "Promise<boolean>")]
pub fn index_reads(root: String, index: String, paths: Option<Vec<String>>) -> AsyncTask<OffThread<bool>> {
    off_thread_on_libuv(move || Ok(paths.is_none_or(|paths| crate::index_reads::any(&root, &index, &paths))))
}

/// Whether any of `paths`, relative to the top of the checkout at `root`, lies in a repository inside it or beyond a link.
///
/// bound: the paths heard between two looks of `variance daemon`, and those the last answer named
#[napi(ts_return_type = "Promise<boolean>")]
pub fn beyond_checkout(root: String, paths: Vec<String>) -> AsyncTask<OffThread<bool>> {
    off_thread_on_libuv(move || Ok(crate::git::worktree_moved::beyond(Path::new(&root), &paths)))
}

/// How every file git tracks in a checkout looked when it was last seen.
#[napi]
pub struct FilesSeen(Arc<Mutex<crate::files_seen::FilesSeen>>);

#[napi]
impl FilesSeen {
    #[napi(constructor)]
    pub fn new(root: String) -> FilesSeen {
        FilesSeen(Arc::new(Mutex::new(crate::files_seen::FilesSeen::new(root.into()))))
    }

    /// `paths`, relative to the checkout, are seen as they look now; without them, every file git tracks. Of `paths`,
    /// those that were seen before and moved since are returned.
    ///
    /// bound: the paths heard between two looks of `variance daemon`, and those the last answer named
    #[napi(ts_return_type = "Promise<string[]>")]
    pub fn saw(&self, paths: Option<Vec<String>>) -> AsyncTask<OffThread<Vec<String>>> {
        let files = self.0.clone();
        off_thread_on_libuv(move || {
            let mut files = files.lock().unwrap_or_else(PoisonError::into_inner);
            Ok(match paths {
                Some(paths) => files.saw(paths),
                None => { files.all(); Vec::new() }
            })
        })
    }

    /// Of the tracked files and `known`, those that moved since they were seen; `null` until all were seen once.
    ///
    /// bound: `known` is what the last answer named
    #[napi(ts_return_type = "Promise<string[] | null>")]
    pub fn moved(&self, known: Vec<String>) -> AsyncTask<OffThread<Option<Vec<String>>>> {
        let files = self.0.clone();
        off_thread_on_libuv(move || Ok(files.lock().unwrap_or_else(PoisonError::into_inner).moved(known)))
    }
}

/// A question left beside an index.
#[napi(object, object_from_js = false)]
pub struct Question {
    /// What it waits for: the index and what follows it, the source index alone, or the list of changed files.
    #[napi(ts_type = "'index' | 'source' | 'selection'")]
    pub kind: String,
    /// The file it left in the folder of its kind.
    pub name: String,
}

/// What the system told of a checkout since the last time.
#[napi(object, object_from_js = false)]
pub struct TreeTold {
    /// The files that moved, relative to the checkout; absent when nobody can say which.
    pub files: Option<Vec<String>>,
    /// The questions left after they moved.
    pub asked: Vec<Question>,
    /// Why the checkout is not watched, the first time.
    pub said: Option<String>,
}

/// The system's watch of a checkout, until closed.
#[napi]
pub struct TreeWatch(Option<crate::tree_watch::TreeWatch>);

#[napi]
impl TreeWatch {
    /// Watch anew, and tell that everything moved.
    #[napi]
    pub fn again(&self) {
        if let Some(watch) = &self.0 {
            watch.again();
        }
    }

    #[napi]
    pub fn close(&mut self) {
        self.0 = None;
    }
}

/// Tell what moves in the checkout at `root` and which questions are left for the index at `index`, in the order it
/// happened. Resolves once every later change is told.
#[napi(ts_return_type = "Promise<TreeWatch>", ts_args_type = "root: string, index: string, tell: (told: TreeTold) => void")]
pub fn watch_tree(root: String, index: String, tell: Tell) -> AsyncTask<OffThread<TreeWatch>> {
    off_thread_on_libuv(move || open(Some(Path::new(&root)), &index, tell))
}

/// Tell which questions are left for the index at `index`. Resolves once every later one is told.
#[napi(ts_return_type = "Promise<TreeWatch>", ts_args_type = "index: string, tell: (told: TreeTold) => void")]
pub fn watch_questions(index: String, tell: Tell) -> AsyncTask<OffThread<TreeWatch>> {
    off_thread_on_libuv(move || open(None, &index, tell))
}

type Tell = ThreadsafeFunction<TreeTold, (), TreeTold, napi::Status, false>;

fn open(root: Option<&Path>, index: &str, tell: Tell) -> napi::Result<TreeWatch> {
    let folders = Kind::ALL.map(|kind| (kind, questions(index, kind).into()));
    crate::tree_watch::TreeWatch::open(root, &folders, move |told| {
        let asked = told.asked.into_iter().map(|(kind, name)| Question { kind: kind.name().to_owned(), name }).collect();
        tell.call(TreeTold { files: told.files, asked, said: told.said }, ThreadsafeFunctionCallMode::NonBlocking);
    })
    .map(|watch| TreeWatch(Some(watch)))
    .map_err(napi::Error::from_reason)
}

/// What Watchman says moved below a checkout.
#[napi(object)]
pub struct WatchmanMoved {
    /// Ask from here the next time.
    pub clock: String,
    /// The files, relative to the checkout; absent when Watchman cannot say which, or names over a thousand.
    pub files: Option<Vec<String>>,
}

/// What moved below `root` since the clock `since`, or the clock to ask from without one. `null` when no server here watches all of the checkout:
/// none is started, no watch is added, and a watch told to ignore folders would miss an installed package,
/// as would one that takes a folder here for version control and never reports what is in it.
/// bound: a thousand files, `tree_watch::NAMED`
#[napi(ts_return_type = "Promise<WatchmanMoved | null>")]
pub fn watchman_moved(root: String, index: String, since: Option<String>) -> AsyncTask<OffThread<Option<WatchmanMoved>>> {
    off_thread_on_libuv(move || Ok(watched::moved(&root, &index, since)))
}

/// `watchman_moved`, once Watchman has seen every change made before the call.
/// bound: a thousand files, `tree_watch::NAMED`
#[napi(ts_return_type = "Promise<WatchmanMoved | null>")]
pub fn watchman_settled(root: String, index: String, since: String) -> AsyncTask<OffThread<Option<WatchmanMoved>>> {
    off_thread_on_libuv(move || Ok(watched::settled(&root, &index, since)))
}

#[cfg(unix)]
mod watched {
    use std::path::Path;

    use super::WatchmanMoved;
    use crate::watchman::{self, Since, Watch};

    pub(super) fn moved(root: &str, index: &str, since: Option<String>) -> Option<WatchmanMoved> {
        if since.is_none() {
            watchman::ask_again(&watchman::kept(index));
        }
        let watch = watch(root, index)?;
        match since {
            None => Some(WatchmanMoved { clock: watch.clock, files: None }),
            Some(since) => Some(told(watch, since, |watch| watchman::seen(watch, own(root, index).as_deref(), 0))),
        }
    }

    pub(super) fn settled(root: &str, index: &str, since: String) -> Option<WatchmanMoved> {
        Some(told(watch(root, index)?, since, |watch| watchman::seen(watch, own(root, index).as_deref(), watchman::SETTLED)))
    }

    fn own(root: &str, index: &str) -> Option<String> {
        crate::index_reads::own(Path::new(root), Path::new(index)).map(|folder| folder.to_string_lossy().into_owned())
    }

    fn watch(root: &str, index: &str) -> Option<Watch> {
        let watch = watchman::watch(&watchman::socket(&watchman::kept(index))?, root)?;
        let whole = watch.ignored.is_empty() && !watch.hides(|folder| folder != ".git" && Path::new(root).join(folder).is_dir());
        whole.then_some(watch)
    }

    fn told(mut watch: Watch, since: String, ask: impl Fn(&Watch) -> Option<Since>) -> WatchmanMoved {
        let now = std::mem::replace(&mut watch.clock, since);
        match ask(&watch) {
            // The clock was taken before the question, so what this one could not name is asked for again or counts as moved.
            None => WatchmanMoved { clock: now, files: None },
            Some(answer) => WatchmanMoved { clock: answer.clock, files: (!answer.fresh && answer.files.len() <= crate::tree_watch::NAMED).then_some(answer.files) },
        }
    }
}

#[cfg(not(unix))]
mod watched {
    use super::WatchmanMoved;

    pub(super) fn moved(_: &str, _: &str, _: Option<String>) -> Option<WatchmanMoved> {
        None
    }

    pub(super) fn settled(_: &str, _: &str, _: String) -> Option<WatchmanMoved> {
        None
    }
}
