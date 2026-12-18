//! `variance story --amplifiers` as TypeScript reaches it: the stories asked about
//! read in parallel, each story's rows named through the regions of the record
//! beside it as `regionsOf` in `story/story-regions.ts` matches them (path, text
//! digest and region count, never a guess), its enter graph walked
//! ([`crate::story_amplifiers`]) and the story let go. Only the top rows cross.

// compass: variance-authority.reach.story

use std::path::Path;

use napi_derive::napi;
use rayon::prelude::*;
use rustc_hash::FxHashMap;

use crate::record_layout::LAYOUT;
use crate::story_amplifier_rows::{self, Amplifier, Read};
use crate::story_amplifiers::{self, Edge};
use crate::story_file;
use crate::story_regions::{family, record_beside, Family, Regions, Within};

/// A function as one record holds it: by its record among those beside the stories, the record's module row and its
/// entry's ordinal. Rows are keyed by [`Regions::identity`] instead, so two records' sightings of one function merge.
type Function = (u32, u32, u32);

/// One story's edges, whether it lost some of what its test ran, the files of it the record holds no regions for, and its family.
type Told = (bool, Vec<String>, Vec<Edge<Function>>, Option<Family>);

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
    pub calls_per_entry: Vec<f64>,
    pub visits_per_call: Vec<f64>,
    pub quadratic: bool,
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
    let mut directories: Vec<&Path> = stories.iter().filter_map(|story| Path::new(story).parent()).collect();
    directories.sort_unstable();
    directories.dedup();
    let records = directories.iter().map(|directory| record_beside(directory)).collect::<Result<Vec<_>, _>>().map_err(napi::Error::from_reason)?;
    let regions = records.iter().map(|record| Regions::new(record.as_ref())).collect::<Result<Vec<_>, _>>().map_err(napi::Error::from_reason)?;
    let told: Vec<Option<Told>> = stories
        .par_iter()
        .map(|path| {
            let path = Path::new(path);
            let directory = directories.binary_search(&path.parent()?).ok()?;
            let story = story_file::decode(&std::fs::read(path).ok()?).ok()?;
            let (places, shapes, functions, unresolved) = regions[directory].places(&story.rows);
            let function = |at: u32| (directory as u32, functions[at as usize].0, functions[at as usize].1);
            let edges = story_amplifiers::walk(&story.visits, &places, &shapes)
                .0
                .into_iter()
                .map(|edge| Edge {
                    caller: edge.caller.map(function),
                    callee: function(edge.callee),
                    calling: edge.calling,
                    calls: edge.calls,
                    visits: edge.visits,
                    runs: edge.runs,
                    through: edge.through.map(|(through, count)| (function(through), count)),
                })
                .collect();
            Some((story.partial, unresolved, edges, family(&story.header)))
        })
        .collect();
    let unresolved = told.iter().flatten().flat_map(|(_, unresolved, _, _)| unresolved).collect::<rustc_hash::FxHashSet<_>>().len() as u32;
    let partial = told.iter().flatten().filter(|(partial, _, _, _)| *partial).count() as u32;
    let unreadable = told.iter().filter(|one| one.is_none()).count() as u32;
    let lines: Vec<Option<u32>> = told.iter().map(|one| one.as_ref().and_then(|(_, _, _, key)| key.as_ref()).map(|key| key.2 as u32)).collect();
    // A story whose header names no line of its test body is a family alone.
    let mut families: FxHashMap<Family, usize> = FxHashMap::default();
    let reads: Vec<Read<Edge<Function>>> = told
        .into_iter()
        .enumerate()
        .filter_map(|(story, one)| {
            one.map(|(partial, unresolved, edges, key)| {
                let count = families.len();
                let family = key.map_or(stories.len() + story, |key| *families.entry(key).or_insert(count));
                Read { story, family, partial: marks_nothing(partial, &unresolved), edges }
            })
        })
        .collect();
    let (reads, functions) = story_amplifier_rows::merged(reads, |(directory, row, ordinal): Function| (regions[directory as usize].identity(row), ordinal));
    let rows = story_amplifier_rows::amplifiers(&reads);
    let named = |function: u32| {
        let (directory, row, ordinal) = functions[function as usize];
        named(&regions[directory as usize], (row, ordinal))
    };
    Ok(Amplifiers {
        partial,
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
                calls_per_entry: vec![row.calls_per_entry.0, row.calls_per_entry.1],
                visits_per_call: vec![row.visits_per_call.0, row.visits_per_call.1],
                quadratic: row.quadratic,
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

#[cfg(test)]
mod tests {
    use super::marks_nothing;

    #[test]
    fn a_story_that_ran_a_file_at_a_text_the_record_holds_no_functions_for_marks_nothing() {
        assert!(!marks_nothing(false, &[]));
        assert!(marks_nothing(true, &[]));
        assert!(marks_nothing(false, &["src/cart.ts".to_owned()]));
    }
}
