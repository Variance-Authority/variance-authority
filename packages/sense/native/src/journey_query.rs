//! A journey file projected onto a change, so the reading stays on this side.
//!
//! A stitched day of shards holds hundreds of millions of crossings in tens of
//! megabytes, because a region's cases are one interned set and not one row
//! each. Expanding that relation into JavaScript objects is what a question
//! about four changed lines must never cost, and it is what the heap limit
//! refused. So the question is asked here: the file is opened, the sets of the
//! regions the change lands on are expanded, and the answer is the tests plus
//! the changed modules, in the shape `decodeExecutionIndex` returns, holding only
//! what a reader of that change could look at.
//!
//! A region's cases are expanded when a changed range overlaps it. Every region
//! in the module is expanded when the file is named with no lines, or when an
//! overlapped region ran while its module evaluated: both are answered by
//! everyone who entered the module, when the file graph cannot answer them. Any
//! other region keeps its place and position, so the innermost one is still
//! found, and carries no cases. A region's overwritten cases — the ones whose
//! crossing of it is not known — are expanded with its cases, and apart from
//! them.
//!
//! The answer keeps the record's sharing: each set an asked region names is
//! expanded once into `sets`, and each text it names as its kind, name or path
//! once into `texts`, and a region names them by their place there. Regions
//! cross as columns, so a hundred thousand of them sharing a few thousand sets
//! and texts cost a few thousand values, as `decodeSetExecutionIndex` reads them.

use std::collections::{HashMap, HashSet};

use napi::bindgen_prelude::{Uint32Array, Uint8Array};
use napi_derive::napi;

use crate::record_layout::LAYOUT;

use crate::case_motion_modules::side_bytes;
use crate::case_said;
use crate::journey_journal;
use crate::journey_read::{pairs, Journey, Region};
use crate::line_runs::LineRuns;

/// One changed file and the lines that changed, as `[start, end]` pairs.
#[napi(object)]
pub struct JourneyChange {
    pub file: String,
    /// Flat inclusive pairs; empty names the whole file.
    pub ranges: Vec<u32>,
    /// The verdict on the file's two texts: `none`, nothing at runtime moved;
    /// `bodies`, what it does as it loads did not. For any other, or absent
    /// when no reading was made, the lines are charged as they fall.
    pub read: Option<String>,
}

#[napi(object)]
pub struct JourneyTest {
    pub id: String,
    pub file: String,
    pub name: String,
    /// `ExecutionTest.stopped`: absent when the file does not say how the case settled.
    pub stopped: Option<bool>,
    /// Everything the case said it arranged and the code read, as a frame
    /// spells it (`case_said::spell`): absent for a case nobody listened to.
    pub said: Option<String>,
    /// `ExecutionTest.duration`: absent where no runner timed the case.
    pub duration: Option<u32>,
    /// `ExecutionTest.limit`: absent where none was read.
    pub limit: Option<u32>,
}

/// The place a region names in `sets` where it names none.
pub const NO_SET: u32 = u32::MAX;

/// The regions of the asked modules as columns, one entry per region, in
/// module order and then the record's order within a module. A text is a place
/// in `texts`, so a kind, name or path a thousand regions share crosses once.
#[napi(object)]
pub struct JourneyRegions {
    /// Where each module's regions start; one more entry than `modules`.
    pub blocks: Uint32Array,
    pub kind: Uint32Array,
    pub name: Uint32Array,
    pub path: Uint32Array,
    pub start_line: Uint32Array,
    pub end_line: Uint32Array,
    /// 1 for a region with source lines, else 0.
    pub source: Uint8Array,
    /// 1 for a region that ran while its module evaluated, else 0.
    pub loaded: Uint8Array,
    /// The place in `sets` of the cases that entered the region; `NO_SET` for a
    /// region the change did not ask about.
    pub called: Uint32Array,
    /// The place in `sets` of the cases whose crossing of the region is not
    /// known, none of them in `called`'s; `NO_SET` where `called` is, and in a
    /// file that holds no such case.
    pub overwritten: Uint32Array,
}

#[napi(object)]
pub struct JourneyProjection {
    pub tests: Vec<JourneyTest>,
    /// Each set an asked region names, once, as indices into `tests` in ascending order.
    pub sets: Vec<Uint32Array>,
    /// Each text an asked region names as its kind, name or path, once.
    pub texts: Vec<String>,
    /// The changed files the journey holds a row for, in the order they were asked.
    pub modules: Vec<String>,
    pub regions: JourneyRegions,
    /// Every file the journey holds a row for, so a miss can say what it holds instead.
    pub files: Vec<String>,
}

/// Each id of the record's own table placed once in an answer's table, in the order first named.
struct Placed<T> {
    at: HashMap<u32, u32>,
    rows: Vec<T>,
}

impl<T> Placed<T> {
    fn new() -> Self {
        Placed { at: HashMap::new(), rows: Vec::new() }
    }

