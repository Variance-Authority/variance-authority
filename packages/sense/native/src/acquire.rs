//! Bounded acquisition of worktree files and committed Git blobs.

use std::fs;
use std::io::{ErrorKind, Read as _};
use std::path::Path;
use std::cell::RefCell;
use std::sync::{Arc, Mutex, PoisonError};

use gix_hash::ObjectId;

use oxc_allocator::Allocator;
use rayon::prelude::*;
use rayon::{ThreadPool, ThreadPoolBuildError, ThreadPoolBuilder};

use crate::digest;
use crate::git::Oid;
use crate::git_store::{Objects, Reader, STORE_CROSSOVER};
use crate::read::Read;
use crate::read_any::read_file;

/// What became of a file's bytes. `Declined` is a refusal the bytes decide —
/// over the size this scan opens, or not UTF-8 — so the record may name them
/// and is kept until they change. `Failed` is one they do not decide, and the
/// file is tried again; so is a refusal reached through a symbolic link, whose
/// object names the path the link holds and not the bytes behind it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Outcome {
    Parsed,
    Declined,
    Failed,
}

impl Outcome {
    pub(crate) fn parsed(self) -> bool {
        self == Outcome::Parsed
    }
}

pub(crate) type Answer = (Read, String, Outcome);
/// An answer, and whether the bytes it parsed are the blob its request named:
/// read out of Git's object store, or off the disk and hashed to that name.
pub(crate) type Named = (Answer, bool);

/// Worktree opens peak before the machine's core count on APFS.
const READERS: usize = 6;
/// Enough files to keep the readers busy while bounding held source bytes.
const CHUNK: usize = 2048;
/// The largest file a read opens when its caller names no limit.
// FIXME: `LARGEST_FILE` in `scan.ts` is the same number, and a change to it
// bumps `VERSION` in `reuse.ts` so that no index keeps what the old limit
// declined. A change made only here moves the limit without that bump.
pub(crate) const LARGEST_FILE: u32 = 1024 * 1024;

/// The object store a tree's scans read from, opened once.
///
/// Opening the store asks git two questions, about 15 ms on Kibana, and a blob
/// out of an open store saves about 5 us against opening its file on a warm
/// page cache: the open pays after about `STORE_CROSSOVER` files, the line
/// `ask grep` opens its store at (`docs/performance.md`). So the store opens
/// on the read, a wave or a slice of one, that brings the files the tree's
/// scans have read to it, and every read after comes from it. The tree holds
/// it, because a scan from the JavaScript side crosses once per wave. It opens
/// under the root of the read that reaches the crossover, which is the tree's.
/// A tracked file the disk does not hold opens it at any count
/// ([`TreeObjects::held`]), so where its record comes from never depends on
/// how many files the run read.
pub(crate) struct TreeObjects {
    held: Mutex<(usize, Option<Option<Arc<Objects>>>)>,
    /// Whether reaching the crossover opens the store.
    crossover: bool,
    /// The store opened for a file the disk does not hold, before the
    /// crossover, or under a tree that never crosses: it reads those files
    /// alone, never one the disk holds.
    absent: std::sync::OnceLock<Option<Arc<Objects>>>,
}

impl Default for TreeObjects {
    fn default() -> Self {
        TreeObjects { held: Mutex::new((0, None)), crossover: true, absent: std::sync::OnceLock::new() }
    }
}

impl TreeObjects {
    /// A store the crossover never opens: every file the disk holds comes off it.
    pub(crate) fn disk() -> Self {
        TreeObjects { crossover: false, ..TreeObjects::default() }
    }

    /// The store a read of `files` under `root` comes from, or `None` for the
    /// disk; a store that cannot open is not asked again.
    pub(crate) fn objects(&self, root: &Path, files: usize) -> Option<Arc<Objects>> {
        let mut held = self.held.lock().unwrap_or_else(PoisonError::into_inner);
        let (read, objects) = &mut *held;
        *read += files;
        if self.crossover && objects.is_none() && *read >= STORE_CROSSOVER {
            *objects = Some(Objects::open(root).map(Arc::new));
        }
        objects.clone()?
    }

