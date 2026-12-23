//! Lines as runs, as the Node side asks them.

use napi_derive::napi;

use crate::line_runs::LineRuns as Runs;

/// Lines from `start` to `end`, both included.
#[napi(object)]
pub struct LineSpan {
    pub start: u32,
    pub end: u32,
}

fn spans(runs: &[(u32, u32)]) -> Vec<LineSpan> {
    runs.iter().map(|(start, end)| LineSpan { start: *start, end: *end }).collect()
}

/// The lines a list of ranges holds, kept for the questions asked of them.
#[napi]
pub struct LineRuns {
    runs: Runs,
}

#[napi]
impl LineRuns {
    /// bound: in, the ranges one file's change or one module's regions hold
    #[napi(constructor)]
    pub fn new(ranges: Vec<LineSpan>) -> Self {
        let ranges: Vec<_> = ranges.iter().map(|range| (range.start, range.end)).collect();
        Self { runs: Runs::of(&ranges) }
    }

    /// The lines in order, ranges that overlap or touch made one.
    /// bound: the ranges it was made from
    #[napi]
    pub fn merged_runs(&self) -> Vec<LineSpan> {
        spans(self.runs.runs())
    }

    /// Whether `start..=end` shares a line with them.
    #[napi]
    pub fn meet(&self, start: u32, end: u32) -> bool {
        self.runs.meet(start, end)
    }

    /// The lines of `start..=end` that are none of them.
    /// bound: one more than the ranges it was made from
    #[napi]
    pub fn outside(&self, start: u32, end: u32) -> Vec<LineSpan> {
        spans(&self.runs.outside(start, end))
    }
}
