//! Every package's scope counted in one pass over the tree.
//!
//! `variance coverage --packages` and `variance view` count each package twice:
//! over its own files, and over everything its seeds reach along the imports.
//! Each count is a sum of per-file columns — the size the parse stored, whether
//! the file is product source, whether a suite recorded it, whether the harness
//! reaches it — so the files stay here and only the sums cross. Ownership is one
//! pass over the tree; each package's walk reuses one visited column, stamped
//! with the package, so nothing is cleared between walks.

// compass: variance-authority.reach.source-index

use std::path::Path;

use napi_derive::napi;
use rayon::prelude::*;

use super::{Graph, SourceTree};
use crate::order::code_unit;
use crate::package_owners::{by_directory, nearest};
use crate::product_source::product_source;
use crate::segment::NONE;
use crate::stored::partition;

/// One directory to count: a package, or a directory the root config declares entry points for.
#[napi(object)]
pub struct EntryToScope {
    pub directory: String,
    /// Its declared entry-point patterns; absent seeds it from every file under it.
    pub patterns: Option<Vec<String>>,
}

/// What the scopes are counted over: the directories, and the sets the records name.
#[napi(object)]
pub struct ScopesToCount {
    /// The checkout, absolute: a file under a `dist` or `node_modules` it sits in is no product source.
    pub root: String,
    pub packages: Vec<EntryToScope>,
    /// The files the harness reaches, as `beforeReach` walks them from what every test rests on.
    pub harness: Vec<String>,
    /// The files a suite runs as tests, which no package's source holds.
    pub tests: Vec<String>,
    /// The files a suite recorded, tests left out, each with its count in the four columns below.
    pub recorded: Vec<String>,
    pub regions: Vec<u32>,
    pub run: Vec<u32>,
    pub older: Vec<u32>,
    pub not_known: Vec<u32>,
}

/// Product source files added up: how many, their lines and bytes, the regions the instrument would cut.
#[napi(object)]
#[derive(Clone, Default, Debug, PartialEq)]
pub struct SizeSum {
    pub files: u32,
    pub lines: f64,
    pub bytes: f64,
    pub regions: f64,
    /// Files whose parse had a diagnostic, so no region count.
    pub uncut: u32,
}

/// One scope counted.
#[napi(object)]
#[derive(Clone, Default, Debug, PartialEq)]
pub struct ScopeCount {
    /// Product source files with a size, test files included.
    pub held: u32,
    /// Of `held`, those no suite runs as a test.
    pub files: u32,
    /// Product source no suite recorded that the harness reaches.
    pub before: SizeSum,
    /// Product source no suite recorded and the harness does not reach.
    pub unloaded: SizeSum,
    /// The recorded files' columns, added over the scope.
    pub regions: f64,
    pub run: f64,
    pub older: f64,
    pub not_known: f64,
}

/// One directory: its own files and everything they reach, or why it has neither.
#[napi(object)]
#[derive(Debug, PartialEq)]
pub struct PackageScope {
    pub directory: String,
    /// `entrypoints` or `directory`.
    pub seeds: String,
    /// Declared patterns that matched no file.
    pub unmatched: Option<Vec<String>>,
    pub missed: Option<String>,
    pub own: Option<ScopeCount>,
    pub uses: Option<ScopeCount>,
}

/// Every directory counted, and which recorded files are in their owner's own scope.
#[napi(object)]
pub struct CountedScopes {
    pub packages: Vec<PackageScope>,
    /// One per recorded file: whether the directory that owns it reaches it from its own seeds.
    pub owned_in_scope: Vec<bool>,
}

#[napi]
impl SourceTree {
    /// Count every directory's own scope and the scope it reaches, in one pass.
    /// bound: one row per directory asked, and one flag per recorded file the caller names
    #[napi(catch_unwind)]
    pub fn package_scopes(&self, asked: ScopesToCount) -> napi::Result<CountedScopes> {
        let columns = [asked.regions.len(), asked.run.len(), asked.older.len(), asked.not_known.len()];
        if columns.iter().any(|&length| length != asked.recorded.len()) {
            return Err(napi::Error::from_reason(format!("each recorded file needs one count in each column: {} files, columns of {columns:?}", asked.recorded.len())));
        }
        let graph = &self.graph;
        let Some(index) = graph.index.as_ref() else {
            return Err(napi::Error::from_reason("the source tree was not drawn from a source index, so it holds no file's size"));
        };
        let product = products(graph, &asked.root);
        let sizes = sizes_of(graph, index.layers(), &product);
        let counted = count(graph, &sizes, &asked);
        Ok(CountedScopes { packages: counted.packages, owned_in_scope: counted.owned_in_scope })
    }
}

