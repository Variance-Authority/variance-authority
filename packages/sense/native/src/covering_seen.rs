//! How one recorded module's cases reached it: the one reading `covering`
//! renders, and the lines `ask uses` marks are judged by.

// compass: variance-authority.reach

use std::collections::{BTreeMap, BTreeSet, HashMap};

use crate::coverage_rows::CoverageRows;
use crate::covering_view::{Body, Case, Target, View};
use crate::journey_journal::{FINISHED, STOPPED};
use crate::journey_read::{laid, Journey, Region};
use crate::range_reach::Reach;
use crate::record_layout::LAYOUT;
use crate::source_query::RuntimeTree;

/// Every case of a recording, and how their ends were recorded.
pub(crate) struct Cases<'a> {
    rows: Vec<Case<'a>>,
    /// Whether every case is recorded as finished.
    complete: bool,
    any_stopped: bool,
}

impl<'a> Cases<'a> {
    pub(crate) fn of(journey: &'a Journey) -> Result<Self, String> {
        let duration = journey.test_times(&LAYOUT.cases.duration)?;
        let limits = journey.test_times(&LAYOUT.cases.limit)?;
        let mut cases = Self { rows: Vec::with_capacity(journey.tests()), complete: true, any_stopped: false };
        for row in 0..journey.tests() {
            let stopped = match journey.test_settled(row)? {
                Some(STOPPED) => Some(true),
                Some(FINISHED) => Some(false),
                _ => None,
            };
            cases.complete &= stopped == Some(false);
            cases.any_stopped |= stopped == Some(true);
            cases.rows.push(Case {
                id: journey.test_id(row)?,
                file: journey.test_file(row)?,
                name: journey.test_name(row)?,
                stopped,
                duration: duration[row],
                limit: limits[row],
            });
        }
        Ok(cases)
    }

