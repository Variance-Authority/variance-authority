//! Blobs out of git's object store, read in-process: the one reader of git's
//! bytes, for the scan and for the search.
//!
//! [`Objects`] answers the blob an id names, as this repository's object store
//! holds it, with no replacement and nothing fetched, or nothing — and then the
//! caller reads the file. [`Objects::open`] refuses a repository whose ids may
//! not name the bytes checkout wrote: a replace ref (git owns the ref store, so
//! `for-each-ref` reads packed and reftable refs too), an object format other
//! than SHA-1, or a git call that failed. The scan's wave read asks it by the
//! ids its listing holds (`acquire.rs`).
//!
//! [`Store`] is the search's: a file the index recorded as unchanged is its
//! blob, so `ask grep` inflates it out of a pack instead of opening it. On
//! Kibana an open costs about four times what an inflate does, because a
//! worktree read pays for the descriptor, not the bytes. Whether checkout
//! rewrites a file — a filter, `working-tree-encoding`, `ident`, a CRLF line
//! ending, each of which can keep its length (`中中a\n` is eight bytes in UTF-8
//! and in UTF-16LE) — is the one decision [`Rewrites`] takes, for the files the
//! checkout leaves out as for these: [`Store::rewritten`] asks it per file, and
//! a file it names reads the worktree. A CRLF line ending, and whatever else
//! rewrote a file, is caught by the blob's size against the file's.
//! [`Store::open`] refuses only a configuration it could not read, and more
//! packs than a lookup should walk without a multi-pack index.
//!
//! [`Store::recorded`] is the per-file proof, in order: an unconflicted entry,
//! a regular file, none of skip-worktree, assume-valid or intent-to-add, and an
//! lstat that matches the entry strictly and is not racy against the index;
//! [`Store::fresh`] wants a size no larger than [`STORE_LARGEST`]. [`Reader::checkout_bytes`] then
//! wants the blob's size equal to the file's and a blob that is not a
//! git-LFS pointer. Whatever fails, or errors, reads the worktree: fall back,
//! never fake.

// compass: variance-authority.reach.source-index

use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Arc, Mutex, PoisonError};

use gix_hash::ObjectId;
use gix_index::entry::{stat, Flags, Mode, Stage, Stat};
use gix_object::{Find as _, Kind};
use gix_odb::Header as _;


/// The largest file a search inflates rather than the disk opening it.
///
/// Measured on a Material UI docs closure of 4,811 files, many of them images:
/// above about 64 KiB an inflate costs more than an open and a streamed read, so
/// a larger file reads the worktree and only memory changes, never the answer.
pub(crate) const STORE_LARGEST: u64 = 64 * 1024;
/// The fewest files a question must read for the store to pay for opening it.
///
/// Opening asks git its questions, and a search's store loads the index too,
/// which the files read must earn back at a few microseconds a file: on Kibana
/// and on Material UI the two paths cost the same at about this many files
/// (`docs/performance.md`). A search's list under it opens nothing, and a
/// tree's scans open `Objects` once the files they have read reach it.
pub(crate) const STORE_CROSSOVER: usize = 3_000;
/// The packs a lookup walks before a repository without a multi-pack index is
/// searched from the worktree instead: each miss probes every pack's index.
const PACK_LIMIT: usize = 50;

/// Strict, and never relaxed from configuration: a file that matches on mtime,
/// ctime, size and inode is the one the index recorded.
const STRICT: stat::Options = stat::Options { trust_ctime: true, check_stat: true, use_nsec: true, use_stdev: false };

/// A repository's object store, opened for one search or for a tree's scans.
pub(crate) struct Objects {
    store: Arc<gix_odb::Store>,
    /// The readers no thread holds, each with the buffer it inflates into: the
    /// walk's reads and the resolver's draw from them for as long as the store
    /// is open, so a reader's snapshot of the pack indexes outlives a slice.
    readers: Mutex<Vec<Reader>>,
}

/// A repository's object store and index, opened for one search.
pub(crate) struct Store {
    objects: Objects,
    index: gix_index::File,
    /// Where `root` lies in the checkout, as `--show-prefix` spells it.
    prefix: String,
    root: PathBuf,
    rewrites: Rewrites,
}

