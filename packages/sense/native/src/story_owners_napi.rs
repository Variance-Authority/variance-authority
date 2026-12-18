//! The story answers TypeScript asks one at a time, each from the one owner the addon's own readings call: what holds
//! on some sides' readings and on none of the rest ([`crate::story_compare::steady`]), a region's coordinate and the
//! region that draws it ([`crate::story_places`]), and a note as a call of no known instance says it
//! ([`crate::story_compare_said::unrendered`]).

// compass: variance-authority.reach.story

use std::rc::Rc;

use napi_derive::napi;
use rustc_hash::FxHashMap;

use crate::story_compare::steady;
use crate::story_compare_read::Ordered;
use crate::story_places::{coordinates_of, drawers_of, Region};

/// The positions of the sides that hold some things, and those things.
#[napi(object)]
pub struct SteadyGroup {
    pub sides: Vec<u32>,
    pub keys: Vec<String>,
}

/// What [`story_steady`] answers: the groups in the order each was first met, and the things some side holds on some
/// of its readings only.
#[napi(object)]
pub struct Steady {
    pub held: Vec<SteadyGroup>,
    pub unsteady: Vec<String>,
}

/// What every reading of some sides holds and no reading of the rest, of `sides`, each a side's readings, each the
/// keys it holds in the order it reached them.
/// bound: the readings of one case the caller already holds
#[napi(catch_unwind)]
pub fn story_steady(sides: Vec<Vec<Vec<String>>>) -> Steady {
    let mut ids: FxHashMap<String, u32> = FxHashMap::default();
    let mut keys: Vec<String> = Vec::new();
    let reads: Vec<Vec<Ordered>> = sides
        .into_iter()
        .map(|side| {
            side.into_iter()
                .map(|read| {
                    let mut ordered = Ordered::default();
                    for key in read {
                        let next = keys.len() as u32;
                        let id = *ids.entry(key).or_insert_with_key(|key| {
                            keys.push(key.clone());
                            next
                        });
                        ordered.add(id);
                    }
                    ordered
                })
                .collect()
        })
        .collect();
    let (held, unsteady) = steady(&reads, |read| read);
    let named = |of: Vec<u32>| of.into_iter().map(|key| keys[key as usize].clone()).collect();
    Steady {
        held: held.into_iter().map(|(sides, of)| SteadyGroup { sides: sides.into_iter().map(|at| at as u32).collect(), keys: named(of) }).collect(),
        unsteady: named(unsteady),
    }
}

/// One module's regions by name and structure.
fn regions(names: Vec<String>, paths: Vec<String>) -> Vec<Region> {
    let kind: Rc<str> = Rc::from("");
    names.into_iter().zip(paths).map(|(name, path)| Region { kind: kind.clone(), name: Rc::from(name), path: Rc::from(path), lines: None }).collect()
}

/// Each region's coordinate in `file`, of one module's regions by ordinal.
/// bound: one module's regions
#[napi(catch_unwind)]
pub fn story_region_coordinates(file: String, names: Vec<String>, paths: Vec<String>) -> Vec<String> {
    coordinates_of(&file, &regions(names, paths)).iter().map(|coordinate| coordinate.to_string()).collect()
}

/// The ordinal of the region that draws each region of one module.
/// bound: one module's regions
#[napi(catch_unwind)]
pub fn story_region_drawers(names: Vec<String>, paths: Vec<String>) -> Vec<u32> {
    drawers_of(&regions(names, paths)).into_iter().map(|at| at as u32).collect()
}

/// Each note as a call of no known instance says it.
/// bound: the notes the caller already holds
#[napi(catch_unwind)]
pub fn story_unrendered(notes: Vec<String>) -> Vec<String> {
    notes.iter().map(|note| crate::story_compare_said::unrendered(note).into_owned()).collect()
}
