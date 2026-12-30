//! Publishing a chain: `append_index.rs`, `source_update.rs` and
//! `ready_index.rs` decide what the next manifest names, and this writes it.
//! It is the only writer of the log.
//!
//! Writers are serialized by an exclusive lock on `<path>.lock`, held from the
//! check that the chain is still the one the writer read until its manifest is
//! in place. Each decision is made against a chain read without the lock, so
//! the check is what makes it safe: a writer that finds the chain moved writes
//! nothing, and says so, rather than publishing a manifest that drops what the
//! other writer added.
//!
//! The order of the renames is the whole of the protocol: each segment lands
//! under its digest before the manifest that names it, and the manifest lands
//! last, so a reader never opens a manifest naming a segment that is not
//! there. Each file is synced before its rename, and the segments' directory
//! before the manifest's, so the order holds across a power loss as well as a
//! killed process: a reader checks a segment's length, not its digest. A
//! compaction names none of the segments it replaced, and they are removed
//! only after the manifest that stopped naming them is in place. A
//! cold build's two segments are made on this side, and publishing them from
//! here means the bytes never become a JavaScript buffer at all.

// compass: variance-authority.reach.source-index

use std::collections::HashSet;
use std::fs::{self, File};
use std::io;
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, SystemTime};

use serde::Serialize;
use sha2::{Digest, Sha256};

use crate::index_chain::Reference;

const MAGIC: &[u8] = b"VAIDXLSM";
static TEMPORARY: AtomicU64 = AtomicU64::new(0);

/// A segment a manifest names: `SegmentReference` in `immutable-log.ts`.
#[derive(Clone, Serialize)]
pub struct LogSegment {
    pub digest: String,
    pub length: i64,
}

#[derive(Serialize)]
struct Manifest<'a> {
    format: &'static str,
    version: u8,
    segments: &'a [LogSegment],
    /// How many of the last segments are the working layer: absent when none
    /// is, so a chain with no working layer is written as it always was.
    #[serde(skip_serializing_if = "is_zero")]
    working: usize,
    /// One more than the manifest this one replaced, so no two publishes leave
    /// the same bytes: a reader that compares bytes to learn whether the chain
    /// held still is never fooled by a writer republishing what it read, after
    /// another removed a segment it named.
    generation: u64,
    /// An earlier manifest's source identity, only for a proven equivalent rewrite.
    /// Ordinary writes omit it, so any other writer invalidates preserved identity.
    #[serde(skip_serializing_if = "Option::is_none")]
    content: Option<String>,
}

/// The `generation` a manifest carries, or none: a legacy or malformed file.
#[derive(serde::Deserialize)]
struct Generation {
    #[serde(default)]
    generation: u64,
}

fn generation_of(bytes: &[u8]) -> u64 {
    bytes
        .strip_prefix(MAGIC)
        .and_then(|rest| rest.get(4..))
        .and_then(|json| serde_json::from_slice::<Generation>(json).ok())
        .map_or(0, |manifest| manifest.generation)
}

fn is_zero(count: &usize) -> bool {
    *count == 0
}

fn scratch(path: &str) -> String {
    let at = TEMPORARY.fetch_add(1, Ordering::Relaxed);
    format!("{path}.{}.{at}.tmp", std::process::id())
}

pub(crate) fn file_name(directory: &str, digest: &str) -> String {
    format!("{directory}/{}.bin", digest.replacen(':', "-", 1))
}