/// What git answered before a store opens; each `None` is a call that failed.
struct Answers {
    /// `--show-prefix`, `--show-object-format`, and the git paths of the index
    /// and the objects, a line each.
    located: Option<String>,
    /// Whether any replace ref exists.
    replaced: Option<bool>,
    /// What the configuration rewrites, unread where it could not be read.
    rewrites: Rewrites,
}

/// A tracked file the index holds as unchanged, and its blob.
pub(crate) struct Fresh {
    id: ObjectId,
    size: u64,
}

/// One thread's handle on the store, with the buffer it inflates into.
pub(crate) struct Reader {
    objects: gix_odb::store::Handle<Arc<gix_odb::Store>>,
    buffer: Vec<u8>,
}

impl Objects {
    /// The object store behind the checkout `root` lies in, or `None` where an
    /// id may not name the bytes checkout wrote.
    pub(crate) fn open(root: &Path) -> Option<Objects> {
        let located = git(root, &["rev-parse", "--show-object-format", "--git-path", "objects"])?;
        let mut lines = located.lines();
        let (format, objects) = (lines.next()?, lines.next()?);
        Objects::at(format, &root.join(objects), replaced(root)?)
    }

    pub(crate) fn prepared(root: &Path, objects: &Path) -> Option<Self> {
        Self::at("sha1", objects, replaced(root)?)
    }

    fn at(format: &str, objects: &Path, replaced: bool) -> Option<Objects> {
        if format != "sha1" || replaced {
            return None;
        }
        let store = gix_odb::Store::at_opts(objects.to_owned(), gix_hash::Kind::Sha1, &mut std::iter::empty(), Default::default()).ok()?;
        Some(Objects { store: Arc::new(store), readers: Mutex::default() })
    }

    /// A handle for one thread; lookups never re-read the pack directory.
    pub(crate) fn reader(&self) -> Reader {
        let mut objects = self.store.to_handle_arc();
        objects.refresh_never();
        Reader { objects, buffer: Vec::new() }
    }

    /// `read` with a reader no other thread holds: one the store kept, or a
    /// new one, kept again once `read` returns. The pool's lock is held only
    /// to take and give back, never across `read`.
    pub(crate) fn with<T>(&self, read: impl FnOnce(&mut Reader) -> T) -> T {
        let held = self.readers.lock().unwrap_or_else(PoisonError::into_inner).pop();
        let mut reader = held.unwrap_or_else(|| self.reader());
        let answer = read(&mut reader);
        self.readers.lock().unwrap_or_else(PoisonError::into_inner).push(reader);
        answer
    }
}

/// The checkout's location and index, without reading its history.
pub(crate) struct Checkout {
    pub(crate) root: PathBuf,
    pub(crate) prefix: String,
    pub(crate) format: String,
    pub(crate) top: PathBuf,
    pub(crate) git_dir: PathBuf,
    pub(crate) common: PathBuf,
    pub(crate) index: PathBuf,
}

/// Locate a checkout, including an unborn branch, in one Git call.
pub(crate) fn checkout(root: &Path) -> Option<Checkout> {
    let located = git(root, &["rev-parse", "--show-prefix", "--show-object-format", "--git-common-dir", "--git-path", "index", "--absolute-git-dir", "--show-toplevel"])?;
    // Separate queries disambiguate a path containing the output's line delimiter.
    let separate;
    let lines = located.lines().collect::<Vec<_>>();
    let [prefix, format, common, index, git_dir, top] = if let Ok(lines) = <[&str; 6]>::try_from(lines) {
        lines
    } else {
        separate = [vec!["--show-prefix"], vec!["--show-object-format"], vec!["--git-common-dir"], vec!["--git-path", "index"], vec!["--absolute-git-dir"], vec!["--show-toplevel"]]
            .map(|args| git(root, &[&["rev-parse"][..], &args].concat()).and_then(|value| value.strip_suffix('\n').map(str::to_owned)))
            .into_iter().collect::<Option<Vec<_>>>()?;
        <[&str; 6]>::try_from(separate.iter().map(String::as_str).collect::<Vec<_>>()).ok()?
    };
    Some(Checkout { root: root.to_owned(), prefix: prefix.to_owned(), format: format.to_owned(), top: PathBuf::from(top), git_dir: PathBuf::from(git_dir), common: root.join(common), index: root.join(index) })
}

