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
use std::sync::{Arc, Once, OnceLock};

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

impl Committed {
    /// The blob's bytes, or why `file` is not read, in the scan's words; a blob
    /// over `largest` is declined as the scan declines it. The one mapping from
    /// what git holds to its reason: every reader of a left-out file goes
    /// through it.
    pub(crate) fn bytes(self, file: &str, largest: u64) -> Result<Vec<u8>, Declined> {
        match self {
            Committed::Blob(bytes) => Ok(bytes),
            Committed::NotHeld => Err(Declined::NotHeld(not_held(file))),
            Committed::Rewritten(why) => Err(Declined::Rewritten(why)),
            // Checkout would have smudged the pointer, as the scan says.
            Committed::Pointer => Err(Declined::Rewritten(crate::lfs::checked_out(file))),
            Committed::Large(size) => Err(Declined::Large(crate::acquire::too_large(file, size, largest))),
        }
    }
}

/// Why a left-out file's blob is not read, by what the record makes of it.
pub(crate) enum Declined {
    /// The store holds no blob for it, which the record carries as `notHeld`.
    NotHeld(String),
    /// Checkout would write it other than as committed, a git-LFS pointer
    /// among them.
    Rewritten(String),
    /// Its blob is over the size the caller reads.
    Large(String),
}

impl Declined {
    pub(crate) fn why(self) -> String {
        match self {
            Declined::NotHeld(why) | Declined::Rewritten(why) | Declined::Large(why) => why,
        }
    }
}

/// Why [`Lazy::file`] did not read a file, with the reason.
pub(crate) enum Unread {
    /// The checkout leaves the file out, and git's blob is not the file
    /// checkout writes: not held, rewritten, or a git-LFS pointer.
    LeftOut(String),
    /// The disk holds the file and the system refuses to read it.
    Refused(String),
}

impl Unread {
    pub(crate) fn why(self) -> String {
        match self {
            Unread::LeftOut(why) | Unread::Refused(why) => why,
        }
    }
}

/// The one read of files the checkout leaves out, each by the blob id its
/// caller holds — the listing's, or the index's ([`LeftOut::read_all`]): declined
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
    /// relative to the root, `""` for the root: each name, and whether it is a
    /// directory. The index's skip-worktree entries name them, and under a
    /// sparse index, the tree of a directory it holds as one entry.
    pub(crate) fn listed(&self, dir: &str) -> Vec<(String, bool)> {
        let dir = index_spelling(dir);
        let base = if dir.is_empty() { self.prefix.clone() } else { format!("{}{dir}/", self.prefix) };
        let mut found = std::collections::BTreeMap::new();
        for entry in self.index.prefixed_entries(base.as_bytes().into()).unwrap_or_default() {
            let sparse = entry.mode.is_sparse();
            if !entry.flags.contains(Flags::SKIP_WORKTREE) || !(sparse || entry.mode == Mode::FILE || entry.mode == Mode::FILE_EXECUTABLE) {
                continue;
            }
            let Some(rest) = std::str::from_utf8(entry.path(&self.index)).ok().and_then(|path| path.strip_prefix(base.as_str())) else { continue };
            match rest.split_once('/') {
                Some((name, _)) => found.insert(name.to_owned(), true),
                None => found.insert(rest.to_owned(), false),
            };
        }
        if self.index.is_sparse() && !dir.is_empty() {
            let mut reader = self.objects.reader();
            let tree = self.sparse_tree(&mut reader, &base);
            for (name, mode) in tree.and_then(|id| reader.tree_entries(&id)).unwrap_or_default() {
                let Ok(name) = String::from_utf8(name) else { continue };
                if mode.is_tree() || mode.is_blob() {
                    found.insert(name, mode.is_tree());
                }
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
        let path = format!("{}{file}", self.prefix);
        match self.index.entry_by_path_and_stage(path.as_bytes().into(), Stage::Unconflicted) {
            Some(entry) if entry.flags.contains(Flags::SKIP_WORKTREE) && (entry.mode == Mode::FILE || entry.mode == Mode::FILE_EXECUTABLE) => Some(entry.id),
            Some(_) => None,
            None => self.below_sparse_directory(reader, &path),
        }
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
    pub(crate) fn listed(&self, dir: &str) -> Vec<(String, bool)> {
        self.listing().map(|left_out| left_out.listed(dir)).unwrap_or_default()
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
    /// disk refuses it or git's blob is not the file checkout writes
    /// ([`Committed::bytes`]).
    pub(crate) fn file(&self, file: &str) -> Result<Option<Vec<u8>>, Unread> {
        match self.held(&self.root.join(file)) {
            Ok(bytes) => Ok(Some(bytes)),
            Err(Miss::Missing(_, Some(committed))) => committed.bytes(file, u64::MAX).map(Some).map_err(|declined| Unread::LeftOut(declined.why())),
            Err(Miss::Missing(_, None)) => Ok(None),
            Err(Miss::Refused(error)) => Err(Unread::Refused(refused(file, &error))),
        }
    }

    /// The bytes of the file at `path` under the root: off the disk, or, where
    /// the disk does not hold it, the blob the checkout left out; the disk's
    /// error where git holds no blob checkout writes as committed.
    pub(crate) fn bytes(&self, path: &Path) -> std::io::Result<Vec<u8>> {
        self.held(path).map_err(|(Miss::Missing(error, _) | Miss::Refused(error))| error)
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
