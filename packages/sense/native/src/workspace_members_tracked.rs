//! How a member list globs and reads the checkout it lists.

// compass: variance-authority.reach.source-index

use std::collections::HashSet;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::sync::{Arc, Mutex};

use serde_json::Value;

use super::{braces, kind, never, yaml, StagedWorkspace};
use crate::checkout_layers::physical;
use crate::conditions::normalize;
use crate::git_store::{LeftOutEntry, LeftOutLazily};
use crate::publication_inputs::Observed;

/// How many links a path follows before it is a loop, as Linux's `MAXSYMLINKS`.
const HOPS: usize = 40;

/// The checkout a member list reads: the disk, and the files a sparse
/// checkout leaves out of it, which git's index lists and its objects hold.
pub(crate) struct Tracked {
    pub(super) root: PathBuf,
    left_out: LeftOutLazily,
    staged: Option<Arc<StagedWorkspace>>,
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
        Self::over(root, None)
    }

    /// The same member list reader with a captured checkout as its file view.
    pub(crate) fn over(root: &Path, staged: Option<Arc<StagedWorkspace>>) -> Tracked {
        let root = normalize(&std::path::absolute(root).unwrap_or_else(|_| root.to_owned()));
        Tracked { left_out: LeftOutLazily::new(&root), root, staged, seen: None }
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

    /// The one spelling of the directory at `path`, the links the disk holds
    /// and those the checkout leaves out followed alike.
    pub(super) fn physical(&self, path: &Path) -> PathBuf {
        if self.staged.is_some() { return normalize(path); }
        physical(&self.resolved(path).unwrap_or_else(|| path.to_owned()))
    }

    /// Whether a file is at `path`, on the disk or left out of it.
    pub(crate) fn is_file(&self, path: &Path) -> bool {
        if let Some(staged) = &self.staged { return staged.is_file(path); }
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

    /// Whether a directory is at `path`, on the disk or left out of it.
    pub(crate) fn is_dir(&self, path: &Path) -> bool {
        if let Some(staged) = &self.staged { return staged.is_dir(path); }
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

    /// The bytes of the file at `path`, or why they are not read: the disk
    /// refuses it, nothing is there, or git's blob is not the file checkout
    /// writes ([`crate::git_store::Committed::bytes`]).
    pub(crate) fn read(&self, path: &Path) -> Result<Vec<u8>, String> {
        self.held(path)?.ok_or_else(|| format!("{} could not be read: it is not there", path.display()))
    }

    /// As [`Tracked::read`], with nothing there answered as `None`.
    pub(crate) fn held(&self, path: &Path) -> Result<Option<Vec<u8>>, String> {
        if let Some(staged) = &self.staged { return Ok(staged.read(path)); }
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

    /// The files under `dir` that `pattern` matches, relative to it with `/`,
    /// in code-unit order: a wildcard matches within one name and not a name
    /// that starts with a dot, and `{a,b}` is written out, as Node's
    /// `globSync` reads them.
    pub(crate) fn files(&self, dir: &Path, pattern: &str) -> Result<Vec<String>, String> {
        let mut found = Vec::new();
        for pattern in braces(pattern) {
            let names: Vec<&str> = pattern.split('/').filter(|name| !name.is_empty() && *name != ".").collect();
            let Some((last, within)) = names.split_last() else { continue };
            let mut directories = vec![dir.to_owned()];
            for name in within {
                directories = if name.contains(['*', '?', '[']) {
                    directories.iter().map(|at| self.children(at, name, false)).collect::<Result<Vec<_>, _>>()?.concat()
                } else {
                    directories.into_iter().map(|at| at.join(name)).collect()
                };
            }
            for at in directories {
                let files = if last.contains(['*', '?', '[']) {
                    self.entries(&at, last, false)?.into_iter().filter(|(_, directory)| !directory).map(|(path, _)| path).collect()
                } else {
                    vec![at.join(last)].into_iter().filter(|path| self.is_file(path)).collect::<Vec<_>>()
                };
                found.extend(files.iter().filter_map(|path| Some(path.strip_prefix(dir).ok()?.to_str()?.replace(std::path::MAIN_SEPARATOR, "/"))));
            }
        }
        found.sort_unstable_by(|a, b| crate::order::code_unit(a, b));
        found.dedup();
        Ok(found)
    }

    /// What a manifest holds: JSON, or YAML for a `package.yaml`; `{}` for a
    /// document that holds nothing.
    pub(super) fn manifest(&self, path: &Path) -> Result<Value, String> {
        let bytes = self.read(path)?;
        let value = if path.extension().is_some_and(|extension| extension == "yaml") {
            yaml(&bytes).map_err(|why| format!("{} is not readable YAML: {why}", path.display()))?
        } else {
            serde_json::from_slice(&bytes).map_err(|why| format!("{} is not readable JSON: {why}", path.display()))?
        };
        match value {
            Value::Null => Ok(Value::Object(serde_json::Map::new())),
            Value::Object(_) => Ok(value),
            other => Err(format!("{} holds a {}, where a manifest is a mapping", path.display(), kind(&other))),
        }
    }

    /// The manifests in the directories `entry` names, one per directory, the
    /// name `names` prefers first, the directories in code-unit order.
    pub(super) fn matched(&self, file: &Path, entry: &str, names: &[&'static str], dot: bool) -> Result<Vec<PathBuf>, String> {
        if entry.contains(['(', ')', '\\']) {
            return Err(format!("{} lists `{entry}`, whose pattern this list does not read: write it without an extglob or an escape", file.display()));
        }
        if Path::new(entry).has_root() {
            return Err(format!("{} lists `{entry}`, an absolute path, where an entry is relative to the root", file.display()));
        }
        let mut directories = Vec::new();
        for pattern in braces(entry) {
            directories.extend(self.directories(&pattern, dot)?);
        }
        directories.sort_unstable_by(|a, b| crate::order::code_unit(&a.to_string_lossy(), &b.to_string_lossy()));
        directories.dedup();
        Ok(directories.into_iter().filter_map(|directory| Some(directory.join(self.manifest_in(&directory, names)?))).collect())
    }

    /// The directories one pattern without braces names.
    fn directories(&self, pattern: &str, dot: bool) -> Result<Vec<PathBuf>, String> {
        let mut directories = vec![self.root.clone()];
        for component in Path::new(pattern).components() {
            let name = match component {
                Component::Normal(name) => name.to_str().unwrap_or_default(),
                Component::ParentDir => {
                    directories = directories.iter().map(|directory| normalize(&directory.join(".."))).collect();
                    continue;
                }
                _ => continue,
            };
            if never(name) {
                return Ok(Vec::new());
            }
            if name == "**" {
                let mut expanded = Vec::new();
                for directory in directories {
                    self.descendants(directory, dot, &mut expanded)?;
                }
                directories = expanded;
            } else if name.contains(['*', '?', '[', '{']) {
                let mut next = Vec::new();
                for at in directories {
                    next.extend(self.children(&at, name, dot)?);
                }
                directories = next;
            } else {
                for path in &mut directories {
                    path.push(name);
                }
            }
        }
        Ok(directories)
    }

    /// The name of the manifest in `directory` that `names` prefers, as the
    /// directory spells it: a manifest at another casing is not one.
    fn manifest_in(&self, directory: &Path, names: &[&'static str]) -> Option<&'static str> {
        if let Some(staged) = &self.staged {
            return names.iter().copied().find(|name| staged.is_file(&directory.join(name)));
        }
        let asked = directory;
        let directory = &self.resolved(directory)?;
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
        names.iter().find(|name| held.contains(**name)).copied()
    }

    /// The directories in `at` whose name the glob `name` matches.
    fn children(&self, at: &Path, name: &str, dot: bool) -> Result<Vec<PathBuf>, String> {
        Ok(self.entries(at, name, dot)?.into_iter().filter(|(_, directory)| *directory).map(|(path, _)| path).collect())
    }

    /// The files and directories in `at` whose name the glob `name` matches,
    /// each with whether it is a directory.
    fn entries(&self, at: &Path, name: &str, dot: bool) -> Result<Vec<(PathBuf, bool)>, String> {
        let matches = |child: &str| !never(child)
            && (dot || !child.starts_with('.') || name.starts_with('.'))
            && fast_glob::glob_match(name.as_bytes(), child.as_bytes());
        let candidates = match &self.staged {
            Some(staged) => staged.entries(at, matches),
            None => self.disk_entries(at)?.into_iter().filter(|(child, _)| matches(child)).collect(),
        };
        Ok(candidates.into_iter().map(|(child, directory)| (at.join(child), directory)).collect())
    }

    fn disk_entries(&self, at: &Path) -> Result<Vec<(String, bool)>, String> {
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
        Ok(candidates)
    }

    /// `dir` and every directory under it, following directory links, each
    /// spelling once per chain of ancestors so that a link cannot loop.
    fn descendants(&self, dir: PathBuf, dot: bool, found: &mut Vec<PathBuf>) -> Result<(), String> {
        // A link is followed within the root, or within the directory the entry
        // names, and not out of both: `**` beside a link to `/` walks no disk.
        let within = [self.physical(&self.root), self.physical(&dir)];
        let mut pending = vec![(dir, Vec::new())];
        while let Some((at, mut ancestors)) = pending.pop() {
            if !self.is_dir(&at) {
                continue;
            }
            let real = self.physical(&at);
            if ancestors.contains(&real) || !within.iter().any(|inside| real.starts_with(inside)) {
                continue;
            }
            ancestors.push(real);
            pending.extend(self.children(&at, "*", dot)?.into_iter().map(|child| (child, ancestors.clone())));
            found.push(at);
        }
        Ok(())
    }
}
