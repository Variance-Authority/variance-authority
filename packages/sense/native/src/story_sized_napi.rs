//! `variance story --growth` for families whose calls were handed no list, as TypeScript reaches it: the stories asked
//! about read in parallel, each region's visits counted by the region's place in the record beside them, the stories
//! grouped by test family ([`crate::story_regions::family`]), and each family's sizes and grown regions read by
//! [`crate::story_sized`]. Only the grown regions cross, and the rounds whose time grew where their visits did not
//! ([`crate::story_hidden`]).

// compass: variance-authority.reach.story

use std::path::Path;
use std::sync::Arc;

use napi_derive::napi;
use rayon::prelude::*;
use rustc_hash::FxHashMap;

use crate::record_layout::LAYOUT;
use crate::story_amplifiers::EVALUATING;
use crate::story_amplifiers_napi::{named, AmplifiedFunction};
use crate::story_file;
use crate::story_hidden::{clock, hidden, rounds, Rounds};
use crate::story_regions::{family, records_of, upward, Family, Module, Regions};
use crate::story_sized::{sized, Unsized};

/// A region as one record holds it: by its record among those beside the stories, the record's module row, its ordinal
/// and the ordinal of its function's entry.
type Held = (u32, u32, u32, u32);

/// One whole story read: its visits and its timed rounds by region, its family, the modules it placed and the files it
/// could not.
type Counted = (FxHashMap<Held, u64>, FxHashMap<Held, Rounds>, Family, Vec<(u32, Arc<Module>)>, Vec<String>);

/// One story of a family: its place among the stories asked about, its visits and timed rounds by region identity, and
/// the files it could not place.
type Member = (u32, FxHashMap<u32, u64>, FxHashMap<u32, Rounds>, Vec<String>);

/// A region whose visits grew faster than the family's size.
#[napi(object)]
pub struct SizedRegion {
    /// The function the region is in.
    pub function: AmplifiedFunction,
    /// The region's path within its function, `for#0/body`.
    pub path: String,
    pub start_line: Option<u32>,
    pub slope: f64,
    /// Its visits, story by story, in the family's order.
    pub visits: Vec<f64>,
}

/// A round whose time grew with the rounds while its visits did not: cost where no probe is.
#[napi(object)]
pub struct HiddenRegion {
    /// The function the round is in.
    pub function: AmplifiedFunction,
    /// The round's path within its function, `for#0/body`, or `entry` where each round is a call.
    pub path: String,
    pub start_line: Option<u32>,
    /// The log-log slope of a round's milliseconds against the rounds: 1 where the loop's time makes the square.
    pub slope: f64,
    /// The family's stories the round was read in, by their place among the stories asked about.
    pub stories: Vec<u32>,
    /// Its rounds, story by story, in the order of `stories`.
    pub rounds: Vec<f64>,
    /// Its milliseconds a round, story by story, in the order of `stories`.
    pub time: Vec<f64>,
}

/// One test family of whole stories, its sizes read from its tape.
#[napi(object)]
pub struct SizedFamily {
    /// The family's stories, by their place among the stories asked about.
    pub stories: Vec<u32>,
    /// Each story's size, the smallest one; empty where the family has none.
    pub sizes: Vec<f64>,
    /// How many regions moved with the size: the walks it was read from.
    pub along: u32,
    /// Why the family has no size, where it has none: `few`, `unshared`, `narrow` or `unplaced`.
    pub without: Option<String>,
    /// Whether its size was read: not where fewer than two of its stories were to be sized.
    pub asked: bool,
    pub grown: Vec<SizedRegion>,
    /// Read whether or not the family has a size: a round's own count is its axis.
    pub hidden: Vec<HiddenRegion>,
}