/// What a writer expects to find at the chain's path when it publishes.
#[derive(Clone, Copy)]
pub(crate) enum Over<'a> {
    /// Whatever is there: a cold build, which replaces it.
    Anything,
    /// Nothing ever published.
    Nothing,
    /// These bytes, as `Chain::published` read them.
    Published(&'a [u8]),
    /// A derived publication names the exact manifest by its full-byte SHA-256.
    Digest(&'a str),
}

/// A writer's lock and the manifest it checked while holding it. Derived
/// publishers keep the same guard through their metadata replacement.
pub(crate) struct Locked {
    _lock: File,
    published: Option<Vec<u8>>,
}

impl Locked {
    pub(crate) fn at(path: &str, over: Over) -> io::Result<Option<Self>> {
        let lock = File::options().create(true).truncate(false).write(true).open(format!("{path}.lock"))?;
        lock.lock()?;
        let now = match fs::read(path) {
            Ok(bytes) => Some(bytes),
            Err(error) if error.kind() == io::ErrorKind::NotFound => None,
            Err(error) => return Err(error),
        };
        let still = match over {
            Over::Anything => true,
            Over::Nothing => now.is_none(),
            Over::Published(bytes) => now.as_deref() == Some(bytes),
            Over::Digest(digest) => now.as_deref().is_some_and(|bytes| crate::help_store::graph_digest(bytes) == digest),
        };
        Ok(still.then_some(Self { _lock: lock, published: now }))
    }
}

/// Write `segments`, then a manifest at `path` naming `kept` and them, in
/// that order; then remove every one of `replaced` the manifest no longer
/// names. A segment already under its digest that holds the same bytes is
/// kept: a reader may have it mapped, and Windows refuses a rename onto a
/// mapped file; one that holds others, or whose time cannot be set as of now,
/// is written again. A cold build's: whatever was at `path`
/// is replaced. What each of `segments` was named: the digest it was read for
/// once, which a caller naming a segment again takes from here.
pub fn publish(path: &str, kept: &[LogSegment], segments: &[&[u8]], replaced: &[LogSegment]) -> io::Result<Vec<LogSegment>> {
    Ok(write(path, Over::Anything, kept, segments, replaced, 0, None)?.unwrap_or_default())
}

/// [`publish`] under the writer lock, when `path` still holds what `over`
/// says, and `working` of the segments named the working layer. `false`, with
/// nothing written, when another writer moved the chain after it was read.
pub(crate) fn written(path: &str, over: Over, kept: &[LogSegment], segments: &[&[u8]], replaced: &[LogSegment], working: usize) -> io::Result<bool> {
    write(path, over, kept, segments, replaced, working, None).map(|added| added.is_some())
}

/// [`written`] of the same source facts as the index published as `other`, another checkout's this one
/// stood on and read nothing past: the publications made from that one's facts are this one's too.
pub(crate) fn written_as(path: &str, over: Over, other: &[u8], kept: &[LogSegment], segments: &[&[u8]], replaced: &[LogSegment], working: usize) -> io::Result<bool> {
    write(path, over, kept, segments, replaced, working, crate::index_chain::content_identity(other)).map(|added| added.is_some())
}

/// A proven metadata-only rewrite or compaction. The exact expected manifest
/// still guards the write; only derived publications retain their identity.
pub(crate) fn written_same_content(path: &str, expected: &[u8], kept: &[LogSegment], segments: &[&[u8]], replaced: &[LogSegment], working: usize) -> io::Result<bool> {
    write(path, Over::Published(expected), kept, segments, replaced, working, crate::index_chain::content_identity(expected)).map(|added| added.is_some())
}

/// The segments written, named; `None`, with nothing written, when `over` no longer holds.
fn write(path: &str, over: Over, kept: &[LogSegment], segments: &[&[u8]], replaced: &[LogSegment], working: usize, content: Option<String>) -> io::Result<Option<Vec<LogSegment>>> {
    let directory = format!("{path}.segments");
    crate::cache_folder::made(Path::new(&directory))?;
    let Some(held) = Locked::at(path, over)? else { return Ok(None) };
    let mut scratch_files = Scratch(Vec::new());
    // A segment is named by its digest: it is written under a scratch name on a
    // thread of its own while it is hashed here, and renamed once named. Not the
    // pool's: a worker waiting on it runs other jobs while this lock is held.
    // A held segment has the length of a file here, and only a segment of such
    // a length is hashed before it is written, so a held one is not written.
    // A publish that adds no segment lists nothing.
    let lengths: HashSet<u64> = if segments.is_empty() {
        HashSet::new()
    } else {
        fs::read_dir(&directory)?.filter_map(|entry| entry.ok()?.metadata().ok()).map(|metadata| metadata.len()).collect()
    };
    let digest = |bytes: &[u8]| crate::digest::of_sha256(Sha256::digest(bytes).as_slice());
    let temporaries: Vec<String> = segments.iter().map(|_| scratch_files.name(&format!("{directory}/segment"))).collect();
    let (added, wrote): (Vec<LogSegment>, Vec<Option<io::Result<()>>>) = segments
        .iter()
        .zip(&temporaries)
        .map(|(bytes, temporary)| {
            let length = bytes.len() as i64;
            if lengths.contains(&(bytes.len() as u64)) {
                return (LogSegment { digest: digest(bytes), length }, None);
            }
            let (digest, wrote) = std::thread::scope(|scope| {
                let wrote = scope.spawn(|| durable(temporary, bytes));
                (digest(bytes), wrote.join().unwrap_or_else(|panic| std::panic::resume_unwind(panic)))
            });
            (LogSegment { digest, length }, Some(wrote))
        })
        .unzip();
    let next: Vec<LogSegment> = kept.iter().chain(&added).cloned().collect();
    let manifest = serde_json::to_vec(&Manifest {
        format: "variance-authority-immutable-log",
        version: 1,
        segments: &next,
        working,
        generation: held.published.as_deref().map_or(0, generation_of) + 1,
        content,
    })
    .map_err(io::Error::other)?;
    for (((reference, bytes), temporary), wrote) in added.iter().zip(segments).zip(&temporaries).zip(wrote) {
        let name = file_name(&directory, &reference.digest);
        let reference_of = Reference { digest: reference.digest.clone(), length: bytes.len() as u64 };
        // Kept only when it holds these bytes: one of the same length may be damaged, and the update publishing it again heals it.
        // And only when it is written as of now, as a renamed one is: a store prunes a segment by that time.
        let held = crate::index_chain::segment::<crate::index_chain::Bytes>(&directory, &reference_of).is_some_and(|held| *held == **bytes);
        if held && File::options().write(true).open(&name).and_then(|file| file.set_modified(SystemTime::now())).is_ok() {
            continue;
        }
        match wrote {
            Some(wrote) => wrote?,
            None => durable(temporary, bytes)?,
        }
        fs::rename(temporary, &name)?;
    }
    if !added.is_empty() {
        synced_directory(&directory)?;
    }
    let temporary = scratch_files.name(path);
    let mut out = Vec::with_capacity(MAGIC.len() + 4 + manifest.len());
    out.extend_from_slice(MAGIC);
    out.extend_from_slice(&(manifest.len() as u32).to_le_bytes());
    out.extend_from_slice(&manifest);
    durable(&temporary, &out)?;
    fs::rename(&temporary, path)?;
    let named: HashSet<&str> = next.iter().map(|reference| reference.digest.as_str()).collect();
    for reference in replaced.iter().filter(|reference| !named.contains(reference.digest.as_str())) {
        // Published already: a segment left behind costs disk, never an answer.
        let _ = fs::remove_file(file_name(&directory, &reference.digest));
    }
    Ok(Some(added))
}

/// Past this many segments an append writes a store as one.
pub(crate) const SEGMENTS: usize = 16;

/// A store of keyed rows as a writer read it: the parse store
/// (`parse_store.rs`) and the signatures beside it (`grep_signatures.rs`) add,
/// compact and prune through it, so a row's age is read the same way in both.
/// `published` is the manifest read, `None` when there was none, and
/// `references` the segments it names.
pub(crate) struct Store<'a> {
    pub(crate) path: &'a str,
    pub(crate) published: Option<&'a [u8]>,
    pub(crate) references: &'a [Reference],
}