    /// The store, opened whatever the tree has read: a sparse checkout leaves
    /// a tracked file out of the disk and in git's objects alone.
    pub(crate) fn held(&self, root: &Path) -> Option<Arc<Objects>> {
        if let Some(Some(objects)) = &self.held.lock().unwrap_or_else(PoisonError::into_inner).1 {
            return Some(Arc::clone(objects));
        }
        self.absent.get_or_init(|| Objects::open(root).map(Arc::new)).clone()
    }
}

/// Read `files` by `oids`, each file's id or `None` for an untracked one: out
/// of the tree's store once it is open, and off the disk wherever the store
/// answers nothing; with each answer, whether its bytes are the blob its id
/// names. A tracked file the disk does not hold is its blob either way.
#[allow(clippy::too_many_arguments, reason = "one read's whole request")]
pub(crate) fn read_git(
    store: &TreeObjects,
    root: String,
    files: Vec<String>,
    oids: Vec<Option<Oid>>,
    largest_file: Option<u32>,
    digests: Option<bool>,
    readers: Option<u32>,
    symbols: bool,
) -> (Vec<Answer>, Vec<bool>) {
    // Without a store the chunked disk pipeline overlaps the next open with the
    // current parse. Both paths give the same answers.
    let Some(objects) = store.objects(Path::new(&root), files.len()) else {
        let mut read = read_disk(root.clone(), files.clone(), &oids, largest_file, digests, readers, symbols);
        absent(store, &root, &files, |at| oids[at], &mut read, largest_file, digests, symbols);
        return read.into_iter().unzip();
    };
    let largest = u64::from(largest_file.unwrap_or(LARGEST_FILE));
    let wanted = digests.unwrap_or(false);
    let at = Path::new(&root);
    // A blob is decoded and parsed in memory, so the store path runs on every
    // core rather than at the disk reader's width: on Kibana (115,177 files)
    // the whole index took 6.4 s at six threads and 5.7 s at ten or more. The
    // few files the store does not hold open off the disk among them.
    let mut read = files
        .par_iter()
        .zip(&oids)
        .map_init(
            || objects.reader(),
            |reader, (file, oid)| {
                crate::stages::summed(crate::stages::Sum::Read, || match oid {
                    Some(oid) => read_blob(at, file, oid, reader, largest, wanted, symbols),
                    None => open_and_parse(at, file, None, largest, wanted, symbols),
                })
            },
        )
        .collect::<Vec<Named>>();
    absent(store, &root, &files, |row| oids[row], &mut read, largest_file, digests, symbols);
    read.into_iter().unzip()
}

#[allow(clippy::too_many_arguments, reason = "one read's whole request")]
fn read_blob(
    root: &Path,
    file: &str,
    oid: &Oid,
    reader: &mut Reader,
    largest: u64,
    digests: bool,
    symbols: bool,
) -> Named {
    let id = ObjectId::from_bytes_or_panic(oid);
    let Some(size) = reader.size(&id) else {
        return open_and_parse(root, file, Some(oid), largest, digests, symbols);
    };
    if size > largest {
        let unknown = Some(too_large(file, size, largest));
        return ((Read { unknown, ..Read::default() }, String::new(), Outcome::Declined), false);
    }
    // A pointer git-lfs smudged, or bytes that are not UTF-8, are answered by the
    // disk, which holds the content this scan reads or declines it by its bytes.
    let source = reader.blob(&id).and_then(|bytes| std::str::from_utf8(bytes).ok()).map(str::to_owned);
    match source {
        Some(source) => (parsed(file, source, digests, symbols), true),
        None => open_and_parse(root, file, Some(oid), largest, digests, symbols),
    }
}

