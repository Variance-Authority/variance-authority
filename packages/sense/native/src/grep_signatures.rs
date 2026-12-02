//! The signatures `ask grep` rules files out by (`grep_fold.rs`), kept by the
//! blob each signs: what a signature is, and the store that keeps them.
//!
//! Folding keeps a line's ASCII letters, lowercased, and its digits, and drops
//! every other ASCII byte but the line break: `LoadUser`, `load_user` and
//! `LOAD-USER` all fold to `loaduser`. A character past ASCII is a break, as a
//! line break is, so the letters on either side of it never run together.
//!
//! A file's signature is a Bloom filter over the distinct three-letter runs of
//! its folded lines: four bits a run, two probes a run from one mixed hash, in
//! whole 32-bit words. A run never crosses a break, so a word a line holds puts
//! every run of it in. The signature only ever says no: a file it passes is
//! read, and so is one it does not cover.
//!
//! The store lies beside the parse store (`parse_store.rs`), in the same cache,
//! as an immutable log (`log.rs`) of its own: added to, compacted and pruned
//! through the parse store's `log::Store`, and pruned in the same pass. A blob is
//! signed once, when an update parses it, from the bytes the parse read: an
//! unchanged file is never signed again, and a changed one is another blob. A
//! reader looks up only the blobs it asks for — it reads each segment's names
//! and offsets, then the words of each blob it finds, never the whole store —
//! and a blob no segment holds is read by the search, as is every file when the
//! store cannot be read.
//!
//! A segment is `VASIGN01`; the count of blobs; their object names, twenty
//! bytes each, ascending; where each one's words end, counted from the first
//! word; then the words. Every number is a little-endian `u32`.

// compass: variance-authority.reach.source-index

use std::fs::File;
use std::path::Path;
use std::sync::OnceLock;
use std::time::{Duration, SystemTime};

use crate::git::{parse_oid, Oid};
use crate::index_chain::{manifest_references_of, Reference};
use crate::log::{file_name, Store, SEGMENTS};

/// Bits of signature a distinct run costs.
pub(crate) const BITS_PER_RUN: usize = 4;

/// What folding makes of a byte that breaks runs: a character past ASCII.
pub(crate) const BREAK: u8 = b' ';

/// What folding makes of each byte: a letter lowercased, a digit, a line break;
/// [`BREAK`] for a byte of a character past ASCII; zero, dropped, for the rest.
const KEPT: [u8; 256] = {
    let mut table = [0u8; 256];
    let mut byte = 0;
    while byte < 256 {
        table[byte] = match byte as u8 {
            letter @ b'A'..=b'Z' => letter + 32,
            kept @ (b'a'..=b'z' | b'0'..=b'9' | b'\n') => kept,
            0x80..=0xff => BREAK,
            _ => 0,
        };
        byte += 1;
    }
    table
};

/// `bytes` folded: letters lowercased, digits, a break for each run of
/// characters past ASCII, and every line break, so line `n` of the fold is line
/// `n` of the text.
pub(crate) fn fold(bytes: &[u8]) -> Vec<u8> {
    let mut folded = Vec::with_capacity(bytes.len() / 2);
    for &byte in bytes {
        match KEPT[byte as usize] {
            0 => {}
            BREAK if folded.last() == Some(&BREAK) => {}
            kept => folded.push(kept),
        }
    }
    folded
}

/// The bytes a run is made of: a digit or a letter, folded.
const PLACES: usize = 36;

/// Every run there can be.
const RUNS: usize = PLACES * PLACES * PLACES;

/// A folded digit's or letter's place among [`PLACES`].
fn place(kept: u8) -> usize {
    if kept >= b'a' {
        (kept - b'a') as usize + 10
    } else {
        (kept - b'0') as usize
    }
}

/// A run of three folded letters or digits, as one key below [`RUNS`].
pub(crate) fn run(three: &[u8]) -> u32 {
    ((place(three[0]) * PLACES + place(three[1])) * PLACES + place(three[2])) as u32
}

