//! What one case ran of a module, by line, for `ask grep --test`, and the two
//! rules it shares with `innermost_at`: which regions hold a line, and which of
//! those are innermost.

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
    /// By first line from the last, then last line: which of `spans`.
    inwards: BTreeSet<(Reverse<u32>, u32, usize)>,
    /// By last line: which of `spans`.
    ending: BTreeSet<(u32, usize)>,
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
            self.inwards.insert((Reverse(start), end, self.spans.len()));
            self.ending.insert((end, self.spans.len()));
            self.passed.extend(span.widest());
            self.spans.push(span);
        }
    }

    fn close_before(&mut self, line: u32) {
        while let Some((end, at)) = self.ending.first().copied().filter(|(end, _)| *end < line) {
            self.ending.pop_first();
            self.inwards.remove(&(Reverse(self.spans[at].start), end, at));
            if let Some(widest) = self.spans[at].widest() {
                self.passed.remove(&widest);
            }
        }
    }

    /// What the innermost regions say. They are in the shortest spans from each
    /// first line, and in none that starts before the one that ends first: every
    /// span from there outwards holds it. Syntax nests, so that is one span, or
    /// the few that meet on a line.
    fn innermost(&self) -> Ran {
        let Some((first_end, _)) = self.ending.first() else { return Ran::default() };
        let mut spans = Vec::new();
        let mut from = (Reverse(u32::MAX), 0, 0);
        while let Some((start, end, at)) = self.inwards.range(from..).next() {
            spans.push(&self.spans[*at]);
            if end == first_end || start.0 == 0 {
                break;
            }
            from = (Reverse(start.0 - 1), 0, 0);
        }
        let inner = innermost(&spans.iter().map(|span| Holder { start: span.start, end: span.end, is_function: false, function: () }).collect::<Vec<_>>());
        let ran: Vec<&Span> = spans.into_iter().zip(inner).filter_map(|(span, inner)| (inner && span.entered.is_some()).then_some(span)).collect();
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
