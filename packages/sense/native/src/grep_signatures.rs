//! The signatures `ask grep` rules files out by (`grep_fold.rs`), kept by the
//! blob each signs.
//!
//! They lie beside the parse store (`parse_store.rs`), in the same cache, as
//! an immutable log (`log.rs`) of their own. A blob is signed once, when an
//! update parses it, from the bytes the parse read: an unchanged file is never
//! signed again, and a changed one is another blob. A reader looks up only the
//! blobs it asks for — it reads each segment's names and offsets, then the
//! words of each blob it finds, never the whole store — and a blob no segment
//! holds is read by the search, as is every file when the store cannot be read.
//!
//! A segment is `VASIGN01`; the count of blobs; their object names, twenty
//! bytes each, ascending; where each one's words end, counted from the first
//! word; then the words. Every number is a little-endian `u32`.

// compass: variance-authority.reach.source-index

use std::fs::File;
use std::path::Path;

use crate::git::{parse_oid, Oid};
use crate::index_chain::{manifest_references_of, read_tail};
use crate::log::{file_name, written, LogSegment, Over};

/// The store's name, beside `parses.bin`.
pub(crate) const FILE: &str = "signatures.bin";

const MAGIC: &[u8; 8] = b"VASIGN01";

/// Bytes before a segment's names: the magic and the count.
const HEAD: usize = 12;

/// Past this many segments an append writes the store as one.
const SEGMENTS: usize = 16;

/// The signature store beside the parse store at `parses`.
pub(crate) fn beside(parses: &str) -> Option<String> {
    Path::new(parses).with_file_name(FILE).to_str().map(str::to_owned)
}

/// Sign beside the first of the parse stores at `parses` each blob an update
/// parsed: `rows` are each parsed file's identity and signature, and only a
/// git blob's identity (`git:` and its name) keys one.
pub(crate) fn add_parsed<'a>(parses: Option<&[String]>, rows: impl Iterator<Item = (&'a str, Option<&'a [u32]>)>) {
    let Some(path) = parses.and_then(|parses| beside(parses.first()?)) else { return };
    add(&path, rows.filter_map(|(identity, words)| Some((parse_oid(identity.strip_prefix("git:")?.as_bytes())?, words?))).collect());
}

/// Add `rows`, each a blob and its signature, to the store at `path` as one
/// segment; the store as one when it has grown past [`SEGMENTS`]. A write that
/// fails, or that another writer moved the store under, is dropped: a blob
/// left unsigned is read, never ruled out.
pub(crate) fn add(path: &str, rows: Vec<(Oid, &[u32])>) {
    if !rows.is_empty() {
        let _ = append(path, &rows);
    }
}

fn append(path: &str, rows: &[(Oid, &[u32])]) -> std::io::Result<bool> {
    let mut fresh: Vec<(&Oid, &[u32])> = rows.iter().map(|(blob, words)| (blob, *words)).collect();
    let published = match std::fs::read(path) {
        Ok(bytes) => bytes,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return written(path, Over::Nothing, &[], &[&segment(&mut fresh)], &[], 0),
        Err(error) => return Err(error),
    };
    // A manifest that cannot be read is written over, as long as it is still the one read.
    let Some((references, _)) = manifest_references_of(&published) else {
        return written(path, Over::Published(&published), &[], &[&segment(&mut fresh)], &[], 0);
    };
    let named: Vec<LogSegment> =
        references.iter().map(|reference| LogSegment { digest: reference.digest.clone(), length: reference.length as i64 }).collect();
    if references.len() < SEGMENTS {
        return written(path, Over::Published(&published), &named, &[&segment(&mut fresh)], &[], 0);
    }
    // A segment gone missing loses its blobs to the rewrite: they are read, and signed again when next parsed.
    let held: Vec<(Oid, Vec<u32>)> = read_tail(path, &references, 0).unwrap_or_default().iter().filter_map(|bytes| rows_of(bytes)).flatten().collect();
    let mut all: Vec<(&Oid, &[u32])> = held.iter().map(|(blob, words)| (blob, words.as_slice())).collect();
    all.append(&mut fresh);
    written(path, Over::Published(&published), &[], &[&segment(&mut all)], &named, 0)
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

/// Every row of a whole segment, or `None` when it is not one.
fn rows_of(bytes: &[u8]) -> Option<Vec<(Oid, Vec<u32>)>> {
    let (count, table) = counted(bytes)?;
    let names = bytes.get(HEAD..HEAD + count * 20)?;
    let ends = decoded(bytes.get(HEAD + count * 20..HEAD + table)?);
    let words = bytes.get(HEAD + table..)?;
    if words.len() != *ends.last().unwrap_or(&0) as usize * 4 {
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
        let mut tables = vec![0u8; table];
        read_at(&file, &mut tables, HEAD as u64).ok()?;
        let ends = decoded(&tables[count * 20..]);
        let words_at = (HEAD + table) as u64;
        let length = file.metadata().ok()?.len();
        (length == words_at + u64::from(*ends.last().unwrap_or(&0)) * 4).then(|| {
            tables.truncate(count * 20);
            Segment { file, names: tables, ends, words_at }
        })
    }

    fn of(&self, blob: &Oid) -> Option<Vec<u32>> {
        let count = self.ends.len();
        let at = binary_search(count, |at| self.names[at * 20..at * 20 + 20].cmp(blob))?;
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
}

#[cfg(test)]
#[path = "grep_signatures_tests.rs"]
mod tests;