impl Store {
    /// The store behind the checkout `root` lies in, or `None` wherever a blob
    /// may not be the bytes checkout wrote at the same length.
    pub(crate) fn open(root: &Path) -> Option<Store> {
        Store::answered(root, Answers::asked(root))
    }

    fn answered(root: &Path, answers: Answers) -> Option<Store> {
        if !answers.rewrites.read() {
            return None;
        }
        let (located, replaced) = (answers.located?, answers.replaced?);
        let mut lines = located.lines();
        let (prefix, format) = (lines.next()?, lines.next()?);
        let mut paths = lines.map(|path| root.join(path));
        let (index, objects) = (paths.next()?, paths.next()?);
        if !few_packs(&objects) {
            return None;
        }
        let objects = Objects::at(format, &objects, replaced)?;
        let index = gix_index::File::at(&index, gix_hash::Kind::Sha1, true, Default::default()).ok()?;
        Some(Store { objects, index, prefix: prefix.to_owned(), root: root.to_owned(), rewrites: answers.rewrites })
    }

    /// A file the index records as `record`, as this store reads it: `None`
    /// when it is larger than the store inflates.
    pub(crate) fn fresh(&self, (id, size): (ObjectId, u64)) -> Option<Fresh> {
        (size <= STORE_LARGEST).then_some(Fresh { id, size })
    }

    /// For each of `files`, relative to the root, whether checkout may
    /// rewrite its blob at the same length ([`Rewrites::of_length`]): then the
    /// file, not the blob, is its bytes, and a signature of the blob says
    /// nothing of it. Git is asked once.
    pub(crate) fn rewritten(&self, files: &[String]) -> Vec<bool> {
        let files: Vec<&str> = files.iter().map(String::as_str).collect();
        self.rewrites.of_length(&self.root, &files)
    }

    /// The blob the index records for `file`, relative to the root this store
    /// was opened at, and the file's length, at any size, when the worktree's
    /// file is that entry as a regular file, unchanged since it was recorded.
    pub(crate) fn recorded(&self, file: &str) -> Option<(ObjectId, u64)> {
        let path = format!("{}{file}", self.prefix);
        let entry = self.index.entry_by_path_and_stage(path.as_bytes().into(), Stage::Unconflicted)?;
        if entry.mode != Mode::FILE && entry.mode != Mode::FILE_EXECUTABLE {
            return None;
        }
        if entry.flags.intersects(Flags::SKIP_WORKTREE | Flags::ASSUME_VALID | Flags::INTENT_TO_ADD) {
            return None;
        }
        let metadata = gix_index::fs::Metadata::from_path_no_follow(&self.root.join(file)).ok()?;
        if !metadata.is_file() {
            return None;
        }
        let stat = Stat::from_fs(&metadata).ok()?;
        if !entry.stat.matches(&stat, STRICT) || entry.stat.is_racy(self.index.timestamp(), STRICT) {
            return None;
        }
        Some((entry.id, metadata.len()))
    }

    /// How many times this store asked `git check-attr`.
    #[cfg(test)]
    pub(crate) fn asks(&self) -> usize {
        self.rewrites.asks()
    }

    /// A handle for one thread; lookups never re-read the pack directory.
    pub(crate) fn reader(&self) -> Reader {
        self.objects.reader()
    }
}

impl Answers {
    /// Every question at once, each its own git process.
    fn asked(root: &Path) -> Answers {
        std::thread::scope(|scope| {
            let rewrites = scope.spawn(|| Rewrites::asked(root));
            let replaced = scope.spawn(|| replaced(root));
            let located = git(root, &["rev-parse", "--show-prefix", "--show-object-format", "--git-path", "index", "--git-path", "objects"]);
            Answers { replaced: replaced.join().ok().flatten(), located, rewrites: rewrites.join().unwrap_or_else(|_| Rewrites::unread()) }
        })
    }
}

impl Reader {
    /// The size of the blob `id` names, or `None` where the store holds no blob by it.
    pub(crate) fn size(&mut self, id: &ObjectId) -> Option<u64> {
        let header = self.objects.try_header(id).ok()??;
        (header.kind() == Kind::Blob).then(|| header.size())
    }

