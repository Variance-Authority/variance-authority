//! The one reader of stories: `story/decode.ts` and the readings in
//! `story/*.ts` ask it for a story's visits, for the regions its rows stand for
//! in the record beside it, and for the walks `--growth` and `--repeats` make.
//! A row the record does not hold is given no regions, and is never matched by
//! guess.

// compass: variance-authority.reach.story

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::SystemTime;

use napi::bindgen_prelude::{Buffer, Float64Array, Int32Array, Uint32Array, Uint8Array};
use napi_derive::napi;

use crate::record_layout::LAYOUT;
use crate::record_coverage::Coverage;
use crate::story_regions::{record_beside, record_file, Module, Regions, Tree};
use crate::story_amplifiers;
use crate::story_file;
use crate::story_walks::{self, Loop};

fn failed(error: impl ToString) -> napi::Error {
    napi::Error::from_reason(error.to_string())
}

/// The record a reading last read, by its file, size and time written: every story beside one record asks for it in
/// turn, and decoding it is most of what a reading of one story costs.
type Kept = (PathBuf, u64, Option<SystemTime>, Arc<Option<Coverage>>);
static LAST: Mutex<Option<Kept>> = Mutex::new(None);

/// The record beside the story directory `directory`, decoded once while it is unchanged.
fn record_of(directory: &Path) -> napi::Result<Arc<Option<Coverage>>> {
    let Some(file) = record_file(directory) else { return Ok(Arc::new(None)) };
    let stat = std::fs::metadata(&file).ok().map(|meta| (meta.len(), meta.modified().ok()));
    let mut last = LAST.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    if let (Some((len, written)), Some((kept, size, time, record))) = (stat, last.as_ref()) {
        if *kept == file && *size == len && *time == written {
            return Ok(Arc::clone(record));
        }
    }
    let record = Arc::new(record_beside(directory).map_err(napi::Error::from_reason)?);
    *last = stat.map(|(len, written)| (file, len, written, Arc::clone(&record)));
    Ok(record)
}

/// A story as it was written: its header's JSON, with `before` and `stamped` taken out, and its visits.
#[napi(object)]
pub struct DecodedStory {
    pub header: String,
    pub before: Int32Array,
    pub visits: Int32Array,
    pub stamps: Option<Float64Array>,
}

/// The story `bytes` hold, or why they hold none.
/// bound: one story, the bytes the caller already read
#[napi(catch_unwind)]
pub fn decode_story(bytes: Buffer) -> napi::Result<DecodedStory> {
    let story = story_file::decode(&bytes).map_err(napi::Error::from_reason)?;
    Ok(DecodedStory {
        header: serde_json::to_string(&story.header).map_err(failed)?,
        before: story.before.into(),
        visits: story.visits.into(),
        stamps: story.stamps.map(Float64Array::from),
    })
}

/// The header's JSON of the story at `path`, and how many visits its case made, read without its visits.
#[napi(object)]
pub struct StoryHeader {
    pub header: String,
    pub visits: f64,
}

/// What the story at `path` says of itself: listing a directory of stories must not cost the sum of them.
#[napi(catch_unwind)]
pub fn story_header(path: String) -> napi::Result<StoryHeader> {
    let (header, visits) = story_file::header_of(Path::new(&path)).map_err(napi::Error::from_reason)?;
    Ok(StoryHeader { header: serde_json::to_string(&header).map_err(failed)?, visits: visits as f64 })
}

/// One module's regions by ordinal, in columns: `-1` where a region has no owner or no line.
#[napi(object)]
pub struct ModuleRegions {
    pub kind: Uint8Array,
    pub name: Vec<String>,
    pub path: Vec<String>,
    pub owner: Int32Array,
    pub start_line: Int32Array,
    pub end_line: Int32Array,
}