    fn place(&mut self, id: u32, read: impl FnOnce(u32) -> Result<T, String>) -> Result<u32, String> {
        if let Some(&at) = self.at.get(&id) {
            return Ok(at);
        }
        self.rows.push(read(id)?);
        let at = (self.rows.len() - 1) as u32;
        self.at.insert(id, at);
        Ok(at)
    }
}

fn project(file: &str, changed: &[JourneyChange], section: Option<&str>) -> Result<JourneyProjection, String> {
    let journey = match section {
        None => Journey::open(file)?,
        Some(part) => match side_bytes(file, Some(part))? {
            Some(bytes) => Journey::of(file, bytes)?,
            None => return Err(format!("the {part} part of {file} is not in the journey spelling")),
        },
    };
    let heard = journey.heard()?;
    let durations = journey.test_times(&LAYOUT.cases.duration)?;
    let limits = journey.test_times(&LAYOUT.cases.limit)?;
    let tests = (0..journey.tests())
        .map(|at| Ok(JourneyTest {
            id: journey.test_id(at)?.to_owned(),
            file: journey.test_file(at)?.to_owned(),
            name: journey.test_name(at)?.to_owned(),
            stopped: match journey.test_settled(at)? {
                Some(journey_journal::STOPPED) => Some(true),
                Some(journey_journal::FINISHED) => Some(false),
                _ => None,
            },
            said: heard[at].as_ref().map(case_said::spell),
            duration: durations[at],
            limit: limits[at],
        }))
        .collect::<Result<Vec<_>, String>>()?;

    let mut sets: Placed<Vec<u32>> = Placed::new();
    let mut texts: Placed<String> = Placed::new();
    let mut text = |id: u32| texts.place(id, |id| journey.text(id).map(str::to_owned));
    let mut modules = Vec::new();
    let mut blocks = vec![0u32];
    let (mut kind, mut name, mut path, mut start_line, mut end_line) = (vec![], vec![], vec![], vec![], vec![]);
    let (mut source, mut loaded, mut called, mut overwritten) = (vec![], vec![], vec![], vec![]);
    for change in changed {
        let Some(module) = journey.module_of(&change.file)? else { continue };
        let ranges = pairs(&change.ranges);
        let lines = LineRuns::of(&ranges);
        let regions = journey.regions(module)?;
        // FIXME: only a region with source is asked, so an unwritten
        // `else` on a changed line projects no cases here while
        // `select --execution` (`RegionLayout::charge_line`) selects them.
        let overlaps = |region: &Region| region.source && region.holds_any(&lines);
        let every = ranges.is_empty() || regions.iter().any(|region| region.loaded && overlaps(region));
        for region in &regions {
            let asked = every || overlaps(region);
            called.push(if asked { sets.place(region.called, |set| journey.members(set))? } else { NO_SET });
            overwritten.push(match region.overwritten {
                Some(set) if asked => sets.place(set, |set| journey.members(set))?,
                _ => NO_SET,
            });
            kind.push(text(region.kind)?);
            name.push(text(region.name)?);
            path.push(text(region.path)?);
            start_line.push(region.start);
            end_line.push(region.end);
            source.push(u8::from(region.source));
            loaded.push(u8::from(region.loaded));
        }
        blocks.push(kind.len() as u32);
        modules.push(change.file.clone());
    }
    let files = journey.files()?.into_iter().map(str::to_owned).collect();
    Ok(JourneyProjection {
        tests,
        sets: sets.rows.into_iter().map(Uint32Array::from).collect(),
        texts: texts.rows,
        modules,
        regions: JourneyRegions {
            blocks: blocks.into(),
            kind: kind.into(),
            name: name.into(),
            path: path.into(),
            start_line: start_line.into(),
            end_line: end_line.into(),
            source: source.into(),
            loaded: loaded.into(),
            called: called.into(),
            overwritten: overwritten.into(),
        },
        files,
    })
}

/// The journey file at `file`, holding only what a reader of `changed` could
/// look at: the record's part `section` when one is named, such as `before`,
/// the layer the last run retired.
#[napi(catch_unwind)]
pub fn project_journeys(file: String, changed: Vec<JourneyChange>, section: Option<String>) -> napi::Result<JourneyProjection> {
    project(&file, &changed, section.as_deref()).map_err(napi::Error::from_reason)
}

/// One case, by the file that declares it and its name there.
#[napi(object)]
pub struct EnteredCase {
    pub file: String,
    pub name: String,
}

