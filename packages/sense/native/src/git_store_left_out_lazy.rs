//! The left-out reader a by-path caller holds: it opens the index and the
//! store on the first file the disk does not hold, once.

// compass: variance-authority.reach.source-index

use std::path::{Path, PathBuf};
use std::sync::{Arc, OnceLock};

use super::{disk, index_spelling, refused, Disk, Entry, LeftOut};
use crate::git_store::{Committed, Rewrites, Unread};

/// A [`LeftOut`] opened the first time a file is missing from the disk.
pub(crate) struct Lazy {
    root: PathBuf,
    opened: OnceLock<Option<LeftOut>>,
    /// The checkout's configuration, read once: a listing asks it whether the
    /// checkout is sparse before opening the checkout, which reads under it.
    rewrites: OnceLock<Arc<Rewrites>>,
}

impl Lazy {
    pub(crate) fn new(root: &Path) -> Lazy {
        Lazy { root: root.to_owned(), opened: OnceLock::new(), rewrites: OnceLock::new() }
    }

    /// The checkout's configuration, read on the first ask.
    fn rewrites(&self) -> &Arc<Rewrites> {
        self.rewrites.get_or_init(|| Arc::new(Rewrites::asked(&self.root)))
    }

    /// The checkout, opened on the first ask under its configuration.
    fn opened(&self) -> Option<&LeftOut> {
        self.opened.get_or_init(|| LeftOut::open(&self.root, Arc::clone(self.rewrites()))).as_ref()
    }

    /// As [`LeftOut::read_all`], opening the checkout on the first ask.
    pub(crate) fn read_all(&self, files: &[&str], largest: u64) -> Vec<Option<Committed>> {
        match self.opened() {
            Some(left_out) => left_out.read_all(files, largest),
            None => files.iter().map(|_| None).collect(),
        }
    }

    /// As [`LeftOut::read_each`], opening the checkout on the first ask.
    pub(crate) fn read_each(&self, files: &[&str], largest: u64, batch: usize, mut each: impl FnMut(Vec<(usize, Option<Committed>)>)) {
        match self.opened() {
            Some(left_out) => left_out.read_each(files, largest, batch, each),
            None => each(files.iter().enumerate().map(|(at, _)| (at, None)).collect()),
        }
    }

    /// As [`LeftOut::holds`]. A listing has no miss on disk to open the
    /// checkout on, so only a sparse checkout is opened, on the first ask.
    pub(crate) fn holds(&self, file: &str) -> bool {
        self.listing().is_some_and(|left_out| left_out.holds(file))
    }

    /// As [`LeftOut::listed`], opened as [`Lazy::holds`] opens it.
    pub(crate) fn listed(&self, dir: &str) -> Vec<(String, Entry)> {
        self.listing().map(|left_out| left_out.listed(dir)).unwrap_or_default()
    }

    /// As [`LeftOut::link`], opened as [`Lazy::holds`] opens it.
    pub(crate) fn link(&self, file: &str) -> Option<String> {
        self.listing().and_then(|left_out| left_out.link(file))
    }

    /// The checkout, where `core.sparseCheckout` says it leaves files out, as
    /// the configuration [`Rewrites`] reads says it. A configuration git could
    /// not read counts as sparse, as [`Rewrites::unread`] counts it: what the
    /// index holds and the disk does not is then listed, and its read declined
    /// with the reason, rather than left silently absent.
    fn listing(&self) -> Option<&LeftOut> {
        if !self.rewrites().sparse() {
            return None;
        }
        self.opened()
    }

    /// How many times the opened checkout asked `git check-attr`.
    #[cfg(test)]
    pub(crate) fn asks(&self) -> usize {
        self.opened.get().and_then(Option::as_ref).map_or(0, |left_out| left_out.rewrites.asks())
    }

    /// As [`Lazy::read_all`] for one file, whole: a by-path reader holds one
    /// blob at a time, and reads a file the disk holds at any size.
    pub(crate) fn read(&self, file: &str) -> Option<Committed> {
        self.read_all(&[file], u64::MAX).pop().flatten()
    }

    /// The bytes of `file`, relative to the root or absolute under it, whole:
    /// off the disk, or, where the disk does not hold it, the blob the checkout
    /// left out; `None` where neither holds it, and why it is not read where the
    /// disk refuses it or holds a git-LFS pointer, as the scan fails it
    /// ([`crate::lfs::checked_out`]), or git's blob is not the file checkout
    /// writes ([`Committed::bytes`]). Every by-path text reader goes through
    /// it, so none takes a pointer for the file.
    pub(crate) fn file(&self, file: &str) -> Result<Option<Vec<u8>>, Unread> {
        match self.held(&self.root.join(file)) {
            // A left-out blob that is a pointer never reaches here: `committed`
            // answers it as `Committed::Pointer`.
            Ok(bytes) if crate::lfs::pointer(&bytes) => Err(Unread::Refused(crate::lfs::checked_out(file))),
            Ok(bytes) => Ok(Some(bytes)),
            Err(Miss::Missing(_, Some(committed))) => committed.bytes(file, u64::MAX).map(Some).map_err(|declined| Unread::LeftOut(declined.why())),
            Err(Miss::Missing(_, None)) => Ok(None),
            Err(Miss::Refused(error)) => Err(Unread::Refused(refused(file, &error))),
        }
    }

    /// The bytes of the file at `path` under the root: off the disk, or, where
    /// the disk does not hold it, the blob the checkout left out; the disk's
    /// error where git holds nothing of it, and a not-found error carrying why
    /// where git's blob is not the file checkout writes.
    pub(crate) fn bytes(&self, path: &Path) -> std::io::Result<Vec<u8>> {
        let file = || path.strip_prefix(&self.root).ok().and_then(Path::to_str).map(index_spelling).unwrap_or_default();
        self.held(path).map_err(|miss| match miss {
            Miss::Missing(_, Some(committed)) => match committed.bytes(&file(), u64::MAX) {
                Err(declined) => std::io::Error::new(std::io::ErrorKind::NotFound, declined.why()),
                Ok(_) => std::io::Error::from(std::io::ErrorKind::NotFound),
            },
            Miss::Missing(error, None) | Miss::Refused(error) => error,
        })
    }

    /// The one disk-first read by path: the bytes at `path` off the disk, or,
    /// where the disk does not find them, the blob the checkout left out;
    /// otherwise the disk's error, with what git holds of a file the checkout
    /// leaves out that is not a blob it writes as committed.
    fn held(&self, path: &Path) -> Result<Vec<u8>, Miss> {
        match disk(path) {
            Disk::Held(bytes) => Ok(bytes),
            Disk::Missing(error) => {
                let file = path.strip_prefix(&self.root).ok().and_then(Path::to_str).map(index_spelling);
                match file.and_then(|file| self.read(&file)) {
                    Some(Committed::Blob(bytes)) => Ok(bytes),
                    committed => Err(Miss::Missing(error, committed)),
                }
            }
            Disk::Refused(error) => Err(Miss::Refused(error)),
        }
    }
}

/// Why [`Lazy::held`] has no bytes: the disk holds nothing at the path, with
/// what git holds of it when that is not a blob checkout writes as
/// committed, or the disk refuses it.
enum Miss {
    Missing(std::io::Error, Option<Committed>),
    Refused(std::io::Error),
}
