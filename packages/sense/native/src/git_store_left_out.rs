//! The files a sparse checkout leaves out of the working tree, read by path:
//! git's index marks each skip-worktree and names its blob — a sparse index
//! names the tree of a directory it leaves out whole — and the store
//! holds that blob, or — in a partial clone that never fetched it — does not.
//!
//! A reader that finds no file on disk asks [`LeftOut::read`] before it says
//! the file is not there; a full checkout's file is on disk and never asks.
//! [`Lazy`] opens the index and the store on that first miss, once.

// compass: variance-authority.reach.source-index

use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use gix_index::entry::{Flags, Mode, Stage};

use super::{git, replaced, Objects, Rewrites};

/// What git holds of a file the checkout leaves out of the working tree.
pub(crate) enum Committed {
    /// The blob's bytes, as committed.
    Blob(Vec<u8>),
    /// No blob: the store does not hold it, as a `blob:none` clone leaves it.
    NotHeld,
    /// A blob checkout would not write as committed, and why.
    Rewritten(String),
    /// A git-LFS pointer, whose bytes checkout would have smudged.
    Pointer,
    /// A blob larger than the caller reads, and its size.
    Large(u64),
}

/// The one read of files the checkout leaves out, each by the blob id its
/// caller holds — the listing's, or the index's ([`LeftOut::read`]): declined
/// where checkout would rewrite it, not held where the store lacks it, and
/// otherwise its bytes, up to `largest`.
pub(crate) fn committed(objects: &Objects, rewrites: &Rewrites, root: &Path, asked: &[(&str, gix_hash::ObjectId)], largest: u64) -> Vec<Committed> {
    let files: Vec<&str> = asked.iter().map(|(file, _)| *file).collect();
    let mut reader = objects.reader();
    asked
        .iter()
        .zip(rewrites.of(root, &files))
        .map(|((_, id), why)| {
            if let Some(why) = why {
                return Committed::Rewritten(why);
            }
            match reader.size(id) {
                None => Committed::NotHeld,
                Some(size) if size > largest => Committed::Large(size),
                // `blob` refuses an LFS pointer.
                Some(_) => reader.blob(id).map_or(Committed::Pointer, |bytes| Committed::Blob(bytes.to_vec())),
            }
        })
        .collect()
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
    root: PathBuf,
    rewrites: Rewrites,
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
        let rewrites = Rewrites::asked(root, &objects);
        Some(LeftOut { objects, index, prefix: prefix.to_owned(), root: root.to_owned(), rewrites })
    }

    /// What git holds of `file`, relative to the root this was opened at, by
    /// the id the index names for it ([`committed`]), or `None` where the
    /// index does not leave it out of the working tree as a regular file.
    pub(crate) fn read(&self, file: &str) -> Option<Committed> {
        let path = format!("{}{file}", self.prefix);
        let mut reader = self.objects.reader();
        let id = match self.index.entry_by_path_and_stage(path.as_bytes().into(), Stage::Unconflicted) {
            Some(entry) if entry.flags.contains(Flags::SKIP_WORKTREE) && (entry.mode == Mode::FILE || entry.mode == Mode::FILE_EXECUTABLE) => entry.id,
            Some(_) => return None,
            None => self.below_sparse_directory(&mut reader, &path)?,
        };
        committed(&self.objects, &self.rewrites, &self.root, &[(file, id)], u64::MAX).pop()
    }

    /// The blob id of `path` where a sparse index holds a directory above it
    /// as one entry, its tree's: the tree is walked down to the file, as a
    /// full index would have listed it. A partial clone that leaves out blobs
    /// still holds the trees.
    fn below_sparse_directory(&self, reader: &mut super::Reader, path: &str) -> Option<gix_hash::ObjectId> {
        if !self.index.is_sparse() {
            return None;
        }
        let (directory, entry) = path.match_indices('/').find_map(|(at, _)| {
            let entry = self.index.entry_by_path(path.as_bytes()[..=at].into())?;
            entry.mode.is_sparse().then_some((at, entry))
        })?;
        let mut id = entry.id;
        let mut names = path[directory + 1..].split('/').peekable();
        while let Some(name) = names.next() {
            let (next, mode) = reader.tree_entry(&id, name.as_bytes())?;
            let last = names.peek().is_none();
            if last != mode.is_blob() || (!last && !mode.is_tree()) {
                return None;
            }
            id = next;
        }
        Some(id)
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