/// For each of the rows `ids` and `counts` name, the regions the record beside the story directory `directory` holds
/// for it, `None` for a row it holds no module of that text and size for.
/// bound: the rows of one story the caller has not read yet, as many as it hands
#[napi(catch_unwind)]
pub fn story_regions(directory: String, ids: Vec<String>, counts: Uint32Array) -> napi::Result<Vec<Option<ModuleRegions>>> {
    let record = record_of(Path::new(&directory))?;
    let regions = Regions::new(record.as_ref().as_ref()).map_err(napi::Error::from_reason)?;
    Ok(ids.iter().zip(counts.iter()).map(|(id, count)| regions.module(id, *count).map(|module| columns(&regions, &module))).collect())
}

fn columns(regions: &Regions, module: &Module) -> ModuleRegions {
    let (coverage, text) = (regions.coverage.unwrap(), regions.text.unwrap());
    let blocks = module.block.iter().map(|block| *block as usize);
    let line = |line: u32| if line == LAYOUT.coverage.no_line { -1 } else { line as i32 };
    ModuleRegions {
        kind: blocks.clone().map(|block| coverage.block_kind[block]).collect::<Vec<u8>>().into(),
        name: blocks.clone().map(|block| text.at(coverage.block_name[block]).to_owned()).collect(),
        path: blocks.clone().map(|block| text.at(coverage.block_path[block]).to_owned()).collect(),
        owner: module.owner.iter().map(|owner| if *owner == u32::MAX { -1 } else { *owner as i32 }).collect::<Vec<i32>>().into(),
        start_line: blocks.clone().map(|block| line(coverage.block_start[block])).collect::<Vec<i32>>().into(),
        end_line: blocks
            .map(|block| if coverage.block_start[block] == LAYOUT.coverage.no_line { -1 } else { line(coverage.block_end[block]) })
            .collect::<Vec<i32>>()
            .into(),
    }
}

/// The story at `path` read with the record beside it: its visits, and each row's module where the record holds it.
struct Placed {
    story: story_file::Story,
    modules: Vec<Option<std::sync::Arc<Module>>>,
}

fn placed<T>(path: &str, then: impl FnOnce(&Regions, Placed) -> T) -> napi::Result<T> {
    let path = Path::new(path);
    let bytes = std::fs::read(path).map_err(|error| failed(format!("{}: {error}", path.display())))?;
    let story = story_file::decode(&bytes).map_err(napi::Error::from_reason)?;
    let record = path.parent().map(record_of).transpose()?.unwrap_or_default();
    let regions = Regions::new(record.as_ref().as_ref()).map_err(napi::Error::from_reason)?;
    let modules = story.rows.iter().map(|(id, count)| regions.module(id, *count)).collect();
    Ok(then(&regions, Placed { story, modules }))
}

/// The calls of a story that were handed a list, in columns: the open each began at, its entry as a story row and an
/// ordinal, then each region its work went into
/// with the visits it made there, as a story row and an ordinal, the call's regions ending at `ends`.
#[napi(object)]
pub struct GrowthCalls {
    pub open: Uint32Array,
    pub entry_row: Uint32Array,
    pub entry: Uint32Array,
    pub ends: Uint32Array,
    pub row: Uint32Array,
    pub ordinal: Uint32Array,
    pub visits: Uint32Array,
}

