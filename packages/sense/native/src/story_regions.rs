//! Where a story's regions sit: each story row matched to the record row beside it that holds the same path, text and
//! region count, never a guess, and each region placed in its function. Every story reader places regions here.

// compass: variance-authority.reach.story

use std::path::Path;
use std::sync::{Arc, Mutex};

use rustc_hash::FxHashMap;

use crate::journey_columns::FileFrame;
use crate::record_coverage::{self, Coverage};
use crate::record_layout::LAYOUT;
use crate::story_amplifiers::{Place, Shape};

/// A function within one record: its module row and its entry's ordinal.
pub(crate) type Within = (u32, u32);

/// A test family: one test at each of its parameters, by its file, its project and the first line of the test body that
/// ran, as the story's header names them. `it.each` runs one body at one line, where two tests of a file never share one.
pub(crate) type Family = (String, Option<String>, u64);


/// Each story row's module, by its id and region count, as the first story to name it found it.
type Known = Mutex<FxHashMap<(String, u32), Option<Arc<Module>>>>;

/// A module's regions as the walk reads them, by ordinal: each region's function by its entry's ordinal, and of a
/// function's entry whether it is written in a call and the entry of the function it is written inside (`u32::MAX` for none).
pub(crate) struct Module {
    pub row: u32,
    pub around: Vec<u32>,
    pub callback: Vec<bool>,
    /// Whether each region's function is a sort's comparator: see [`Shape::compares`].
    pub compares: Vec<bool>,
    outer: Vec<u32>,
    /// Each region's owner by ordinal, `u32::MAX` for none.
    pub owner: Vec<u32>,
    /// Each region's block row in the record.
    pub block: Vec<u32>,
    /// Whether each region is where an await returns.
    pub resume: Vec<bool>,
}

/// One module's regions by ordinal, as the record holds them.
pub(crate) struct Tree<'a> {
    pub name: Vec<&'a str>,
    /// The structure inside the declaration: `entry` on a function's own region.
    pub path: Vec<&'a str>,
    pub looped: Vec<bool>,
    /// The region around each, `u32::MAX` on the module's own.
    pub owner: Vec<u32>,
}

impl Tree<'_> {
    fn entry(&self, region: u32) -> bool {
        self.path[region as usize] == "entry"
    }

    /// The entry of the function `region` is in, or the module's own region where it is in none.
    pub fn around(&self, region: u32) -> u32 {
        let mut last = region;
        for at in upward(&self.owner, region) {
            last = at;
            if self.entry(at) {
                break;
            }
        }
        last
    }

    /// The loops and the callbacks the module holds: each body, the function it is in, and the regions whose visit says
    /// it was left. Regions are numbered as they are written, so one written before the loop and not around it is either
    /// in its condition, seen in every round, or reached again only through a region around it.
    pub fn loops(&self) -> Vec<(u32, u32, Vec<u32>)> {
        let count = self.name.len() as u32;
        let mut held: Vec<Vec<u32>> = vec![Vec::new(); count as usize];
        for region in 0..count {
            held[self.around(region) as usize].push(region);
        }
        let mut loops = Vec::new();
        for region in 0..count {
            let owner = self.owner[region as usize];
            if owner == u32::MAX || !(self.looped[region as usize] || (self.entry(region) && written_in_a_call(self.name[region as usize]))) {
                continue;
            }
            let within = self.around(owner);
            let mut leaves = vec![within];
            let mut each = owner;
            while each != within {
                leaves.push(each);
                each = self.owner[each as usize];
            }
            // Inside the loop is under its coordinate: the same declaration, and a path beneath its own.
            let inside = format!("{}/", self.path[region as usize]);
            let name = self.name[region as usize];
            leaves.extend(held[within as usize].iter().filter(|each| **each > region && !(self.name[**each as usize] == name && self.path[**each as usize].starts_with(&inside))));
            loops.push((region, within, leaves));
        }
        loops
    }
}