/// Answer again, out of git's objects, every file of `read` the disk failed
/// because it does not hold it and `oid_of` names a blob for: a sparse
/// checkout leaves such a file out of the working tree, and its record is the
/// one a full checkout of the same commit writes. A blob the objects lack too,
/// as a `blob:none` clone leaves one, is not held, and the record says so.
#[allow(clippy::too_many_arguments, reason = "one read's whole request")]
pub(crate) fn absent(
    store: &TreeObjects,
    root: &str,
    files: &[String],
    oid_of: impl Fn(usize) -> Option<Oid>,
    read: &mut [Named],
    largest_file: Option<u32>,
    digests: Option<bool>,
    symbols: bool,
) {
    let at = Path::new(root);
    let missing: Vec<(usize, Oid)> = read
        .iter()
        .enumerate()
        .filter(|(_, ((_, _, outcome), _))| *outcome == Outcome::Failed)
        .filter_map(|(row, _)| Some((row, oid_of(row)?)))
        .filter(|(row, _)| fs::symlink_metadata(at.join(&files[*row])).is_err_and(|error| error.kind() == ErrorKind::NotFound))
        .collect();
    if missing.is_empty() {
        return;
    }
    let objects = store.held(at);
    let mut reader = objects.as_deref().map(Objects::reader);
    let largest = u64::from(largest_file.unwrap_or(LARGEST_FILE));
    for (row, oid) in missing {
        let file = &files[row];
        read[row] = match reader.as_mut() {
            Some(reader) => committed(file, &oid, reader, largest, digests.unwrap_or(false), symbols),
            None => not_held(file),
        };
    }
}

/// A file the disk does not hold, read from the blob `oid` names as a
/// checkout would have written it, or not held.
fn committed(file: &str, oid: &Oid, reader: &mut Reader, largest: u64, digests: bool, symbols: bool) -> Named {
    let id = ObjectId::from_bytes_or_panic(oid);
    let declined = |unknown: String| ((Read { unknown: Some(unknown), ..Read::default() }, String::new(), Outcome::Declined), false);
    match reader.size(&id) {
        None => return not_held(file),
        Some(size) if size > largest => return declined(too_large(file, size, largest)),
        Some(_) => {}
    }
    let Some(bytes) = reader.blob(&id) else {
        // `blob` refuses an LFS pointer, which checkout would have smudged.
        return ((Read { unknown: Some(crate::lfs::checked_out(file)), ..Read::default() }, String::new(), Outcome::Failed), false);
    };
    match String::from_utf8(bytes.to_vec()) {
        Ok(source) => (parsed(file, source, digests, symbols), true),
        // The words `read_to_string` gives the same bytes on the disk.
        Err(_) => declined(format!("{file} is not UTF-8, so this scan does not parse it: stream did not contain valid UTF-8")),
    }
}

/// The record of a tracked file neither the disk nor git's objects hold.
pub(crate) fn not_held(file: &str) -> Named {
    ((Read { unknown: Some(crate::git_store::not_held(file)), ..Read::default() }, String::new(), Outcome::Failed), false)
}

fn open_and_parse(
    root: &Path,
    file: &str,
    oid: Option<&Oid>,
    largest: u64,
    digests: bool,
    symbols: bool,
) -> Named {
    let (_, opened, digest, named) = open(root, file, largest, digests, oid);
    match opened {
        Opened::Settled(read, outcome) => ((read, digest, outcome), false),
        Opened::Source(source) => (parsed(file, source, digests, symbols), named),
    }
}

thread_local! {
    /// The arena a worker parses in, emptied after every file. A pool shared
    /// by the workers is a lock taken twice a file: on Kibana (115,177 files)
    /// it held more than half the lock waits sampled across the read.
    static ARENA: RefCell<Allocator> = RefCell::new(Allocator::default());
}

/// `parse` given this thread's arena, which is emptied once it returns.
fn in_arena<T>(parse: impl FnOnce(&Allocator) -> T) -> T {
    ARENA.with_borrow_mut(|arena| {
        let parsed = parse(arena);
        arena.reset();
        parsed
    })
}