    /// The bytes of the blob `id` names, or `None` to read the worktree: the
    /// store holds no blob by it, or holds a git-LFS pointer, which checkout
    /// smudged into other bytes.
    pub(crate) fn blob(&mut self, id: &ObjectId) -> Option<&[u8]> {
        self.held(id).filter(|bytes| !crate::lfs::pointer(bytes))
    }

    /// The bytes of the blob `id` names, a git-LFS pointer's included, or
    /// `None` where the store holds no blob by it. One decode answers a
    /// blob's size and its bytes: its header first walks the delta chain the
    /// decode then walks again.
    fn held(&mut self, id: &ObjectId) -> Option<&[u8]> {
        let data = self.objects.try_find(id, &mut self.buffer).ok()??;
        (data.kind == Kind::Blob).then_some(data.data)
    }

    /// The id and mode `name` has in the tree `id` names, or `None` where the
    /// store holds no tree by it or the tree holds no entry so named.
    pub(crate) fn tree_entry(&mut self, id: &ObjectId, name: &[u8]) -> Option<(ObjectId, gix_object::tree::EntryMode)> {
        let data = self.objects.try_find(id, &mut self.buffer).ok()??;
        if data.kind != Kind::Tree {
            return None;
        }
        gix_object::TreeRefIter::from_bytes(data.data, gix_hash::Kind::Sha1)
            .filter_map(Result::ok)
            .find(|entry| AsRef::<[u8]>::as_ref(entry.filename) == name)
            .map(|entry| (entry.oid.to_owned(), entry.mode))
    }

    /// Each entry of the tree `id` names, its name and mode, or `None` where
    /// the store holds no tree by it.
    pub(crate) fn tree_entries(&mut self, id: &ObjectId) -> Option<Vec<(Vec<u8>, gix_object::tree::EntryMode)>> {
        let data = self.objects.try_find(id, &mut self.buffer).ok()??;
        if data.kind != Kind::Tree {
            return None;
        }
        Some(
            gix_object::TreeRefIter::from_bytes(data.data, gix_hash::Kind::Sha1)
                .filter_map(Result::ok)
                .map(|entry| (AsRef::<[u8]>::as_ref(entry.filename).to_vec(), entry.mode))
                .collect(),
        )
    }

    /// The bytes `fresh` was checked out from, or `None` to read the worktree:
    /// a blob whose size is not the file's is not its bytes.
    pub(crate) fn checkout_bytes(&mut self, fresh: &Fresh) -> Option<&[u8]> {
        let size = fresh.size;
        self.blob(&fresh.id).filter(|bytes| bytes.len() as u64 == size)
    }
}

/// A git command's standard output, when it succeeded.
fn git(root: &Path, args: &[&str]) -> Option<String> {
    let output = Command::new("git").args(args).current_dir(root).output().ok()?;
    output.status.success().then(|| String::from_utf8(output.stdout).ok()).flatten()
}

/// Whether any replace ref exists; `None` when the refs could not be read.
fn replaced(root: &Path) -> Option<bool> {
    let base = std::env::var("GIT_REPLACE_REF_BASE").unwrap_or_else(|_| "refs/replace/".to_owned());
    git(root, &["for-each-ref", "--count=1", "--format=%(refname)", &base]).map(|first| !first.trim().is_empty())
}

/// Whether a lookup that misses walks few enough pack indexes.
fn few_packs(objects: &Path) -> bool {
    let pack = objects.join("pack");
    if pack.join("multi-pack-index").is_file() {
        return true;
    }
    let Ok(entries) = std::fs::read_dir(&pack) else { return true };
    entries.flatten().filter(|entry| entry.path().extension().is_some_and(|extension| extension == "pack")).count() <= PACK_LIMIT
}

#[path = "git_store_committed.rs"]
mod committed;
pub(crate) use committed::{committed, committed_by, not_held, Committed, Declined, Unread};
#[path = "git_store_left_out.rs"]
mod left_out;
pub(crate) use left_out::{checkout_texts, missing, Entry as LeftOutEntry, Lazy as LeftOutLazily};
#[path = "git_store_rewrites.rs"]
mod rewrites;
pub(crate) use rewrites::Rewrites;

#[cfg(test)]
#[path = "git_store_tests.rs"]
mod tests;