impl Store<'_> {
    /// Add `segment` after every segment the store names. `false`, with
    /// nothing written, when another writer published since it was read.
    pub(crate) fn appended(&self, segment: &[u8]) -> io::Result<bool> {
        written(self.path, self.over(), &self.named(), &[segment], &[], 0)
    }

    /// Write the store again as `whole` alone, dated as the oldest of the
    /// segments it replaces: a row's age runs from when it was added, and a
    /// rewrite that reset it would keep a busy store from ever passing a
    /// prune's grace. A row added since reads as older than it is, which costs
    /// at most a row dropped before what names it is published, and adding it
    /// again.
    pub(crate) fn rewritten(&self, whole: &[u8]) -> io::Result<bool> {
        let oldest = self.references.iter().filter_map(|reference| self.written_at(reference)).min();
        let added = write(self.path, self.over(), &[], &[whole], &self.named(), 0, None)?;
        if let (Some([segment]), Some(oldest)) = (added.as_deref(), oldest) {
            if let Ok(file) = File::options().write(true).open(file_name(&format!("{}.segments", self.path), &segment.digest)) {
                let _ = file.set_modified(oldest);
            }
        }
        Ok(added.is_some())
    }

    /// Whether the segment `reference` names was written less than `grace`
    /// before `now`; one whose time cannot be read is taken as written now.
    pub(crate) fn young(&self, reference: &Reference, grace: Duration, now: SystemTime) -> bool {
        now.duration_since(self.written_at(reference).unwrap_or(now)).unwrap_or_default() < grace
    }

    fn written_at(&self, reference: &Reference) -> Option<SystemTime> {
        fs::metadata(file_name(&format!("{}.segments", self.path), &reference.digest)).and_then(|meta| meta.modified()).ok()
    }

    fn over(&self) -> Over<'_> {
        self.published.map_or(Over::Nothing, Over::Published)
    }

    fn named(&self) -> Vec<LogSegment> {
        self.references.iter().map(|reference| LogSegment { digest: reference.digest.clone(), length: reference.length as i64 }).collect()
    }
}

/// `bytes` written to `path` and on the disk before it is renamed anywhere: a
/// reader checks a segment's length and nothing more, so a crash must never
/// leave a name pointing at bytes the disk did not keep.
fn durable(path: &str, bytes: &[u8]) -> io::Result<()> {
    let mut file = File::create(path)?;
    io::Write::write_all(&mut file, bytes)?;
    file.sync_all()
}

/// The renames into `directory` on the disk before the manifest that names
/// them is. A directory is not a file that opens on Windows, whose renames
/// need no such step.
fn synced_directory(directory: &str) -> io::Result<()> {
    #[cfg(unix)]
    File::open(directory)?.sync_all()?;
    #[cfg(not(unix))]
    let _ = directory;
    Ok(())
}

/// Every scratch name handed out, removed when the publish is over whichever
/// way it ends — an error returned, or a panic unwinding to the N-API
/// boundary — so a failed publish leaves only what it renamed into place. A
/// name that was renamed is no longer there and costs one failed `stat`.
struct Scratch(Vec<String>);

impl Scratch {
    fn name(&mut self, path: &str) -> String {
        let temporary = scratch(path);
        self.0.push(temporary.clone());
        temporary
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        for file in &self.0 {
            if Path::new(file).exists() {
                let _ = fs::remove_file(file);
            }
        }
    }
}

#[cfg(all(test, unix))]
#[path = "log_tests.rs"]
mod tests;
