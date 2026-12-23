//! The line map of an edit, as the Node side asks it.

use napi_derive::napi;

use crate::journey::case_layer_landing::runs_on;
use crate::line_map::{Hunk, LineMap};

/// A hunk as `hunksOf` in `placed.ts` reads one.
#[napi(object)]
pub struct EditHunk {
    pub old_start: i64,
    pub old_count: i64,
    pub new_start: i64,
    pub new_count: i64,
}

impl From<EditHunk> for Hunk {
    fn from(hunk: EditHunk) -> Self {
        Self { old_start: hunk.old_start, old_count: hunk.old_count, new_start: hunk.new_start, new_count: hunk.new_count }
    }
}

/// The map of an edit's hunks, as git lists them.
pub(crate) fn line_map_of(hunks: Vec<EditHunk>) -> LineMap {
    hunks.into_iter().map(Hunk::from).collect()
}

/// Where an edit left a range of lines, and whether it touched it.
#[napi(object)]
pub struct PlacedRange {
    pub start_line: i64,
    pub end_line: i64,
    pub moved: bool,
}

/// The lines a region stands at.
#[napi(object)]
pub struct RegionLines {
    pub start_line: i64,
    pub end_line: i64,
}

/// A [`LineMap`] held for the questions asked of one edit.
#[napi]
pub struct EditLines {
    map: LineMap,
}

#[napi]
impl EditLines {
    /// bound: in, the hunks of one file's edit
    #[napi(constructor)]
    pub fn new(hunks: Vec<EditHunk>) -> Self {
        Self { map: line_map_of(hunks) }
    }

    /// Where the edit leaves `start_line..=end_line`; `null` where it removed every line of it.
    #[napi]
    pub fn place(&self, start_line: i64, end_line: i64) -> Option<PlacedRange> {
        self.map.place(start_line, end_line).map(|(start_line, end_line, moved)| PlacedRange { start_line, end_line, moved })
    }

    /// Where a region of `kind` stands after the edit, read as `reading`, when it runs as it did; `null` where the edit reached it.
    #[napi]
    pub fn runs_on(&self, kind: String, start_line: i64, end_line: i64, reading: Option<String>) -> Option<RegionLines> {
        runs_on(&self.map, reading.as_deref(), &kind, start_line, end_line).map(|(start_line, end_line)| RegionLines { start_line, end_line })
    }

    /// The old line a new one was; `null` where the edit wrote it.
    #[napi]
    pub fn back(&self, line: i64) -> Option<i64> {
        self.map.back(line)
    }

    /// Whether one hunk wrote every one of the new lines `start_line..=end_line`.
    #[napi]
    pub fn wrote(&self, start_line: i64, end_line: i64) -> bool {
        self.map.wrote(start_line, end_line)
    }

    /// The new line each hunk that only removed, among the old lines `start_line..=end_line`, left its gap after.
    /// bound: the hunks one edit made in one file
    #[napi]
    pub fn gaps(&self, start_line: i64, end_line: i64) -> Vec<i64> {
        self.map.gaps(start_line, end_line)
    }

    /// Whether another edit's hunk to the same new text shares a line with one of this edit's.
    #[napi]
    pub fn meets(&self, hunk: EditHunk) -> bool {
        self.map.meets(&hunk.into())
    }
}