/// The record file a story directory `X.stories` sits beside, `X.bin`, the inverse of `storyDirectory` in
/// `story/directory.ts`, or none when the directory is not named so.
pub(crate) fn record_file(directory: &Path) -> Option<std::path::PathBuf> {
    let name = directory.file_name().and_then(|name| name.to_str()).and_then(|name| name.strip_suffix(".stories"))?;
    Some(directory.with_file_name(format!("{name}.bin")))
}

/// The local record beside `X.bin`, `X.local.bin`: the runs over uncommitted edits.
pub(crate) fn local_file(record: &Path) -> std::path::PathBuf {
    record.with_extension("local.bin")
}

/// The regions a story directory's stories ran, read: the commits' record beside it, and after it the regions of the
/// runs over uncommitted edits. A story names the text it ran, so it is placed in the record that holds that text;
/// `None` where there is neither. A local record another build wrote holds nothing here.
pub(crate) fn record_beside(directory: &Path) -> Result<Option<Coverage>, String> {
    let Some(file) = record_file(directory) else { return Ok(None) };
    let read = |file: &Path| match FileFrame::open(file)? {
        Some(mut frame) => record_coverage::from_file(&mut frame),
        None => Ok(None),
    };
    let local = read(&local_file(&file)).unwrap_or_default();
    Ok(match (read(&file)?, local) {
        (Some(mut commits), Some(local)) => {
            commits.add_regions_of(&local);
            Some(commits)
        }
        (commits, local) => commits.or(local),
    })
}

/// The directories `stories` sit in, sorted and each once, and the record beside each, read.
pub(crate) fn records_of(stories: &[String]) -> Result<(Vec<&Path>, Vec<Option<Coverage>>), String> {
    let mut directories: Vec<&Path> = stories.iter().filter_map(|story| Path::new(story).parent()).collect();
    directories.sort_unstable();
    directories.dedup();
    let records = directories.iter().map(|directory| record_beside(directory)).collect::<Result<_, _>>()?;
    Ok((directories, records))
}

/// `from` and the regions around it, nearest first, up `owner` (`u32::MAX` for none). A record's owners form a tree;
/// one that loops stops after as many steps as there are regions.
pub(crate) fn upward(owner: &[u32], from: u32) -> impl Iterator<Item = u32> + '_ {
    std::iter::successors(Some(from), |&at| owner.get(at as usize).copied().filter(|&up| up != u32::MAX)).take(owner.len() + 1)
}

/// A record's regions, read once and shared by every story beside it.
pub(crate) struct Regions<'a> {
    pub coverage: Option<&'a Coverage>,
    pub text: Option<record_coverage::Text<'a>>,
    rows: FxHashMap<&'a str, Vec<u32>>,
    known: Known,
}

impl<'a> Regions<'a> {
    /// The regions of each of `records`, in their order.
    pub(crate) fn each(records: &'a [Option<Coverage>]) -> Result<Vec<Self>, String> {
        records.iter().map(|record| Self::new(record.as_ref())).collect()
    }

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
    pub(crate) fn places(&self, rows: &[(String, u32)]) -> (Vec<Option<Place>>, Vec<Shape>, Vec<Within>, Vec<String>) {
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
                        callbacks.push((module.callback[entry as usize], module.compares[entry as usize]));
                        outer.push((module.row, module.outer[entry as usize]));
                        functions.len() as u32 - 1
                    });
                    let owner = module.owner[ordinal as usize];
                    Place { function, entry: entry == ordinal, owner: (owner != u32::MAX).then_some(base + owner), resume: module.resume[ordinal as usize] }
                }));
            }
        }
        let shapes = callbacks.into_iter().zip(&outer).map(|((callback, compares), outer)| Shape { callback, enclosing: index.get(outer).copied(), compares }).collect();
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
            let compares = tree.name.iter().map(|name| a_comparator(name)).collect();
            let outer = tree.owner.iter().map(|up| if *up == u32::MAX { u32::MAX } else { around[*up as usize] }).collect();
            let owner = tree.owner;
            let resume = blocks().map(|block| LAYOUT.coverage.block_kinds[coverage.block_kind[block] as usize] == "resume").collect();
            return Some(Module { row: *row, around, callback, compares, outer, owner, block: at, resume });
        }
        None
    }

    /// A module row's path and the digest of its text: the same in every record that holds that text.
    pub(crate) fn identity(&self, row: u32) -> (&'a str, &'a str) {
        let (coverage, text) = (self.coverage.unwrap(), self.text.unwrap());
        (text.at(coverage.module_path[row as usize]), text.at(coverage.module_source[row as usize]))
    }

    /// The block of module row `row` at `ordinal`.
    pub(crate) fn block(&self, (row, ordinal): Within) -> Option<usize> {
        self.coverage?.blocks(row as usize).find(|block| self.coverage.unwrap().block_ordinal[*block] == ordinal)
    }
}

