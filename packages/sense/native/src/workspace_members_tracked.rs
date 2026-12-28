//! How a member list globs and reads the checkout it lists.

// compass: variance-authority.reach.source-index

use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use super::{FileView, Workspace};
use crate::checkout_layers::physical;
use crate::conditions::normalize;
use crate::git_store::{LeftOutEntry, LeftOutLazily};
use crate::publication_inputs::Observed;

/// How many links a path follows before it is a loop, as Linux's `MAXSYMLINKS`.
const HOPS: usize = 40;

/// The checkout a member list reads: the disk, and the files a sparse
/// checkout leaves out of it, which git's index lists and its objects hold.
pub(crate) struct Tracked {
    root: PathBuf,
    left_out: LeftOutLazily,
    /// Every look taken at the disk, with what it answered, while the checkout is observed: what a publication keeps
    /// so that a later keep asks the disk the same again rather than read the manifests.
    seen: Option<Mutex<Vec<Observed>>>,
}

impl Tracked {
    /// The checkout at `root`, held absolute: every path the list builds is
    /// joined under it, and the reader it is handed to joins a path to the
    /// root again unless it is absolute, so a relative root would be joined
    /// twice. Its `..` are resolved by name, as Node's `path.resolve` does, so
    /// a member's path is spelt as it is from the absolute root.
    pub(crate) fn new(root: &Path) -> Tracked {
        let root = normalize(&std::path::absolute(root).unwrap_or_else(|_| root.to_owned()));
        Tracked { left_out: LeftOutLazily::new(&root), root, seen: None }
    }

    /// The checkout's root, as every path it reads is spelled from.
    pub(crate) fn root(&self) -> &Path {
        &self.root
    }

    /// The checkout at `root`, as [`Tracked::new`], noting every look it takes at the disk.
    pub(crate) fn observed(root: &Path) -> Tracked {
        Tracked { seen: Some(Mutex::new(Vec::new())), ..Tracked::new(root) }
    }

    /// The looks noted since the last call, each once.
    pub(crate) fn take_observed(&self) -> Vec<Observed> {
        let Some(seen) = &self.seen else { return Vec::new() };
        let mut taken = std::mem::take(&mut *seen.lock().unwrap_or_else(|poisoned| poisoned.into_inner()));
        let mut once = HashSet::new();
        taken.retain(|look| once.insert((look.look.clone(), look.path.clone())));
        taken
    }

    /// Notes one look at `path`: a look whose answer came from what a sparse checkout leaves out is `unknown`, which
    /// no keep holds over, since the disk cannot be asked it again.
    fn note(&self, path: &Path, look: &str, answer: Option<String>) {
        if let Some(seen) = &self.seen {
            let observed = Observed { path: path.to_string_lossy().into_owned(), look: look.to_owned(), answer };
            seen.lock().unwrap_or_else(|poisoned| poisoned.into_inner()).push(observed);
        }
    }

    /// What the disk holds at `resolved`, as a `kind` look answers it, noted for `path`.
    fn note_kind(&self, path: &Path, resolved: &Path) -> Option<&'static str> {
        let kind = match fs::metadata(resolved) {
            Ok(held) if held.is_dir() => Some("directory"),
            Ok(_) => Some("file"),
            Err(why) if why.kind() == std::io::ErrorKind::NotFound => None,
            Err(_) => {
                self.note(path, "unknown", None);
                return Some("other");
            }
        };
        self.note(path, "kind", kind.map(str::to_owned));
        kind
    }

    /// `path` relative to the root, with `/`, where it lies under it.
    fn relative(&self, path: &Path) -> Option<String> {
        let rest = normalize(path);
        let rest = rest.strip_prefix(&self.root).ok()?.to_str()?;
        Some(rest.replace(std::path::MAIN_SEPARATOR, "/"))
    }

    /// `path` with every symbolic link on its way followed, as the disk follows
    /// the links a full checkout writes: the link's text, resolved from its
    /// directory, whether the checkout wrote the link or left it out, so that a
    /// link it wrote to a target it left out reaches the target. `None` where a
    /// left-out link climbs out of the root, or links follow links more than
    /// [`HOPS`] times, as a loop does: a full checkout finds nothing there
    /// either. A link on disk that climbs out of the root is the disk's to
    /// follow, and a path outside the root is itself.
    fn resolved(&self, path: &Path) -> Option<PathBuf> {
        let Some(rest) = self.relative(path) else { return Some(path.to_owned()) };
        let mut pending: Vec<String> = rest.split('/').filter(|name| !name.is_empty()).rev().map(str::to_owned).collect();
        let mut at = self.root.clone();
        let mut hops = 0;
        while let Some(name) = pending.pop() {
            let next = at.join(&name);
            let target = match fs::symlink_metadata(&next) {
                Ok(held) if held.file_type().is_symlink() => fs::read_link(&next).ok().filter(|target| self.relative(&at.join(target)).is_some()),
                Ok(_) => None,
                Err(_) => self.relative(&next).and_then(|file| self.left_out.link(&file).map(PathBuf::from)),
            };
            let Some(target) = target else {
                at = next;
                continue;
            };
            hops += 1;
            if hops > HOPS {
                return None;
            }
            let rest = self.relative(&normalize(&at.join(target)))?;
            pending.extend(rest.split('/').filter(|name| !name.is_empty()).rev().map(str::to_owned));
            at = self.root.clone();
        }
        Some(at)
    }

    /// What the checkout leaves out directly in `directory`, each name and
    /// whether it is a directory: a link is one where its target is.
    fn left_out_in(&self, directory: &Path) -> Vec<(String, bool)> {
        let Some(resolved) = self.resolved(directory) else { return Vec::new() };
        let listed = self.relative(&resolved).map(|dir| self.left_out.listed(&dir)).unwrap_or_default();
        listed
            .into_iter()
            .map(|(name, entry)| {
                let directory = match entry {
                    LeftOutEntry::Directory => true,
                    LeftOutEntry::File => false,
                    LeftOutEntry::Link => self.is_dir(&resolved.join(&name)),
                };
                (name, directory)
            })
            .collect()
    }

    /// The files under `dir` that `pattern` matches, relative to it with `/`,
    /// in code-unit order: a wildcard matches within one name and not a name
    /// that starts with a dot, and `{a,b}` is written out, as Node's
    /// `globSync` reads them.
    pub(crate) fn files(&self, dir: &Path, pattern: &str) -> Result<Vec<String>, String> {
        Workspace { root: self.root(), view: self }.files(dir, pattern)
    }
}

