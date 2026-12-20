//! What one story says the functions it stopped at were handed, for `variance grow --values`: every `handed` and
//! `returned` note by the place it stands on, and the places whose notes a folded loop holds out of order. The route
//! is walked here, so only the notes leave.

// compass: variance-authority.reach.story

use napi_derive::napi;
use rustc_hash::{FxHashMap, FxHashSet};

use crate::story_answer::drawn;
use crate::story_read_napi::{placed, Placed};
use crate::story_route::{Drawing, Route, Stop};
use crate::story_view::numbered;

/// The notes of one place, keyed `file\0name\0startLine` as `placeKey` in `grow-values-read.ts` keys it.
#[napi(object)]
pub struct HandedAt {
    pub key: String,
    pub notes: Vec<String>,
}

/// What one story says the functions it stopped at were handed.
#[napi(object)]
pub struct StoryHanded {
    /// Whether the story dropped visits or notes, or lost a page.
    pub partial: bool,
    /// Whether the case ran in two or more pages, each numbering its instances and objects from one.
    pub pages: bool,
    /// Each place two of whose steps one folded loop holds, so its notes stand by step and not in the order said.
    pub unordered: Vec<String>,
    /// Every place it stopped at, in the order first stopped at, with its `handed` and `returned` notes.
    pub handed: Vec<HandedAt>,
}

/// The handed notes of the story at `path`, its route drawn whole or, where `said`, for what was said at it.
/// bound: the notes one story kept, one row a place it stopped at
#[napi(catch_unwind)]
pub fn story_handed(path: String, root: String, said: bool) -> napi::Result<StoryHanded> {
    placed(&path, |regions, Placed { story, modules }| {
        let (route, _, _) = drawn(regions, &story, &modules, &root, if said { Drawing::Said } else { Drawing::Whole });
        handed_of(&route)
    })
}

/// What `route` says the functions it stopped at were handed.
fn handed_of(route: &Route) -> StoryHanded {
    let mut handed: Vec<HandedAt> = Vec::new();
    let mut at: FxHashMap<String, usize> = FxHashMap::default();
    let mut loops: FxHashMap<String, FxHashSet<usize>> = FxHashMap::default();
    let mut unordered: Vec<String> = Vec::new();
    let mut seen: FxHashSet<String> = FxHashSet::default();
    for line in numbered(route) {
        let Some(Stop::Place { place, said, .. }) = line.stop else { continue };
        let start = place.lines.map_or_else(|| "undefined".to_owned(), |(start, _)| start.to_string());
        let key = format!("{}\0{}\0{start}", place.file, place.name);
        // A fold adds a loop's passes step by step, so a place at two steps of one loop has its notes gathered by step.
        let within = loops.entry(key.clone()).or_default();
        if line.heads.iter().any(|head| within.contains(head)) && seen.insert(key.clone()) {
            unordered.push(key.clone());
        }
        within.extend(line.heads.iter().copied());
        let row = *at.entry(key.clone()).or_insert_with(|| {
            handed.push(HandedAt { key, notes: Vec::new() });
            handed.len() - 1
        });
        for note in said.iter().flatten() {
            if note.starts_with("handed ") || note.starts_with("returned ") {
                handed[row].notes.push(note.to_string());
            }
        }
    }
    StoryHanded {
        partial: crate::story_file::lost_some(route.untaped as f64, route.unnoted as f64, route.lost),
        pages: route.documents.is_some(),
        unordered,
        handed,
    }
}

#[cfg(test)]
#[path = "story_handed_tests.rs"]
mod tests;
