//! Every package's scope counted in one pass over the tree.
//!
//! `variance coverage --packages` and `variance view` count each package twice:
//! over its own files, and over everything its seeds reach along the imports.
//! Each count is a sum of per-file columns — the size the parse stored, whether
//! the file is product source, whether a suite recorded it, whether the harness
//! reaches it — so the files stay here and only the sums cross. Ownership is one
//! pass over the tree; each package's walk reuses one visited column, stamped
//! with the package, so nothing is cleared between walks. The harness is walked
//! here too, over the same tree and the same edges, past no type import.

// compass: variance-authority.reach.source-index

use std::path::Path;

use napi_derive::napi;
use rayon::prelude::*;

use super::{Graph, SourceTree};
use crate::breadth_first::breadth_first;
use crate::package_owners::by_directory;
use crate::path::package_owner;
use crate::product_source::product_source;
use crate::segment::NONE;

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
    /// What every test rests on besides what it instrumented: the runner's
    /// config, its setup, and directories of them; walked here as `before reach`.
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
    /// Whether the tree holds any harness entry; when none, nothing is before reach and `before` is empty.
    pub harness_read: bool,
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
        let counted = count(self, &sizes, &asked);
        Ok(CountedScopes { packages: counted.packages, owned_in_scope: counted.owned_in_scope, harness_read: counted.harness_read })
    }

    /// Which of `files` the harness reaches, walked from `harness` as `packageScopes`
    /// walks it; absent when the tree holds no harness entry.
    /// bound: one flag per file the caller names
    #[napi(catch_unwind)]
    pub fn harness_reaches(&self, harness: Vec<String>, files: Vec<String>) -> Option<Vec<bool>> {
        let reached = harness_reached(self, &harness)?;
        Some(files.iter().map(|file| self.graph.id(file).is_some_and(|id| reached[id as usize])).collect())
    }
}

/// A product file's stored size: bytes, lines, and regions or `NONE` when the parse had a diagnostic.
pub(crate) type Size = (u32, u32, u32);