/// One asked file's row in a recording.
#[napi(object)]
pub struct CasesEntered {
    pub file: String,
    /// How many recorded cases entered the file; `undefined` when the recording
    /// holds no row for it, which is a file nobody observed rather than one no
    /// case reached.
    pub cases: Option<u32>,
    /// Whether a region of the file ran while its module evaluated. Such a
    /// region is credited to no case: the cases whose files import the module
    /// ran it. `undefined` with no row.
    pub loaded: Option<bool>,
    /// How many of `cases` are there because their test file imports this one,
    /// directly or through others, over the source index. Only a file that ran
    /// while its module evaluated has any; `undefined` for one that did not, and
    /// also for one that did whose importers could not be read, when `cases`
    /// is only the cases that entered it.
    pub loaders: Option<u32>,
    /// The first of those cases in code-unit order of file and then name.
    pub titles: Vec<EnteredCase>,
    /// How many recorded cases the file declares, when it is a test file the
    /// recording ran; `undefined` when it declares none. A test file is rarely
    /// a module anybody imports, so this is its row.
    pub declared: Option<u32>,
    /// The first of their names in code-unit order.
    pub declared_names: Vec<String>,
}

/// The cases and names of the recorded cases each of `files` declares.
fn declared<'a>(journey: &'a Journey, files: &[String]) -> Result<HashMap<&'a str, Vec<&'a str>>, String> {
    let asked: HashSet<&str> = files.iter().map(String::as_str).collect();
    let mut declared: HashMap<&str, Vec<&str>> = HashMap::new();
    for case in 0..journey.tests() {
        let file = journey.test_file(case)?;
        if asked.contains(file) {
            declared.entry(file).or_default().push(journey.test_name(case)?);
        }
    }
    for names in declared.values_mut() {
        names.sort_unstable_by(|left, right| crate::order::code_unit(left, right));
    }
    Ok(declared)
}

/// Which recorded cases entered each of `files`, and the first `titles` of
/// them. The whole of a module's regions answers it, because a case that
/// entered any region of the file entered the file; the sets are expanded here
/// so a question about three files never carries a recording's cases across.
///
/// A file that ran while its module evaluated also has the cases whose test
/// files import it, when `index` holds the source index they are read from.
fn entered(file: &str, files: &[String], titles: usize, index: Option<&str>) -> Result<Vec<CasesEntered>, String> {
    let journey = Journey::open(file)?;
    let declares = declared(&journey, files)?;
    let mut loading: Vec<&str> = Vec::new();
    for asked in files {
        if let Some(module) = journey.module_of(asked)? {
            if journey.regions(module)?.iter().any(|region| region.loaded) {
                loading.push(asked);
            }
        }
    }
    let importing = match index {
        Some(index) if !loading.is_empty() => crate::journey_loaders::importers(index, &loading)?,
        _ => None,
    };
    files
        .iter()
        .map(|asked| {
            let own = declares.get(asked.as_str());
            let declared = own.map(|names| names.len() as u32);
            let declared_names =
                own.map(|names| names.iter().take(titles).map(|&name| name.to_owned()).collect()).unwrap_or_default();
            let Some(module) = journey.module_of(asked)? else {
                return Ok(CasesEntered {
                    file: asked.clone(),
                    cases: None,
                    loaded: None,
                    loaders: None,
                    titles: Vec::new(),
                    declared,
                    declared_names,
                });
            };
            let regions = journey.regions(module)?;
            let mut cases: HashSet<u32> = HashSet::new();
            let mut sets = HashSet::new();
            for region in &regions {
                if sets.insert(region.called) {
                    cases.extend(journey.members(region.called)?);
                }
            }
            let loaded = regions.iter().any(|region| region.loaded);
            let mut loaders = None;
            if let Some(importers) = importing.as_ref().and_then(|found| found.get(asked.as_str())) {
                let before = cases.len();
                for case in 0..journey.tests() {
                    if importers.contains(journey.test_file(case)?) {
                        cases.insert(case as u32);
                    }
                }
                loaders = Some((cases.len() - before) as u32);
            }
            let mut named = cases
                .iter()
                .map(|&case| {
                    let case = case as usize;
                    Ok((journey.test_file(case)?, journey.test_name(case)?))
                })
                .collect::<Result<Vec<_>, String>>()?;
            named.sort_unstable_by(|left, right| {
                crate::order::code_unit(left.0, right.0).then_with(|| crate::order::code_unit(left.1, right.1))
            });
            named.truncate(titles);
            let titles =
                named.into_iter().map(|(file, name)| EnteredCase { file: file.to_owned(), name: name.to_owned() }).collect();
            Ok(CasesEntered {
                file: asked.clone(),
                cases: Some(cases.len() as u32),
                loaded: Some(loaded),
                loaders,
                titles,
                declared,
                declared_names,
            })
        })
        .collect()
}

/// For each of `files`, the recorded cases in the journey file at `file` that entered it.
#[napi(catch_unwind)]
pub fn cases_entered(
    file: String,
    files: Vec<String>,
    titles: u32,
    index: Option<String>,
) -> napi::Result<Vec<CasesEntered>> {
    entered(&file, &files, titles as usize, index.as_deref()).map_err(napi::Error::from_reason)
}