/// A product file's stored size: bytes, lines, and regions or `NONE` when the parse had a diagnostic.
pub(crate) type Size = (u32, u32, u32);

pub(crate) struct Counted {
    pub packages: Vec<PackageScope>,
    pub owned_in_scope: Vec<bool>,
}

/// Each file of the tree, read under the checkout at `root`.
fn products(graph: &Graph, root: &str) -> Vec<bool> {
    let root = Path::new(root);
    (0..graph.nodes() as u32).into_par_iter().map(|id| product_source(&root.join(graph.path(id)).to_string_lossy())).collect()
}

/// Each product file's size, as its newest record's parse stored it; `None` where none did.
fn sizes_of(graph: &Graph, layers: &[crate::compact::Layer], product: &[bool]) -> Vec<Option<Size>> {
    let keys = crate::chain_lookup::ParseKeys::new(layers);
    (0..graph.nodes() as u32).into_par_iter().map(|id| {
        if !product[id as usize] { return None }
        size_at(layers, &keys, graph.path(id)).map(|(size, _)| size)
    }).collect()
}

/// One file's size as its newest record's parse stored it, and how many names
/// it exports when the parse was asked; `None` when the parse stored no size.
fn size_at(layers: &[crate::compact::Layer], keys: &crate::chain_lookup::ParseKeys, path: &str) -> Option<(Size, Option<u32>)> {
    let (_, at) = crate::chain_lookup::record(layers, path)?;
    let (layer, row) = keys.of(at, path)?;
    let parses = &layers[layer].parses;
    let (bytes, lines, blocks) = (parses.bytes.at(row), parses.lines.at(row), parses.blocks.at(row));
    let exports = crate::compact::flag(parses.exports_present, row).then(|| parses.exports.range(row).len() as u32);
    (bytes != NONE && lines != NONE).then_some(((bytes, lines, blocks), exports))
}

/// The files under `directory`, a run of ids because the paths are sorted; every file for the root.
fn under(graph: &Graph, directory: &str) -> std::ops::Range<u32> {
    if directory.is_empty() || directory == "." { return 0..graph.nodes() as u32 }
    let prefix = format!("{}/", directory.trim_end_matches('/'));
    let lo = partition(graph.nodes(), |row| code_unit(graph.path(row as u32), &prefix).is_lt());
    let hi = partition(graph.nodes(), |row| {
        let path = graph.path(row as u32);
        code_unit(path, &prefix).is_lt() || path.starts_with(&prefix)
    });
    lo as u32..hi as u32
}

/// What one node adds to a count.
struct Columns<'a> {
    sizes: &'a [Option<Size>],
    tests: Vec<bool>,
    harness: Vec<bool>,
    recorded: Vec<u32>,
    asked: &'a ScopesToCount,
}

impl Columns<'_> {
    fn add(&self, into: &mut ScopeCount, id: u32) {
        let at = self.recorded[id as usize];
        if at != NONE {
            let at = at as usize;
            let column = |values: &[u32]| f64::from(values[at]);
            into.regions += column(&self.asked.regions);
            into.run += column(&self.asked.run);
            into.older += column(&self.asked.older);
            into.not_known += column(&self.asked.not_known);
        }
        let Some((bytes, lines, blocks)) = self.sizes[id as usize] else { return };
        into.held += 1;
        if self.tests[id as usize] { return }
        into.files += 1;
        if at != NONE { return }
        let sum = if self.harness[id as usize] { &mut into.before } else { &mut into.unloaded };
        sum.files += 1;
        sum.lines += f64::from(lines);
        sum.bytes += f64::from(bytes);
        if blocks == NONE { sum.uncut += 1 } else { sum.regions += f64::from(blocks) }
    }
}