pub(crate) struct Counted {
    pub packages: Vec<PackageScope>,
    pub owned_in_scope: Vec<bool>,
    pub harness_read: bool,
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

/// The files under `directory` in code-unit order, as a start point names them; every file for the root.
fn under(tree: &SourceTree, directory: &str) -> Vec<u32> {
    if directory.is_empty() || directory == "." { return (0..tree.graph.nodes() as u32).collect() }
    tree.entry_ids(directory, "under")
}

/// Every file the harness rests on, walked from its entries along the imports a
/// run loads — a config's `import type` is erased before the suite runs — or
/// `None` when the tree holds no entry. An entry the tree holds no file of is a
/// `.nvmrc` or a workflow: nothing below it to walk. A directory is every file under it.
pub(crate) fn harness_reached(tree: &SourceTree, harness: &[String]) -> Option<Vec<bool>> {
    let graph = &tree.graph;
    let seeds: Vec<u32> = harness.iter().filter(|entry| !entry.is_empty()).flat_map(|entry| match graph.id(entry) {
        Some(id) => vec![id],
        None => under(tree, entry),
    }).collect();
    if seeds.is_empty() { return None }
    let mut reached = vec![false; graph.nodes()];
    breadth_first(&graph.forward.offset, &graph.forward.target, &seeds, |from, next| {
        !graph.forward.by_type(from) && !std::mem::replace(&mut reached[next as usize], true)
    });
    Some(reached)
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
pub(crate) fn count(tree: &SourceTree, sizes: &[Option<Size>], asked: &ScopesToCount) -> Counted {
    let graph = &tree.graph;
    let nodes = graph.nodes();
    let flags = |paths: &[String]| {
        let mut flags = vec![false; nodes];
        for id in paths.iter().filter_map(|path| graph.id(path)) { flags[id as usize] = true }
        flags
    };
    let mut recorded = vec![NONE; nodes];
    for (at, id) in asked.recorded.iter().enumerate().filter_map(|(at, path)| Some((at, graph.id(path)?))) { recorded[id as usize] = at as u32 }
    let harness = harness_reached(tree, &asked.harness);
    let harness_read = harness.is_some();
    let columns = Columns { sizes, tests: flags(&asked.tests), harness: harness.unwrap_or_else(|| vec![false; nodes]), recorded, asked };

    // Owned by the rule `packageOwner` asks, so the count and the rows it narrows name one owner.
    let directories = by_directory(asked.packages.iter().map(|entry| entry.directory.as_str()));
    let listed: std::collections::HashSet<String> = directories.keys().map(|directory| directory.to_string()).collect();
    let owners: Vec<u32> = (0..nodes as u32).into_par_iter().map(|id| {
        let owner = package_owner(&listed, graph.path(id));
        directories.get(if owner == "." { "" } else { owner }).copied().unwrap_or(NONE)
    }).collect();

    // A visited column per rayon job, stamped with the package walking it, so none is cleared between walks.
    let walked: Vec<(PackageScope, Vec<u32>)> = asked.packages.par_iter().enumerate().map_init(
        || (vec![NONE; nodes], Vec::new()),
        |(seen, seeds), (package, entry)| scope_of(tree, &columns, &owners, package as u32, entry, seen, seeds),
    ).collect();

    let mut owned_in_scope = vec![false; asked.recorded.len()];
    let packages = walked.into_iter().map(|(scope, owned)| {
        for at in owned { owned_in_scope[at as usize] = true }
        scope
    }).collect();
    Counted { packages, owned_in_scope, harness_read }
}

/// One directory's walk: its own count, the count of everything it reaches, and the recorded files it owns among them.
fn scope_of(tree: &SourceTree, columns: &Columns, owners: &[u32], package: u32, entry: &EntryToScope, seen: &mut [u32], seeds: &mut Vec<u32>) -> (PackageScope, Vec<u32>) {
    let mut scope = PackageScope { directory: entry.directory.clone(), seeds: "directory".to_owned(), unmatched: None, missed: None, own: None, uses: None };
    seeds.clear();
    match seeds_of(tree, entry, seeds) {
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
    reach(&tree.graph, seeds, seen, package, |id| {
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
fn seeds_of(tree: &SourceTree, entry: &EntryToScope, queue: &mut Vec<u32>) -> Result<Option<Vec<String>>, String> {
    let directory = if entry.directory == "." { "" } else { entry.directory.as_str() };
    let files = under(tree, directory);
    if files.is_empty() {
        return Err(format!("the source index holds no file under \"{}\"; spell the directory from the repository root", entry.directory));
    }
    let Some(patterns) = &entry.patterns else {
        queue.extend(files);
        return Ok(None);
    };
    let paths: Vec<&str> = files.iter().map(|&id| tree.graph.path(id)).collect();
    let starts = crate::entrypoints::starts(directory, patterns, &paths);
    let unmatched = patterns.iter().zip(&starts).filter(|(_, at)| at.is_empty()).map(|(pattern, _)| pattern.clone()).collect();
    queue.extend(starts.into_iter().flatten().map(|at| files[at as usize]));
    Ok(Some(unmatched))
}

/// Visit every file `seeds` reach along the imports, each once: `seen` holds
/// `stamp` for a file already entered, so one column serves many walks.
fn reach(graph: &Graph, seeds: &[u32], seen: &mut [u32], stamp: u32, mut visit: impl FnMut(u32)) {
    breadth_first(&graph.forward.offset, &graph.forward.target, seeds, |_, next| {
        let entered = std::mem::replace(&mut seen[next as usize], stamp) != stamp;
        if entered { visit(next) }
        entered
    });
}

#[path = "source_query_scope_listing.rs"]
mod listing;

#[cfg(test)]
#[path = "source_query_scopes_tests.rs"]
mod tests;
