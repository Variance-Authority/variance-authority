//! `variance story --amplifiers` as TypeScript reaches it: the stories asked about
//! read in parallel, each story's rows named through the regions of the record
//! beside it as `regionsOf` in `story/story-regions.ts` matches them (path, text
//! digest and region count, never a guess), its enter graph walked
//! ([`crate::story_amplifiers`]) and the story let go. Only the top rows cross.

// compass: variance-authority.reach.story

use std::path::Path;

use napi::bindgen_prelude::Float64Array;
use napi_derive::napi;
use rayon::prelude::*;
use rustc_hash::FxHashMap;

use crate::record_layout::LAYOUT;
use crate::story_amplifier_rows::{self, Amplifier, Read};
use crate::story_amplifiers::{self, Edge};
use crate::story_file::{self, Observations};
use crate::story_regions::{family, records_of, Family, Regions, Within};

/// A function as one record holds it: by its record among those beside the stories, the record's module row and its
/// entry's ordinal. Rows are keyed by [`Regions::identity`] instead, so two records' sightings of one function merge.
type Function = (u32, u32, u32);

/// The resolved edges and the gaps in one story's amplifier evidence.
struct Told {
    partial: bool,
    runs_omitted: bool,
    unresolved: Vec<String>,
    edges: Vec<Edge<Function>>,
    family: Option<Family>,
}

const BATCH_WORDS: usize = 4096;

/// Live recordings submit measured caller activations in batches to the
/// same edge reducer that consumes activations reconstructed from a tape.
#[napi]
pub struct StoryRuns {
    edges: FxHashMap<(u32, u32), Edge>,
}

#[napi]
impl StoryRuns {
    #[napi(constructor)]
    pub fn new() -> Self {
        Self { edges: FxHashMap::default() }
    }

    #[napi(getter)]
    pub fn capacity(&self) -> u32 {
        BATCH_WORDS as u32
    }

    /// bound: in, at most 4096 words, the capacity of the recorder's fixed batch.
    #[napi]
    pub fn add(&mut self, batch: Float64Array) -> napi::Result<()> {
        if batch.len() > BATCH_WORDS {
            return Err(napi::Error::from_reason("story activation batch exceeds its capacity"));
        }
        let mut words = batch.as_ref();
        let mut ordered = Vec::new();
        while !words.is_empty() {
            let Some(([caller, callee, calls, visits, kept], rest)) = words.split_first_chunk::<5>() else {
                return Err(napi::Error::from_reason("incomplete story activation"));
            };
            let Some((costs, rest)) = rest.split_at_checked(*kept as usize) else {
                return Err(napi::Error::from_reason("incomplete story call costs"));
            };
            let key = (*caller as u32, *callee as u32);
            ordered.clear();
            ordered.extend(costs.iter().map(|visits| *visits as u64));
            self.edges.entry(key).or_insert_with(|| Edge::new((key.0 != 0).then_some(key.0), key.1))
                .observe(*calls as u64, *visits as u64, true, &ordered);
            words = rest;
        }
        Ok(())
    }

    #[napi]
    pub fn report(&self) -> napi::Result<String> {
        let mut edges: Vec<_> = self.edges.values().collect();
        edges.sort_unstable_by_key(|edge| (edge.caller, edge.callee));
        serde_json::to_string(&edges).map_err(|error| napi::Error::from_reason(error.to_string()))
    }
}

/// A function as a row names it.
#[napi(object)]
pub struct AmplifiedFunction {
    pub file: String,
    pub name: String,
    pub start_line: Option<u32>,
    pub end_line: Option<u32>,
}

/// A story a row shows at its worst, by its place among the stories asked about.
#[napi(object)]
pub struct AmplifiedStory {
    pub story: u32,
    pub calls_per_entry: f64,
    pub visits_per_call: f64,
}

