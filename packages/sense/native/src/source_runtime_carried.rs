//! Walks from one changed file to the files that read what moved in it.

// compass: variance-authority.reach

use super::{breadth_first, RuntimeTree, EDGE_KINDS};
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

    /// For each changed file, the declared targets that load it, in graph order.
    pub(crate) fn declared_behind<'a>(&'a self, files: impl Iterator<Item = &'a str>) -> HashMap<&'a str, Vec<&'a str>> {
        let graph = &self.tree.graph;
        let backward = &graph.backward;
        let mut seeds: Vec<_> = files.filter_map(|file| graph.id(file)).collect();
        seeds.sort_unstable();
        seeds.dedup();
        if seeds.is_empty() {
            return HashMap::new();
        }

        // Find relevant declared targets with one reverse walk over all changed files.
        let mut imports_change = vec![false; graph.nodes()];
        let mut targets = breadth_first(&backward.offset, &backward.target, &seeds, |from, next| {
            !backward.by_type(from) && !std::mem::replace(&mut imports_change[next as usize], true)
        });
        targets.retain(|&id| backward.of(id).any(|edge| EDGE_KINDS[backward.kind[edge] as usize] == "depends"));
        if targets.is_empty() {
            return HashMap::new();
        }
        targets.sort_unstable();

        if let [seed] = seeds.as_slice() {
            return HashMap::from([(graph.path(*seed), targets.into_iter().map(|id| graph.path(id)).collect())]);
        }

        // Join from the smaller set. Either direction stays within the reverse reach found above.
        let from_change = seeds.len() <= targets.len();
        let (rows, starts, ends) = if from_change {
            (backward, seeds, targets)
        } else {
            (&graph.forward, targets, seeds)
        };
        let ends: HashSet<_> = ends.into_iter().collect();
        let mut visited = vec![None; graph.nodes()];
        let mut behind = HashMap::<_, Vec<_>>::new();
        for start in starts {
            breadth_first(&rows.offset, &rows.target, &[start], |from, next| {
                let at = next as usize;
                if rows.by_type(from) || !imports_change[at] || visited[at] == Some(start) {
                    return false;
                }
                visited[at] = Some(start);
                if ends.contains(&next) {
                    let (file, target) = if from_change { (start, next) } else { (next, start) };
                    behind.entry(graph.path(file)).or_default().push(graph.path(target));
                }
                true
            });
        }
        for targets in behind.values_mut() {
            targets.sort_unstable_by(|a, b| crate::order::code_unit(a, b));
        }
        behind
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
    /// way to it on demand; one that `answers` is not walked past.
    pub(crate) fn importers_until<'a>(
        &'a self,
        seed: &str,
        through: impl Fn(&str) -> bool,
        mut answers: impl FnMut(&'a str, &dyn Fn() -> Vec<&'a str>) -> bool,
    ) {
        let graph = &self.tree.graph;
        let Some(seed) = graph.id(seed) else { return };
        let rows = &graph.backward;
        let mut via: HashMap<u32, Option<u32>> = HashMap::from([(seed, None)]);
        let mut queue = VecDeque::from([seed]);
        while let Some(at) = queue.pop_front() {
            if at != seed && answers(graph.path(at), &|| {
                let mut trail = vec![graph.path(at)];
                let mut step = at;
                while let Some(from) = via[&step] {
                    trail.push(graph.path(from));
                    step = from;
                }
                trail.reverse();
                trail
            }) {
                continue;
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
