//! `variance story --growth` for families whose calls were handed no list, as TypeScript reaches it: the stories asked
//! about read in parallel, each region's visits counted by the region's place in the record beside them, the stories
//! grouped by test family ([`crate::story_regions::family`]), and each family's sizes and grown regions read by
//! [`crate::story_sized`]. Only the grown regions cross.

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
use crate::story_regions::{family, record_beside, Family, Module, Regions};
use crate::story_sized::{sized, Unsized};

/// A region as one record holds it: by its record among those beside the stories, the record's module row, its ordinal
/// and the ordinal of its function's entry.
type Held = (u32, u32, u32, u32);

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
    pub grown: Vec<SizedRegion>,
}

/// The families of `stories`, each with its sizes and grown regions, a family of one story left out.
/// bound: out, one row a family of two stories or more and the regions grown in it; in, one path per case the flags match, the list `listStories` already holds in JS
#[napi(catch_unwind)]
pub fn story_sized(stories: Vec<String>) -> napi::Result<Vec<SizedFamily>> {
    let mut directories: Vec<&Path> = stories.iter().filter_map(|story| Path::new(story).parent()).collect();
    directories.sort_unstable();
    directories.dedup();
    let records = directories.iter().map(|directory| record_beside(directory)).collect::<Result<Vec<_>, _>>().map_err(napi::Error::from_reason)?;
    let regions = records.iter().map(|record| Regions::new(record.as_ref())).collect::<Result<Vec<_>, _>>().map_err(napi::Error::from_reason)?;
    // Each whole story's visits by region, and its family.
    let counted: Vec<Option<(FxHashMap<Held, u64>, Family, Vec<(u32, Arc<Module>)>, Vec<String>)>> = stories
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
            let mut tape: Vec<u64> = vec![0; story.rows.iter().map(|(_, count)| *count as usize).sum()];
            for visit in &story.visits {
                if let Some(count) = (*visit & EVALUATING == 0).then(|| tape.get_mut(*visit as u32 as usize)).flatten() {
                    *count += 1;
                }
            }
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
                        visits.insert((directory as u32, module.row, ordinal, module.around[ordinal as usize]), seen);
                    }
                }
                base += *count as usize;
                modules.push((directory as u32, module));
            }
            unplaced.sort_unstable();
            Some((visits, key, modules, unplaced))
        })
        .collect();
    // One region two records hold is one region: keyed by its file, its text and its ordinal.
    let mut identities: FxHashMap<((&str, &str), u32), u32> = FxHashMap::default();
    let mut held: Vec<Held> = Vec::new();
    let mut families: FxHashMap<Family, Vec<(u32, FxHashMap<u32, u64>, Vec<String>)>> = FxHashMap::default();
    let mut modules: FxHashMap<(u32, u32), Arc<Module>> = FxHashMap::default();
    for (story, (visits, key, read, unplaced)) in counted.into_iter().enumerate().filter_map(|(story, one)| Some((story, one?))) {
        let visits = visits
            .into_iter()
            .map(|((directory, row, ordinal, entry), seen)| {
                let next = held.len() as u32;
                let identity = *identities.entry((regions[directory as usize].identity(row), ordinal)).or_insert_with(|| {
                    held.push((directory, row, ordinal, entry));
                    next
                });
                (identity, seen)
            })
            .collect();
        families.entry(key).or_default().push((story as u32, visits, unplaced));
        for (directory, module) in read {
            modules.entry((directory, module.row)).or_insert(module);
        }
    }
    // The regions each region is written inside that ran, nearest first: up its owners, through the functions it is in.
    let around = |region: u32| -> Vec<u32> {
        let (directory, row, ordinal, _) = held[region as usize];
        let Some(module) = modules.get(&(directory, row)) else { return Vec::new() };
        let file = regions[directory as usize].identity(row);
        let mut up = Vec::new();
        let mut at = module.owner[ordinal as usize];
        // A record's owners form a tree; one that loops stops after as many steps as there are regions.
        for _ in 0..module.owner.len() {
            if at == u32::MAX {
                break;
            }
            up.extend(identities.get(&(file, at)).copied());
            at = module.owner[at as usize];
        }
        up
    };
    let compares = |(directory, row, _, entry): Held| modules.get(&(directory, row)).is_some_and(|module| module.compares[entry as usize]);
    let mut families: Vec<Vec<(u32, FxHashMap<u32, u64>, Vec<String>)>> = families.into_values().filter(|family| family.len() > 1).collect();
    families.sort_unstable_by_key(|family| family[0].0);
    Ok(families
        .into_iter()
        .map(|family| {
            // A file placed in one story and not in another, or at another text, takes its regions from some stories only.
            let alike = family.iter().all(|(_, _, unplaced)| *unplaced == family[0].2);
            let (order, visits): (Vec<u32>, Vec<FxHashMap<u32, u64>>) = family.into_iter().map(|(story, visits, _)| (story, visits)).unzip();
            match if alike { sized(&visits, &around) } else { Err(Unsized::Unplaced) } {
                Ok(found) => SizedFamily {
                    stories: order,
                    sizes: found.sizes,
                    along: found.along as u32,
                    without: None,
                    // A sort's comparator runs n log n times whatever the sort is handed, and so does what is written inside it:
                    // the handed-list reading leaves both out.
                    grown: found.grown.into_iter().filter(|grown| !compares(held[grown.region as usize]) && !around(grown.region).into_iter().any(|up| compares(held[up as usize]))).map(|grown| region(&regions, held[grown.region as usize], grown.slope, grown.visits)).collect(),
                },
                Err(why) => SizedFamily {
                    stories: order,
                    sizes: Vec::new(),
                    along: 0,
                    without: Some(match why { Unsized::Few => "few", Unsized::Unshared => "unshared", Unsized::Narrow => "narrow", Unsized::Unplaced => "unplaced" }.to_owned()),
                    grown: Vec::new(),
                },
            }
        })
        .collect())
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
