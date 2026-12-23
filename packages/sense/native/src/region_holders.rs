//! What one case ran of a module, by line, for `ask grep --test`; the smallest
//! regions around each of a few lines, for `distill`; and the two rules both
//! share with `innermost_at`: which regions hold a line, and which of those are
//! innermost.

use std::cmp::Reverse;
use std::collections::{BTreeSet, HashSet};
use std::hash::Hash;

use crate::region_layout::{sweep, LaidRegion};

/// One module's lines cut into stretches that a case stands on alike.
pub(crate) struct RanLayout {
    stretches: Vec<(u32, Ran)>,
}

/// Where a case stands on a line, by row. All of it is empty where no region
/// with source holds the line but the module's own.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(crate) struct Ran {
    /// The first innermost region that was entered: the case ran the line.
    pub entered: Option<usize>,
    /// An innermost region that was not, on the lines of functions that are all
    /// that was: a record that names no owners cannot say whether it is theirs.
    pub unowned: Option<usize>,
    /// The widest region holding it that was not entered, the first of equals.
    pub passed: Option<usize>,
    /// Whether the rest of a line passed by ran: an entered region is charged for it.
    pub partly: bool,
}

/// One region as a case left it.
pub(crate) struct RanRegion<'a> {
    pub laid: LaidRegion,
    pub function: Option<&'a str>,
    pub entered: bool,
}

impl RanLayout {
    pub fn of(regions: &[RanRegion]) -> Self {
        let laid: Vec<LaidRegion> = regions.iter().map(|region| region.laid).collect();
        let (mut open, mut stretches) = (OpenSpans::default(), Vec::new());
        sweep(&laid, |row| regions[row].entered, |stop| {
            open.close_before(stop.from);
            open.enter(stop.opening, regions);
            let mut ran = open.innermost();
            ran.passed = open.passed.first().map(|(_, row)| *row);
            ran.partly = ran.entered.is_none() && ran.passed.is_some() && stop.charges_entered();
            stretches.push((stop.from, ran));
        });
        Self { stretches }
    }

    pub fn of_line(&self, line: u32) -> Ran {
        let after = self.stretches.partition_point(|(from, _)| *from <= line);
        after.checked_sub(1).map(|at| self.stretches[at].1).unwrap_or_default()
    }
}

/// Per line of `lines`, the rows of the smallest regions holding it, in row
/// order: every one of a span several share, so a function and its own one-line
/// guard are both. The lines are walked in order beside the regions, so each
/// costs the regions it is placed in and not the ones around those.
pub(crate) fn smallest_on(regions: &[LaidRegion], lines: &[u32]) -> Vec<Vec<usize>> {
    let mut starting: Vec<(u32, u32, usize)> =
        regions.iter().enumerate().filter_map(|(row, region)| region.lines().map(|(start, end)| (start, end, row))).collect();
    starting.sort_unstable();
    let spans: Vec<&[(u32, u32, usize)]> = starting.chunk_by(|left, right| (left.0, left.1) == (right.0, right.1)).collect();
    let mut asked: Vec<usize> = (0..lines.len()).collect();
    asked.sort_unstable_by_key(|at| lines[*at]);

    let mut on = vec![Vec::new(); lines.len()];
    let (mut open, mut opened) = (OpenLines::default(), 0);
    for at in asked {
        while let Some((start, end, _)) = spans.get(opened).map(|span| span[0]).filter(|(start, ..)| *start <= lines[at]) {
            if end >= lines[at] {
                open.enter(start, end, opened);
            }
            opened += 1;
        }
        while open.close_before(lines[at]).is_some() {}
        on[at] = open.innermost().into_iter().flat_map(|span| spans[span]).map(|(.., row)| *row).collect();
        on[at].sort_unstable();
    }
    on
}

/// The first and last lines, no two alike, that hold the line a walk has come to.
#[derive(Default)]
struct OpenLines {
    /// By first line from the last, then last line: which span.
    inwards: BTreeSet<(Reverse<u32>, u32, usize)>,
    /// By last line, with the first: which span.
    ending: BTreeSet<(u32, u32, usize)>,
}

impl OpenLines {
    fn enter(&mut self, start: u32, end: u32, span: usize) {
        self.inwards.insert((Reverse(start), end, span));
        self.ending.insert((end, start, span));
    }

    /// Closes one span that ends before `line`, and says which.
    fn close_before(&mut self, line: u32) -> Option<usize> {
        let (end, start, span) = self.ending.first().copied().filter(|(end, ..)| *end < line)?;
        self.ending.pop_first();
        self.inwards.remove(&(Reverse(start), end, span));
        Some(span)
    }

    /// The spans that hold no other. They are the shortest from each first line,
    /// and none starts before the one that ends first: every span from there
    /// outwards holds it. Syntax nests, so that is one span, or the few that
    /// meet on a line.
    fn innermost(&self) -> Vec<usize> {
        let Some((first_end, ..)) = self.ending.first() else { return Vec::new() };
        let (mut spans, mut nearest) = (Vec::new(), None);
        let mut from = (Reverse(u32::MAX), 0, 0);
        while let Some((start, end, span)) = self.inwards.range(from..).next() {
            if nearest.is_none_or(|nearest| nearest > end) {
                spans.push(*span);
                nearest = Some(end);
            }
            if end == first_end || start.0 == 0 {
                break;
            }
            from = (Reverse(start.0 - 1), 0, 0);
        }
        spans
    }
}