/// The families of `stories`, each with its sizes and grown regions read from the stories `sizing` says, every story
/// where it is absent, and the rounds of all of them whose time grew; a family of one story left out.
/// bound: out, one row a family of two stories or more and the regions grown in it; in, one path per case the flags match, the list `listStories` already holds in JS
#[napi(catch_unwind)]
pub fn story_sized(stories: Vec<String>, sizing: Option<Vec<bool>>) -> napi::Result<Vec<SizedFamily>> {
    let sizing = sizing.unwrap_or_default();
    let (directories, records) = records_of(&stories).map_err(napi::Error::from_reason)?;
    let regions = Regions::each(&records).map_err(napi::Error::from_reason)?;
    // Each whole story's visits by region, and its family.
    let counted: Vec<Option<Counted>> = stories
        .par_iter()
        .map(|path| {
            let path = Path::new(path);
            let directory = directories.binary_search(&path.parent()?).ok()?;
            let story = story_file::decode(&std::fs::read(path).ok()?).ok()?;
            let key = family(&story.header)?;
            // A tape cut short is not its test's whole work. A file the record holds no functions for, such as a
            // dependency's, loses its own regions; where every story of the family lost the same ones, the walks
            // elsewhere still say the size, which the family checks.
            if story.partial {
                return None;
            }
            let length: usize = story.rows.iter().map(|(_, count)| *count as usize).sum();
            let mut tape: Vec<u64> = vec![0; length];
            // Where each region was first and last visited, for the time of its rounds.
            let mut ends: Vec<(u32, u32)> = vec![(u32::MAX, 0); length];
            for (at, visit) in story.visits.iter().enumerate() {
                let index = *visit as u32 as usize;
                if let Some(count) = (*visit & EVALUATING == 0).then(|| tape.get_mut(index)).flatten() {
                    *count += 1;
                    let (first, last) = &mut ends[index];
                    *first = (*first).min(at as u32);
                    *last = at as u32;
                }
            }
            let time = clock(&story);
            let mut timed: FxHashMap<Held, Rounds> = FxHashMap::default();
            let mut visits: FxHashMap<Held, u64> = FxHashMap::default();
            let mut modules = Vec::new();
            let mut unplaced = Vec::new();
            let mut base = 0;
            for (id, count) in &story.rows {
                let Some(module) = regions[directory].module(id, *count) else {
                    unplaced.push(id.clone());
                    base += *count as usize;
                    continue;
                };
                for ordinal in 0..*count {
                    let seen = tape[base + ordinal as usize];
                    if seen > 0 {
                        let held = (directory as u32, module.row, ordinal, module.around[ordinal as usize]);
                        visits.insert(held, seen);
                        let (first, last) = ends[base + ordinal as usize];
                        if let Some(read) = time.as_ref().and_then(|time| rounds(seen, first as usize, last as usize, time)) {
                            timed.insert(held, read);
                        }
                    }
                }
                base += *count as usize;
                modules.push((directory as u32, module));
            }
            unplaced.sort_unstable();
            Some((visits, timed, key, modules, unplaced))
        })
        .collect();
    // One region two records hold is one region: keyed by its file, its text and its ordinal.
    let mut identities: FxHashMap<((&str, &str), u32), u32> = FxHashMap::default();
    let mut held: Vec<Held> = Vec::new();
    let mut families: FxHashMap<Family, Vec<Member>> = FxHashMap::default();
    let mut modules: FxHashMap<(u32, u32), Arc<Module>> = FxHashMap::default();
    for (story, (visits, timed, key, read, unplaced)) in counted.into_iter().enumerate().filter_map(|(story, one)| Some((story, one?))) {
        let mut identity = |(directory, row, ordinal, entry): Held| {
            let next = held.len() as u32;
            *identities.entry((regions[directory as usize].identity(row), ordinal)).or_insert_with(|| {
                held.push((directory, row, ordinal, entry));
                next
            })
        };
        let visits = visits.into_iter().map(|(region, seen)| (identity(region), seen)).collect();
        let timed = timed.into_iter().map(|(region, read)| (identity(region), read)).collect();
        families.entry(key).or_default().push((story as u32, visits, timed, unplaced));
        for (directory, module) in read {
            modules.entry((directory, module.row)).or_insert(module);
        }
    }
    // The regions each region is written inside that ran, nearest first: up its owners, through the functions it is in.
    let around = |region: u32| -> Vec<u32> {
        let (directory, row, ordinal, _) = held[region as usize];
        let Some(module) = modules.get(&(directory, row)) else { return Vec::new() };
        let file = regions[directory as usize].identity(row);
        upward(&module.owner, ordinal).skip(1).filter_map(|at| identities.get(&(file, at)).copied()).collect()
    };
    let compares = |(directory, row, _, entry): Held| modules.get(&(directory, row)).is_some_and(|module| module.compares[entry as usize]);
    let mut families: Vec<Vec<Member>> = families.into_values().filter(|family| family.len() > 1).collect();
    families.sort_unstable_by_key(|family| family[0].0);
    Ok(families
        .into_iter()
        .map(|family| {
            // A file placed in one story and not in another, or at another text, takes its regions from some stories only.
            let alike = |members: &[&Member]| members.iter().all(|(_, _, _, unplaced)| *unplaced == members[0].3);
            let every: Vec<&Member> = family.iter().collect();
            // Every story's rounds are timed, a call handed a list or not: the clock does not read the list.
            let hidden = if alike(&every) {
                let timed: Vec<FxHashMap<u32, Rounds>> = every.iter().map(|(_, _, timed, _)| timed.clone()).collect();
                let order: Vec<u32> = every.iter().map(|(story, _, _, _)| *story).collect();
                hidden_in(&timed, around).into_iter().map(|(region, slope, readings)| hidden_region(&regions, held[region as usize], slope, &readings, &order)).collect()
            } else {
                Vec::new()
            };
            let members: Vec<&Member> = family.iter().filter(|(story, _, _, _)| sizing.get(*story as usize).copied().unwrap_or(true)).collect();
            let order: Vec<u32> = members.iter().map(|(story, _, _, _)| *story).collect();
            if members.len() < 2 {
                return SizedFamily { stories: order, sizes: Vec::new(), along: 0, without: None, asked: false, grown: Vec::new(), hidden };
            }
            let visits: Vec<FxHashMap<u32, u64>> = members.iter().map(|(_, visits, _, _)| visits.clone()).collect();
            match if alike(&members) { sized(&visits, &around) } else { Err(Unsized::Unplaced) } {
                Ok(found) => SizedFamily {
                    stories: order,
                    sizes: found.sizes,
                    along: found.along as u32,
                    without: None,
                    asked: true,
                    // A sort's comparator runs n log n times whatever the sort is handed, and so does what is written inside it:
                    // the handed-list reading leaves both out.
                    grown: found.grown.into_iter().filter(|grown| !compares(held[grown.region as usize]) && !around(grown.region).into_iter().any(|up| compares(held[up as usize]))).map(|grown| region(&regions, held[grown.region as usize], grown.slope, grown.visits)).collect(),
                    hidden,
                },
                Err(why) => SizedFamily {
                    stories: order,
                    sizes: Vec::new(),
                    along: 0,
                    without: Some(match why { Unsized::Few => "few", Unsized::Unshared => "unshared", Unsized::Narrow => "narrow", Unsized::Unplaced => "unplaced" }.to_owned()),
                    asked: true,
                    grown: Vec::new(),
                    hidden,
                },
            }
        })
        .collect())
}

