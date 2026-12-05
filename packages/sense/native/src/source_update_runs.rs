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

// compass: variance-authority.reach.source-index

use std::sync::Mutex;

use rayon::prelude::*;

use super::Row;
use crate::batch::Slice;
use crate::compact::{Layer, ParseView};
use crate::index::placed_segment;
use crate::read::Read;
use crate::record::{built, Indexed, Settling};

/// Where a row's parse lies: its run, and its row in the run.
pub(super) type Place = (u32, u32);

/// Every run encoded so far, in the order the slices were settled.
#[derive(Default)]
pub(super) struct Runs {
    runs: Mutex<Vec<Vec<u8>>>,
}

impl Runs {
    /// Encode, as one run, the parse of every row of a slice that `fresh`
    /// names, as `index::placed_segment` keys them; where each row's parse
    /// lies, and none for a row left out. A slice with none writes no run.
    pub(super) fn add(&self, files: &[String], identities: &[String], reads: &[&Read], fresh: impl Fn(usize) -> bool) -> Vec<Option<Place>> {
        let (run, places) = placed_segment(files, identities, |row| reads[row], fresh);
        if places.iter().all(Option::is_none) {
            return vec![None; files.len()];
        }
        let mut runs = self.runs.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
        let at = runs.len() as u32;
        runs.push(run);
        places.into_iter().map(|place| place.map(|row| (at, row))).collect()
    }

    /// The runs, to be opened in place.
    pub(super) fn into_inner(self) -> Vec<Vec<u8>> {
        self.runs.into_inner().unwrap_or_else(std::sync::PoisonError::into_inner)
    }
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
        .map(|(((file, identity), (read, _, outcome)), targets)| built(file, identity, read, *outcome, targets, settling))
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
