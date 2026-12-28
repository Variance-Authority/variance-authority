//! What git lists under a root, asked by path before the disk is.
//!
//! The resolver looks for a `package.json` beside every source file, and a
//! package directory can hold twenty thousand files: answered from git's
//! listing, a look costs a hash lookup and opens nothing. A path git does not
//! list is not in the index: an ignored `dist/`, a generated file and the
//! inside of a submodule are not answered as there. A path git named and could
//! not hash is the disk's.

// compass: variance-authority.reach.source-scan

use std::collections::{HashMap, HashSet};
use std::ffi::OsString;
use std::path::{Component, Path, PathBuf};
use std::sync::{Arc, OnceLock};

use rayon::prelude::*;
use rustc_hash::FxBuildHasher;

use crate::emitted::{is_config, Blobs, Links};
use crate::git::Oid;
use crate::workspace_members::StagedWorkspace;

/// What git lists under the root the tree was read from: every file, which of
/// them it vouches are regular files, and in every directory it descended, the
/// names a declaration is read from — `package.json` and `tsconfig*.json`. A
/// directory holding one git could not hash declares from the disk: git did
/// not answer for it.
#[derive(Default)]
pub struct Listing {
    files: Arc<HashMap<String, u32>>,
    regular: Arc<Vec<bool>>,
    /// The blob each listed file's bytes are, by its index.
    oids: Arc<Vec<Oid>>,
    /// The declaration names git lists, by directory under the root.
    pub(crate) directories: HashMap<PathBuf, Vec<OsString>>,
    /// Every directory git lists a file beneath, the root spelled empty.
    real: HashSet<String, FxBuildHasher>,
    /// The paths git named and could not hash, and every directory above one.
    unhashed: HashSet<String, FxBuildHasher>,
    unhashed_above: HashSet<String, FxBuildHasher>,
    /// The workspace's members by name, read the first time one is asked for.
    links: OnceLock<Arc<Links>>,
    workspace: OnceLock<Arc<StagedWorkspace>>,
    /// The members of each workspace beneath the root, by its directory
    /// spelled from the root, and none for a directory that declares none:
    /// a cell each, so the first to ask reads them and the rest wait.
    beneath: dashmap::DashMap<String, Arc<OnceLock<Option<Arc<Links>>>>, FxBuildHasher>,
}

/// What the listing says is at a path.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub(crate) enum Known {
    File,
    Directory,
    /// Beneath a regular file, where nothing is.
    Absent,
}

/// What git lists at one path spelled from the root.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub(crate) enum Entry {
    /// A regular file.
    File,
    /// A directory git lists a file beneath.
    Directory,
    /// A blob that is not a regular file: a symbolic link, which may name a
    /// file or a directory, and only the disk says which.
    Linked,
    /// Nothing git lists.
    Unlisted,
}

impl Listing {
    pub fn of(files: Arc<HashMap<String, u32>>, regular: Arc<Vec<bool>>, unhashed: &[String]) -> Self {
        let mut directories: HashMap<PathBuf, Vec<OsString>> = HashMap::new();
        for path in files.keys() {
            let (directory, name) = path.rsplit_once('/').unwrap_or(("", path));
            let mut above = Some(directory);
            while let Some(at) = above.filter(|at| !directories.contains_key(Path::new(at))) {
                directories.insert(PathBuf::from(at), Vec::new());
                above = (!at.is_empty()).then(|| at.rsplit_once('/').map_or("", |(parent, _)| parent));
            }
            if name == "package.json" || is_config(name.as_ref()) {
                if let Some(names) = directories.get_mut(Path::new(directory)) {
                    names.push(name.into());
                }
            }
        }
        let real = directories.keys().filter_map(|at| Some(at.to_str()?.to_owned())).collect();
        let mut unhashed_above = HashSet::default();
        for path in unhashed {
            let (directory, name) = path.rsplit_once('/').unwrap_or(("", path));
            if name == "package.json" || is_config(name.as_ref()) {
                directories.remove(Path::new(directory));
            }
            let mut above = path.as_str();
            while let Some((parent, _)) = above.rsplit_once('/') {
                if !unhashed_above.insert(parent.to_owned()) { break }
                above = parent;
            }
        }
        let unhashed = unhashed.iter().cloned().collect();
        Self { files, regular, oids: Arc::default(), directories, real, unhashed, unhashed_above, links: OnceLock::new(), workspace: OnceLock::new(), beneath: Default::default() }
    }

    /// The listing, holding the blob each file's bytes are, by its index.
    pub(crate) fn with_blobs(self, oids: Arc<Vec<Oid>>) -> Self {
        Self { oids, ..self }
    }

    /// Whether a path spelled from the root is one git named and could not
    /// hash, beneath one, or a directory above one: the disk answers for it.
    pub(crate) fn unhashed(&self, spelled: &str) -> bool {
        if self.unhashed.is_empty() || self.unhashed_above.contains(spelled) {
            return !self.unhashed.is_empty();
        }
        let mut at = spelled;
        loop {
            if self.unhashed.contains(at) {
                return true;
            }
            let Some((parent, _)) = at.rsplit_once('/') else { return false };
            at = parent;
        }
    }

    pub(crate) fn stage_workspace(&self, root: &Path, blobs: Arc<Blobs>) {
        self.workspace.get_or_init(|| Arc::new(StagedWorkspace::new(
            root.to_owned(), Arc::clone(&self.files), Arc::clone(&self.oids),
            self.directories.keys(), &self.unhashed, blobs,
        )));
    }

    pub(crate) fn staged_workspace(&self) -> Option<Arc<StagedWorkspace>> {
        self.workspace.get().cloned()
    }