/// The calls of the story at `path` that `opens`, tape positions of the visits that were handed a list, began. A region's
/// work is charged to the function it is in, a callback's to the function it is written in, since the call handed the
/// list pays for what its callback does, and a comparator's to none: a sort compares more often than it has items.
/// A call runs from its entry to its return as the stack walk of `story_amplifiers` reads it, and where the tape kept
/// everything, a call still open runs to its end.
/// bound: the calls of one story the caller named by its handed notes
#[napi(catch_unwind)]
pub fn story_growth(path: String, opens: Uint32Array) -> napi::Result<GrowthCalls> {
    placed(&path, |regions, Placed { story, modules }| {
        let (places, shapes, _, _) = regions.places(&story.rows);
        let mut charged = Vec::new();
        let mut at = Vec::new();
        for (row, ((_, count), module)) in story.rows.iter().zip(&modules).enumerate() {
            let base = charged.len();
            let entries = module.as_ref().map(|module| tree(regions, module).charged());
            for ordinal in 0..*count {
                at.push((row as u32, ordinal));
                let entry = entries.as_ref().and_then(|entries| u32::try_from(entries[ordinal as usize]).ok());
                charged.push(entry.and_then(|entry| places[base + entry as usize]).map(|place| place.function));
            }
        }
        let header = &story.header;
        let whole = header.get("untaped").and_then(serde_json::Value::as_u64).unwrap_or(0) == 0 && header.get("lost").and_then(serde_json::Value::as_bool) != Some(true);
        let (_, walked) = story_amplifiers::walk(&story.visits, &places, &shapes);
        let calls = story_walks::growth_calls(&story.visits, &charged, &walked, &opens, whole);
        GrowthCalls {
            open: calls.open.into(),
            entry_row: calls.entry.iter().map(|region| at[*region as usize].0).collect::<Vec<u32>>().into(),
            entry: calls.entry.iter().map(|region| at[*region as usize].1).collect::<Vec<u32>>().into(),
            ends: calls.ends.into(),
            row: calls.regions.iter().map(|region| at[*region as usize].0).collect::<Vec<u32>>().into(),
            ordinal: calls.regions.iter().map(|region| at[*region as usize].1).collect::<Vec<u32>>().into(),
            visits: calls.visits.into(),
        }
    })
}

/// A loop whose every round made some of the same visits: its body by story row and ordinal, and the time it repeated most.
#[napi(object)]
pub struct RepeatedLoop {
    pub row: u32,
    pub ordinal: u32,
    pub rounds: u32,
    pub same: u32,
    pub again: f64,
    pub fewest: u32,
    pub most: u32,
}

/// The loops, and the callbacks, of the story at `path` whose rounds made some of the same visits. A loop is read from
/// one time it is reached to the time it is left: where a region around it, or after it in its function and outside
/// it, is visited.
/// bound: the loops of one story that repeated, one row a loop the record holds
#[napi(catch_unwind)]
pub fn story_repeats(path: String) -> napi::Result<Vec<RepeatedLoop>> {
    placed(&path, |regions, Placed { story, modules }| {
        let mut home: Vec<u32> = Vec::new();
        let mut loops: Vec<(u32, u32, Vec<u32>, u32, u32)> = Vec::new();
        for (row, ((_, count), module)) in story.rows.iter().zip(&modules).enumerate() {
            let base = home.len() as u32;
            match module {
                Some(module) => {
                    let tree = tree(regions, module);
                    home.extend((0..*count).map(|region| base + tree.around(region)));
                    loops.extend(tree.loops().into_iter().map(|(body, within, leaves)| {
                        (base + body, base + within, leaves.into_iter().map(|each| base + each).collect(), row as u32, body)
                    }));
                }
                None => home.extend(base..base + count),
            }
        }
        let read: Vec<Loop> = loops.iter().map(|(body, within, leaves, _, _)| Loop { body: *body, within: *within, leaves }).collect();
        story_walks::repeated_rounds(&story.visits, &home, &read)
            .into_iter()
            .zip(&loops)
            .filter_map(|(rounds, (_, _, _, row, ordinal))| {
                rounds.map(|rounds| RepeatedLoop { row: *row, ordinal: *ordinal, rounds: rounds.rounds, same: rounds.same, again: rounds.again, fewest: rounds.fewest, most: rounds.most })
            })
            .collect()
    })
}

/// A module's regions as the walks read them.
fn tree<'a>(regions: &Regions<'a>, module: &Module) -> Tree<'a> {
    let (coverage, text) = (regions.coverage.unwrap(), regions.text.unwrap());
    let blocks = || module.block.iter().map(|block| *block as usize);
    Tree {
        name: blocks().map(|block| text.at(coverage.block_name[block])).collect(),
        path: blocks().map(|block| text.at(coverage.block_path[block])).collect(),
        looped: blocks().map(|block| LAYOUT.coverage.block_kinds[coverage.block_kind[block] as usize] == "loop").collect(),
        owner: module.owner.clone(),
    }
}
