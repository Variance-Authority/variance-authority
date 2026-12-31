//! What a change reaches when each importer is asked which of the moved
//! exports it uses.
//!
//! A file is entered whole or by names. Entered by names, it passes on only
//! the names an importer binds or republishes; an importer nothing can be read
//! for is entered whole. `relate/narrow.ts` walks the same way for `reach`.

// compass: variance-authority.reach

use super::{ChangeReach, RuntimeTree, EDGE_KINDS};
use crate::help_origin::{EdgeUse, Parsed};
use crate::index_chain::OpenedChain;
use crate::journey_graph::without_shadows;
use std::cell::RefCell;
use std::collections::{HashMap, HashSet, VecDeque};

/// What of a file the change moved.
#[derive(Clone, Debug, PartialEq, Eq)]
enum Held {
    Whole,
    Names(HashSet<String>),
}

/// What a file holding `held` moves in the importer that reads it by `kind`:
/// `None` when the importer uses none of it.
fn arrives(held: &Held, kind: &str, uses: impl FnOnce() -> EdgeUse) -> Option<Held> {
    let names = match held {
        Held::Names(names) if matches!(kind, "imports" | "reexports") => names,
        _ => return Some(Held::Whole),
    };
    if names.is_empty() {
        return None;
    }
    let uses = uses();
    if kind == "imports" {
        return uses.imports.is_none_or(|bound| bound.iter().any(|name| names.contains(name))).then_some(Held::Whole);
    }
    let Some(passes) = uses.reexports else { return Some(Held::Whole) };
    let mut on = HashSet::new();
    for (imported, exported) in passes {
        match (imported.as_str(), exported.as_str()) {
            ("*", "*") => on.extend(names.iter().filter(|name| *name != "default").cloned()),
            ("*", _) => { on.insert(exported); }
            _ if names.contains(&imported) => { on.insert(exported); }
            _ => {}
        }
    }
    (!on.is_empty()).then_some(Held::Names(on))
}

/// Adds `more` to what a file holds, and says whether that is news.
fn grew(held: &mut Option<Held>, more: Held) -> bool {
    match (held, more) {
        (Some(Held::Whole), _) => false,
        (Some(Held::Names(names)), Held::Names(more)) => {
            let before = names.len();
            names.extend(more);
            names.len() > before
        }
        (held, more) => {
            *held = Some(more);
            true
        }
    }
}

impl RuntimeTree {
    /// Keeps the index the tree was read from, which says what each importer uses.
    pub(crate) fn with_uses(mut self, chain: OpenedChain) -> Self {
        self.chain = Some(chain);
        self
    }

    /// [`RuntimeTree::reach`], where a changed file named in `moved` carries
    /// those exports alone. One it does not name is carried whole.
    pub(crate) fn reach_by_name(&self, changed: &[&str], moved: &HashMap<&str, Vec<String>>) -> ChangeReach<'_> {
        let graph = &self.tree.graph;
        let (mut seeds, mut start, mut missing) = (Vec::new(), HashMap::new(), Vec::new());
        for &file in changed {
            let Some(id) = graph.id(file) else {
                missing.push(file.to_owned());
                continue;
            };
            seeds.push(id);
            start.insert(id, moved.get(file).map_or(Held::Whole, |names| Held::Names(names.iter().cloned().collect())));
        }
        missing.sort_unstable_by(|a, b| crate::order::code_unit(a, b));
        missing.dedup();
        let layers = self.chain.as_ref().map_or(&[][..], OpenedChain::layers);
        let parsed: RefCell<HashMap<u32, Option<Parsed<'_>>>> = RefCell::default();
        let uses = |importer: u32, target: u32| {
            let mut parsed = parsed.borrow_mut();
            parsed.entry(importer).or_insert_with(|| Parsed::of(layers, graph.path(importer)))
                .as_ref().map_or_else(EdgeUse::default, |parsed| parsed.uses(graph.path(target)))
        };
        let (_, avoid) = without_shadows(graph.nodes(), &self.cuts, &seeds, |backward, seeds, avoid| {
            if backward { self.narrowed(&start, seeds, avoid, &uses).0 } else { self.walked(false, seeds, avoid) }
        });
        let (reached, via) = self.narrowed(&start, &seeds, &avoid, &uses);
        ChangeReach { tree: self, reached, via, missing }
    }

    /// Names only grow, so a file is walked past again until it holds no more.
    fn narrowed(
        &self,
        start: &HashMap<u32, Held>,
        seeds: &[u32],
        avoid: &[u8],
        uses: &impl Fn(u32, u32) -> EdgeUse,
    ) -> (Vec<u8>, Vec<Option<u32>>) {
        let rows = &self.tree.graph.backward;
        let nodes = self.tree.graph.nodes();
        let (mut held, mut via): (Vec<Option<Held>>, _) = (vec![None; nodes], vec![None; nodes]);
        let mut queue = VecDeque::new();
        for &seed in seeds {
            if avoid[seed as usize] == 0 && grew(&mut held[seed as usize], start[&seed].clone()) {
                queue.push_back(seed);
            }
        }
        while let Some(at) = queue.pop_front() {
            for edge in rows.of(at) {
                let (next, kind) = (rows.target[edge], EDGE_KINDS[rows.kind[edge] as usize]);
                let to = next as usize;
                if kind == "type" || avoid[to] != 0 || held[to] == Some(Held::Whole) {
                    continue;
                }
                let Some(more) = held[at as usize].as_ref().and_then(|held| arrives(held, kind, || uses(next, at))) else {
                    continue;
                };
                let first = held[to].is_none();
                if grew(&mut held[to], more) {
                    if first {
                        via[to] = Some(at);
                    }
                    queue.push_back(next);
                }
            }
        }
        (held.iter().map(|held| u8::from(held.is_some())).collect(), via)
    }
}

#[cfg(test)]
#[path = "source_runtime_narrowed_tests.rs"]
mod tests;
