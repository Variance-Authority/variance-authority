//! What each import brings in by itself: the code that would not have loaded
//! without it, in the test file where that is the most.
//!
//! An import owns what it dominates in the graph one test file loaded, whether
//! or not a case entered it: `distill` asks what was loaded for nothing, and
//! this asks what one import costs. A module two imports bring in is neither's.

use std::collections::{HashMap, HashSet};

use napi_derive::napi;
use rayon::prelude::*;

use crate::distill_gather::DistillRecords;
use crate::distill_own::{walk, way_in, DistillGraph, FileGraph, Scratch, Scratches};
use crate::distill_rank::{ranked, Ranked, IMPORT};
use crate::distill_read::{Names, Record};

/// One static import and what it alone brings in.
#[napi(object)]
pub struct DistillBrought {
    pub importer: String,
    pub imported: String,
    /// The lines it alone brings in, in the test file where they are the most.
    pub lines: f64,
    /// The modules those lines are in.
    pub modules: u32,
    /// The test files it brings something into.
    pub files: u32,
}

/// Every static import that owns something, the most lines first. The list stays here and is read by the page.
#[napi]
pub struct DistillBrings {
    names: Vec<String>,
    /// Ids index `names`.
    rows: Vec<(Edge, (Owned, u32))>,
}

#[napi]
impl DistillBrings {
    /// The imports from place `from` on.
    /// bound: at most `limit`
    #[napi(catch_unwind)]
    pub fn brought(&self, from: u32, limit: u32) -> Vec<DistillBrought> {
        self.rows.iter().skip(from as usize).take(limit as usize).map(|((importer, imported), ((lines, modules), files))| DistillBrought {
            importer: self.names[*importer as usize].clone(),
            imported: self.names[*imported as usize].clone(),
            lines: *lines as f64,
            modules: *modules,
            files: *files,
        }).collect()
    }
}

/// An import: who writes it, and what it lands on.
type Edge = (u32, u32);
/// Lines, then the modules they are in: the larger reading of two is the one with more lines.
type Owned = (u64, u32);

#[napi]
impl DistillRecords {
    /// Every static import that alone brings a recorded line into some test file. `beside` names, for each
    /// record, what its runner loads next to every test file: what those load no import owns there. Neither the
    /// imports written in such a file nor those in a test file are named.
    /// bound: `beside` is the setup files each runner's config names
    #[napi(catch_unwind)]
    pub fn brings(&mut self, graph: DistillGraph, beside: Vec<Vec<String>>) -> napi::Result<DistillBrings> {
        let graph = FileGraph::new(&graph, &mut self.paths).map_err(napi::Error::from_reason)?;
        if beside.len() != self.records.len() {
            return Err(napi::Error::from_reason(format!("{} records were given {} lists of setup files", self.records.len(), beside.len())));
        }
        let beside: Vec<Vec<u32>> = beside.iter().map(|files| files.iter().filter_map(|file| self.paths.id(file)).collect()).collect();
        // A test file two records hold is one test file, read against each.
        let mut work: Vec<(u32, u32)> = self.records.iter().enumerate()
            .flat_map(|(at, record)| record.tests.iter().map(move |file| (*file, at as u32)))
            .collect();
        work.sort_unstable();
        work.dedup();
        let work: Vec<&[(u32, u32)]> = work.chunk_by(|a, b| a.0 == b.0).collect();
        let records = &self.records;
        let scratches = Scratches::new(self.paths.len());
        // Summed per worker and then together, by maximum and by count: the answer does not depend on how the work was split.
        let brought = work
            .par_iter()
            .with_min_len(16)
            .fold(HashMap::<Edge, (Owned, u32)>::new, |mut sums, held| {
                let mut owned: Vec<(Edge, Owned)> = Vec::new();
                for (file, record) in held.iter().map(|(file, record)| (*file, *record as usize)) {
                    scratches.with(|scratch| owned_by(&records[record], &graph, file, &beside[record], scratch, &mut owned));
                }
                owned.sort_unstable_by(|a, b| a.0.cmp(&b.0).then(b.1.cmp(&a.1)));
                owned.dedup_by_key(|(edge, _)| *edge);
                for (edge, owned) in owned {
                    add(&mut sums, edge, (owned, 1));
                }
                sums
            })
            .reduce(HashMap::new, |left, right| {
                let (mut into, from) = if left.len() < right.len() { (right, left) } else { (left, right) };
                for (edge, sum) in from {
                    add(&mut into, edge, sum);
                }
                into
            });
        let own: HashSet<u32> = beside.iter().flatten().copied().chain(work.iter().map(|held| held[0].0)).collect();
        let mut rows: Vec<(Edge, (Owned, u32))> = brought.into_iter().filter(|((importer, _), _)| !own.contains(importer)).collect();
        let spill = |((importer, imported), ((lines, _), files)): &(Edge, (Owned, u32))| Ranked {
            kind: IMPORT, importer: self.paths.name(*importer), imported: self.paths.name(*imported), lazy: false, lines: *lines, files: *files as usize,
        };
        rows.sort_unstable_by(|a, b| ranked(&spill(a), &spill(b)));
        let mut names = Names::default();
        for ((importer, imported), _) in &mut rows {
            *importer = names.id(&self.paths, *importer);
            *imported = names.id(&self.paths, *imported);
        }
        Ok(DistillBrings { names: names.names, rows })
    }
}

fn add(sums: &mut HashMap<Edge, (Owned, u32)>, edge: Edge, (owned, files): (Owned, u32)) {
    let sum = sums.entry(edge).or_insert(((0, 0), 0));
    sum.0 = sum.0.max(owned);
    sum.1 += files;
}

/// Each static import that is the one way into a file `root` loaded, with what that file dominates.
fn owned_by(record: &Record, graph: &FileGraph, root: u32, beside: &[u32], scratch: &mut Scratch, into: &mut Vec<(Edge, Owned)>) {
    walk(record, graph, root, beside, scratch);
    let mut sums: Vec<Owned> = scratch.nodes.iter()
        .map(|file| record.row_of(*file).and_then(|row| row.lines).map_or((0, 0), |lines| (u64::from(lines), 1)))
        .collect();
    // Postorder: a file is summed before the one that dominates it, and the root, node 0, comes last.
    for node in scratch.order.iter().map(|node| *node as usize).filter(|node| *node != 0) {
        let (lines, modules) = sums[node];
        let over = &mut sums[scratch.dominators.idom(node) as usize];
        *over = (over.0 + lines, over.1 + modules);
        if lines == 0 {
            continue;
        }
        let Some(way) = way_in(scratch, node).filter(|way| *way != 0) else { continue };
        let edge = (scratch.nodes[way as usize], scratch.nodes[node]);
        if graph.imports(edge.0).contains(&edge.1) {
            into.push((edge, sums[node]));
        }
    }
}