/// The regions of one first and last line, which open and close together, as a
/// case left them. Read once, so a line costs no more where many share a span.
struct Span {
    start: u32,
    end: u32,
    /// The first innermost of them that was entered, and whether one was that is no function.
    entered: Option<usize>,
    beyond_functions: bool,
    /// The first innermost of them that is no function and was not entered.
    unowned: Option<usize>,
    /// The first of them all that was not entered.
    passed: Option<usize>,
}

impl Span {
    fn of(start: u32, end: u32, rows: &[usize], regions: &[RanRegion]) -> Self {
        let holder = |row: &usize| Holder { start, end, is_function: regions[*row].laid.is_function(), function: regions[*row].function };
        let inner = innermost(&rows.iter().map(holder).collect::<Vec<_>>());
        let inner = || rows.iter().zip(&inner).filter(|(_, inner)| **inner).map(|(row, _)| *row);
        let function = |row: &usize| regions[*row].laid.is_function();
        Self {
            start,
            end,
            entered: inner().find(|row| regions[*row].entered),
            beyond_functions: inner().any(|row| regions[row].entered && !function(&row)),
            unowned: inner().find(|row| !regions[*row].entered && !function(row)),
            passed: rows.iter().copied().find(|row| !regions[*row].entered),
        }
    }

    fn widest(&self) -> Option<(Reverse<u32>, usize)> {
        self.passed.map(|row| (Reverse(self.end - self.start), row))
    }
}

/// The spans that hold the line the sweep has come to.
#[derive(Default)]
struct OpenSpans {
    spans: Vec<Span>,
    /// Which of `spans`, by their lines.
    lines: OpenLines,
    /// The row not entered of each that has one, widest first.
    passed: BTreeSet<(Reverse<u32>, usize)>,
}

impl OpenSpans {
    /// Opens the spans of `rows`, whose first line is the one the sweep has come to.
    fn enter(&mut self, rows: &[usize], regions: &[RanRegion]) {
        let lines = |row: &usize| regions[*row].laid.lines().filter(|(start, end)| start <= end);
        let mut rows: Vec<(u32, u32, usize)> = rows.iter().filter_map(|row| lines(row).map(|(start, end)| (end, start, *row))).collect();
        rows.sort_unstable();
        for alike in rows.chunk_by(|left, right| left.0 == right.0) {
            let (end, start, _) = alike[0];
            let span = Span::of(start, end, &alike.iter().map(|(.., row)| *row).collect::<Vec<_>>(), regions);
            self.lines.enter(start, end, self.spans.len());
            self.passed.extend(span.widest());
            self.spans.push(span);
        }
    }

    fn close_before(&mut self, line: u32) {
        while let Some(at) = self.lines.close_before(line) {
            if let Some(widest) = self.spans[at].widest() {
                self.passed.remove(&widest);
            }
        }
    }

    /// What the innermost regions say.
    fn innermost(&self) -> Ran {
        let ran: Vec<&Span> = self.lines.innermost().into_iter().map(|at| &self.spans[at]).filter(|span| span.entered.is_some()).collect();
        let unowned = match ran[..] {
            [only] if !only.beyond_functions => only.unowned,
            _ => None,
        };
        Ran { entered: ran.iter().filter_map(|span| span.entered).min(), unowned, ..Ran::default() }
    }
}

/// A region holding the line asked about.
pub(crate) struct Holder<Function> {
    pub start: u32,
    pub end: u32,
    pub is_function: bool,
    /// The function it is written in, and for a function itself.
    pub function: Function,
}

/// Whether each of `holding`, which all hold one line, holds no other of them:
/// what a case entered when it ran the line. Two regions of one span do not
/// nest, save a function and its own one-line guard; two that meet on the line
/// are both innermost, and so are a function and a guard a record naming no
/// owners leaves in no function.
pub(crate) fn innermost<Function: Copy + Eq + Hash>(holding: &[Holder<Function>]) -> Vec<bool> {
    // From the last to start: a region holds one before it that ends no later.
    let mut inwards: Vec<usize> = (0..holding.len()).collect();
    inwards.sort_unstable_by_key(|&at| (Reverse(holding[at].start), holding[at].end));
    let mut innermost = vec![true; holding.len()];
    let mut nearest = None;
    for alike in inwards.chunk_by(|&a, &b| (holding[a].start, holding[a].end) == (holding[b].start, holding[b].end)) {
        let end = holding[alike[0]].end;
        let regions = || alike.iter().map(|&at| (at, &holding[at]));
        let guarded: HashSet<Function> = regions().filter(|(_, held)| !held.is_function).map(|(_, held)| held.function).collect();
        for (at, held) in regions() {
            innermost[at] = nearest.is_none_or(|nearest| nearest > end) && !(held.is_function && guarded.contains(&held.function));
        }
        nearest = Some(nearest.map_or(end, |nearest: u32| nearest.min(end)));
    }
    innermost
}

#[cfg(test)]
#[path = "region_holders_tests.rs"]
mod tests;