    /// The module of `regions` as these cases entered it, before its loads and the cases that stopped are read.
    pub(super) fn entered(&'a self, journey: &'a Journey, regions: &'a [Region], kinds: &'a [&'a str]) -> View<'a> {
        View {
            journey,
            regions,
            kinds,
            layout: laid(regions, kinds),
            tests: &self.rows,
            stopped: self.complete.then(Vec::new),
            loaders: Vec::new(),
            region_loaders: HashMap::new(),
            owns_load: true,
        }
    }

    /// Whether `target` is read only with [`Cases::reached`]: a load is on it, or a case stopped before its end.
    pub(super) fn wants_reach(&self, view: &View<'a>, target: Option<Target<'a>>) -> bool {
        self.any_stopped || view.has_loads(target)
    }

    /// Who loaded `file`, whether that load was the module's own, and which cases could have reached it and stopped.
    /// `regions` are the view's on the lines they were recorded at, which `recorded` names them by.
    pub(super) fn reached(&self, view: &mut View<'a>, tree: &RuntimeTree, file: &str, regions: &[Region], mut recorded: Loaders) -> Result<(), String> {
        let walk = tree.importers(file);
        // A file that mocks the module ran the mock, so its load is not the module's, as `loadOwned` disowns it.
        if let Some(walk) = &walk {
            recorded.whole.retain(|file| !walk.mocks(file));
            for files in recorded.regions.values_mut() {
                files.retain(|file| !walk.mocks(file));
            }
        }
        let mut loaders = Vec::new();
        if let Some(walk) = &walk {
            let mut by_file = HashMap::new();
            loaders = self.rows_where(|file| *by_file.entry(file).or_insert_with(|| walk.includes(file)));
            // A loader the record names that does not mock the module loaded the real one, `loadOwned` in `shadowed.ts`.
            view.owns_load = !recorded.whole.is_empty() || walk.owns_load(by_file.keys().copied());
            // Which cases could have reached the module and stopped is the walk's, as `stoppedIn` reads it.
            if !self.complete && !loaders.is_empty() {
                view.stopped = self.stopped_reach(view, &loaders)?;
            }
        }
        // The loaders are the record's where it names any, `loadersOf` in `reverse.ts`: the walk stands in for it only
        // where it holds none, and still decides who mocked the module and who could have reached it and stopped.
        if !recorded.whole.is_empty() {
            loaders = self.rows_where(|file| recorded.whole.contains(file));
        }
        // A region's own loaded set names its loaders, `loadedIn` in `reverse.ts`; the module's stands in where it holds none.
        for (at, region) in regions.iter().enumerate().filter(|(_, region)| region.loaded) {
            if let Some(files) = recorded.regions.get(&(view.kinds[at].to_owned(), region.start, region.end)) {
                if !files.is_empty() {
                    view.region_loaders.insert(region.at, self.rows_where(|file| files.contains(file)));
                }
            }
        }
        loaders.sort_by(|a, b| view.case_order(*a, *b));
        view.loaders = loaders;
        Ok(())
    }

    fn rows_where(&self, mut held: impl FnMut(&'a str) -> bool) -> Vec<u32> {
        (0u32..).zip(&self.rows).filter(|(_, case)| held(case.file)).map(|(row, _)| row).collect()
    }

    /// The cases that could have reached the module and stopped: of the
    /// `importing` ones and those that ran a region of it. None is known when
    /// one's end was not recorded.
    fn stopped_reach(&self, view: &View<'a>, importing: &[u32]) -> Result<Option<Vec<u32>>, String> {
        let mut reachable: BTreeSet<_> = importing.iter().copied().collect();
        for region in view.regions {
            reachable.extend(view.journey.members(region.called)?);
            reachable.extend(view.journey.overwritten(region)?);
        }
        let mut rows = Vec::new();
        for row in reachable {
            match self.rows.get(row as usize).and_then(|case| case.stopped) {
                Some(true) => rows.push(row),
                Some(false) => {}
                None => return Ok(None),
            }
        }
        Ok(Some(rows))
    }
}

/// The test files the record names as loading a module: the whole module, and each region by `(kind, start, end)`.
#[derive(Default)]
pub(crate) struct Loaders {
    whole: BTreeSet<String>,
    regions: HashMap<(String, u32, u32), BTreeSet<String>>,
}

impl Loaders {
    /// The test files whose run loaded `file`, as the coverage rows of the record keep them: the reading `distill`
    /// takes of the same rows, [`CoverageRows::loaders_of`].
    pub(crate) fn of(rows: &CoverageRows, file: &str) -> Result<Self, String> {
        let files = |tests: Vec<u32>| -> Result<BTreeSet<String>, String> {
            tests.into_iter().map(|test| rows.test_file(test as usize).map(str::to_owned)).collect()
        };
        let range = rows.rows_of(file)?;
        let mut regions = HashMap::new();
        for ((kind, start, end), tests) in rows.region_loaders(range.clone())? {
            let kind = LAYOUT.coverage.block_kinds.get(kind as usize).ok_or("a coverage region's kind is out of bounds")?;
            regions.insert((kind.clone(), start, end), files(tests)?);
        }
        Ok(Self { whole: files(rows.loaders_over(range)?)?, regions })
    }
}

/// What the recordings hold of one line, weakest claim first: a later one wins across suites.
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) enum Seen {
    /// No recording holds the line's file.
    Unrecorded,
    /// The line was written since its file was recorded.
    Since,
    /// The file was recorded, and no region the recorder counts is on the line.
    Uncounted,
    /// No case ran the line.
    Unrun,
    /// No case ran the line, and one that could have reached it stopped first.
    Hole,
    /// Why it is not known whether a case ran the line.
    Unknown(String),
    /// A case ran the line, a load did, or whether one did was not kept: its run was overwritten.
    Ran,
}

/// That no case ran `what`, inside a sentence.
pub(crate) fn no_case_ran(what: &str) -> String { format!("no case ran {what}") }

/// Why `it` is a hole: `who` could have reached it.
pub(crate) fn stopped_first(who: &str, it: &str) -> String { format!("{who} that could have reached {it} stopped first") }

/// What is held of each of `lines` of `file`: the state `covering --line` gives each. `placed` is where each
/// recorded region stands in the text the lines are numbered in, `None` where that is the recorded text.
/// `tree` and `loaders` are read only where no case entered a line and its state rests on them.
pub(crate) fn seen<'t>(
    journey: &Journey,
    cases: &Cases<'_>,
    file: &str,
    lines: &BTreeSet<u32>,
    placed: Option<&[Option<(u32, u32)>]>,
    tree: impl FnOnce() -> Result<&'t RuntimeTree, String>,
    loaders: impl FnOnce() -> Result<Loaders, String>,
) -> Result<BTreeMap<u32, Seen>, String> {
    let Some(module) = journey.module_of(file)? else { return Ok(BTreeMap::new()) };
    let recorded_at = journey.regions(module)?;
    let mut regions = recorded_at.clone();
    for (region, lines) in regions.iter_mut().zip(placed.unwrap_or_default()) {
        // A region with no known lines stays, holding none: the others name their owner by its place.
        (region.start, region.end) = lines.unwrap_or((LAYOUT.coverage.no_line, LAYOUT.coverage.no_line));
    }
    let kinds = regions.iter().map(|region| journey.text(region.kind)).collect::<Result<Vec<_>, _>>()?;
    let mut view = cases.entered(journey, &regions, &kinds);
    let mut held = BTreeMap::new();
    let mut open = Vec::new();
    for &line in lines {
        let (seen, settled) = line_seen(&view, line)?;
        if !settled && cases.wants_reach(&view, Some(Target::Line { line })) { open.push(line); }
        held.insert(line, seen);
    }
    if !open.is_empty() {
        let loads = open.iter().any(|&line| view.has_loads(Some(Target::Line { line })));
        let recorded = if loads { loaders()? } else { Loaders::default() };
        cases.reached(&mut view, tree()?, file, &recorded_at, recorded)?;
        for line in open { held.insert(line, line_seen(&view, line)?.0); }
    }
    Ok(held)
}

/// What `view` holds of `line`, and whether that is so without the module's loads and the cases that stopped.
fn line_seen(view: &View<'_>, line: u32) -> Result<(Seen, bool), String> {
    Ok(match view.read(Some(Target::Line { line }))? {
        // A crossing whose case was overwritten: some case ran the line.
        None => (Seen::Ran, true),
        Some(Body::At { placed: false, .. }) => (Seen::Uncounted, true),
        Some(Body::At { named, .. }) => match named.reach() {
            Reach::Entered | Reach::Overwritten => (Seen::Ran, true),
            Reach::Loaded => (Seen::Ran, false),
            Reach::Hole => (Seen::Hole, false),
            Reach::Unwalked | Reach::Unknown => (Seen::Unrun, false),
        },
        Some(Body::File(_)) => return Err("a line was answered as a file".to_owned()),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::journey_compose::tests::{block, masks_of, module};

    #[test]
    fn a_line_whose_cases_do_not_decode_is_an_error_and_not_a_line_that_ran() {
        let modules = [module("src/a.ts", vec![block("function", "a", 1, 3)])];
        let masks = masks_of(&["runs"], |_| "a.test.ts".to_owned(), &modules, &[&[&[0]]]);
        let journey = &masks.journey;
        let mut regions = journey.regions(0).unwrap();
        let kinds = ["function"];
        let cases = Cases::of(journey).unwrap();
        assert!(matches!(line_seen(&cases.entered(journey, &regions, &kinds), 2), Ok((Seen::Ran, true))));

        regions[0].called = u32::MAX;
        let refused = line_seen(&cases.entered(journey, &regions, &kinds), 2);
        assert!(refused.as_ref().is_err_and(|why| why.contains("out of bounds")));
    }
}