/// A caller whose calls into one callee multiply the work its entries do.
#[napi(object)]
pub struct AmplifierRow {
    /// Absent for the root: a callee nothing instrumented was seen to call.
    pub caller: Option<AmplifiedFunction>,
    pub callee: AmplifiedFunction,
    /// The function the calls may have come through instead of straight from the caller, where the tape cannot say: a
    /// frame each call's entry found and took for returned, since a call made as its last act looks the same.
    pub through: Option<AmplifiedFunction>,
    pub stories: u32,
    pub beyond: f64,
    pub calls_per_entry: Option<Vec<f64>>,
    pub visits_per_call: Option<Vec<f64>>,
    pub quadratic: bool,
    /// The same reading of a row with no caller: the test's own loop made the calls.
    pub driven: bool,
    /// How many whole stories found each call along the edge costing more than the calls before it.
    pub growing: u32,
    /// The first of those stories, most calls first, by their place among the stories asked about.
    pub growing_in: Vec<u32>,
    pub worst: Vec<AmplifiedStory>,
    /// Where the row is unproven, the tests to run at several sizes, most calls first; empty for every other row.
    pub scale: Vec<ScaledTest>,
}

/// A test to run at several sizes: a story of it, by its place among the stories asked about, and the first line of its
/// body that ran, where its header names one.
#[napi(object)]
pub struct ScaledTest {
    pub story: u32,
    pub line: Option<u32>,
}

/// What the stories read hold between them.
#[napi(object)]
pub struct Amplifiers {
    /// Stories that lost some of what their test ran, or hold another test's work run in the middle: read, but no
    /// evidence for either mark.
    pub partial: u32,
    /// Stories with saved amplifier evidence that omitted at least one caller run.
    pub stories_with_omitted_runs: Option<u32>,
    /// Files a story ran at a text the record beside it holds no regions for, whose visits are not read.
    pub unresolved: u32,
    /// Story files that could not be read as stories.
    pub unreadable: u32,
    /// Every edge with work beyond one call in a run of the caller, before `limit` cut them.
    pub edges: u32,
    pub found: Vec<AmplifierRow>,
}

