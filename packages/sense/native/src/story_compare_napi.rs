//! `compareReadings` in `story/compare.ts` as TypeScript reaches it: each side's stories read with the regions the
//! record beside each holds, compared ([`crate::story_compare`]), and only the comparison crosses, as JSON.

// compass: variance-authority.reach.story

use std::path::{Path, PathBuf};
use std::rc::Rc;
use std::sync::Arc;

use napi_derive::napi;
use rustc_hash::FxHashMap;

use crate::record_coverage::Coverage;
use crate::story_compare::{compare, Side};
use crate::story_compare_read::{Reading, Told};
use crate::story_regions::path_of;
use crate::story_places::{regions_of, Region};
use crate::story_read_napi::record_of;
use crate::story_regions::Regions;

/// One side of a comparison: what to call it, and the stories its readings are written in.
#[napi(object)]
pub struct ComparedSide {
    pub name: String,
    pub paths: Vec<String>,
}

/// The `Comparison` of the sides named, in the order given, as JSON; `root` is the checkout files are shown from.
/// bound: one comparison — differences between the sides, and counts of the rest
#[napi(catch_unwind)]
pub fn story_compare(root: String, sides: Vec<ComparedSide>) -> napi::Result<String> {
    let directory = |path: &str| Path::new(path).parent().map(Path::to_path_buf).unwrap_or_default();
    let mut records: Vec<(PathBuf, Arc<Option<Coverage>>)> = Vec::new();
    for path in sides.iter().flat_map(|side| &side.paths) {
        let directory = directory(path);
        if !records.iter().any(|(each, _)| *each == directory) {
            let record = record_of(&directory)?;
            records.push((directory, record));
        }
    }
    let regions: Vec<Regions> = records.iter().map(|(_, record)| Regions::new(record.as_ref().as_ref())).collect::<Result<_, _>>().map_err(napi::Error::from_reason)?;
    let mut known: FxHashMap<(usize, String, u32), Option<Rc<Vec<Region>>>> = FxHashMap::default();
    let mut read = |path: &str| -> napi::Result<Reading> {
        let bytes = std::fs::read(path).map_err(|error| napi::Error::from_reason(format!("{path}: {error}")))?;
        let story = crate::story_file::decode(&bytes).map_err(napi::Error::from_reason)?;
        let at = records.iter().position(|(each, _)| *each == directory(path)).unwrap_or_default();
        let held = story
            .rows
            .iter()
            .map(|(id, count)| {
                known
                    .entry((at, id.clone(), *count))
                    .or_insert_with(|| regions[at].module(id, *count).map(|module| Rc::new(regions_of(&regions[at], &module))))
                    .clone()
            })
            .collect();
        let files = story.rows.iter().map(|(id, _)| path_of(id).to_owned()).collect();
        Ok(Reading { told: Told::of(story), files, regions: held })
    };
    let sides: Vec<Side> = sides
        .iter()
        .map(|side| Ok(Side { name: side.name.clone(), readings: side.paths.iter().map(|path| read(path)).collect::<napi::Result<_>>()? }))
        .collect::<napi::Result<_>>()?;
    serde_json::to_string(&compare(&root, &sides)).map_err(|error| napi::Error::from_reason(error.to_string()))
}

/// What each line said means in another run, as [`crate::story_compare`] reads it.
/// bound: the lines the caller holds
#[napi(catch_unwind)]
pub fn story_said_across_runs(said: Vec<String>) -> Vec<String> {
    said.iter().map(|said| crate::story_compare_said::across_runs(said)).collect()
}
