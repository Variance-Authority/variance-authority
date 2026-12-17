//! The parses an update reads, encoded a slice at a time.
//!
//! A walk's read is the largest thing it holds: requests, exports, symbols,
//! spans and their text, for every file. The index and the store need the
//! parse only as rows of a generation, and a row of a parse-only segment
//! (`index::parses_only`) writes the same columns again through `ParseView` as
//! the read it came from (`a_read_run_writes_the_bytes_its_read_does`). So each
//! slice's fresh parses are encoded as one run once the slice is resolved, the
//! reads are dropped, and the generation the update publishes is written from
//! the runs: a slice of reads is held at a time, never the closure's.
//!
//! The runs are written once and read only after the walk, so they are not held
//! either: each is appended to a file beside the index as it is encoded, and the
//! file is mapped when the walk ends. The file is `tempfile::tempfile_in`'s, made
//! on the first run and reached only through its handle, so no reader opens it,
//! a walk that writes no run makes none, and one that finishes or stops leaves
//! nothing in the directory.

// compass: variance-authority.reach.source-index

use std::fs::File;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use rayon::prelude::*;

use super::Row;
use crate::batch::Slice;
use crate::compact::{Layer, ParseView};
use crate::index::placed_segment;
use crate::read::Read;
use crate::read_any::{language_of, Language};
use crate::specifier::{package_of, request_of};
use crate::witness::{dirname, workspace_key};
use crate::record::{built, Indexed, Settling};

/// Where a row's parse lies: its run, and its row in the run.
pub(super) type Place = (u32, u32);

/// Every run encoded so far, in the order the slices were settled, written to
/// a file with no name.
pub(super) struct Runs {
    // The index the file is made beside.
    index: PathBuf,
    written: Mutex<Written>,
}

struct Written {
    // None until the first run.
    file: Option<File>,
    // Where each run starts in the file, and its length.
    spans: Vec<(usize, usize)>,
    // The first make or write that failed: the update fails with it when the walk ends.
    failed: Option<std::io::Error>,
}

/// The runs, mapped from their file.
pub(super) struct Mapped {
    // None when no run was written: an empty file has nothing to map.
    map: Option<memmap2::Mmap>,
    spans: Vec<(usize, usize)>,
}

impl Mapped {
    /// Each run's bytes, in the order they were added.
    pub(super) fn runs(&self) -> Vec<&[u8]> {
        let all: &[u8] = self.map.as_deref().unwrap_or_default();
        self.spans.iter().map(|&(at, length)| &all[at..at + length]).collect()
    }
}

impl Runs {
    /// Runs to be written to a file with no name beside `index`, made on the first run.
    pub(super) fn beside(index: &Path) -> Self {
        Runs { index: index.to_owned(), written: Mutex::new(Written { file: None, spans: Vec::new(), failed: None }) }
    }

    /// Encode, as one run, the parse of every row of a slice that `fresh`
    /// names, as `index::placed_segment` keys them; where each row's parse
    /// lies, and none for a row left out. A slice with none writes no run.
    pub(super) fn add(&self, files: &[String], identities: &[String], reads: &[&Read], fresh: impl Fn(usize) -> bool) -> Vec<Option<Place>> {
        let (run, places) = placed_segment(files, identities, |row| reads[row], fresh);
        if places.iter().all(Option::is_none) {
            return vec![None; files.len()];
        }
        let mut written = self.written.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
        let at = written.spans.len() as u32;
        let start = written.spans.last().map_or(0, |&(start, length)| start + length);
        if written.failed.is_none() {
            let made = match written.file.take() {
                Some(file) => Ok(file),
                None => made_beside(&self.index),
            };
            match made.and_then(|mut file| file.write_all(&run).map(|()| file)) {
                Ok(file) => written.file = Some(file),
                Err(error) => written.failed = Some(error),
            }
        }
        written.spans.push((start, run.len()));
        places.into_iter().map(|place| place.map(|row| (at, row))).collect()
    }

    /// The runs, mapped to be opened in place, or the write that failed.
    pub(super) fn into_inner(self) -> std::io::Result<Mapped> {
        let Written { file, spans, failed } = self.written.into_inner().unwrap_or_else(std::sync::PoisonError::into_inner);
        if let Some(error) = failed {
            return Err(error);
        }
        // SAFETY: the file is `tempfile_in`'s, with no name or, on Windows, one
        // marked for deletion that no other open is granted, so nothing but this
        // handle writes it, and it is not written after this.
        let map = match file {
            Some(file) => Some(unsafe { memmap2::Mmap::map(&file) }?),
            None => None,
        };
        Ok(Mapped { map, spans })
    }
}

/// A file with no name in the directory the update publishes `index` into,
/// made as its publish makes that directory.
fn made_beside(index: &Path) -> std::io::Result<File> {
    let directory = index.parent().unwrap_or(Path::new("."));
    std::fs::create_dir_all(directory)?;
    tempfile::tempfile_in(directory)
}

/// A resolved slice's rows: its records built, and its fresh parses encoded
/// as one run, as soon as it is resolved; the reads go with the slice.
pub(super) fn settled(slice: Slice, settling: &Settling, runs: &Runs) -> Vec<Row> {
    let Slice { files, identities, mut read, kept, targets } = slice;
    let indexed: Vec<Indexed> = files
        .par_iter()
        .zip(identities.par_iter())
        .zip(read.par_iter())
        .zip(targets.par_iter())
        .map(|(((file, identity), (read, _, outcome)), targets)| {
            let mut indexed = built(file, identity, read, *outcome, targets, settling);
            if outcome.parsed() && matches!(language_of(file), Some(Language::Module | Language::Style))
                && read.requests.iter().any(|request| request_of(&request.value)
                    .and_then(|value| package_of(value.trim_start_matches('~'), settling.builtins)).is_some())
            {
                let mut directory = dirname(file);
                while directory != "." {
                    indexed.witnesses.push(workspace_key(directory));
                    directory = dirname(directory);
                }
                indexed.witnesses.push(workspace_key(""));
            }
            indexed
        })
        .collect();
    let parsed: Vec<bool> = read.iter().map(|(_, _, outcome)| outcome.parsed()).collect();
    let reads: Vec<&Read> = read.iter().map(|(read, _, _)| read).collect();
    let places = runs.add(files, &identities, &reads, |row| parsed[row] && !kept[row] && !identities[row].is_empty());
    drop(reads);
    // `ask grep`'s signatures are written apart from the parse, so they outlive the read.
    let signatures: Vec<Option<Vec<u32>>> = read.iter_mut().map(|(read, _, _)| read.signature.take()).collect();
    indexed
        .into_iter()
        .zip(identities)
        .zip(places)
        .zip(signatures)
        .zip(parsed)
        .zip(kept)
        .map(|(((((indexed, identity), parse), signature), parsed), &kept)| Row { indexed, identity, parse, signature, parsed, kept })
        .collect()
}

/// The parse at `place` among the `opened` runs.
pub(super) fn view<'s, 'a>(opened: &'s [Layer<'a>], (run, row): Place) -> ParseView<'s, 'a> {
    ParseView::of(&opened[run as usize], row as usize)
}

#[cfg(test)]
#[path = "source_update_runs_tests.rs"]
mod tests;
