//! The ranges and witnesses read from one recorded module.

// compass: variance-authority.reach

use std::collections::{BTreeMap, BTreeSet, HashMap};

use serde::Serialize;

use crate::journey_read::{Journey, Region};
use crate::languages::unraw_path;
use crate::line_runs::LineRuns;
use crate::order::code_unit;
use crate::range_reach::{Crossed, Reach};
use crate::region_layout::RegionLayout;

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Span {
    pub(super) start_line: u32,
    pub(super) end_line: u32,
}

impl Span {
    pub(super) fn new(start_line: u32, end_line: u32) -> Self {
        Self { start_line, end_line }
    }
    pub(super) fn written(self) -> String {
        if self.start_line == self.end_line {
            self.start_line.to_string()
        } else {
            format!("{}-{}", self.start_line, self.end_line)
        }
    }
}

#[derive(Clone, Copy, Serialize)]
#[serde(untagged)]
pub(super) enum Target<'a> {
    Line { line: u32 },
    Lines { lines: Span },
    Function { function: &'a str },
}

impl Target<'_> {
    pub(super) fn written(self) -> String {
        match self {
            Self::Line { line } => format!("line {line}"),
            Self::Lines { lines } => format!("lines {}-{}", lines.start_line, lines.end_line),
            Self::Function { function } => format!("function {function}"),
        }
    }
}

#[derive(PartialEq, Eq)]
pub(super) struct Witnesses {
    pub(super) tests: Vec<u32>,
    pub(super) loaders: Vec<u32>,
    pub(super) loaded: bool,
    pub(super) stopped: Option<Vec<u32>>,
    pub(super) overwritten: Vec<u32>,
}

impl Witnesses {
    /// How the cases crossed these regions.
    fn crossed(&self) -> Crossed {
        Crossed {
            called: self.tests.len() as u32,
            overwritten: !self.overwritten.is_empty(),
            loaded: self.loaded,
            stopped: self.stopped.as_ref().map(|stopped| !stopped.is_empty()),
        }
    }
    pub(super) fn reach(&self) -> Reach { self.crossed().reach() }
    /// The state of a region nobody was in.
    fn nobody(&self) -> Option<Unseen> { self.reach().nobody().then(|| self.state()) }
    pub(super) fn state(&self) -> Option<&'static str> { self.crossed().state() }
}

/// The word a region nobody was in is painted with. None when whether a case stopped first was not recorded.
pub(super) type Unseen = Option<&'static str>;

pub(super) struct Range {
    pub(super) span: Span,
    pub(super) named: Witnesses,
    pub(super) unentered: Vec<(usize, Unseen)>,
}

pub(super) enum Body<'a> {
    File(Vec<Range>),
    At {
        target: Target<'a>,
        named: Witnesses,
        unrun: Vec<(usize, Unseen)>,
        outside: Vec<Span>,
        file_grain: Vec<Span>,
        grain: bool,
        placed: bool,
    },
}

#[derive(Clone, Copy, Serialize)]
pub(super) struct Case<'a> {
    pub(super) id: &'a str,
    pub(super) file: &'a str,
    pub(super) name: &'a str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) stopped: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) duration: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) limit: Option<u32>,
}

impl Case<'_> {
    pub(super) fn label(&self) -> String {
        crate::case_shard::label(self.id, self.file, self.name)
    }
}

pub(super) struct View<'a> {
    pub(super) journey: &'a Journey,
    pub(super) regions: &'a [Region],
    pub(super) kinds: &'a [&'a str],
    pub(super) layout: RegionLayout,
    pub(super) tests: &'a [Case<'a>],
    pub(super) stopped: Option<Vec<u32>>,
    pub(super) loaders: Vec<u32>,
    /// A region's own loaders by its row, `loadedIn` in `reverse.ts`: absent leaves it [`View::loaders`].
    pub(super) region_loaders: HashMap<usize, Vec<u32>>,
    pub(super) owns_load: bool,
}

impl<'a> View<'a> {
    pub(super) fn has_loads(&self, target: Option<Target<'a>>) -> bool {
        if !self.regions.iter().any(|region| region.loaded) {
            return false;
        }
        let span = match target {
            None => return true,
            Some(Target::Function { function }) => {
                return self.regions.iter().zip(self.kinds).any(|(region, kind)| {
                    region.loaded
                        && region.source
                        && *kind == "function"
                        && self.journey.text(region.name).is_ok_and(|name| under(name, function))
                })
            }
            Some(Target::Line { line }) => Span::new(line, line),
            Some(Target::Lines { lines }) => lines,
        };
        self.slices(Some(span)).iter().any(|&(line, _)| self.charged(line).iter().any(|region| region.loaded))
    }

