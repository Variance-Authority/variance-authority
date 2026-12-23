//! One module's recorded regions laid once by line, for every question of which
//! of them a changed line lands in: selection, the journeys reader and the
//! covering view ask it here, and the Node side through `region_layout_napi.rs`.
//!
//! The JSDoc of `blocksAround` in `blocks-around.ts` says why the rule is so.

use std::collections::{BTreeSet, HashMap, HashSet};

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

/// The first and last line a region holds, for a reader of what ran on a line:
/// none for the module's own, one without source, or one without an origin.
pub(crate) fn held_lines(module: bool, source: bool, start: u32, end: u32) -> Option<(u32, u32)> {
    (source && !module && start != LAYOUT.coverage.no_line).then_some((start, end))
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

    /// The lines it holds, by [`held_lines`].
    pub fn lines(&self) -> Option<(u32, u32)> {
        held_lines(self.module, self.source, self.start, self.end)
    }

    pub fn is_function(&self) -> bool {
        self.meets == Meets::Function
    }

    /// The last line it holds: its first, when its end is written before it.
    fn last(&self) -> u32 {
        self.end.max(self.start)
    }

    fn span(&self) -> i64 {
        i64::from(self.end) - i64::from(self.start)
    }

    /// Whether its text on `line` sits beside text of a wider region around it.
    /// `Open::resumes` answers that of a resume.
    fn shares(&self, line: u32) -> bool {
        match self.meets {
            Meets::Alone | Meets::Resume => false,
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

/// One module's lines cut into stretches that charge the same regions. The
/// answer changes only where a region starts or ends, so a question reads what
/// it answers with. Laying them writes a row for each region a stretch charges:
/// few where regions nest, and one per pair where awaits nest in one another.
pub(crate) struct RegionLayout {
    regions: usize,
    stretches: Vec<Stretch>,
    /// What each stretch charges, one stretch after another.
    charged: Vec<usize>,
    /// Every region but the module's own, by first line: that line, and the
    /// furthest last line of the regions up to it.
    inner: Vec<(u32, u32)>,
}

/// Lines from `from` to the next stretch.
struct Stretch {
    from: u32,
    /// Where its rows end in `charged`. They begin where the last stretch's end.
    end: usize,
    /// Whether a region with source holds these lines.
    held: bool,
}

impl RegionLayout {
    pub fn of(regions: &[LaidRegion]) -> Self {
        let mut starting: Vec<usize> =
            (0..regions.len()).filter(|row| regions[*row].start != LAYOUT.coverage.no_line).collect();
        let mut ending = starting.clone();
        starting.sort_by_key(|row| regions[*row].start);
        ending.sort_by_key(|row| regions[*row].last());

        let mut reach = 0;
        let inner = starting.iter().map(|row| &regions[*row]).filter(|region| !region.module).map(|region| {
            reach = reach.max(region.last());
            (region.start, reach)
        });
        let inner = inner.collect();

        // A first and a last line stand alone: text of the region around may be on them.
        let mut cuts: Vec<u32> = starting
            .iter()
            .flat_map(|row| [regions[*row].start, regions[*row].last()])
            .flat_map(|line| [Some(line), line.checked_add(1)])
            .flatten()
            .collect();
        cuts.sort_unstable();
        cuts.dedup();

        let mut open = Open::default();
        let mut charged = Vec::new();
        let (mut started, mut ended) = (0, 0);
        let mut stretches = Vec::with_capacity(cuts.len());
        for from in cuts {
            while ended < ending.len() && regions[ending[ended]].last() < from {
                open.close(ending[ended], regions);
                ended += 1;
            }
            let first = started;
            while started < starting.len() && regions[starting[started]].start == from {
                open.enter(starting[started], regions);
                started += 1;
            }
            let closing = ending[ended..].iter().take_while(|row| regions[**row].last() == from);
            let edge = starting[first..started].iter().chain(closing).copied();
            let held = open.charge(from, edge, regions, &mut charged);
            stretches.push(Stretch { from, end: charged.len(), held });
        }
        Self { regions: regions.len(), stretches, charged, inner }
    }

    /// What each line of `first..=last` charges, up to the first line no region
    /// with source holds.
    pub fn charge_range(&self, first: u32, last: u32) -> Charged {
        let mut rows = Vec::new();
        if first > last {
            return Charged { rows, held: true };
        }
        let Some(at) = self.stretches.partition_point(|stretch| stretch.from <= first).checked_sub(1) else {
            return Charged { rows, held: false };
        };
        let mut seen = HashSet::new();
        for (at, stretch) in self.stretches.iter().enumerate().skip(at).take_while(|(_, stretch)| stretch.from <= last) {
            let begin = if at == 0 { 0 } else { self.stretches[at - 1].end };
            rows.extend(self.charged[begin..stretch.end].iter().filter(|row| seen.insert(**row)));
            if !stretch.held {
                return Charged { rows, held: false };
            }
            if rows.len() == self.regions {
                break;
            }
        }
        Charged { rows, held: true }
    }

    /// What `line` charges, in row order: none when no region with source holds it.
    pub fn charge_line(&self, line: u32) -> Vec<usize> {
        let Charged { mut rows, held } = self.charge_range(line, line);
        if line < 1 || !held {
            rows.clear();
        }
        rows.sort_unstable();
        rows
    }

    /// Whether a region other than the module's own holds both `first` and `last`.
    pub fn inside(&self, first: u32, last: u32) -> bool {
        let upto = self.inner.partition_point(|(start, _)| *start <= first);
        upto > 0 && self.inner[upto - 1].1 >= last
    }
}

/// The regions that hold the line the layout has come to.
#[derive(Default)]
struct Open {
    /// Those with source, narrowest first. Regions that hold one line mostly
    /// nest, so this is the chain from the line outwards, except where two meet.
    around: BTreeSet<(i64, usize)>,
    /// The spans of `around` that only resumes have: the text before the `await`
    /// is the wider region's. The awaited expression is evaluated before it
    /// settles, so that holds on every line of the resume.
    resumes: BTreeSet<i64>,
    /// How many regions of `around` that are no resume each other span has.
    others: HashMap<i64, usize>,
    without_source: BTreeSet<usize>,
}

impl Open {
    fn enter(&mut self, row: usize, regions: &[LaidRegion]) {
        let region = &regions[row];
        if !region.source {
            self.without_source.insert(row);
            return;
        }
        let span = region.span();
        self.around.insert((span, row));
        if region.meets != Meets::Resume {
            *self.others.entry(span).or_default() += 1;
        }
        self.settle(span);
    }

    fn close(&mut self, row: usize, regions: &[LaidRegion]) {
        let region = &regions[row];
        if !region.source {
            self.without_source.remove(&row);
            return;
        }
        let span = region.span();
        self.around.remove(&(span, row));
        if let Some(others) = self.others.get_mut(&span).filter(|_| region.meets != Meets::Resume) {
            *others -= 1;
        }
        self.settle(span);
    }

    /// Puts `span` in `resumes`, or out of it, by the regions it has now.
    fn settle(&mut self, span: i64) {
        if self.others.get(&span).is_none_or(|others| *others == 0) && self.of_span(span).next().is_some() {
            self.resumes.insert(span);
        } else {
            self.resumes.remove(&span);
        }
    }

    /// Adds what `line` charges to `charged`: false when no region with source
    /// holds it. `edge`: the regions whose first or last line it is.
    fn charge(&self, line: u32, edge: impl Iterator<Item = usize>, regions: &[LaidRegion], charged: &mut Vec<usize>) -> bool {
        charged.extend(&self.without_source);
        let Some((narrowest, _)) = self.around.first() else { return false };
        // Regions of one span over one line are the same lines: all are charged.
        let mut spans = BTreeSet::from([*narrowest]);
        let edge = edge.map(|row| &regions[row]).filter(|region| region.source && region.shares(line)).map(LaidRegion::span);
        for span in edge.chain(self.resumes.iter().copied()) {
            // Its own text is on the line, whether or not the chain reached it: the
            // region a line closes does not reach the sibling the line opens.
            spans.insert(span);
            spans.extend(self.around.range((span + 1, 0)..).next().map(|(wider, _)| *wider));
        }
        charged.extend(spans.into_iter().flat_map(|span| self.of_span(span)));
        true
    }

    fn of_span(&self, span: i64) -> impl Iterator<Item = usize> + '_ {
        self.around.range((span, 0)..=(span, usize::MAX)).map(|(_, row)| *row)
    }
}

#[cfg(test)]
#[path = "region_layout_tests.rs"]
mod tests;
