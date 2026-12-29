//! Walks from one changed file to the files that read what moved in it.

// compass: variance-authority.reach

use super::{RuntimeTree, EDGE_KINDS};
use std::collections::{HashMap, HashSet, VecDeque};

/// The moved names a file hands on, each with the changed name it carries, in order.
pub(crate) type Moved = Vec<(String, String)>;

impl RuntimeTree {
    pub(crate) fn holds(&self, file: &str) -> bool {
        self.tree.graph.id(file).is_some()
    }

    pub(crate) fn imported_as_asset(&self, file: &str) -> bool {
        let graph = &self.tree.graph;
        graph.id(file).is_some_and(|id| {
            graph
                .backward
                .of(id)
                .any(|edge| EDGE_KINDS[graph.backward.kind[edge] as usize] == "asset")
        })
    }

    /// The files some `/// <depends>` names that load `file`, itself among them.
    pub(crate) fn declared_behind(&self, file: &str) -> Vec<&str> {
        let rows = &self.tree.graph.backward;
        let named = |id| rows.of(id).any(|edge| EDGE_KINDS[rows.kind[edge] as usize] == "depends");
        let mut behind: Vec<_> = self.tree.graph.id(file).filter(|&id| named(id)).into_iter().collect();
        self.importers_until(file, |kind| kind != "type", |other, _| {
            behind.extend(self.tree.graph.id(other).filter(|&id| named(id)));
            false
        });
        behind.sort_unstable();
        behind.into_iter().map(|id| self.tree.graph.path(id)).collect()
    }

    /// What `file` loads by its own imports, itself left out.
    pub(crate) fn runtime_targets(&self, file: &str) -> Vec<&str> {
        let graph = &self.tree.graph;
        let Some(id) = graph.id(file) else {
            return Vec::new();
        };
        graph
            .forward
            .of(id)
            .filter(|&edge| {
                EDGE_KINDS[graph.forward.kind[edge] as usize] != "type"
                    && graph.forward.target[edge] != id
            })
            .map(|edge| graph.path(graph.forward.target[edge]))
            .collect()
    }

    /// `files` and everything they load, a file the graph does not hold as itself.
    pub(crate) fn loaded_from<'f>(&self, files: impl Iterator<Item = &'f str>) -> Vec<String> {
        let graph = &self.tree.graph;
        let (mut loaded, mut queue, mut seen) = (Vec::new(), VecDeque::new(), HashSet::new());
        for file in files {
            match graph.id(file) {
                Some(id) => {
                    if seen.insert(id) {
                        queue.push_back(id);
                    }
                }
                None => loaded.push(file.to_owned()),
            }
        }
        while let Some(at) = queue.pop_front() {
            loaded.push(graph.path(at).to_owned());
            for edge in graph.forward.of(at) {
                let next = graph.forward.target[edge];
                if EDGE_KINDS[graph.forward.kind[edge] as usize] != "type" && seen.insert(next) {
                    queue.push_back(next);
                }
            }
        }
        loaded
    }

    /// The files that import `seed` over the edges `through` takes, nearest first, each with the
    /// way to it; one that `answers` is not walked past.
    pub(crate) fn importers_until(
        &self,
        seed: &str,
        through: impl Fn(&str) -> bool,
        mut answers: impl FnMut(&str, &[&str]) -> bool,
    ) {
        let graph = &self.tree.graph;
        let Some(seed) = graph.id(seed) else { return };
        let rows = &graph.backward;
        let mut via: HashMap<u32, Option<u32>> = HashMap::from([(seed, None)]);
        let mut queue = VecDeque::from([seed]);
        while let Some(at) = queue.pop_front() {
            if at != seed {
                let mut trail = vec![graph.path(at)];
                let mut step = at;
                while let Some(from) = via[&step] {
                    trail.push(graph.path(from));
                    step = from;
                }
                trail.reverse();
                if answers(graph.path(at), &trail) {
                    continue;
                }
            }
            for edge in rows.of(at) {
                let next = rows.target[edge];
                if through(EDGE_KINDS[rows.kind[edge] as usize]) && !via.contains_key(&next) {
                    via.insert(next, Some(at));
                    queue.push_back(next);
                }
            }
        }
    }

    /// Hands the names that moved in `seed` to each file that loads it, and what `visit` says
    /// that file hands on to those that load it in turn. `None` is the whole file: a `depends`
    /// names no import.
    pub(crate) fn carried(
        &self,
        seed: &str,
        moved: Moved,
        mut visit: impl FnMut(&str, Option<&Moved>) -> Moved,
    ) {
        let graph = &self.tree.graph;
        let Some(seed) = graph.id(seed) else { return };
        let rows = &graph.backward;
        let mut held: HashMap<u32, Option<HashSet<String>>> =
            HashMap::from([(seed, Some(HashSet::new()))]);
        let mut work = VecDeque::from([(seed, Some(moved))]);
        let mut first = true;
        while let Some((at, carry)) = work.pop_front() {
            let carry = if std::mem::take(&mut first) {
                carry.unwrap_or_default()
            } else {
                visit(graph.path(at), carry.as_ref())
            };
            if carry.is_empty() {
                continue;
            }
            for edge in rows.of(at) {
                let next = rows.target[edge];
                let kind = EDGE_KINDS[rows.kind[edge] as usize];
                if kind == "type" {
                    continue;
                }
                match held.get_mut(&next) {
                    Some(None) => {}
                    _ if kind == "depends" => {
                        held.insert(next, None);
                        work.push_back((next, None));
                    }
                    Some(Some(names)) => {
                        let fresh: Moved = carry
                            .iter()
                            .filter(|(name, _)| names.insert(name.clone()))
                            .cloned()
                            .collect();
                        if !fresh.is_empty() {
                            work.push_back((next, Some(fresh)));
                        }
                    }
                    None => {
                        let names = carry.iter().map(|(name, _)| name.clone()).collect();
                        held.insert(next, Some(names));
                        work.push_back((next, Some(carry.clone())));
                    }
                }
            }
        }
    }
}

#[cfg(test)]
#[path = "source_runtime_carried_tests.rs"]
mod tests;