fn parsed(file: &str, source: String, digests: bool, symbols: bool) -> Answer {
    let digest = if digests {
        digest::of_string(&source)
    } else {
        String::new()
    };
    (
        crate::stages::summed(crate::stages::Sum::Parse, || in_arena(|arena| read_file(file, &source, arena, symbols))),
        digest,
        Outcome::Parsed,
    )
}

pub(crate) fn read_all(
    root: String,
    files: Vec<String>,
    largest_file: Option<u32>,
    digests: Option<bool>,
    readers: Option<u32>,
    symbols: bool,
) -> Vec<Answer> {
    let read = read_disk(root, files, &[], largest_file, digests, readers, symbols);
    read.into_iter().map(|(answer, _)| answer).collect()
}

/// The threads that open `files` worktree files at once: `readers`, or
/// `READERS`, and never more than there are files. The disk reader and the
/// native search both open their files in it, because past a few threads at
/// once each `open` costs the kernel more (journal 0065).
pub(crate) fn opening_pool(readers: Option<u32>, files: usize) -> Result<ThreadPool, ThreadPoolBuildError> {
    ThreadPoolBuilder::new()
        .num_threads(readers.map_or(READERS, |count| count as usize).min(files.max(1)))
        .build()
}

/// Read `files` off the disk; `oids` is empty, or Git's name for each file.
fn read_disk(
    root: String,
    files: Vec<String>,
    oids: &[Option<Oid>],
    largest_file: Option<u32>,
    digests: Option<bool>,
    readers: Option<u32>,
    symbols: bool,
) -> Vec<Named> {
    let largest = u64::from(largest_file.unwrap_or(LARGEST_FILE));
    let wanted = digests.unwrap_or(false);
    let at = Path::new(&root);
    let opening = opening_pool(readers, files.len());
    let mut read = Vec::with_capacity(files.len());
    let mut chunks = (0..files.len()).step_by(CHUNK).map(|from| {
        let to = (from + CHUNK).min(files.len());
        (&files[from..to], oids.get(from..to).unwrap_or(&[]))
    });
    let Some((first, named)) = chunks.next() else {
        return read;
    };

    let mut held = open_all(at, first, named, largest, wanted, &opening);
    for (next, named) in chunks {
        let (parsed, fresh) = rayon::join(
            || parse_all(held, symbols),
            || open_all(at, next, named, largest, wanted, &opening),
        );
        read.extend(parsed);
        held = fresh;
    }
    read.extend(parse_all(held, symbols));
    read
}

enum Opened {
    Source(String),
    Settled(Read, Outcome),
}

fn open_all<'a>(
    root: &Path,
    files: &'a [String],
    oids: &[Option<Oid>],
    largest: u64,
    digests: bool,
    opening: &Result<ThreadPool, ThreadPoolBuildError>,
) -> Vec<(&'a str, Opened, String, bool)> {
    let work = || {
        files
            .par_iter()
            .enumerate()
            .map(|(index, file)| crate::stages::summed(crate::stages::Sum::Read, || open(root, file, largest, digests, oids.get(index).and_then(Option::as_ref))))
            .collect()
    };
    match opening {
        Ok(pool) => pool.install(work),
        Err(_) => work(),
    }
}

// FIXME: parsing runs on the global rayon pool, which sizes itself from every
// core it can see — including efficiency cores, and without knowing that six
// readers are already running beside it under the `join` above. On an M4 Pro
// (10 performance, 4 efficiency) that is 6 + 14 runnable workers on 10 fast
// cores: a 306,694-file scan takes 10.9 s wall and 58.0 s user at the default
// width against 8.8 s and 48.9 s with the parser pool bounded to four. What it
// wants is a private pool per stage, sized from the performance-core count, not
// a global width shared with the readers. `READERS = 6` was measured against
// this same global pool and should be re-read in the same pass.
fn parse_all(opened: Vec<(&str, Opened, String, bool)>, symbols: bool) -> Vec<Named> {
    opened
        .into_par_iter()
        .map(|(file, held, digest, named)| match held {
            Opened::Settled(read, outcome) => ((read, digest, outcome), false),
            Opened::Source(source) => {
                // Counted as read too: on the store path a parse runs inside its blob's read, so `READ` holds it there, and the walk subtracts it once.
                let read = crate::stages::summed(crate::stages::Sum::Read, || crate::stages::summed(crate::stages::Sum::Parse, || in_arena(|arena| read_file(file, &source, arena, symbols))));
                ((read, digest, Outcome::Parsed), named)
            }
        })
        .collect()
}