    /// The members of the workspace at `root`, the checkout this lists.
    pub(crate) fn links(&self, root: &Path) -> Arc<Links> {
        Arc::clone(self.links.get_or_init(|| Arc::new(Links::of(root, self))))
    }

    /// The members whose names `directory`'s install links, spelled from
    /// `root`: the root's own, and a workspace's beneath it. `manifest` is
    /// the bytes of the directory's `package.json` where the index holds them.
    pub(crate) fn links_at(&self, root: &Path, directory: &str, manifest: impl FnOnce() -> Option<Vec<u8>>) -> Option<Arc<Links>> {
        if directory.is_empty() { return Some(self.links(root)) }
        let known = self.beneath.get(directory).map(|cell| Arc::clone(&cell));
        let cell = known.unwrap_or_else(|| Arc::clone(&self.beneath.entry(directory.to_owned()).or_default()));
        cell.get_or_init(|| Links::beneath(root, directory, self, manifest).map(Arc::new)).clone()
    }

    /// Holds the members a caller already read, each a name and its
    /// directory spelled from the root, where nobody has asked for them yet.
    pub(crate) fn hold_links(&self, named: &[(String, String)]) {
        let _ = self.links.set(Arc::new(Links::named(self, named)));
    }

    /// What is at a path under the root, or `None` where the listing holds
    /// nothing there: a caller over a whole listing takes it as absent, any
    /// other asks the disk. With it, the
    /// path's spelling when the answer is `None` because git lists nothing at
    /// it nor any file above it: then only a path git lists later, there or
    /// above, answers otherwise.
    pub(crate) fn known_or_unlisted(&self, path: &Path) -> (Option<Known>, Option<String>) {
        let Some(spelled) = self.spelling(path) else { return (None, None) };
        if let Some(&at) = self.files.get(&spelled) {
            return (self.regular(at).then_some(Known::File), None);
        }
        if self.real.contains(&spelled) {
            return (Some(Known::Directory), None);
        }
        // Git keeps nothing beneath a regular file it lists. Files and
        // directories are apart in the listing, so the first directory above
        // holds no file over it.
        let mut above = spelled.as_str();
        while let Some((parent, _)) = above.rsplit_once('/') {
            if self.real.contains(parent) {
                break;
            }
            if let Some(&at) = self.files.get(parent) {
                return (self.regular(at).then_some(Known::Absent), None);
            }
            above = parent;
        }
        (None, Some(spelled))
    }

    /// A path under the root spelled as git lists it, `/` between its parts,
    /// where [`Self::known_or_unlisted`] asks the listing about it: not where git did not
    /// answer for the tree, nor beneath `node_modules` or `.git`, nor a part
    /// outside ASCII.
    pub(crate) fn spelling(&self, path: &Path) -> Option<String> {
        // An empty listing is git that did not answer, not an empty checkout.
        if !self.real.contains("") {
            return None;
        }
        let mut spelled = String::new();
        for part in path.components() {
            let Component::Normal(part) = part else { return None };
            let part = part.to_str().filter(|part| part.is_ascii())?;
            if part == "node_modules" || part == ".git" {
                return None;
            }
            if !spelled.is_empty() {
                spelled.push('/');
            }
            spelled.push_str(part);
        }
        Some(spelled)
    }

    /// The blob a regular file git lists at `path` is, where git hashed it.
    pub(crate) fn blob(&self, path: &Path) -> Option<Oid> {
        let spelled = self.spelling(path)?;
        let at = *self.files.get(&spelled)?;
        (self.regular(at) && !self.unhashed(&spelled)).then(|| self.oids.get(at as usize).copied())?
    }

    fn regular(&self, at: u32) -> bool {
        self.regular.get(at as usize).copied().unwrap_or(false)
    }

    /// Whether git lists a file or a directory that `asked` holds, asked of
    /// each spelling with whether git lists it as a file, or did not answer
    /// for the tree.
    pub(crate) fn lists_any(&self, asked: impl Fn(&str, bool) -> bool + Sync + Send) -> bool {
        if !self.real.contains("") {
            return true;
        }
        self.files.par_iter().any(|(path, _)| asked(path, true)) || self.real.par_iter().any(|path| asked(path, false))
    }

    /// What git lists at a path spelled from the root, `/` between its
    /// parts, or `None` when git did not answer for the tree.
    pub(crate) fn spelled(&self, spelled: &str) -> Option<Entry> {
        if !self.real.contains("") {
            return None;
        }
        if let Some(&at) = self.files.get(spelled) {
            return Some(if self.regular(at) { Entry::File } else { Entry::Linked });
        }
        Some(if self.real.contains(spelled) { Entry::Directory } else { Entry::Unlisted })
    }

    /// Whether git vouches the path is a regular file, with its spelling
    /// when git lists nothing at it: then only a path git lists later there
    /// vouches otherwise. A symbolic link is a blob as well, and may name a
    /// directory.
    pub(crate) fn vouched_or_unlisted(&self, path: &Path) -> (bool, Option<String>) {
        let mut spelled = String::new();
        for part in path.components() {
            let Component::Normal(part) = part else { return (false, None) };
            let Some(part) = part.to_str() else { return (false, None) };
            if !spelled.is_empty() {
                spelled.push('/');
            }
            spelled.push_str(part);
        }
        if let Some(&at) = self.files.get(&spelled) {
            return (self.regular(at), None);
        }
        // An empty listing is git that did not answer, not an empty checkout.
        let unlisted = self.real.contains("") && !self.real.contains(&spelled);
        (false, unlisted.then_some(spelled))
    }
}

#[cfg(test)]
#[path = "listing_tests.rs"]
mod tests;