    /// The regions an edit to `line` charges.
    fn charged(&self, line: u32) -> Vec<&'a Region> {
        self.layout.charge_line(line).into_iter().map(|row| &self.regions[row]).collect()
    }

    pub(super) fn read(&self, target: Option<Target<'a>>) -> Result<Option<Body<'a>>, String> {
        let Some(target) = target else { return Ok(Some(Body::File(self.ranges()?))) };
        let mut selected = BTreeSet::new();
        let mut outside = Vec::new();
        let mut file_grain = Vec::new();
        let mut starts = false;
        let mut grain = false;
        if let Target::Function { function } = target {
            selected.extend(
                self.regions
                    .iter()
                    .zip(self.kinds)
                    .filter(|(region, kind)| {
                        **kind == "function"
                            && region.source
                            && self.journey.text(region.name).is_ok_and(|name| under(name, function))
                    })
                    .map(|(region, _)| region.at),
            );
            if selected.is_empty() {
                return Ok(None);
            }
        } else {
            let span = match target {
                Target::Line { line } => Span::new(line, line),
                Target::Lines { lines } => lines,
                _ => unreachable!(),
            };
            for (start, end) in self.slices(Some(span)) {
                let charge = self.charged(start);
                if charge.is_empty() {
                    include(&mut outside, start, end);
                } else {
                    starts = true;
                    selected.extend(charge.iter().map(|region| region.at));
                    if charge.iter().any(|region| region.source && self.kind(region.at) == "module") {
                        include(&mut file_grain, start, end);
                    }
                }
            }
            let measured = u64::from(span.end_line) - u64::from(span.start_line) + 1 - width(&outside);
            grain = starts && width(&file_grain) == measured;
            if grain {
                file_grain.clear();
            }
        }
        let placed = starts || matches!(target, Target::Function { .. });
        let mut named = self.witnesses(selected.iter().map(|row| self.region(*row)))?;
        // Line state and its unknowns use the same per-line record as the
        // checkout reader. Until that projection is wired, do not collapse
        // an overwritten crossing into a measured absence.
        if !named.overwritten.is_empty() {
            return Ok(None);
        }
        let unrun = match target {
            Target::Function { function } if !named.tests.is_empty() || !named.loaders.is_empty() => {
                self.unrun(function, &selected)?
            }
            _ => Vec::new(),
        };
        if !placed {
            named.stopped = None;
        }
        Ok(Some(Body::At { target, named, unrun, outside, file_grain, grain, placed }))
    }

    pub(super) fn ranges(&self) -> Result<Vec<Range>, String> {
        let mut output: Vec<Range> = Vec::new();
        let mut cache = BTreeMap::new();
        for (start, end) in self.slices(None) {
            let charge = self.charged(start);
            if charge.is_empty() {
                continue;
            }
            let named = self.witnesses(charge.iter().copied())?;
            let mut unentered = Vec::new();
            if !named.tests.is_empty() || !named.loaders.is_empty() {
                for region in charge.iter().filter(|region| region.source) {
                    let unseen = if let Some(&unseen) = cache.get(&region.at) {
                        unseen
                    } else {
                        let unseen = self.witnesses([*region])?.nobody();
                        cache.insert(region.at, unseen);
                        unseen
                    };
                    unentered.extend(unseen.map(|state| (region.at, state)));
                }
            }
            if let Some(last) = output.last_mut() {
                if last.span.end_line.checked_add(1) == Some(start)
                    && last.named == named
                    && last.unentered == unentered
                {
                    last.span.end_line = end;
                    continue;
                }
            }
            output.push(Range { span: Span::new(start, end), named, unentered });
        }
        Ok(output)
    }

    /// At a boundary a surrounding region can be charged alongside the
    /// inner one. Between adjacent boundaries the same set is charged.
    fn slices(&self, asked: Option<Span>) -> Vec<(u32, u32)> {
        let mut bounds = BTreeSet::new();
        for block in self.regions.iter().filter(|region| region.start > 0) {
            let start = u64::from(block.start);
            let end = u64::from(block.end);
            bounds.extend([start, start + 1, end, end + 1]);
        }
        if let Some(span) = asked {
            let first = u64::from(span.start_line);
            let after = u64::from(span.end_line) + 1;
            bounds.retain(|line| first <= *line && *line <= after);
            bounds.extend([first, after]);
        }
        let lines: Vec<_> = bounds.into_iter().collect();
        lines.windows(2).map(|pair| (pair[0] as u32, (pair[1] - 1) as u32)).collect()
    }

    pub(super) fn region(&self, index: usize) -> &Region {
        &self.regions[index - self.regions[0].at]
    }
    pub(super) fn kind(&self, index: usize) -> &str {
        self.kinds[index - self.regions[0].at]
    }

    fn witnesses<'r>(&self, blocks: impl IntoIterator<Item = &'r Region>) -> Result<Witnesses, String> {
        let mut tests = BTreeSet::new();
        let mut overwritten = BTreeSet::new();
        let mut loaded = false;
        let mut loaders = BTreeSet::new();
        for block in blocks {
            if block.loaded && self.owns_load {
                loaded = true;
                loaders.extend(self.region_loaders.get(&block.at).unwrap_or(&self.loaders));
            }
            tests.extend(self.journey.members(block.called)?);
            overwritten.extend(self.journey.overwritten(block)?);
        }
        if let Some(test) = tests.iter().chain(&overwritten).find(|test| **test as usize >= self.tests.len()) {
            return Err(format!("the recording names case {test} of {}", self.tests.len()));
        }
        let mut loaders: Vec<_> = loaders.into_iter().filter(|row| !tests.contains(row)).collect();
        loaders.sort_by(|a, b| self.case_order(*a, *b));
        let stopped = self.stopped.as_ref().map(|rows| {
            rows.iter().copied().filter(|row| !tests.contains(row) && !overwritten.contains(row)).collect()
        });
        let mut tests: Vec<_> = tests.into_iter().collect();
        tests.sort_by(|a, b| self.case_order(*a, *b));
        overwritten.retain(|test| !tests.contains(test));
        Ok(Witnesses { tests, loaders, loaded, stopped, overwritten: overwritten.into_iter().collect() })
    }

    pub(super) fn case_order(&self, a: u32, b: u32) -> std::cmp::Ordering {
        let (a, b) = (&self.tests[a as usize], &self.tests[b as usize]);
        code_unit(a.file, b.file).then_with(|| code_unit(a.name, b.name)).then_with(|| code_unit(a.id, b.id))
    }

    fn unrun(&self, function: &str, selected: &BTreeSet<usize>) -> Result<Vec<(usize, Unseen)>, String> {
        let mut regions = Vec::new();
        let spans: Vec<_> = selected.iter().map(|row| self.region(*row)).map(|held| (held.start, held.end)).collect();
        let held = LineRuns::of(&spans);
        for region in self.regions {
            if !region.source
                || self.kind(region.at) == "module"
                || !under(self.journey.text(region.name)?, function)
            {
                continue;
            }
            if !region.holds_any(&held) {
                continue;
            }
            regions.push((region, self.witnesses([region])?.nobody()));
        }
        regions.sort_by(|(a, _), (b, _)| a.start.cmp(&b.start).then(b.end.cmp(&a.end)));
        let mut open: Vec<(&Region, Option<Unseen>)> = Vec::new();
        let mut kept = Vec::new();
        for (region, unseen) in regions {
            let around = |(outer, _): &(&Region, Option<Unseen>)| {
                outer.start <= region.start
                    && outer.end >= region.end
                    && !(self.kind(outer.at) == "branch"
                        && self.kind(region.at) == "branch"
                        && outer.start == region.start
                        && outer.end == region.end)
            };
            while open.last().is_some_and(|outer| !around(outer)) {
                open.pop();
            }
            if let Some(state) = unseen.filter(|_| !open.last().is_some_and(|(_, own)| own.is_some())) {
                kept.push((region.at, state));
            }
            open.push((region, unseen));
        }
        Ok(kept)
    }
}

/// Whether the region `name` is `function` or written inside it. A record keeps
/// a raw Rust name as the source spells it, and either spelling asks for it.
fn under(name: &str, function: &str) -> bool {
    let mut parts = name.split('/').map(unraw_path);
    function.split('/').map(unraw_path).all(|asked| parts.next() == Some(asked))
}

fn width(spans: &[Span]) -> u64 {
    spans.iter().map(|span| u64::from(span.end_line) - u64::from(span.start_line) + 1).sum()
}

fn include(spans: &mut Vec<Span>, start: u32, end: u32) {
    if let Some(last) = spans.last_mut() {
        if last.end_line.checked_add(1) == Some(start) {
            last.end_line = end;
            return;
        }
    }
    spans.push(Span::new(start, end));
}

#[cfg(test)]
mod tests {
    use super::under;

    #[test]
    fn a_function_owns_its_regions_in_either_spelling_of_a_raw_name() {
        for asked in ["gen/match", "r#gen/r#match"] {
            assert!(under("r#gen/r#match", asked));
            assert!(under("gen/match/closure", asked));
            assert!(!under("r#gen/matches", asked));
            assert!(!under("r#gen", asked));
        }
    }
}
