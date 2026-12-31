//! The files that import each other in a cycle, and what closes each cycle,
//! for `variance layers`.
//!
//! The state the code map keeps holds every counted file's imports without
//! their kinds, so the cycles of the whole checkout are found on it, and only
//! the files in one are read from the source index again. The kinds then split
//! what was found: the cycles that load with the code, those that need an
//! `import()` to close, and those that need a type import, which is gone once
//! the code is compiled.

// compass: variance-authority.reach.relations

use std::collections::{HashMap, HashSet};

use napi_derive::napi;
use rayon::prelude::*;

use crate::graph_components::components;
use crate::orient_map_read::File;
use crate::orient_map_state::Graph;
use crate::source_tree::Load;

#[napi(object)]
pub struct OrientFileCycle {
    /// The weakest kind of import the cycle needs: `import`, `dynamic` for an
    /// `import()`, `type`, or `unknown` where the index cannot tell.
    pub closed_by: String,
    /// The files in it.
    pub count: u32,
    /// The first `most` of them, in code-unit order.
    pub files: Vec<String>,
}

#[napi(object)]
pub struct OrientFileCycles {
    /// Every cycle of files there is.
    pub total: u32,
    /// The first `limit` of them: those that load first, then by what closes
    /// them, the largest first.
    pub cycles: Vec<OrientFileCycle>,
}

/// What closes a cycle, from what always loads to what never does.
pub(crate) const CLOSED_BY: [&str; 4] = ["import", "dynamic", "type", "unknown"];

/// The place in `CLOSED_BY` of a request of `kind`. What a file says it depends
/// on in a comment is no import, and closes nothing; a file whose parse does
/// not match its record has requests of no kind.
fn strength(kind: &str) -> Option<usize> {
    match (Load::of(kind), kind) {
        (Some(Load::Import | Load::Reexport), _) => Some(0),
        (Some(Load::Lazy), _) => Some(1),
        (None, "type") => Some(2),
        (None, "depends") => None,
        (None, _) => Some(3),
    }
}

/// The cycles of files kept beside the index at `index`, of the packages named
/// in `packages` as the map shows them, or of every package. `undefined` when
/// no state answers for the index there now.
/// bound: at most `limit` cycles, and at most `most` files of each
#[napi(catch_unwind)]
pub fn orient_file_cycles(index: String, packages: Option<Vec<String>>, limit: u32, most: u32) -> napi::Result<Option<OrientFileCycles>> {
    let Some((true, state)) = crate::orient_map_state::kept(&index) else { return Ok(None) };
    let unread = |error: String| napi::Error::from_reason(format!("the source index at {index} did not read: {error}"));
    let Some(chain) = crate::index_chain::read_chain(&index).map_err(unread)? else { return Ok(None) };
    let segments: Vec<&[u8]> = chain.segments.iter().map(|segment| &segment[..]).collect();
    let layers = crate::compact::opened(&segments, "segment").map_err(unread)?;
    let graph = &state.graph;
    let asked: Option<HashSet<String>> = packages.map(|names| names.into_iter().collect());
    let within = |at: usize| asked.as_ref().is_none_or(|names| names.contains(&state.shown[graph.owner[at] as usize].name));
    let mut total = 0;
    let mut cycles = Vec::new();
    for (closed_by, files) in cycles_of(graph, |path, owner| crate::orient_map_read::file(&layers, path, owner)) {
        if !files.iter().any(|&at| within(at)) {
            continue;
        }
        total += 1;
        if cycles.len() < limit as usize {
            cycles.push(OrientFileCycle {
                closed_by: CLOSED_BY[closed_by].to_owned(),
                count: files.len() as u32,
                files: files.iter().take(most as usize).map(|&at| graph.paths[at].clone()).collect(),
            });
        }
    }
    Ok(Some(OrientFileCycles { total, cycles }))
}

/// Every cycle with the strength that closes it, in the order it is told. A
/// cycle is told once, at the first strength that brings those files together.
/// `read` reads the file at a path in a package.
pub(crate) fn cycles_of<'f>(graph: &Graph, read: impl Fn(&str, u32) -> Option<File<'f>> + Sync) -> Vec<(usize, Vec<usize>)> {
    let mut members: Vec<usize> = components(&graph.out).members.into_iter().filter(|files| files.len() > 1).flatten().collect();
    members.sort_unstable();
    let place: HashMap<usize, usize> = members.iter().enumerate().map(|(local, &at)| (at, local)).collect();
    let imports: Vec<Vec<(usize, usize)>> = members
        .par_iter()
        .map(|&at| {
            let file = read(&graph.paths[at], graph.owner[at]);
            let requests = file.map(|file| file.requests).unwrap_or_default();
            requests.iter().filter_map(|request| Some((*place.get(&graph.file_index(request.to?)?)?, strength(request.kind)?))).collect()
        })
        .collect();
    let mut told: HashSet<Vec<usize>> = HashSet::new();
    let mut cycles = Vec::new();
    for closed_by in 0..CLOSED_BY.len() {
        let next: Vec<Vec<usize>> = imports.iter().map(|to| to.iter().filter(|(_, kind)| *kind <= closed_by).map(|&(to, _)| to).collect()).collect();
        let mut found: Vec<Vec<usize>> = components(&next)
            .members
            .into_iter()
            .filter(|files| files.len() > 1)
            .map(|files| {
                let mut files: Vec<usize> = files.into_iter().map(|local| members[local]).collect();
                files.sort_unstable();
                files
            })
            .filter(|files| told.insert(files.clone()))
            .collect();
        found.sort_by(|a, b| b.len().cmp(&a.len()).then_with(|| a.cmp(b)));
        cycles.extend(found.into_iter().map(|files| (closed_by, files)));
    }
    cycles
}

#[cfg(test)]
mod tests {
    use super::{strength, CLOSED_BY};

    #[test]
    fn a_request_of_no_kind_claims_nothing_and_a_comment_closes_no_cycle() {
        let told = |kind| strength(kind).map(|at| CLOSED_BY[at]);
        assert_eq!(["imports", "reexports", "asset"].map(told), [Some("import"); 3]);
        assert_eq!([told("dynamic"), told("type"), told(""), told("depends")], [Some("dynamic"), Some("type"), Some("unknown"), None]);
    }
}