/// The amplifiers `stories` hold, a reading's path each, `limit` rows, the most visits beyond one call in a run of the caller first.
/// bound: out, the `limit` rows the caller names, each with at most three stories; in, one path per case the flags match, and with no filter every newest story path, the list `listStories` already holds in JS
#[napi(catch_unwind)]
pub fn story_amplifiers(stories: Vec<String>, limit: u32) -> napi::Result<Amplifiers> {
    let (directories, records) = records_of(&stories).map_err(napi::Error::from_reason)?;
    let regions = Regions::each(&records).map_err(napi::Error::from_reason)?;
    let told: Vec<Option<Told>> = stories
        .par_iter()
        .map(|path| {
            let path = Path::new(path);
            let directory = directories.binary_search(&path.parent()?).ok()?;
            let regions = &regions[directory];
            let (header, source) = story_file::observations::<Vec<Edge>>(path, "amplifierEdges")?;
            let (partial, runs_omitted, observations, functions, unresolved) = match source {
                Observations::Recorded { rows, points } => {
                    let (places, _, functions, unresolved) = regions.places(&rows);
                    let edges = points.into_iter()
                        .filter_map(|edge| edge.map(|ordinal| places.get(ordinal as usize)?.filter(|place| place.entry).map(|place| place.function)))
                        .collect();
                    let runs_omitted = header.get("amplifierRunsOmitted").and_then(serde_json::Value::as_bool) == Some(true);
                    (false, runs_omitted, edges, functions, unresolved)
                }
                Observations::Tape(story) => {
                    let (places, shapes, functions, unresolved) = regions.places(&story.rows);
                    let edges = story_amplifiers::walk(&story.visits, &story.returns, &places, &shapes).0;
                    (story.partial, false, edges, functions, unresolved)
                }
            };
            let edges = observations
                .into_iter()
                .filter_map(|edge| edge.map(|function| {
                    let &(row, ordinal) = functions.get(function as usize)?;
                    Some((directory as u32, row, ordinal))
                }))
                .collect();
            Some(Told { partial, runs_omitted, unresolved, edges, family: family(&header) })
        })
        .collect();
    let unresolved = told.iter().flatten().flat_map(|one| &one.unresolved).collect::<rustc_hash::FxHashSet<_>>().len() as u32;
    let partial = told.iter().flatten().filter(|one| one.partial).count() as u32;
    let omitted = told.iter().flatten().filter(|one| one.runs_omitted).count() as u32;
    let unreadable = told.iter().filter(|one| one.is_none()).count() as u32;
    let lines: Vec<Option<u32>> = told.iter().map(|one| one.as_ref().and_then(|one| one.family.as_ref()).map(|key| key.2 as u32)).collect();
    let families = story_amplifier_rows::families(told.iter().map(|one| one.as_ref().map(|one| one.family.as_ref())));
    let reads: Vec<Read<Edge<Function>>> = told
        .into_iter()
        .zip(families)
        .enumerate()
        .filter_map(|(story, (one, family))| one.map(|one| Read { story, family, partial: story_amplifier_rows::marks_nothing(one.partial, &one.unresolved), edges: one.edges }))
        .collect();
    let (reads, functions) = story_amplifier_rows::merged(reads, |(directory, row, ordinal): Function| (regions[directory as usize].identity(row), ordinal));
    let rows = story_amplifier_rows::amplifiers(&reads);
    let named = |function: u32| {
        let (directory, row, ordinal) = functions[function as usize];
        named(&regions[directory as usize], (row, ordinal))
    };
    Ok(Amplifiers {
        partial,
        stories_with_omitted_runs: (omitted > 0).then_some(omitted),
        unresolved,
        unreadable,
        edges: rows.len() as u32,
        found: rows
            .into_iter()
            .take(limit as usize)
            .map(|row: Amplifier<u32>| AmplifierRow {
                caller: row.caller.map(named),
                callee: named(row.callee),
                through: row.through.map(named),
                stories: row.stories as u32,
                beyond: row.beyond,
                calls_per_entry: row.calls_per_entry.map(|(low, high)| vec![low, high]),
                visits_per_call: row.visits_per_call.map(|(low, high)| vec![low, high]),
                quadratic: row.quadratic,
                driven: row.driven,
                growing: row.growing as u32,
                growing_in: row.growing_in.iter().map(|story| *story as u32).collect(),
                worst: row.worst.iter().map(|worst| AmplifiedStory { story: worst.story as u32, calls_per_entry: worst.calls_per_entry, visits_per_call: worst.visits_per_call }).collect(),
                scale: row.scale.iter().map(|story| ScaledTest { story: *story as u32, line: lines[*story] }).collect(),
            })
            .collect(),
    })
}

/// The function `function` of `regions`' record as a row names it.
/// Whether a story is no evidence for a mark: its tape is not its test's whole work, or it ran a file at a text the
/// record holds no functions for, whose visits the walk cannot place and so leaves out of every call's cost.
fn marks_nothing(partial: bool, unresolved: &[String]) -> bool {
    partial || !unresolved.is_empty()
}

pub(crate) fn named(regions: &Regions, function: Within) -> AmplifiedFunction {
    let (coverage, text) = (regions.coverage.unwrap(), regions.text.unwrap());
    let block = regions.block(function).unwrap();
    let line = |line: u32| (line != LAYOUT.coverage.no_line).then_some(line);
    let start_line = line(coverage.block_start[block]);
    AmplifiedFunction {
        file: text.at(coverage.module_path[function.0 as usize]).to_owned(),
        name: text.at(coverage.block_name[block]).to_owned(),
        start_line,
        end_line: start_line.and(line(coverage.block_end[block])),
    }
}