/// The file's text, its digest when `digests`, and whether it is the blob `oid` names.
fn open<'a>(
    root: &Path,
    file: &'a str,
    largest: u64,
    digests: bool,
    oid: Option<&Oid>,
) -> (&'a str, Opened, String, bool) {
    let settled = |unknown, outcome| {
        (
            file,
            Opened::Settled(
                Read {
                    unknown: Some(unknown),
                    ..Read::default()
                },
                outcome,
            ),
            String::new(),
            false,
        )
    };
    let failed = |error: std::io::Error| settled(format!("{file} could not be read: {error}"), Outcome::Failed);
    let mut held = match fs::File::open(root.join(file)) {
        Ok(held) => held,
        Err(error) => return failed(error),
    };
    let size = match held.metadata() {
        Ok(held) => held.len(),
        Err(error) => return failed(error),
    };
    // Asked only of a refusal, so a file that parses costs no second call: a
    // link's object is the path it holds, and would keep a refusal of the bytes
    // behind it after they change.
    let declined = || match fs::symlink_metadata(root.join(file)) {
        Ok(entry) if !entry.file_type().is_symlink() => Outcome::Declined,
        _ => Outcome::Failed,
    };
    if size > largest {
        return settled(too_large(file, size, largest), declined());
    }
    let mut source = String::with_capacity(size as usize);
    if let Err(error) = held.read_to_string(&mut source) {
        // Bytes that are not UTF-8 are refused by the same bytes every time.
        return match error.kind() {
            ErrorKind::InvalidData => {
                settled(format!("{file} is not UTF-8, so this scan does not parse it: {error}"), declined())
            }
            _ => failed(error),
        };
    }
    // Failed rather than declined: `git lfs pull` changes these bytes and not
    // the object name a decline is kept by, which is the pointer's either way.
    if crate::lfs::pointer(source.as_bytes()) {
        return settled(crate::lfs::checked_out(file), Outcome::Failed);
    }
    let digest = if digests {
        digest::of_string(&source)
    } else {
        String::new()
    };
    let named = oid.is_some_and(|oid| crate::parse_origin::names(oid, source.as_bytes()));
    (file, Opened::Source(source), digest, named)
}

fn too_large(file: &str, size: u64, largest: u64) -> String {
    format!(
        "{file} is {size} bytes, over the {largest} this scan opens: parsing it \
         costs about fifty times that in memory, and it is almost certainly built \
         output. Raise `largestFile` to read it anyway."
    )
}

/// Whether `unknown` is the reason `too_large` gives `file`. `declinedForSize`
/// in `record.ts` matches the same words.
// TODO: a record carries a decline for size only in its reason's words; a field
// for it would let a keep ask without matching them.
pub(crate) fn declined_for_size(file: &str, unknown: &str) -> bool {
    unknown.strip_prefix(file).is_some_and(|rest| rest.starts_with(" is "))
        && unknown.contains(" this scan opens: parsing it costs about fifty times that in memory")
        && unknown.ends_with("Raise `largestFile` to read it anyway.")
}

/// Whether `file` is still over `largest` as it is checked out, through any
/// link. A decline is decided on these bytes and kept by Git's object name,
/// which under a clean filter — `core.autocrlf`, LFS — names other bytes.
pub(crate) fn still_too_large(root: &Path, file: &str, largest: u64) -> bool {
    fs::metadata(root.join(file)).is_ok_and(|held| held.len() > largest)
}

#[cfg(test)]
#[path = "acquire_tests.rs"]
mod tests;
