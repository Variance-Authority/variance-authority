//! `variance story --amplifiers` as TypeScript reaches it: the stories asked about
//! read in parallel, each story's rows named through the regions of the record
//! beside it as `regionsOf` in `story/story-regions.ts` matches them (path, text
//! digest and region count, never a guess), its enter graph walked
//! ([`crate::story_amplifiers`]) and the story let go. Only the top rows cross.

// compass: variance-authority.reach.story

use std::path::Path;
use std::sync::{Arc, Mutex};

use napi_derive::napi;
use rayon::prelude::*;
use rustc_hash::FxHashMap;

use crate::journey_columns::FileFrame;
use crate::record_coverage::{self, Coverage};
use crate::record_layout::LAYOUT;
use crate::story_amplifiers::{self, Amplifier, Edge, Place, Read, Shape};
use crate::story_file;
use crate::story_walks::Tree;

/// A function as one record holds it: by its record among those beside the stories, the record's module row and its
/// entry's ordinal. Rows are keyed by [`Regions::identity`] instead, so two records' sightings of one function merge.
type Function = (u32, u32, u32);

/// A function within one record: its module row and its entry's ordinal.
type Within = (u32, u32);

/// One story's edges, whether it lost some of what its test ran, the files of it the record holds no regions for, and its family.
type Told = (bool, Vec<String>, Vec<Edge<Function>>, Option<Family>);

/// A test family: one test at each of its parameters, by its file, its project and the first line of the test body that
/// ran, as the story's header names them. `it.each` runs one body at one line, where two tests of a file never share one.
type Family = (String, Option<String>, u64);

/// Each story row's module, by its id and region count, as the first story to name it found it.
type Known = Mutex<FxHashMap<(String, u32), Option<Arc<Module>>>>;

/// A module's regions as the walk reads them, by ordinal: each region's function by its entry's ordinal, and of a
/// function's entry whether it is written in a call and the entry of the function it is written inside (`u32::MAX` for none).
pub(crate) struct Module {
    pub row: u32,
    pub around: Vec<u32>,
    pub callback: Vec<bool>,
    outer: Vec<u32>,
    /// Each region's owner by ordinal, `u32::MAX` for none.
    pub owner: Vec<u32>,
    /// Each region's block row in the record.
    pub block: Vec<u32>,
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
    /// Every edge with work beyond one call per caller entry, before `limit` cut them.
    pub edges: u32,
    pub found: Vec<AmplifierRow>,
}

