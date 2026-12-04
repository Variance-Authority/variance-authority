//! The files a sparse checkout leaves out of the working tree, read by path:
//! git's index marks each skip-worktree and names its blob — a sparse index
//! names the tree of a directory it leaves out whole — and the store
//! holds that blob, or — in a partial clone that never fetched it — does not.
//!
//! A reader that finds no file on disk asks [`LeftOut::read_all`] before it
//! says the file is not there; a full checkout's file is on disk and never
//! asks. [`Lazy`] opens the index and the store on that first miss, once. The
//! first read asks git, in one `git check-attr`, how checkout rewrites every
//! file the index leaves out, so a caller that reads them one by one, as a
//! resolver does, spawns no git per file.

// compass: variance-authority.reach.source-index

use std::path::{Path, PathBuf};
use std::sync::{Arc, Once};

use gix_index::entry::{Flags, Mode, Stage};

use super::{committed, git, replaced, Committed, Declined, Objects, Rewrites};


/// `file` as the index spells it, with `/`. Only where `\` is the platform's
/// path separator is it one; elsewhere it is a character of the file's name,
/// and `a\b.ts` is not `a/b.ts`.
fn index_spelling(file: &str) -> String {
    if std::path::MAIN_SEPARATOR == '\\' { file.replace('\\', "/") } else { file.to_owned() }
}

/// Each of `paths`' text as the checkout holds it, read on every core, in the
/// order asked: off the disk, or for a file the checkout leaves out, its
/// committed blob, the files the disk does not hold asked of git together,
/// once. `Err` holds why a file is not read: git holds no blob for it, its blob
/// is not what checkout writes or is over the size the scan opens, or the disk
/// refuses it; `None` is a file
/// neither the disk nor git holds. Each path is relative to `root` or absolute
/// under it; one outside it is no file of the checkout, and the disk alone
/// answers it. Bytes that are not UTF-8 read as U+FFFD.
pub(crate) fn checkout_texts(root: &Path, paths: &[String]) -> Vec<Option<Result<String, String>>> {
    use rayon::prelude::*;
    let text = |bytes: Vec<u8>| String::from_utf8(bytes).unwrap_or_else(|error| String::from_utf8_lossy(error.as_bytes()).into_owned());
    let under = |file: &str| {
        let path = Path::new(file);
        if path.is_relative() {
            return Some(index_spelling(file));
        }
        path.strip_prefix(root).ok()?.to_str().map(index_spelling)
    };
    // `Err` holds a file the disk does not hold, relative to the root.
    let mut texts: Vec<Result<Option<Result<String, String>>, String>> = paths
        .par_iter()
        .map(|file| match disk(&root.join(file)) {
            Disk::Held(bytes) => Ok(Some(Ok(text(bytes)))),
            Disk::Missing(_) => under(file).ok_or(()).map_or(Ok(None), Err),
            Disk::Refused(error) => Ok(Some(Err(refused(file, &error)))),
        })
        .collect();
    let missing: Vec<usize> = (0..texts.len()).filter(|&at| texts[at].is_err()).collect();
    if !missing.is_empty() {
        let asked: Vec<&str> = missing.iter().map(|&at| texts[at].as_ref().err().map_or("", String::as_str)).collect();
        let largest = u64::from(crate::acquire::LARGEST_FILE);
        let committed = Lazy::new(root).read_all(&asked, largest);
        for (at, committed) in missing.into_iter().zip(committed) {
            let file = &paths[at];
            texts[at] = Ok(committed.map(|committed| committed.bytes(file, largest).map_err(Declined::why).map(text)));
        }
    }
    texts.into_iter().map(|text| text.unwrap_or(None)).collect()
}

/// What the disk answers for one path, before git is asked of it.
enum Disk {
    Held(Vec<u8>),
    /// The disk holds nothing at the path: the one answer a file the
    /// checkout leaves out is asked of git after.
    Missing(std::io::Error),
    /// The disk holds the path and refuses to read it.
    Refused(std::io::Error),
}

/// The one disk read of a file the checkout may leave out.
fn disk(path: &Path) -> Disk {
    match std::fs::read(path) {
        Ok(bytes) => Disk::Held(bytes),
        Err(error) if missing(&error) => Disk::Missing(error),
        Err(error) => Disk::Refused(error),
    }
}

/// Whether the disk's `error` says it holds nothing at the path, the one
/// case git is asked what the checkout left out there.
pub(crate) fn missing(error: &std::io::Error) -> bool {
    error.kind() == std::io::ErrorKind::NotFound
}

/// Why a file the disk holds is not read: the system refuses it.
fn refused(file: &str, error: &std::io::Error) -> String {
    format!("{file} could not be read: {error}")
}


