//! Recorded regions paired and placed through an edit, as the Node side asks it.

// compass: variance-authority.reach

use napi_derive::napi;

use crate::line_map_napi::{line_map_of, EditHunk, RegionLines};
use crate::paired_regions::{paired, Row};
use crate::placed_regions::placed_regions;

/// A region of a record or of a cut, on its own lines.
#[napi(object)]
pub struct RegionRow {
    pub kind: String,
    pub name: String,
    pub path: String,
    pub start_line: i64,
    pub end_line: i64,
    pub source: bool,
}

fn rows(regions: &[RegionRow]) -> Vec<Row<'_>> {
    regions
        .iter()
        .map(|region| Row { kind: &region.kind, name: &region.name, path: &region.path, start: region.start_line, end: region.end_line, source: region.source })
        .collect()
}

/// Rows an edit left without a certain region, and the regions that may be one of them, each by its place in its list.
#[napi(object)]
pub struct UnplacedRows {
    pub rows: Vec<u32>,
    pub candidates: Vec<u32>,
}

/// Rows paired with regions, each by its place in its list: a pair is two places in turn, the row's first.
#[napi(object)]
pub struct PairedRows {
    pub pairs: Vec<u32>,
    pub mismatched: Vec<u32>,
    pub unplaced: Vec<UnplacedRows>,
}

/// The source regions of `now` that `base` holds, through the edit from the text of one to the text of the other.
/// bound: in, the regions and the hunks of one file
#[napi(catch_unwind)]
pub fn pair_regions(base: Vec<RegionRow>, now: Vec<RegionRow>, hunks: Vec<EditHunk>) -> PairedRows {
    let found = paired(&rows(&base), &rows(&now), &line_map_of(hunks));
    let flat = |pairs: Vec<(usize, usize)>| pairs.into_iter().flat_map(|(row, block)| [row as u32, block as u32]).collect();
    let places = |list: Vec<usize>| list.into_iter().map(|at| at as u32).collect();
    PairedRows {
        pairs: flat(found.pairs),
        mismatched: flat(found.mismatched),
        unplaced: found.unplaced.into_iter().map(|(rows, candidates)| UnplacedRows { rows: places(rows), candidates: places(candidates) }).collect(),
    }
}

/// Where a recorded region stands now: no `lines` where the held text does not say which are its own.
#[napi(object)]
pub struct StandingRegion {
    /// Its place among the regions given.
    pub at: u32,
    pub lines: Option<RegionLines>,
    pub moved: bool,
}

/// Held lines where a recorded region stood that are not known to be any region's now.
#[napi(object)]
pub struct UnsureRegion {
    /// Its place among the regions given.
    pub at: u32,
    pub lines: Vec<i64>,
}

/// The recorded regions of one file in its text now, in their recorded order; one the edit removed is absent.
#[napi(object)]
pub struct StandingRegions {
    pub regions: Vec<StandingRegion>,
    pub unsure: Vec<UnsureRegion>,
    /// Why the run of a line of `unsure`, or of a region without lines, is not known.
    pub why: String,
}

/// Where each of `regions`, recorded of `file`, stands in `held`, the text the edit `hunks` ends at.
/// bound: in, the regions, the hunks and the text of one file; out, the lines of its regions
#[napi(catch_unwind)]
pub fn place_recorded_regions(file: String, regions: Vec<RegionRow>, held: String, hunks: Vec<EditHunk>) -> StandingRegions {
    let found = placed_regions(&file, &rows(&regions), &held, &line_map_of(hunks));
    StandingRegions {
        regions: (0..)
            .zip(found.regions)
            .filter_map(|(at, region)| {
                region.map(|region| StandingRegion { at, lines: region.lines.map(|(start_line, end_line)| RegionLines { start_line, end_line }), moved: region.moved })
            })
            .collect(),
        unsure: found.unsure.into_iter().map(|(at, lines)| UnsureRegion { at: at as u32, lines }).collect(),
        why: found.why,
    }
}