/// The amplifiers `stories` hold, a reading's path each, `limit` rows, the most visits beyond one call per caller entry first.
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
                .into_iter()
                .map(|edge| Edge { caller: edge.caller.map(function), callee: function(edge.callee), caller_entries: edge.caller_entries, calls: edge.calls, visits: edge.visits, growing: edge.growing, uncertain: edge.uncertain, bounded: edge.bounded })
                .collect();
            Some((story.partial, unresolved, edges, family(&story.header)))
        })
        .collect();
    let unresolved = told.iter().flatten().flat_map(|(_, unresolved, _, _)| unresolved).collect::<rustc_hash::FxHashSet<_>>().len() as u32;
    let unreadable = told.iter().filter(|one| one.is_none()).count() as u32;
    let lines: Vec<Option<u32>> = told.iter().map(|one| one.as_ref().and_then(|(_, _, _, key)| key.as_ref()).map(|key| key.2 as u32)).collect();
    // A story whose header names no line of its test body is a family alone.
    let mut families: FxHashMap<Family, usize> = FxHashMap::default();
    let reads: Vec<Read<Edge<Function>>> = told
        .into_iter()
        .enumerate()
        .filter_map(|(story, one)| {
            one.map(|(partial, _, edges, key)| {
                let count = families.len();
                let family = key.map_or(stories.len() + story, |key| *families.entry(key).or_insert(count));
                Read { story, family, partial, edges }
            })
        })
        .collect();
    let (reads, functions) = story_amplifiers::merged(reads, |(directory, row, ordinal): Function| (regions[directory as usize].identity(row), ordinal));
    let rows = story_amplifiers::amplifiers(&reads);
    let named = |function: u32| {
        let (directory, row, ordinal) = functions[function as usize];
        regions[directory as usize].named((row, ordinal))
    };
    Ok(Amplifiers {
        partial: reads.iter().filter(|read| read.partial).count() as u32,
        unresolved,
        unreadable,
        edges: rows.len() as u32,
        found: rows
            .into_iter()
            .take(limit as usize)
            .map(|row: Amplifier<u32>| AmplifierRow {
                caller: row.caller.map(named),
                callee: named(row.callee),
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

/// The record file a story directory `X.stories` sits beside, `X.bin`, or none when the directory is not named so.
pub(crate) fn record_file(directory: &Path) -> Option<std::path::PathBuf> {
    let name = directory.file_name().and_then(|name| name.to_str()).and_then(|name| name.strip_suffix(".stories"))?;
    Some(directory.with_file_name(format!("{name}.bin")))
}

/// The record a story directory sits beside, `recordOfStories` in `story/directory.ts`, read; `None` where there is none.
pub(crate) fn record_beside(directory: &Path) -> Result<Option<Coverage>, String> {
    let Some(file) = record_file(directory) else { return Ok(None) };
    match FileFrame::open(&file)? {
        Some(mut frame) => record_coverage::from_file(&mut frame),
        None => Ok(None),
    }
}

/// A record's regions, read once and shared by every story beside it.
pub(crate) struct Regions<'a> {
    pub coverage: Option<&'a Coverage>,
    pub text: Option<record_coverage::Text<'a>>,
    rows: FxHashMap<&'a str, Vec<u32>>,
    known: Known,
}

impl<'a> Regions<'a> {
    pub(crate) fn new(coverage: Option<&'a Coverage>) -> Result<Self, String> {
        let text = coverage.map(Coverage::text).transpose()?;
        let mut rows: FxHashMap<&str, Vec<u32>> = FxHashMap::default();
        if let (Some(coverage), Some(text)) = (coverage, text) {
            for (row, path) in coverage.module_path.iter().enumerate() {
                rows.entry(text.at(*path)).or_default().push(row as u32);
            }
        }
        Ok(Regions { coverage, text, rows, known: Mutex::new(FxHashMap::default()) })
    }

    /// Each tape region's place, each function's shape, the functions by their index, and the paths of the rows no module matched.
    fn places(&self, rows: &[(String, u32)]) -> (Vec<Option<Place>>, Vec<Shape>, Vec<Within>, Vec<String>) {
        let mut places = Vec::new();
        let mut functions: Vec<Within> = Vec::new();
        let mut outer: Vec<Within> = Vec::new();
        let mut callbacks = Vec::new();
        let mut index: FxHashMap<Within, u32> = FxHashMap::default();
        let mut unresolved = Vec::new();
        for (id, count) in rows {
            let base = places.len() as u32;
            let module = self.module(id, *count);
            if module.is_none() {
                unresolved.push(id_parts(id).0.to_owned());
            }
            for ordinal in 0..*count {
                places.push(module.as_ref().map(|module| {
                    let entry = module.around[ordinal as usize];
                    let key = (module.row, entry);
                    let function = *index.entry(key).or_insert_with(|| {
                        functions.push(key);
                        callbacks.push(module.callback[entry as usize]);
                        outer.push((module.row, module.outer[entry as usize]));
                        functions.len() as u32 - 1
                    });
                    let owner = module.owner[ordinal as usize];
                    Place { function, entry: entry == ordinal, owner: (owner != u32::MAX).then_some(base + owner) }
                }));
            }
        }
        let shapes = callbacks.into_iter().zip(&outer).map(|(callback, outer)| Shape { callback, enclosing: index.get(outer).copied() }).collect();
        (places, shapes, functions, unresolved)
    }

    pub(crate) fn module(&self, id: &str, count: u32) -> Option<Arc<Module>> {
        let key = (id.to_owned(), count);
        if let Some(known) = self.known.lock().unwrap().get(&key) {
            return known.clone();
        }
        let found = self.matched(id, count).map(Arc::new);
        self.known.lock().unwrap().insert(key, found.clone());
        found
    }

    /// The record row of the path and text `id` names that holds `count` regions, each region's function by ordinal.
    fn matched(&self, id: &str, count: u32) -> Option<Module> {
        let (coverage, text) = (self.coverage?, self.text?);
        let (path, digest) = id_parts(id);
        for row in self.rows.get(path)? {
            let module = *row as usize;
            if digest.as_ref().is_some_and(|digest| text.at(coverage.module_source[module]) != digest) {
                continue;
            }
            let blocks = coverage.blocks(module);
            if blocks.len() != count as usize {
                continue;
            }
            let mut placed = vec![false; blocks.len()];
            let mut at = vec![0u32; blocks.len()];
            for block in blocks {
                let ordinal = coverage.block_ordinal[block] as usize;
                if ordinal >= placed.len() {
                    break;
                }
                placed[ordinal] = true;
                at[ordinal] = block as u32;
            }
            if !placed.iter().all(|placed| *placed) {
                continue;
            }
            let blocks = || at.iter().map(|block| *block as usize);
            let owner: Vec<u32> = blocks().map(|block| coverage.block_owner[block]).map(|up| if up < count { up } else { u32::MAX }).collect();
            let tree = Tree { name: blocks().map(|block| text.at(coverage.block_name[block])).collect(), path: blocks().map(|block| text.at(coverage.block_path[block])).collect(), looped: Vec::new(), owner };
            let around: Vec<u32> = (0..count).map(|region| tree.around(region)).collect();
            let callback = tree.name.iter().map(|name| written_in_a_call(name)).collect();
            let outer = tree.owner.iter().map(|up| if *up == u32::MAX { u32::MAX } else { around[*up as usize] }).collect();
            let owner = tree.owner;
            return Some(Module { row: *row, around, callback, outer, owner, block: at });
        }
        None
    }

    /// A module row's path and the digest of its text: the same in every record that holds that text.
    fn identity(&self, row: u32) -> (&'a str, &'a str) {
        let (coverage, text) = (self.coverage.unwrap(), self.text.unwrap());
        (text.at(coverage.module_path[row as usize]), text.at(coverage.module_source[row as usize]))
    }

    /// The block of module row `row` at `ordinal`.
    fn block(&self, (row, ordinal): Within) -> Option<usize> {
        self.coverage?.blocks(row as usize).find(|block| self.coverage.unwrap().block_ordinal[*block] == ordinal)
    }

    fn named(&self, function: Within) -> AmplifiedFunction {
        let (coverage, text) = (self.coverage.unwrap(), self.text.unwrap());
        let block = self.block(function).unwrap();
        let line = |line: u32| (line != LAYOUT.coverage.no_line).then_some(line);
        let start_line = line(coverage.block_start[block]);
        AmplifiedFunction {
            file: text.at(coverage.module_path[function.0 as usize]).to_owned(),
            name: text.at(coverage.block_name[block]).to_owned(),
            start_line,
            end_line: start_line.and(line(coverage.block_end[block])),
        }
    }
}

/// Whether a function by `name` is written in a call, `.arg<n>`. One handed over by its name is a declaration like any
/// other, and nothing on the tape says what ran it.
pub(crate) fn written_in_a_call(name: &str) -> bool {
    name.rsplit_once(".arg").is_some_and(|(_, digits)| !digits.is_empty() && digits.bytes().all(|byte| byte.is_ascii_digit()))
}

/// The path and the text digest a story row's id names, as `ID` in `test-selection/module-id.cts` reads it and
/// `digestOfSha256` spells the digest; the whole id and no digest where it names none.
fn id_parts(id: &str) -> (&str, Option<String>) {
    let Some((path, hex)) = id.rsplit_once('@') else { return (id, None) };
    let hex = hex.strip_prefix('~').unwrap_or(hex);
    if path.is_empty() || hex.is_empty() || !hex.bytes().all(|byte| matches!(byte, b'0'..=b'9' | b'a'..=b'f')) {
        return (id, None);
    }
    (path, Some(format!("v1:{}", &hex[..hex.len().min(32)])))
}

/// The family of the story whose header is `header`: its file, its project and the line of its test body that ran
/// first, a hook's lines passed over. `None` where the header names no such line.
fn family(header: &serde_json::Map<String, serde_json::Value>) -> Option<Family> {
    let lines = header.get("lines")?.as_array()?;
    let first = lines
        .iter()
        .filter_map(|line| line.as_array())
        .filter(|line| line.get(3).and_then(serde_json::Value::as_u64) != Some(1))
        .filter_map(|line| Some((line.first()?.as_u64()?, line.get(1)?.as_u64()?)))
        .min()?;
    let text = |key: &str| header.get(key).and_then(serde_json::Value::as_str).map(str::to_owned);
    Some((text("file")?, text("project"), first.1))
}
