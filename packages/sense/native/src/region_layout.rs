//! One module's recorded regions laid once by line, for every question of which
//! of them a changed line lands in: selection, the journeys reader and the
//! covering view ask it here, and the Node side through `region_layout_napi.rs`.
//!
//! The JSDoc of `blocksAround` in `blocks-around.ts` says why the rule is so.

use std::collections::HashSet;

use crate::record_layout::LAYOUT;

/// How a region's own lines meet the text around it.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Meets {
    /// A module or a continuation: its lines are its own.
    Alone,
    Resume,
    Function,
    /// A region a bracket opens, whose first line holds the text before it.
    Opened,
}

/// One region as the layout reads it. Its row is its place in the module.
#[derive(Clone, Copy)]
pub(crate) struct LaidRegion {
    start: u32,
    end: u32,
    source: bool,
    module: bool,
    meets: Meets,
}

impl LaidRegion {
    pub fn new(kind: &str, start: u32, end: u32, source: bool) -> Self {
        let meets = match kind {
            "module" | "continuation" => Meets::Alone,
            "resume" => Meets::Resume,
            "function" => Meets::Function,
            _ => Meets::Opened,
        };
        Self { start, end, source, module: kind == "module", meets }
    }

    /// The last line it holds: its first, when its end is written before it.
    fn last(&self) -> u32 {
        self.end.max(self.start)
    }

    fn span(&self) -> i64 {
        i64::from(self.end) - i64::from(self.start)
    }

    /// Whether its text on `line` sits beside text of a wider region around it.
    /// `unaccompanied`: every region of the same lines is a resume, so the text
    /// before the `await` is the wider region's. The awaited expression is
    /// evaluated before it settles, so that holds on every line of the resume.
    fn shares(&self, line: u32, unaccompanied: bool) -> bool {
        match self.meets {
            Meets::Alone => false,
            Meets::Resume => unaccompanied,
            Meets::Function => self.start == line || self.end == line,
            Meets::Opened => self.start == line,
        }
    }
}

/// The rows a range charges, in the order its lines charged them.
pub(crate) struct Charged {
    pub rows: Vec<usize>,
    /// False when a line of the range is in no region with source. The rows are
    /// then those charged up to that line, and the regions without source on it.
    /// Lines past the one that completes the module's regions are not asked.
    pub held: bool,
}

/// The regions that have a line, by first line, with the furthest last line of
/// each half: a question reads the regions it answers with, not the module's.
pub(crate) struct RegionLayout {
    regions: Vec<LaidRegion>,
    /// Rows by first line, then by row. A region without an origin is not here.
    order: Vec<usize>,
    /// The furthest last line below the midpoint at each place, itself included.
    reach: Vec<u32>,
}

impl RegionLayout {
    pub fn of(regions: Vec<LaidRegion>) -> Self {
        let mut order: Vec<usize> =
            (0..regions.len()).filter(|row| regions[*row].start != LAYOUT.coverage.no_line).collect();
        order.sort_by_key(|row| regions[*row].start);
        let mut reach = vec![0; order.len()];
        furthest(&regions, &order, &mut reach);
        Self { regions, order, reach }
    }

    /// The rows holding a line of `first..=last`, by first line.
    fn meeting(&self, first: u32, last: u32) -> Vec<usize> {
        let upto = self.order.partition_point(|row| self.regions[*row].start <= last);
        let mut rows = Vec::new();
        self.gather(0, self.order.len(), upto, first, &mut rows);
        rows
    }

    fn gather(&self, low: usize, high: usize, upto: usize, first: u32, rows: &mut Vec<usize>) {
        if low >= high.min(upto) {
            return;
        }
        let middle = low + (high - low) / 2;
        if self.reach[middle] < first {
            return;
        }
        self.gather(low, middle, upto, first, rows);
        if middle < upto {
            let row = self.order[middle];
            if self.regions[row].last() >= first {
                rows.push(row);
            }
            self.gather(middle + 1, high, upto, first, rows);
        }
    }

    /// What each line of `first..=last` charges, up to the first line no region
    /// with source holds. One sweep: a region is open from its first line to its
    /// last, and a line is charged against the open ones, in row order.
    pub fn charge_range(&self, first: u32, last: u32) -> Charged {
        let mut entering = self.meeting(first, last).into_iter().peekable();
        let mut open: Vec<usize> = Vec::new();
        let mut seen = HashSet::new();
        let mut rows = Vec::new();
        for line in first..=last {
            open.retain(|row| self.regions[*row].last() >= line);
            while let Some(row) = entering.next_if(|row| self.regions[*row].start <= line) {
                open.insert(open.partition_point(|held| *held < row), row);
            }
            if !self.charge_open(&open, line, |row| {
                if seen.insert(row) {
                    rows.push(row);
                }
            }) {
                return Charged { rows, held: false };
            }
            if rows.len() == self.regions.len() {
                break;
            }
        }
        Charged { rows, held: true }
    }

    /// What `line` charges, in row order: none when no region with source holds it.
    pub fn charge_line(&self, line: u32) -> Vec<usize> {
        if line < 1 {
            return Vec::new();
        }
        let Charged { mut rows, held } = self.charge_range(line, line);
        if !held {
            rows.clear();
        }
        rows.sort_unstable();
        rows
    }

    /// Whether a region other than the module's own holds both `first` and `last`.
    pub fn inside(&self, first: u32, last: u32) -> bool {
        self.meeting(last, first).into_iter().any(|row| !self.regions[row].module)
    }

    /// Charges `line` against `open`, the rows that hold it: false when none has source.
    fn charge_open(&self, open: &[usize], line: u32, mut charge: impl FnMut(usize)) -> bool {
        // Regions that hold one line mostly nest, so narrowest first is the
        // chain from the line outwards, except where two of them meet on it.
        let mut around = Vec::new();
        for &row in open {
            if self.regions[row].source {
                around.push(row);
            } else {
                charge(row);
            }
        }
        around.sort_by_key(|row| self.regions[*row].span());
        let mut outwards = true;
        // Regions of one span over one line are the same lines: all are charged.
        for group in around.chunk_by(|left, right| self.regions[*left].span() == self.regions[*right].span()) {
            let unaccompanied = group.iter().all(|row| self.regions[*row].meets == Meets::Resume);
            let shares = group.iter().any(|row| self.regions[*row].shares(line, unaccompanied));
            // Reached from inside, or its own text is on the line: the region a
            // line closes does not reach the sibling the line opens.
            if outwards || shares {
                group.iter().copied().for_each(&mut charge);
            }
            outwards = shares;
        }
        !around.is_empty()
    }
}

fn furthest(regions: &[LaidRegion], order: &[usize], reach: &mut [u32]) -> u32 {
    if order.is_empty() {
        return 0;
    }
    let middle = order.len() / 2;
    let below = furthest(regions, &order[..middle], &mut reach[..middle]);
    let above = furthest(regions, &order[middle + 1..], &mut reach[middle + 1..]);
    reach[middle] = regions[order[middle]].last().max(below).max(above);
    reach[middle]
}

#[cfg(test)]
#[path = "region_layout_tests.rs"]
mod tests;
