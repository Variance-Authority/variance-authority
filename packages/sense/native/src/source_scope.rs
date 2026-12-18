//! Scope membership and distances stay as graph IDs until the answer needs paths.

use super::*;
use crate::help_grep_answer::{refusal, under_root, width_of, Scope};

impl SourceTree {
    pub(super) fn entry_ids(&self, said: &str, width: &str) -> Vec<u32> {
        // A leading current-directory segment changes no checkout coordinate.
        let mut named: Vec<&str> = segments(said).skip_while(|part| *part == ".").collect();
        if width == "own" { named.pop(); }
        if named.is_empty() { return Vec::new(); }
        let (least, most) = match width {
            "file" => (named.len(), usize::MAX),
            "own" => (named.len() + 1, named.len() + 1),
            _ => (named.len() + 1, usize::MAX),
        };
        let joined = named.join("/");
        let graph = &self.graph;
        if !graph.plain {
            return (graph.lo..graph.hi).filter(|&id| starts_at(graph.said(id), &named, &joined, least, most)).collect();
        }
        let mut ids = Vec::new();
        if width == "file" { ids.extend(graph.own(&joined)); }
        let prefix = format!("{}{joined}/", graph.prefix);
        let lo = partition(graph.nodes(), |row| code_unit(graph.path(row as u32), &prefix).is_lt());
        let hi = partition(graph.nodes(), |row| {
            let path = graph.path(row as u32);
            code_unit(path, &prefix).is_lt() || path.starts_with(&prefix)
        });
        ids.extend((lo as u32..hi as u32).filter(|&id| width != "own" || !graph.path(id)[prefix.len()..].contains('/')));
        ids
    }

    pub(crate) fn scope_for(&self, root: &str, from: Vec<String>, to: Vec<String>) -> Result<Scope, String> {
        let graph = &self.graph;
        let mut missed = Vec::new();
        let mut seeds = |terms: &[String]| {
            let mut ids = Vec::new();
            for term in terms {
                let found = under_root(term, root).and_then(|path| Some(self.entry_ids(&path, width_of(&path)?)));
                match found {
                    Some(found) if !found.is_empty() => ids.extend(found),
                    _ => missed.push(term.clone()),
                }
            }
            ids.sort_unstable();
            ids.dedup();
            ids
        };
        let down = seeds(&from);
        let up = seeds(&to);
        if !missed.is_empty() {
            return Err(refusal(root, &missed.iter().map(String::as_str).collect::<Vec<_>>()));
        }
        let entries = if up.is_empty() { down.len() } else if down.is_empty() { up.len() } else {
            let mut union = down.clone();
            union.extend(&up);
            union.sort_unstable();
            union.dedup();
            union.len()
        };
        let mut depth = vec![NONE; graph.nodes()];
        for (seeds, backward) in [(&down, false), (&up, true)] {
            if seeds.is_empty() { continue; }
            let walked = graph.walk(seeds, backward);
            for (depth, next) in depth.iter_mut().zip(walked.depth) { *depth = (*depth).min(next); }
        }
        let mut unresolved = 0;
        let mut ids = Vec::new();
        let files = depth.into_iter().enumerate().filter_map(|(id, hops)| {
            if hops == NONE { return None; }
            unresolved += usize::from(graph.unknown[id]);
            ids.push(id as u32);
            Some((graph.path(id as u32).to_owned(), hops))
        }).collect();
        Ok(Scope { from, to, entries, unresolved, files, ids })
    }
}

impl SourceTree {
    pub(crate) fn index_paths(&self) -> impl Iterator<Item = &str> {
        (0..self.graph.nodes() as u32).map(|id| self.graph.path(id))
    }

    pub(crate) fn paths_key(&self) -> &str {
        self.graph.paths_key.get_or_init(|| {
            use sha2::{Digest, Sha256};
            let mut hash = Sha256::new();
            hash.update(self.graph.text.as_bytes());
            for offset in &self.graph.starts { hash.update(offset.to_le_bytes()); }
            hash.finalize().iter().map(|byte| format!("{byte:02x}")).collect()
        })
    }

    /// The index id of a file at a path below the graph root.
    pub(crate) fn index_id(&self, path: &str) -> Option<u32> { self.graph.id(path) }

    pub(crate) fn changed_ids(&self, paths: &[String]) -> Vec<bool> {
        let graph = &self.graph;
        let mut changed = vec![false; graph.nodes()];
        for path in paths {
            if path.is_empty() || path == "." { changed.fill(true); break; }
            if let Some(id) = graph.id(path) { changed[id as usize] = true; }
            let prefix = format!("{}/", path.trim_end_matches('/'));
            let lo = partition(graph.nodes(), |row| code_unit(graph.path(row as u32), &prefix).is_lt());
            let hi = partition(graph.nodes(), |row| {
                let path = graph.path(row as u32);
                code_unit(path, &prefix).is_lt() || path.starts_with(&prefix)
            });
            changed[lo..hi].fill(true);
        }
        changed
    }
}
