//! The files a sparse checkout leaves out of the working tree, read by path:
//! git's index marks each skip-worktree and names its blob, and the store
//! holds that blob, or — in a partial clone that never fetched it — does not.
//!
//! A reader that finds no file on disk asks [`LeftOut::read`] before it says
//! the file is not there; a full checkout's file is on disk and never asks.
//! [`Lazy`] opens the index and the store on that first miss, once.

// compass: variance-authority.reach.source-index

use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use gix_index::entry::{Flags, Mode, Stage};

use super::{git, replaced, Objects};

/// What git holds of a file the checkout leaves out of the working tree.
pub(crate) enum Committed {
    /// The blob's bytes, as committed.
    Blob(Vec<u8>),
    /// No blob: the store does not hold it, as a `blob:none` clone leaves it,
    /// or holds a git-LFS pointer, whose bytes a checkout would have smudged.
    NotHeld,
}

/// Why a file the checkout leaves out is not read: git holds no blob for it.
pub(crate) fn not_held(file: &str) -> String {
    format!("{file} is not held: the checkout leaves it out of the working tree, and git's objects hold no blob for it")
}

/// A checkout's index and object store, for the files it leaves out.
pub(crate) struct LeftOut {
    objects: Objects,
    index: gix_index::File,
    /// Where the root lies in the checkout, as `--show-prefix` spells it.
    prefix: String,
}

impl LeftOut {
    /// The index and store behind the checkout `root` lies in, or `None` where
    /// they cannot be read or an id may not name the bytes checkout wrote.
    pub(crate) fn open(root: &Path) -> Option<LeftOut> {
        let located = git(root, &["rev-parse", "--show-prefix", "--show-object-format", "--git-path", "index", "--git-path", "objects"])?;
        let mut lines = located.lines();
        let (prefix, format, index, objects) = (lines.next()?, lines.next()?, lines.next()?, lines.next()?);
        let objects = Objects::at(format, &root.join(objects), replaced(root)?)?;
        let index = gix_index::File::at(root.join(index), gix_hash::Kind::Sha1, false, Default::default()).ok()?;
        Some(LeftOut { objects, index, prefix: prefix.to_owned() })
    }

    /// What git holds of `file`, relative to the root this was opened at, or
    /// `None` where the index does not leave it out of the working tree as a
    /// regular file.
    pub(crate) fn read(&self, file: &str) -> Option<Committed> {
        let path = format!("{}{file}", self.prefix);
        let entry = self.index.entry_by_path_and_stage(path.as_bytes().into(), Stage::Unconflicted)?;
        if !entry.flags.contains(Flags::SKIP_WORKTREE) || (entry.mode != Mode::FILE && entry.mode != Mode::FILE_EXECUTABLE) {
            return None;
        }
        let mut reader = self.objects.reader();
        Some(reader.blob(&entry.id).map_or(Committed::NotHeld, |bytes| Committed::Blob(bytes.to_vec())))
    }
}

/// A [`LeftOut`] opened the first time a file is missing from the disk.
pub(crate) struct Lazy {
    root: PathBuf,
    opened: OnceLock<Option<LeftOut>>,
}

impl Lazy {
    pub(crate) fn new(root: &Path) -> Lazy {
        Lazy { root: root.to_owned(), opened: OnceLock::new() }
    }

    /// As [`LeftOut::read`], opening the checkout on the first ask.
    pub(crate) fn read(&self, file: &str) -> Option<Committed> {
        self.opened.get_or_init(|| LeftOut::open(&self.root)).as_ref()?.read(file)
    }

    /// The bytes of the file at `path` under the root: off the disk, or, where
    /// the disk does not hold it, the blob the checkout left out; the disk's
    /// error where git does not hold it either.
    pub(crate) fn bytes(&self, path: &Path) -> std::io::Result<Vec<u8>> {
        match std::fs::read(path) {
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                let file = path.strip_prefix(&self.root).ok().and_then(Path::to_str).map(|file| file.replace('\\', "/"));
                match file.and_then(|file| self.read(&file)) {
                    Some(Committed::Blob(bytes)) => Ok(bytes),
                    _ => Err(error),
                }
            }
            read => read,
        }
    }
}
