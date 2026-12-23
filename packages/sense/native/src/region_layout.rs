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
        let mut reach = 0;
        let inner = by_first_line(regions).into_iter().map(|row| &regions[row]).filter(|region| !region.module).map(|region| {
            reach = reach.max(region.last());
            (region.start, reach)
        });
        let inner = inner.collect();

        let (mut stretches, mut charged) = (Vec::new(), Vec::new());
        sweep(regions, |_| false, |stop| {
            let held = stop.charge(&mut charged);
            stretches.push(Stretch { from: stop.from, end: charged.len(), held });
        });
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

/// The rows that have a line, by their first.
fn by_first_line(regions: &[LaidRegion]) -> Vec<usize> {
    let mut starting: Vec<usize> =
        (0..regions.len()).filter(|row| regions[*row].start != LAYOUT.coverage.no_line).collect();
    starting.sort_by_key(|row| regions[*row].start);
    starting
}

/// Stops at the first line of each stretch that the same regions hold in the
/// same way, in order: every answer about a line changes only there. `entered`:
/// the rows `Stop::charges_entered` asks after.
pub(crate) fn sweep(regions: &[LaidRegion], entered: impl Fn(usize) -> bool, mut visit: impl FnMut(&Stop)) {
    let starting = by_first_line(regions);
    let mut ending = starting.clone();
    ending.sort_by_key(|row| regions[*row].last());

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
    let (mut started, mut ended) = (0, 0);
    for from in cuts {
        while ended < ending.len() && regions[ending[ended]].last() < from {
            let row = ending[ended];
            open.close(row, regions, entered(row));
            ended += 1;
        }
        let first = started;
        while started < starting.len() && regions[starting[started]].start == from {
            let row = starting[started];
            open.enter(row, regions, entered(row));
            started += 1;
        }
        visit(&Stop { from, opening: &starting[first..started], ending: &ending[ended..], open: &open, regions });
    }
}

/// The line the sweep has come to.
pub(crate) struct Stop<'a> {
    pub from: u32,
    /// The rows whose first line it is.
    pub opening: &'a [usize],
    /// The rows still open or to come, by last line.
    ending: &'a [usize],
    open: &'a Open,
    regions: &'a [LaidRegion],
}

impl Stop<'_> {
    /// The spans the line charges, but for those of `Open::resumes` and around
    /// them, which it always does: none when no region with source holds it.
    fn spans(&self) -> Option<BTreeSet<i64>> {
        let (narrowest, _) = self.open.around.first()?;
        // Regions of one span over one line are the same lines: all are charged.
        let mut spans = BTreeSet::from([*narrowest]);
        let closing = self.ending.iter().take_while(|row| self.regions[**row].last() == self.from);
        let edge = self.opening.iter().chain(closing).map(|row| &self.regions[*row]);
        for region in edge.filter(|region| region.source && region.shares(self.from)) {
            // Its own text is on the line, whether or not the chain reached it: the
            // region a line closes does not reach the sibling the line opens.
            spans.insert(region.span());
            spans.extend(self.open.wider(region.span()));
        }
        Some(spans)
    }

    /// Adds what the line charges to `charged`: false when no region with source holds it.
    fn charge(&self, charged: &mut Vec<usize>) -> bool {
        charged.extend(&self.open.without_source);
        let Some(mut spans) = self.spans() else { return false };
        for span in &self.open.resumes {
            spans.insert(*span);
            spans.extend(self.open.wider(*span));
        }
        charged.extend(spans.into_iter().flat_map(|span| self.open.of_span(span)));
        true
    }

    /// Whether a row the line charges was entered, read without listing them:
    /// where awaits nest, a line charges every one around it.
    pub fn charges_entered(&self) -> bool {
        let open = self.open;
        self.spans().is_some_and(|spans| {
            open.entered_without_source > 0
                || !open.entered_resumed.is_empty()
                || spans.iter().any(|span| open.entered.contains_key(span))
        })
    }
}

/// The regions that hold the line the sweep has come to.
#[derive(Default)]
struct Open {
    /// Those with source, narrowest first. Regions that hold one line mostly
    /// nest, so this is the chain from the line outwards, except where two meet.
    around: BTreeSet<(i64, usize)>,
    /// The spans of `around` that only resumes have, charged on every line with the
    /// next wider of each: the text before the `await` is the wider region's, and
    /// the awaited expression is evaluated before it settles.
    resumes: BTreeSet<i64>,
    /// How many regions of `around` that are no resume each other span has.
    others: HashMap<i64, usize>,
    without_source: BTreeSet<usize>,
    /// How many regions of `around` that were entered each span has, if any.
    entered: HashMap<i64, usize>,
    /// Those of `entered` that `resumes` charges: its own, and the next wider of each.
    entered_resumed: BTreeSet<i64>,
    entered_without_source: usize,
}

impl Open {
    fn enter(&mut self, row: usize, regions: &[LaidRegion], entered: bool) {
        let region = &regions[row];
        if !region.source {
            self.without_source.insert(row);
            self.entered_without_source += usize::from(entered);
            return;
        }
        let span = region.span();
        self.around.insert((span, row));
        if region.meets != Meets::Resume {
            *self.others.entry(span).or_default() += 1;
        }
        if entered {
            *self.entered.entry(span).or_default() += 1;
        }
        self.settle(span);
    }

    fn close(&mut self, row: usize, regions: &[LaidRegion], entered: bool) {
        let region = &regions[row];
        if !region.source {
            self.without_source.remove(&row);
            self.entered_without_source -= usize::from(entered);
            return;
        }
        let span = region.span();
        self.around.remove(&(span, row));
        if region.meets != Meets::Resume {
            one_fewer(&mut self.others, span);
        }
        if entered {
            one_fewer(&mut self.entered, span);
        }
        self.settle(span);
    }

    /// Puts `span` in `resumes`, or out of it, by the regions it has now, and in
    /// `entered_resumed` with the next wider, the one other it is charged with.
    fn settle(&mut self, span: i64) {
        let resumes = !self.others.contains_key(&span) && self.of_span(span).next().is_some();
        place(&mut self.resumes, span, resumes);
        for span in [Some(span), self.wider(span)].into_iter().flatten() {
            let narrower = self.around.range(..(span, 0)).next_back().map(|(narrower, _)| *narrower);
            let charged = self.resumes.contains(&span) || narrower.is_some_and(|narrower| self.resumes.contains(&narrower));
            place(&mut self.entered_resumed, span, charged && self.entered.contains_key(&span));
        }
    }

    fn wider(&self, span: i64) -> Option<i64> {
        self.around.range((span + 1, 0)..).next().map(|(wider, _)| *wider)
    }

    fn of_span(&self, span: i64) -> impl Iterator<Item = usize> + '_ {
        self.around.range((span, 0)..=(span, usize::MAX)).map(|(_, row)| *row)
    }
}

/// Counts one less of `span`, which is left out once it has none.
fn one_fewer(counts: &mut HashMap<i64, usize>, span: i64) {
    if let Some(count) = counts.get_mut(&span) {
        *count -= 1;
        if *count == 0 {
            counts.remove(&span);
        }
    }
}

fn place(spans: &mut BTreeSet<i64>, span: i64, belongs: bool) {
    if belongs {
        spans.insert(span);
    } else {
        spans.remove(&span);
    }
}

#[cfg(test)]
#[path = "region_layout_tests.rs"]
mod tests;