/// The rounds of one family, a map a story, whose time grew while their visits did not, with the slope and each
/// story's reading, the steepest first. A round run in some stories only is not read. Of a marked round inside another,
/// only the inner is kept: the outer's time is the inner's, and the inner is nearer the work.
fn hidden_in(stories: &[FxHashMap<u32, Rounds>], around: impl Fn(u32) -> Vec<u32>) -> Vec<(u32, f64, Vec<Rounds>)> {
    let Some(first) = stories.first() else { return Vec::new() };
    let mut marked: Vec<(u32, f64, Vec<Rounds>)> = first
        .keys()
        .filter_map(|region| {
            let readings: Vec<Rounds> = stories.iter().map(|story| story.get(region).copied()).collect::<Option<_>>()?;
            Some((*region, hidden(&readings)?, readings))
        })
        .collect();
    let outer: rustc_hash::FxHashSet<u32> = marked.iter().flat_map(|(region, _, _)| around(*region)).collect();
    marked.retain(|(region, _, _)| !outer.contains(region));
    marked.sort_by(|one, other| other.1.total_cmp(&one.1).then(one.0.cmp(&other.0)));
    marked
}

/// The round `held` as a row names it.
fn hidden_region(regions: &[Regions], held: Held, slope: f64, readings: &[Rounds], stories: &[u32]) -> HiddenRegion {
    let named = region(regions, held, slope, Vec::new());
    HiddenRegion {
        function: named.function,
        path: named.path,
        start_line: named.start_line,
        slope,
        stories: stories.to_vec(),
        rounds: readings.iter().map(|one| one.rounds).collect(),
        time: readings.iter().map(|one| one.time).collect(),
    }
}

/// The region `held` as a row names it.
fn region(regions: &[Regions], (directory, row, ordinal, entry): Held, slope: f64, visits: Vec<u64>) -> SizedRegion {
    let regions = &regions[directory as usize];
    let (coverage, text) = (regions.coverage.unwrap(), regions.text.unwrap());
    let block = regions.block((row, ordinal)).unwrap();
    let start = coverage.block_start[block];
    SizedRegion {
        function: named(regions, (row, entry)),
        path: text.at(coverage.block_path[block]).to_owned(),
        start_line: (start != LAYOUT.coverage.no_line).then_some(start),
        slope,
        visits: visits.into_iter().map(|visits| visits as f64).collect(),
    }
}
