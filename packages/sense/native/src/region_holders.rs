//! What the regions of one module say of a line a case may have run: which of
//! those holding it are innermost, for every reader of what ran, and the widest
//! of them the case did not enter.

use std::cmp::Reverse;
use std::collections::{BTreeSet, HashSet};
use std::hash::Hash;

use crate::region_layout::LaidRegion;

/// One module's lines cut into stretches that the same regions hold. Where
/// regions nest a line is held by all of them, so a stretch keeps what is asked
/// of it and not its holders.
pub(crate) struct RegionHolders {
    stretches: Vec<Stretch>,
    /// The innermost regions of each stretch, one stretch after another.
    innermost: Vec<usize>,
}

/// Lines from `from` to the next stretch.
struct Stretch {
    from: u32,
    /// Where its rows end in `innermost`. They begin where the last stretch's end.
    end: usize,
    /// The widest region holding it that was not entered, the first of equals.
    passed: Option<usize>,
}

/// One region as the holders read it.
pub(crate) struct RanRegion<'a> {
    pub laid: LaidRegion,
    pub function: Option<&'a str>,
    pub entered: bool,
}

impl RegionHolders {
    pub fn of(regions: &[RanRegion]) -> Self {
        let lines = |row: usize| regions[row].laid.lines().filter(|(start, end)| start <= end);
        let mut starting: Vec<(u32, u32, usize)> =
            (0..regions.len()).filter_map(|row| lines(row).map(|(start, end)| (start, end, row))).collect();
        starting.sort_unstable();
        let mut cuts: Vec<u32> = starting.iter().flat_map(|(start, end, _)| [Some(*start), end.checked_add(1)]).flatten().collect();
        cuts.sort_unstable();
        cuts.dedup();

        let mut open = Open::default();
        let mut starting = starting.into_iter().peekable();
        let (mut stretches, mut innermost) = (Vec::with_capacity(cuts.len()), Vec::new());
        for from in cuts {
            open.close_before(from);
            while let Some((start, end, row)) = starting.next_if(|(start, ..)| *start == from) {
                open.enter(start, end, row, regions[row].entered);
            }
            open.innermost(regions, &mut innermost);
            stretches.push(Stretch { from, end: innermost.len(), passed: open.passed.first().map(|(_, row)| *row) });
        }
        Self { stretches, innermost }
    }

    /// The innermost regions holding `line`, in row order, and the widest one
    /// holding it that was not entered.
    pub fn of_line(&self, line: u32) -> (&[usize], Option<usize>) {
        let Some(at) = self.stretches.partition_point(|stretch| stretch.from <= line).checked_sub(1) else {
            return (&[], None);
        };
        let begin = if at == 0 { 0 } else { self.stretches[at - 1].end };
        (&self.innermost[begin..self.stretches[at].end], self.stretches[at].passed)
    }
}

/// The regions that hold the line the sweep has come to.
#[derive(Default)]
struct Open {
    /// By first line from the last, then last line, then row.
    inwards: BTreeSet<(Reverse<u32>, u32, usize)>,
    /// Last line, first line and row.
    ending: BTreeSet<(u32, u32, usize)>,
    /// Those not entered, widest first.
    passed: BTreeSet<(Reverse<u32>, usize)>,
}

impl Open {
    fn enter(&mut self, start: u32, end: u32, row: usize, entered: bool) {
        self.inwards.insert((Reverse(start), end, row));
        self.ending.insert((end, start, row));
        if !entered {
            self.passed.insert((Reverse(end - start), row));
        }
    }

    fn close_before(&mut self, line: u32) {
        while let Some((end, start, row)) = self.ending.first().copied().filter(|(end, ..)| *end < line) {
            self.ending.pop_first();
            self.inwards.remove(&(Reverse(start), end, row));
            self.passed.remove(&(Reverse(end - start), row));
        }
    }

    /// Adds the innermost regions to `found`, in row order. They are among the
    /// shortest from each first line, and none starts before the one that ends
    /// first: every region from there outwards holds it.
    fn innermost(&self, regions: &[RanRegion], found: &mut Vec<usize>) {
        let Some((first_end, ..)) = self.ending.first() else { return };
        let mut rows = Vec::new();
        let mut from = (Reverse(u32::MAX), 0, 0);
        while let Some((start, end, _)) = self.inwards.range(from..).next() {
            rows.extend(self.inwards.range((*start, *end, 0)..=(*start, *end, usize::MAX)).map(|(.., row)| *row));
            if end == first_end || start.0 == 0 {
                break;
            }
            from = (Reverse(start.0 - 1), 0, 0);
        }
        rows.sort_unstable();
        let held = rows.iter().filter_map(|row| {
            let region = &regions[*row];
            let (start, end) = region.laid.lines()?;
            Some(Holder { start, end, is_function: region.laid.is_function(), function: region.function })
        });
        let inner = innermost(&held.collect::<Vec<_>>());
        found.extend(rows.into_iter().zip(inner).filter_map(|(row, inner)| inner.then_some(row)));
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
    let mut nearest = u32::MAX;
    for alike in inwards.chunk_by(|&a, &b| (holding[a].start, holding[a].end) == (holding[b].start, holding[b].end)) {
        let end = holding[alike[0]].end;
        let regions = || alike.iter().map(|&at| (at, &holding[at]));
        let guarded: HashSet<Function> = regions().filter(|(_, held)| !held.is_function).map(|(_, held)| held.function).collect();
        for (at, held) in regions() {
            innermost[at] = nearest > end && !(held.is_function && guarded.contains(&held.function));
        }
        nearest = nearest.min(end);
    }
    innermost
}

#[cfg(test)]
#[path = "region_holders_tests.rs"]
mod tests;