/// The two bits of `bits` a run sets and asks for (SplitMix64's finalizer, then double hashing).
pub(crate) fn probes(run: u32, bits: usize) -> [usize; 2] {
    let mut hash = (run as u64).wrapping_add(0x9e37_79b9_7f4a_7c15);
    hash = (hash ^ (hash >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    hash = (hash ^ (hash >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
    hash ^= hash >> 31;
    let (first, step) = (hash as u32 as usize, (hash >> 32) as usize | 1);
    [first % bits, first.wrapping_add(step) % bits]
}

/// The signature of a file's `bytes`: no words when its lines hold no run.
pub(crate) fn signature(bytes: &[u8]) -> Vec<u32> {
    // The runs the lines hold, each once, read in one pass over the bytes: the
    // key rolls the last three places in, and a break starts a run again.
    let mut held = [0u64; RUNS.div_ceil(64)];
    let (mut distinct, mut key, mut length) = (0, 0, 0);
    for &byte in bytes {
        match KEPT[byte as usize] {
            0 => {}
            b'\n' | BREAK => length = 0,
            kept => {
                key = (key * PLACES + place(kept)) % RUNS;
                length += 1;
                if length >= 3 {
                    let (word, bit) = (key / 64, 1u64 << (key % 64));
                    distinct += usize::from(held[word] & bit == 0);
                    held[word] |= bit;
                }
            }
        }
    }
    let mut words = vec![0u32; (distinct * BITS_PER_RUN).div_ceil(32)];
    let bits = words.len() * 32;
    for (at, &each) in held.iter().enumerate() {
        let mut rest = each;
        while rest != 0 {
            let key = at * 64 + rest.trailing_zeros() as usize;
            rest &= rest - 1;
            for bit in probes(key as u32, bits) {
                words[bit / 32] |= 1 << (bit % 32);
            }
        }
    }
    words
}

/// Whether `signature` may hold the run `three`, three folded letters or digits.
pub(crate) fn holds(signature: &[u32], three: &[u8]) -> bool {
    let bits = signature.len() * 32;
    bits != 0 && probes(run(three), bits).iter().all(|&bit| signature[bit / 32] & (1 << (bit % 32)) != 0)
}

/// The store's name, beside `parses.bin`.
pub(crate) const FILE: &str = "signatures.bin";

const MAGIC: &[u8; 8] = b"VASIGN01";

/// Bytes before a segment's names: the magic and the count.
const HEAD: usize = 12;

/// The signature store beside the parse store at `parses`.
pub(crate) fn beside(parses: &str) -> Option<String> {
    Path::new(parses).with_file_name(FILE).to_str().map(str::to_owned)
}

/// Sign beside the first of the parse stores at `parses` each blob an update
/// parsed: `rows` are each parsed file's identity and signature, and only a
/// git blob's identity (`git:` and its name) keys one.
pub(crate) fn add_parsed<'a>(parses: Option<&[String]>, rows: impl Iterator<Item = (&'a str, Option<&'a [u32]>)>) {
    let Some(path) = parses.and_then(|parses| beside(parses.first()?)) else { return };
    add(&path, rows.filter_map(|(identity, words)| Some((blob_of(identity)?, words?))).collect());
}

/// The git blob a parse's `identity` names, when it is one: `git:` and its name.
fn blob_of(identity: &str) -> Option<Oid> {
    parse_oid(identity.strip_prefix("git:")?.as_bytes())
}

/// The parses an update reads and signs again rather than take from a parse
/// store: a git blob's that none of the signature stores beside the stores
/// holds, as a cache written before signing, or a batch whose write was
/// dropped, leaves one. The stores are opened at the first parse asked about.
pub(crate) struct Unsigned {
    paths: Vec<String>,
    opened: OnceLock<Option<Signatures>>,
}

impl Unsigned {
    /// Beside each of the parse stores at `parses`.
    pub(crate) fn beside(parses: &[String]) -> Unsigned {
        Unsigned { paths: parses.iter().filter_map(|parses| beside(parses)).collect(), opened: OnceLock::new() }
    }

    /// Whether the parse kept under `identity` is a blob no store signs.
    pub(crate) fn of(&self, identity: &str) -> bool {
        let Some(blob) = blob_of(identity) else { return false };
        self.opened.get_or_init(|| Signatures::open(&self.paths)).as_ref().is_none_or(|signatures| !signatures.holds(&blob))
    }
}

/// Add `rows`, each a blob and its signature, to the store at `path` as one
/// segment; the store as one when it has grown past [`SEGMENTS`]. A store
/// another writer moved meanwhile is read again, once; a write that fails, or
/// loses twice, is dropped: a blob left unsigned is read, never ruled out.
pub(crate) fn add(path: &str, rows: Vec<(Oid, &[u32])>) {
    if !rows.is_empty() && matches!(append(path, &rows), Ok(false)) {
        let _ = append(path, &rows);
    }
}

fn append(path: &str, rows: &[(Oid, &[u32])]) -> std::io::Result<bool> {
    let mut fresh: Vec<(&Oid, &[u32])> = rows.iter().map(|(blob, words)| (blob, *words)).collect();
    let published = match std::fs::read(path) {
        Ok(bytes) => Some(bytes),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => None,
        Err(error) => return Err(error),
    };
    // A manifest that cannot be read names nothing, and is written over, as long as it is still the one read.
    let references = published.as_deref().and_then(manifest_references_of).map(|(references, _)| references).unwrap_or_default();
    let store = Store { path, published: published.as_deref(), references: &references };
    if references.len() < SEGMENTS {
        return store.appended(&segment(&mut fresh));
    }
    // A segment that cannot be read is left out, and only it: its blobs are read
    // by every search until their content changes, which signs another blob.
    let held: Vec<(Oid, Vec<u32>)> = references.iter().flat_map(|reference| held_in(path, reference)).collect();
    let mut all: Vec<(&Oid, &[u32])> = held.iter().map(|(blob, words)| (blob, words.as_slice())).collect();
    all.append(&mut fresh);
    store.rewritten(&segment(&mut all))
}

/// Drop from the store beside the parse store at `parses` every blob `kept`
/// refuses, but for one a segment written less than `grace` ago holds; how many
/// went. The parse store's prune calls it in the same pass, with the blobs of
/// the parses it keeps: the store is written again as one segment only when a
/// blob goes, under the log's lock, and only over the store it read.
pub(crate) fn prune(parses: &str, kept: impl Fn(&Oid) -> bool, grace: Duration) -> std::io::Result<usize> {
    let Some(path) = beside(parses) else { return Ok(0) };
    let published = match std::fs::read(&path) {
        Ok(bytes) => bytes,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(0),
        Err(error) => return Err(error),
    };
    let Some((references, _)) = manifest_references_of(&published) else { return Ok(0) };
    let store = Store { path: &path, published: Some(&published), references: &references };
    let now = SystemTime::now();
    let (mut held, mut dropped) = (Vec::new(), 0);
    for reference in &references {
        let young = store.young(reference, grace, now);
        for (blob, words) in held_in(&path, reference) {
            if young || kept(&blob) {
                held.push((blob, words));
            } else {
                dropped += 1;
            }
        }
    }
    if dropped == 0 {
        return Ok(0);
    }
    let mut rows: Vec<(&Oid, &[u32])> = held.iter().map(|(blob, words)| (blob, words.as_slice())).collect();
    // Another writer appended meanwhile; the next prune sees what it added.
    Ok(if store.rewritten(&segment(&mut rows))? { dropped } else { 0 })
}

/// The rows of the segment `reference` names in the store at `path`; none when
/// it is missing, of another length, or not a segment.
fn held_in(path: &str, reference: &Reference) -> Vec<(Oid, Vec<u32>)> {
    std::fs::read(file_name(&format!("{path}.segments"), &reference.digest))
        .ok()
        .filter(|bytes| bytes.len() as u64 == reference.length)
        .and_then(|bytes| rows_of(&bytes))
        .unwrap_or_default()
}

/// `rows` as one segment, each blob once.
fn segment(rows: &mut Vec<(&Oid, &[u32])>) -> Vec<u8> {
    rows.sort_by(|left, right| left.0.cmp(right.0));
    rows.dedup_by(|left, right| left.0 == right.0);
    let words: usize = rows.iter().map(|(_, words)| words.len()).sum();
    let mut bytes = Vec::with_capacity(HEAD + rows.len() * 24 + words * 4);
    bytes.extend_from_slice(MAGIC);
    bytes.extend((rows.len() as u32).to_le_bytes());
    for (blob, _) in rows.iter() {
        bytes.extend_from_slice(*blob);
    }
    let mut end = 0u32;
    for (_, words) in rows.iter() {
        end += words.len() as u32;
        bytes.extend(end.to_le_bytes());
    }
    for (_, words) in rows.iter() {
        for word in *words {
            bytes.extend(word.to_le_bytes());
        }
    }
    bytes
}

/// The count of blobs a segment that starts with `head` holds, and the bytes its names and ends take.
fn counted(head: &[u8]) -> Option<(usize, usize)> {
    let count = u32::from_le_bytes(head.get(MAGIC.len()..HEAD)?.try_into().ok()?) as usize;
    (head.starts_with(MAGIC)).then_some((count, count * 24))
}

/// Whether `ends` can end words: each no earlier than the one before.
fn ascending(ends: &[u32]) -> bool {
    ends.windows(2).all(|pair| pair[0] <= pair[1])
}

/// Every row of a whole segment, or `None` when it is not one.
fn rows_of(bytes: &[u8]) -> Option<Vec<(Oid, Vec<u32>)>> {
    let (count, table) = counted(bytes)?;
    let names = bytes.get(HEAD..HEAD + count * 20)?;
    let ends = decoded(bytes.get(HEAD + count * 20..HEAD + table)?);
    let words = bytes.get(HEAD + table..)?;
    if !ascending(&ends) || words.len() != *ends.last().unwrap_or(&0) as usize * 4 {
        return None;
    }
    let words = decoded(words);
    Some(
        (0..count)
            .map(|at| {
                let start = if at == 0 { 0 } else { ends[at - 1] as usize };
                (names[at * 20..at * 20 + 20].try_into().unwrap(), words[start..ends[at] as usize].to_vec())
            })
            .collect(),
    )
}

/// Little-endian `u32`s.
fn decoded(bytes: &[u8]) -> Vec<u32> {
    bytes.chunks_exact(4).map(|word| u32::from_le_bytes(word.try_into().unwrap())).collect()
}

/// `bytes.len()` bytes of `file` from `at`, whole.
#[cfg(unix)]
fn read_at(file: &File, bytes: &mut [u8], at: u64) -> std::io::Result<()> {
    std::os::unix::fs::FileExt::read_exact_at(file, bytes, at)
}

/// `bytes.len()` bytes of `file` from `at`, whole.
#[cfg(windows)]
fn read_at(file: &File, bytes: &mut [u8], at: u64) -> std::io::Result<()> {
    let mut done = 0;
    while done < bytes.len() {
        match std::os::windows::fs::FileExt::seek_read(file, &mut bytes[done..], at + done as u64)? {
            0 => return Err(std::io::ErrorKind::UnexpectedEof.into()),
            read => done += read,
        }
    }
    Ok(())
}

/// One segment opened for lookups: its names and ends in memory, its words on disk.
struct Segment {
    file: File,
    names: Vec<u8>,
    ends: Vec<u32>,
    words_at: u64,
}

impl Segment {
    fn open(path: &str) -> Option<Segment> {
        let file = File::open(path).ok()?;
        let mut head = [0u8; HEAD];
        read_at(&file, &mut head, 0).ok()?;
        let (count, table) = counted(&head)?;
        let words_at = (HEAD + table) as u64;
        // A count the file cannot hold is no segment, and costs no allocation.
        let length = file.metadata().ok()?.len();
        if length < words_at {
            return None;
        }
        let mut tables = vec![0u8; table];
        read_at(&file, &mut tables, HEAD as u64).ok()?;
        let ends = decoded(&tables[count * 20..]);
        (ascending(&ends) && length == words_at + u64::from(*ends.last().unwrap_or(&0)) * 4).then(|| {
            tables.truncate(count * 20);
            Segment { file, names: tables, ends, words_at }
        })
    }

    /// Where `blob` is among the segment's names.
    fn at(&self, blob: &Oid) -> Option<usize> {
        binary_search(self.ends.len(), |at| self.names[at * 20..at * 20 + 20].cmp(blob))
    }

    fn of(&self, blob: &Oid) -> Option<Vec<u32>> {
        let at = self.at(blob)?;
        let start = if at == 0 { 0 } else { self.ends[at - 1] };
        let mut bytes = vec![0u8; (self.ends[at] - start) as usize * 4];
        read_at(&self.file, &mut bytes, self.words_at + u64::from(start) * 4).ok()?;
        Some(decoded(&bytes))
    }
}

fn binary_search(count: usize, compare: impl Fn(usize) -> std::cmp::Ordering) -> Option<usize> {
    let (mut low, mut high) = (0, count);
    while low < high {
        let middle = (low + high) / 2;
        match compare(middle) {
            std::cmp::Ordering::Less => low = middle + 1,
            std::cmp::Ordering::Greater => high = middle,
            std::cmp::Ordering::Equal => return Some(middle),
        }
    }
    None
}

/// The stores a search looks blobs up in, opened.
pub(crate) struct Signatures {
    segments: Vec<Segment>,
}

impl Signatures {
    /// The stores at `paths`, newest segment first; one that cannot be read, or a segment that is not one, holds nothing.
    /// `None` when no segment opens: a search with nothing to look up looks nothing up.
    pub(crate) fn open(paths: &[String]) -> Option<Signatures> {
        let mut segments = Vec::new();
        for path in paths {
            let Some((references, _)) = std::fs::read(path).ok().and_then(|bytes| manifest_references_of(&bytes)) else { continue };
            let directory = format!("{path}.segments");
            segments.extend(references.iter().rev().filter_map(|reference| Segment::open(&file_name(&directory, &reference.digest))));
        }
        (!segments.is_empty()).then_some(Signatures { segments })
    }

    /// The signature of `blob`, or `None` when no store holds it.
    pub(crate) fn of(&self, blob: &Oid) -> Option<Vec<u32>> {
        self.segments.iter().find_map(|segment| segment.of(blob))
    }

    /// Whether a store holds `blob`, read from the names alone.
    fn holds(&self, blob: &Oid) -> bool {
        self.segments.iter().any(|segment| segment.at(blob).is_some())
    }
}

#[cfg(test)]
#[path = "grep_signatures_tests.rs"]
mod tests;