/// What a name the checkout leaves out is, as [`LeftOut::listed`] lists it.
#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum Entry {
    File,
    Directory,
    /// A symbolic link, whose target [`LeftOut::link`] reads.
    Link,
}

/// A checkout's index and object store, for the files it leaves out.
pub(crate) struct LeftOut {
    objects: Objects,
    index: gix_index::File,
    /// Where the root lies in the checkout, as `--show-prefix` spells it.
    prefix: String,
    root: PathBuf,
    rewrites: Arc<Rewrites>,
    /// Whether the index's skip-worktree files were asked of `rewrites`.
    asked: Once,
}

impl LeftOut {
    /// The index and store behind the checkout `root` lies in, read under
    /// the configuration `rewrites` holds, or `None` where they cannot be read
    /// or an id may not name the bytes checkout wrote.
    fn open(root: &Path, rewrites: Arc<Rewrites>) -> Option<LeftOut> {
        let located = git(root, &["rev-parse", "--show-prefix", "--show-object-format", "--git-path", "index", "--git-path", "objects"])?;
        let mut lines = located.lines();
        let (prefix, format, index, objects) = (lines.next()?, lines.next()?, lines.next()?, lines.next()?);
        let objects = Objects::at(format, &root.join(objects), replaced(root)?)?;
        let index = gix_index::File::at(root.join(index), gix_hash::Kind::Sha1, false, Default::default()).ok()?;
        Some(LeftOut { objects, index, prefix: prefix.to_owned(), root: root.to_owned(), rewrites, asked: Once::new() })
    }

    /// What git holds of each of `files`, relative to the root this was
    /// opened at, by the id the index names for it ([`committed`]), its bytes
    /// up to `largest`, or `None` where the index does not leave it out of the
    /// working tree as a regular file. Git is asked once for the files' attributes.
    pub(crate) fn read_all(&self, files: &[&str], largest: u64) -> Vec<Option<Committed>> {
        let mut read = Vec::with_capacity(files.len());
        self.read_each(files, largest, files.len(), |batch| read.extend(batch.into_iter().map(|(_, committed)| committed)));
        read
    }

    /// As [`LeftOut::read_all`], handing `each` at most `batch` files at a
    /// time, each with its place in `files`, so a caller that is done with a
    /// blob once it has read it never holds more than a batch of them. Git is
    /// still asked once for every file's attributes, before the first batch.
    pub(crate) fn read_each(&self, files: &[&str], largest: u64, batch: usize, mut each: impl FnMut(Vec<(usize, Option<Committed>)>)) {
        let mut reader = self.objects.reader();
        let ids: Vec<Option<gix_hash::ObjectId>> = files.iter().map(|file| self.id(&mut reader, file)).collect();
        let found: Vec<&str> = files.iter().zip(&ids).filter_map(|(file, id)| id.map(|_| *file)).collect();
        self.asked.call_once(|| {
            let mut asking = self.skipped();
            asking.extend(found.iter().copied());
            self.rewrites.of(&self.root, &asking);
        });
        // A file a sparse index lists under its directory, not asked before.
        self.rewrites.of(&self.root, &found);
        let batch = batch.max(1);
        for start in (0..files.len()).step_by(batch) {
            let end = (start + batch).min(files.len());
            let asked: Vec<(&str, gix_hash::ObjectId)> = (start..end).filter_map(|at| Some((files[at], ids[at]?))).collect();
            let mut read = committed(&self.objects, &self.rewrites, &self.root, &asked, largest).into_iter();
            each((start..end).map(|at| (at, ids[at].and_then(|_| read.next()))).collect());
        }
    }

    /// Whether the checkout leaves `file`, relative to the root, out of the
    /// working tree as a regular file whose blob the index names.
    pub(crate) fn holds(&self, file: &str) -> bool {
        self.id(&mut self.objects.reader(), &index_spelling(file)).is_some()
    }

