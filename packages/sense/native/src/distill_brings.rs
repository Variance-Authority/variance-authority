//! What each import brings in by itself: the code that would not have loaded
//! without it, in the test file where that is the most.
//!
//! An import owns what it dominates in the graph one test file loaded, whether
//! or not a case entered it: `distill` asks what was loaded for nothing, and
//! this asks what one import costs. A module two imports bring in is neither's.

use std::collections::{HashMap, HashSet};
use std::sync::Mutex;

use napi::bindgen_prelude::{Float64Array, Uint32Array};
use napi_derive::napi;
use rayon::prelude::*;

use crate::distill_gather::DistillRecords;
use crate::distill_own::{walk, way_in, DistillGraph, FileGraph, Scratch};
use crate::distill_read::{Names, Record};
use crate::order::code_unit;

/// The static imports that own something, by importer and then by what each imports; ids index `names`.
#[napi(object)]
pub struct DistillBrings {
    pub names: Vec<String>,
    pub importer: Uint32Array,
    pub imported: Uint32Array,
    /// The lines it alone brings in, in the test file where they are the most.
    pub lines: Float64Array,
    /// The modules those lines are in.
    pub modules: Uint32Array,
    /// The test files it brings something into.
    pub files: Uint32Array,
}

/// An import: who writes it, and what it lands on.
type Edge = (u32, u32);
/// Lines, then the modules they are in: the larger reading of two is the one with more lines.
type Owned = (u64, u32);

#[napi]
impl DistillRecords {
    /// Every static import that alone brings a recorded line into some test file. `beside` names what the
    /// runner loads next to every test file: what those load no import owns, and neither their own imports nor a
    /// test file's are named.
    #[napi(catch_unwind)]
    pub fn brings(&mut self, graph: DistillGraph, beside: Vec<String>) -> napi::Result<DistillBrings> {
        let graph = FileGraph::new(&graph, &mut self.paths).map_err(napi::Error::from_reason)?;
        let beside: Vec<u32> = beside.iter().filter_map(|file| self.paths.id(file)).collect();
        // A test file two records hold is one test file, read against each.
        let mut work: Vec<(u32, u32)> = self.records.iter().enumerate()
            .flat_map(|(at, record)| record.tests.iter().map(move |file| (*file, at as u32)))
            .collect();
        work.sort_unstable();
        work.dedup();
        let work: Vec<&[(u32, u32)]> = work.chunk_by(|a, b| a.0 == b.0).collect();
        let size = self.paths.len();
        let records = &self.records;
        // One scratch per worker thread, taken by the thread that runs the reading: never contended.
        let scratches: Vec<Mutex<Option<Scratch>>> = (0..rayon::current_num_threads().max(1)).map(|_| Mutex::new(None)).collect();
        // Summed per worker and then together, by maximum and by count: the answer does not depend on how the work was split.
        let brought = work
            .par_iter()
            .with_min_len(16)
            .fold(HashMap::<Edge, (Owned, u32)>::new, |mut sums, held| {
                let slot = rayon::current_thread_index().unwrap_or(0) % scratches.len();
                let mut scratch = scratches[slot].lock().unwrap_or_else(|poisoned| poisoned.into_inner());
                let scratch = scratch.get_or_insert_with(|| Scratch::new(size));
                let mut owned: Vec<(Edge, Owned)> = Vec::new();
                for (file, record) in held.iter() {
                    owned_by(&records[*record as usize], &graph, *file, &beside, scratch, &mut owned);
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
        let own: HashSet<u32> = beside.iter().copied().chain(work.iter().map(|held| held[0].0)).collect();
        let mut rows: Vec<(Edge, (Owned, u32))> = brought.into_iter().filter(|((importer, _), _)| !own.contains(importer)).collect();
        let name = |id: u32| self.paths.name(id);
        rows.sort_unstable_by(|((a, x), _), ((b, y), _)| code_unit(name(*a), name(*b)).then_with(|| code_unit(name(*x), name(*y))));
        let mut names = Names::default();
        let mut column = |pick: fn(&Edge) -> u32| rows.iter().map(|(edge, _)| names.id(&self.paths, pick(edge))).collect::<Vec<u32>>();
        let (importer, imported) = (column(|edge| edge.0), column(|edge| edge.1));
        Ok(DistillBrings {
            names: names.names,
            importer: Uint32Array::new(importer),
            imported: Uint32Array::new(imported),
            lines: Float64Array::new(rows.iter().map(|(_, ((lines, _), _))| *lines as f64).collect()),
            modules: Uint32Array::new(rows.iter().map(|(_, ((_, modules), _))| *modules).collect()),
            files: Uint32Array::new(rows.iter().map(|(_, (_, files))| *files).collect()),
        })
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