/// Whether a function by `name` is written in a call, `.arg<n>`. One handed over by its name is a declaration like any
/// other, and nothing on the tape says what ran it.
pub(crate) fn written_in_a_call(name: &str) -> bool {
    name.rsplit_once(".arg").is_some_and(|(_, digits)| !digits.is_empty() && digits.bytes().all(|byte| byte.is_ascii_digit()))
}

/// Whether a function named `name` is a sort's comparator: see [`Shape::compares`].
pub(crate) fn a_comparator(name: &str) -> bool {
    // JavaScript's sorts, and Rust's slice sorts with rayon's parallel ones, by comparator or by key.
    matches!(
        name.rsplit('/').next(),
        Some(
            "sort.arg0"
                | "toSorted.arg0"
                | "sort_by.arg0"
                | "sort_unstable_by.arg0"
                | "sort_by_key.arg0"
                | "sort_unstable_by_key.arg0"
                | "par_sort_by.arg0"
                | "par_sort_unstable_by.arg0"
                | "par_sort_by_key.arg0"
                | "par_sort_unstable_by_key.arg0"
        )
    )
}

/// The path and the text digest a story row's id names, as `ID` in `test-selection/module-id.cts` reads it and
/// `digestOfSha256` spells the digest; the whole id and no digest where it names none.
fn id_parts(id: &str) -> (&str, Option<String>) {
    match id_digest(id) {
        Some((path, hex)) => (path, Some(format!("v1:{}", &hex[..hex.len().min(32)]))),
        None => (id, None),
    }
}

/// The path a story row's id names, or the whole id where it names no digest: `pathOf` in `module-id.cts`.
pub(crate) fn path_of(id: &str) -> &str {
    id_digest(id).map_or(id, |(path, _)| path)
}

/// `ID` in `module-id.cts`, `^(.+)@([~=]?)([0-9a-f]+)$`: the path and the hex digest a row's id names.
pub(crate) fn id_digest(id: &str) -> Option<(&str, &str)> {
    let (path, digest) = id.rsplit_once('@')?;
    let digest = digest.strip_prefix(['~', '=']).unwrap_or(digest);
    let line = |text: &str| text.contains(['\n', '\r', '\u{2028}', '\u{2029}']);
    (!path.is_empty() && !line(path) && !digest.is_empty() && digest.bytes().all(|byte| matches!(byte, b'0'..=b'9' | b'a'..=b'f'))).then_some((path, digest))
}

/// The family of the story whose header is `header`: the file its test body is written in, its project and the line of
/// that body that ran first, a hook's lines passed over. `None` where the header names no such line. A JavaScript test
/// body is in the story's file; a Rust test's in the file its header names as `body`, as a crate's tests all tell of
/// its root: by the root alone, tests of different files entered at one line would read as one body at several sizes.
pub(crate) fn family(header: &serde_json::Map<String, serde_json::Value>) -> Option<Family> {
    let lines = header.get("lines")?.as_array()?;
    let first = lines
        .iter()
        .filter_map(|line| line.as_array())
        .filter(|line| line.get(3).and_then(serde_json::Value::as_u64) != Some(1))
        .filter_map(|line| Some((line.first()?.as_u64()?, line.get(1)?.as_u64()?)))
        .min()?;
    let text = |key: &str| header.get(key).and_then(serde_json::Value::as_str).map(str::to_owned);
    Some((text("body").or_else(|| text("file"))?, text("project"), first.1))
}