    /// What the checkout leaves out of the working tree directly in `dir`,
    /// relative to the root, `""` for the root: each name, and what it is. The
    /// index's skip-worktree entries name them, and under a sparse index, the
    /// tree of a directory it holds as one entry.
    pub(crate) fn listed(&self, dir: &str) -> Vec<(String, Entry)> {
        let dir = index_spelling(dir);
        let base = if dir.is_empty() { self.prefix.clone() } else { format!("{}{dir}/", self.prefix) };
        let mut found = std::collections::BTreeMap::new();
        for entry in self.index.prefixed_entries(base.as_bytes().into()).unwrap_or_default() {
            let sparse = entry.mode.is_sparse();
            let link = entry.mode == Mode::SYMLINK;
            if !entry.flags.contains(Flags::SKIP_WORKTREE) || !(sparse || link || entry.mode == Mode::FILE || entry.mode == Mode::FILE_EXECUTABLE) {
                continue;
            }
            let Some(rest) = std::str::from_utf8(entry.path(&self.index)).ok().and_then(|path| path.strip_prefix(base.as_str())) else { continue };
            match rest.split_once('/') {
                Some((name, _)) => found.insert(name.to_owned(), Entry::Directory),
                None => found.insert(rest.to_owned(), if link { Entry::Link } else { Entry::File }),
            };
        }
        if self.index.is_sparse() && !dir.is_empty() {
            let mut reader = self.objects.reader();
            let tree = self.sparse_tree(&mut reader, &base);
            for (name, mode) in tree.and_then(|id| reader.tree_entries(&id)).unwrap_or_default() {
                let Ok(name) = String::from_utf8(name) else { continue };
                let entry = if mode.is_tree() {
                    Entry::Directory
                } else if mode.is_link() {
                    Entry::Link
                } else if mode.is_blob() {
                    Entry::File
                } else {
                    continue;
                };
                found.insert(name, entry);
            }
        }
        found.into_iter().collect()
    }

    /// The tree of `directory`, spelled as the index spells it with a closing
    /// `/`, where a sparse index holds it or a directory above it as one entry.
    fn sparse_tree(&self, reader: &mut super::Reader, directory: &str) -> Option<gix_hash::ObjectId> {
        let (at, entry) = directory.match_indices('/').find_map(|(at, _)| {
            let entry = self.index.entry_by_path(directory.as_bytes()[..=at].into())?;
            entry.mode.is_sparse().then_some((at, entry))
        })?;
        let mut id = entry.id;
        for name in directory[at + 1..].split('/').filter(|name| !name.is_empty()) {
            let (next, mode) = reader.tree_entry(&id, name.as_bytes())?;
            if !mode.is_tree() {
                return None;
            }
            id = next;
        }
        Some(id)
    }

    /// The files under the root the index marks skip-worktree, relative to it.
    fn skipped(&self) -> Vec<&str> {
        self.index
            .entries()
            .iter()
            .filter(|entry| entry.flags.contains(Flags::SKIP_WORKTREE) && (entry.mode == Mode::FILE || entry.mode == Mode::FILE_EXECUTABLE))
            .filter_map(|entry| std::str::from_utf8(entry.path(&self.index)).ok()?.strip_prefix(self.prefix.as_str()))
            .collect()
    }

    /// The blob id the index names for `file`, where it leaves it out of the
    /// working tree as a regular file.
    fn id(&self, reader: &mut super::Reader, file: &str) -> Option<gix_hash::ObjectId> {
        self.left_out_as(reader, file, false)
    }

    /// The blob id the index names for `file`, where it leaves it out of the
    /// working tree as a symbolic link (`link`) or as a regular file.
    fn left_out_as(&self, reader: &mut super::Reader, file: &str, link: bool) -> Option<gix_hash::ObjectId> {
        let path = format!("{}{file}", self.prefix);
        let kind = |mode: Mode| if link { mode == Mode::SYMLINK } else { mode == Mode::FILE || mode == Mode::FILE_EXECUTABLE };
        match self.index.entry_by_path_and_stage(path.as_bytes().into(), Stage::Unconflicted) {
            Some(entry) if entry.flags.contains(Flags::SKIP_WORKTREE) && kind(entry.mode) => Some(entry.id),
            Some(_) => None,
            None => self.below_sparse_directory(reader, &path, link),
        }
    }

    /// The target of the symbolic link the checkout leaves out at `file`,
    /// relative to the root: its blob's text, as checkout writes the link.
    /// `None` where no link is left out there, or the store holds no blob for it.
    pub(crate) fn link(&self, file: &str) -> Option<String> {
        let mut reader = self.objects.reader();
        let id = self.left_out_as(&mut reader, &index_spelling(file), true)?;
        reader.blob(&id).and_then(|bytes| String::from_utf8(bytes.to_vec()).ok())
    }

    /// The blob id of `path` — a symbolic link where `link`, a regular file
    /// otherwise — where a sparse index holds a directory above it as one
    /// entry, its tree's: the tree is walked down to the file, as a full index
    /// would have listed it. A partial clone that leaves out blobs still holds
    /// the trees.
    fn below_sparse_directory(&self, reader: &mut super::Reader, path: &str, link: bool) -> Option<gix_hash::ObjectId> {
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
            let kind = if link { mode.is_link() } else { mode.is_blob() };
            if (last && !kind) || (!last && !mode.is_tree()) {
                return None;
            }
            id = next;
        }
        Some(id)
    }
}

#[path = "git_store_left_out_lazy.rs"]
mod lazy;
pub(crate) use lazy::Lazy;
