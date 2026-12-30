//! How far a test stands from a changed file, over the modules it ran.

use std::collections::{HashSet, VecDeque};

use super::{RuntimeTree, EDGE_KINDS};
use crate::order::code_unit;

/// What a walk from one test to the changed files found.
pub(crate) enum Walked {
    /// The shortest chain, changed file first, and the files the test enters the change by.
    Trail { trail: Vec<String>, enters: Vec<String> },
    /// No chain, and why where the graph says it.
    Lost(Option<String>),
}

const NONE: u32 = u32::MAX;

impl RuntimeTree {
    /// Walk from `test` to the nearest of `seeds`, through the files it `entered` alone. A file
    /// of `unrecorded` is one the change reaches and no record names.
    pub(crate) fn walk(&self, test: &str, seeds: &[&str], entered: &HashSet<&str>, unrecorded: &[&str]) -> Walked {
        let graph = &self.tree.graph;
        let Some(first) = seeds.first() else {
            return Walked::Lost(Some("nothing named a file to measure from".into()));
        };
        let Some(from) = graph.id(test) else {
            return Walked::Lost(Some(format!("the graph does not hold {test}")));
        };
        let mut wanted: Vec<u32> = Vec::new();
        for id in seeds.iter().filter_map(|seed| graph.id(seed)) {
            if !wanted.contains(&id) {
                wanted.push(id);
            }
        }
        if wanted.is_empty() {
            let rest = if seeds.len() == 1 { String::new() } else { format!(" or {} other changed file(s)", seeds.len() - 1) };
            return Walked::Lost(Some(format!("the graph does not hold {first}{rest}")));
        }
        let held: Vec<u32> = entered.iter().filter_map(|file| graph.id(file)).collect();
        let mut open: HashSet<u32> = held.iter().chain(&wanted).copied().collect();
        open.insert(from);
        let (via, visited) = self.within(from, &open);
        let trail = |to: u32| {
            let mut ids = vec![to];
            while ids[ids.len() - 1] != from {
                ids.push(via[ids[ids.len() - 1] as usize]);
            }
            ids
        };
        let reached = |id: u32| id == from || via[id as usize] != NONE;
        let best = wanted.iter().filter(|&&id| reached(id)).map(|&id| trail(id)).reduce(|best, next| if next.len() < best.len() { next } else { best });
        let Some(best) = best else {
            return Walked::Lost(self.lost(&visited, entered.len() - held.len(), held.iter().filter(|id| !reached(**id) && !wanted.contains(id)).count()));
        };
        let extra: Vec<u32> = unrecorded.iter().filter_map(|file| graph.id(file)).collect();
        open.extend(&extra);
        let direct: Vec<u32> = self.next(from, &open, true).into_iter().filter(|&id| id != from).collect();
        let below: HashSet<u32> = direct.iter().flat_map(|&id| self.next(id, &open, false).into_iter().filter(move |&next| next != id)).collect();
        let mut enters: Vec<String> = direct
            .into_iter()
            .filter(|id| !below.contains(id) && (wanted.contains(id) || extra.contains(id)))
            .map(|id| graph.path(id).to_owned())
            .collect();
        enters.sort_unstable_by(|left, right| code_unit(left, right));
        enters.dedup();
        Walked::Trail { trail: best.into_iter().map(|id| graph.path(id).to_owned()).collect(), enters }
    }

    /// Where each file of `open` was first reached from, and the files in the order reached.
    fn within(&self, from: u32, open: &HashSet<u32>) -> (Vec<u32>, Vec<u32>) {
        let mut via = vec![NONE; self.tree.graph.nodes()];
        let (mut queue, mut visited) = (VecDeque::from([from]), Vec::new());
        while let Some(at) = queue.pop_front() {
            visited.push(at);
            for next in self.next(at, open, true) {
                if next != from && via[next as usize] == NONE {
                    via[next as usize] = at;
                    queue.push_back(next);
                }
            }
        }
        (via, visited)
    }

    /// What `at` loads at runtime among `open`, with what it only re-exports where asked.
    fn next(&self, at: u32, open: &HashSet<u32>, reexports: bool) -> Vec<u32> {
        let rows = &self.tree.graph.forward;
        rows.of(at)
            .filter(|&edge| match EDGE_KINDS[rows.kind[edge] as usize] {
                "type" => false,
                "reexports" => reexports,
                _ => true,
            })
            .map(|edge| rows.target[edge])
            .filter(|next| open.contains(next))
            .collect()
    }

    fn lost(&self, visited: &[u32], blind: usize, stranded: usize) -> Option<String> {
        if blind > 0 {
            return Some(format!("{blind} module(s) it covered are outside the graph"));
        }
        if let Some(name) = visited.iter().find(|&&id| self.tree.graph.unknown[id as usize]).map(|&id| self.tree.graph.path(id)) {
            return Some(format!("nothing enumerated what {name} imports"));
        }
        (stranded > 0).then(|| format!("it ran {stranded} other module(s) the graph cannot connect it to"))
    }
}
