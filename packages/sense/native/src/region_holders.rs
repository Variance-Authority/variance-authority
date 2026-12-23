//! Which of one module's regions hold a line, asked of a tree over their lines
//! so that a question reads what it answers with and not the whole module; and
//! which of those are innermost, for every reader of what ran on a line.

use std::collections::HashSet;
use std::hash::Hash;

use crate::region_layout::LaidRegion;

/// The regions with source but the module's own, by first line. The middle one
/// of a slice is its root, the slices to either side its branches, and `reach`
/// at a root is the furthest last line in its slice: a branch that ends above
/// the line is not entered.
pub(crate) struct RegionHolders {
    /// First line, last line and row.
    regions: Vec<(u32, u32, usize)>,
    reach: Vec<u32>,
}

impl RegionHolders {
    pub fn of(regions: &[LaidRegion]) -> Self {
        let lines = regions.iter().enumerate().filter_map(|(row, region)| region.lines().map(|(start, end)| (start, end, row)));
        let mut regions: Vec<(u32, u32, usize)> = lines.collect();
        regions.sort_unstable();
        let mut reach = vec![0; regions.len()];
        lay(&regions, &mut reach);
        Self { regions, reach }
    }

    /// The rows whose lines hold `line`, in row order.
    pub fn of_line(&self, line: u32) -> Vec<usize> {
        let mut rows = Vec::new();
        self.gather(0, self.regions.len(), line, &mut rows);
        rows.sort_unstable();
        rows
    }

    fn gather(&self, first: usize, end: usize, line: u32, rows: &mut Vec<usize>) {
        let root = first + (end - first) / 2;
        if first == end || self.reach[root] < line {
            return;
        }
        self.gather(first, root, line, rows);
        let (start, last, row) = self.regions[root];
        if start > line {
            return;
        }
        if last >= line {
            rows.push(row);
        }
        self.gather(root + 1, end, line, rows);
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
    inwards.sort_unstable_by_key(|&at| (std::cmp::Reverse(holding[at].start), holding[at].end));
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

/// Writes the reach of every root of `regions`, and answers the whole slice's.
fn lay(regions: &[(u32, u32, usize)], reach: &mut [u32]) -> u32 {
    if regions.is_empty() {
        return 0;
    }
    let root = regions.len() / 2;
    let (before, after) = reach.split_at_mut(root);
    let sides = lay(&regions[..root], before).max(lay(&regions[root + 1..], &mut after[1..]));
    after[0] = sides.max(regions[root].1);
    after[0]
}

#[cfg(test)]
#[path = "region_holders_tests.rs"]
mod tests;