/// Every directory of `asked` counted over `sizes`.
pub(crate) fn count(graph: &Graph, sizes: &[Option<Size>], asked: &ScopesToCount) -> Counted {
    let nodes = graph.nodes();
    let flags = |paths: &[String]| {
        let mut flags = vec![false; nodes];
        for id in paths.iter().filter_map(|path| graph.id(path)) { flags[id as usize] = true }
        flags
    };
    let mut recorded = vec![NONE; nodes];
    for (at, id) in asked.recorded.iter().enumerate().filter_map(|(at, path)| Some((at, graph.id(path)?))) { recorded[id as usize] = at as u32 }
    let columns = Columns { sizes, tests: flags(&asked.tests), harness: flags(&asked.harness), recorded, asked };

    let directories = by_directory(asked.packages.iter().map(|entry| entry.directory.as_str()));
    let owners: Vec<u32> = (0..nodes as u32).into_par_iter().map(|id| nearest(&directories, graph.path(id)).unwrap_or(NONE)).collect();

    // A visited column per rayon job, stamped with the package walking it, so none is cleared between walks.
    let walked: Vec<(PackageScope, Vec<u32>)> = asked.packages.par_iter().enumerate().map_init(
        || (vec![NONE; nodes], Vec::new()),
        |(seen, queue), (package, entry)| scope_of(graph, &columns, &owners, package as u32, entry, seen, queue),
    ).collect();

    let mut owned_in_scope = vec![false; asked.recorded.len()];
    let packages = walked.into_iter().map(|(scope, owned)| {
        for at in owned { owned_in_scope[at as usize] = true }
        scope
    }).collect();
    Counted { packages, owned_in_scope }
}

/// One directory's walk: its own count, the count of everything it reaches, and the recorded files it owns among them.
fn scope_of(graph: &Graph, columns: &Columns, owners: &[u32], package: u32, entry: &EntryToScope, seen: &mut [u32], queue: &mut Vec<u32>) -> (PackageScope, Vec<u32>) {
    let mut scope = PackageScope { directory: entry.directory.clone(), seeds: "directory".to_owned(), unmatched: None, missed: None, own: None, uses: None };
    queue.clear();
    match seeds_of(graph, entry, queue) {
        Err(missed) => {
            scope.missed = Some(missed);
            return (scope, Vec::new());
        }
        Ok(unmatched) => {
            if unmatched.is_some() { scope.seeds = "entrypoints".to_owned() }
            scope.unmatched = unmatched;
        }
    }
    let (mut own, mut uses, mut owned) = (ScopeCount::default(), ScopeCount::default(), Vec::new());
    reach(graph, queue, seen, package, |id| {
        columns.add(&mut uses, id);
        if owners[id as usize] == package {
            columns.add(&mut own, id);
            let at = columns.recorded[id as usize];
            if at != NONE { owned.push(at) }
        }
    });
    scope.own = Some(own);
    scope.uses = Some(uses);
    (scope, owned)
}

/// Where a directory's walk starts, pushed onto `queue`: its declared entry
/// points, or every file under it. `Ok` carries the patterns that matched no
/// file, `None` when none were declared; `Err` says the index holds nothing under it.
fn seeds_of(graph: &Graph, entry: &EntryToScope, queue: &mut Vec<u32>) -> Result<Option<Vec<String>>, String> {
    let directory = if entry.directory == "." { "" } else { entry.directory.as_str() };
    let files = under(graph, directory);
    if files.is_empty() {
        return Err(format!("the source index holds no file under \"{}\"; spell the directory from the repository root", entry.directory));
    }
    let Some(patterns) = &entry.patterns else {
        queue.extend(files);
        return Ok(None);
    };
    let paths: Vec<&str> = files.clone().map(|id| graph.path(id)).collect();
    let starts = crate::entrypoints::starts(directory, patterns, &paths);
    let unmatched = patterns.iter().zip(&starts).filter(|(_, at)| at.is_empty()).map(|(pattern, _)| pattern.clone()).collect();
    queue.extend(starts.into_iter().flatten().map(|at| files.start + at as u32));
    Ok(Some(unmatched))
}

/// Visit every file `queue`'s seeds reach along the imports, each once: `seen`
/// holds `stamp` for a file already queued, so one column serves many walks.
fn reach(graph: &Graph, queue: &mut Vec<u32>, seen: &mut [u32], stamp: u32, mut visit: impl FnMut(u32)) {
    // Marked as it is queued, so a file is queued once however many import it.
    queue.retain(|&id| std::mem::replace(&mut seen[id as usize], stamp) != stamp);
    let mut head = 0;
    while head < queue.len() {
        let id = queue[head];
        head += 1;
        visit(id);
        for edge in graph.forward.of(id) {
            let to = graph.forward.target[edge];
            if std::mem::replace(&mut seen[to as usize], stamp) != stamp { queue.push(to) }
        }
    }
}

#[path = "source_query_scope_listing.rs"]
mod listing;

#[cfg(test)]
#[path = "source_query_scopes_tests.rs"]
mod tests;