impl FileView for Tracked {
    /// The one spelling of the directory at `path`, the links the disk holds
    /// and those the checkout leaves out followed alike.
    fn physical(&self, path: &Path) -> PathBuf {
        physical(&self.resolved(path).unwrap_or_else(|| path.to_owned()))
    }

    /// Whether a file is at `path`, on the disk or left out of it.
    fn is_file(&self, path: &Path) -> bool {
        let Some(resolved) = self.resolved(path) else {
            self.note(path, "unknown", None);
            return false;
        };
        if self.note_kind(path, &resolved) == Some("file") {
            return true;
        }
        let left_out = self.relative(&resolved).is_some_and(|file| self.left_out.holds(&file));
        if left_out {
            self.note(path, "unknown", None);
        }
        left_out
    }

    /// Whether a directory is at `path`, on the disk or left out of it.
    fn is_dir(&self, path: &Path) -> bool {
        let Some(resolved) = self.resolved(path) else {
            self.note(path, "unknown", None);
            return false;
        };
        if self.note_kind(path, &resolved) == Some("directory") {
            return true;
        }
        let left_out = self.relative(&resolved).is_some_and(|dir| !self.left_out.listed(&dir).is_empty());
        if left_out {
            self.note(path, "unknown", None);
        }
        left_out
    }

    /// The bytes on disk or left out of the checkout, if present.
    fn held(&self, path: &Path) -> Result<Option<Vec<u8>>, String> {
        let Some(resolved) = self.resolved(path) else {
            self.note(path, "unknown", None);
            return Ok(None);
        };
        let on_disk = resolved.is_file();
        let held = self.left_out.file(&resolved.to_string_lossy()).map_err(|unread| unread.why());
        match &held {
            Ok(Some(bytes)) if on_disk => match std::str::from_utf8(bytes) {
                Ok(text) => self.note(path, "read", Some(text.to_owned())),
                Err(_) => self.note(path, "unknown", None),
            },
            Ok(None) => self.note(path, "read", None),
            _ => self.note(path, "unknown", None),
        }
        held
    }

    fn manifest_candidates<'a>(&'a self, directory: &'a Path, names: &[&str]) -> Box<dyn Fn(&str) -> bool + 'a> {
        let asked = directory;
        let Some(directory) = self.resolved(directory) else { return Box::new(|_| false) };
        let directory = directory.as_path();
        let mut held: HashSet<String> = HashSet::new();
        if names.iter().any(|name| self.note_kind(&asked.join(name), &directory.join(name)) == Some("file")) {
            if let Ok(listing) = fs::read_dir(directory) {
                held.extend(listing.flatten().filter_map(|entry| entry.file_name().into_string().ok()));
            }
            self.note(asked, "names", Some(held.iter().map(String::as_str).collect::<Vec<_>>().join("\0")));
        }
        let left_out: Vec<String> = self.left_out_in(directory).into_iter().filter(|(_, dir)| !dir).map(|(name, _)| name).collect();
        if !left_out.is_empty() {
            self.note(asked, "unknown", None);
        }
        held.extend(left_out);
        Box::new(move |name| held.contains(name))
    }

    fn matching_entries(&self, at: &Path, matches: &dyn Fn(&str) -> bool) -> Result<Vec<(String, bool)>, String> {
        let mut candidates: Vec<(String, bool)> = Vec::new();
        let Some(listed) = self.resolved(at) else {
            self.note(at, "unknown", None);
            return Ok(Vec::new());
        };
        match fs::read_dir(&listed) {
            Ok(listing) => {
                for entry in listing {
                    let entry = entry.map_err(|why| format!("{} could not be listed: {why}", at.display()))?;
                    if let Ok(child) = entry.file_name().into_string() {
                        // A link the checkout wrote to a target it left out is a
                        // directory where the target is one.
                        let link = entry.file_type().is_ok_and(|kind| kind.is_symlink());
                        let directory = entry.path().is_dir() || link && self.is_dir(&at.join(&child));
                        candidates.push((child, directory));
                    }
                }
            }
            Err(why) if matches!(why.kind(), std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory) => {}
            Err(why) => return Err(format!("{} could not be listed: {why}", at.display())),
        }
        let on_disk: HashSet<String> = candidates.iter().map(|(child, _)| child.clone()).collect();
        let listed = (!on_disk.is_empty() || listed.is_dir()).then(|| on_disk.iter().map(String::as_str).collect::<Vec<_>>().join("\0"));
        self.note(at, "names", listed);
        let left_out = self.left_out_in(at);
        if !left_out.is_empty() {
            self.note(at, "unknown", None);
        }
        candidates.extend(left_out.into_iter().filter(|(child, _)| !on_disk.contains(child)));
        candidates.retain(|(child, _)| matches(child));
        Ok(candidates)
    }
}
