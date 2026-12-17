//! The package layers the checkout would have with some of its files in
//! another package, for `variance layers --move`.
//!
//! A moved file keeps its path and its imports, and is held in the package it
//! moves to. It and the files that import it are put back into the kept state
//! the way an update puts back a file that moved (`orient_map_part.rs`), so the
//! answer is the map the index would give once the files are moved and every
//! import of them is written again. Nothing is written.
//!
//! What a package's manifest would offer then is not in the index. A moved
//! file is taken as offered by its new package when its old one offered it, or
//! when a file outside its new package imports it.

// compass: variance-authority.reach.relations

use std::collections::HashSet;

use super::counted::Recounted;
use super::without::{asking, packages};
use super::*;
use crate::orient_map_layers::OrientPackageLayer;
use crate::orient_map_read::file;
use crate::orient_map_state::{Graph, State};

#[napi(object)]
pub struct OrientMoving {
    /// The first thing asked that is not there: a path that is neither a
    /// counted file nor a folder that holds one, or the package.
    pub unknown: Option<String>,
    /// How many files would change package.
    pub files: u32,
    /// Every package as it would be; absent when nothing would move.
    pub packages: Option<Vec<OrientPackageLayer>>,
}

/// The layers there would be with the files at `paths`, each a counted file or
/// a folder, in the package `to`, from the state kept beside the index at
/// `index`. `undefined` when no state answers for the index there now.
/// bound: one row per package
#[napi(catch_unwind)]
pub fn orient_layers_moving(index: String, paths: Vec<String>, to: String) -> napi::Result<Option<OrientMoving>> {
    asking(&index, |state, layers, workspaces| moving(state, layers, workspaces, &paths, &to))
}

fn moving(mut state: State, layers: &[Layer], workspaces: bool, paths: &[String], to: &str) -> Result<OrientMoving, String> {
    let unknown = |name: &str| Ok(OrientMoving { unknown: Some(name.to_owned()), files: 0, packages: None });
    let Some(to) = state.shown.iter().position(|package| package.name == to) else { return unknown(to) };
    let to = to as u32;
    let mut moved: HashSet<usize> = HashSet::new();
    for path in paths {
        let held = under(&state.graph, path);
        if held.is_empty() {
            return unknown(path);
        }
        moved.extend(held);
    }
    let graph = &mut state.graph;
    moved.retain(|&at| graph.owner[at] != to);
    if moved.is_empty() {
        return Ok(OrientMoving { unknown: None, files: 0, packages: None });
    }
    let importers: Vec<usize> = (0..graph.out.len()).filter(|&at| graph.out[at].iter().any(|taken| moved.contains(taken))).collect();
    let left: HashSet<u32> = moved.iter().map(|&at| graph.owner[at]).collect();
    for &at in &moved {
        graph.owner[at] = to;
    }
    offer(graph, &moved, &importers, &left, to);
    let names: Vec<String> = moved.iter().map(|&at| graph.paths[at].clone()).collect();
    let recounted = Recounted { added: Vec::new(), emptied: left.into_iter().collect(), listed: false, importers, moved: true, resolved: None };
    super::part::refile(&mut state, |path, owner| file(layers, path, owner), &names, Some(&recounted), &[]).map_err(|why| why.to_string())?;
    Ok(OrientMoving { unknown: None, files: names.len() as u32, packages: Some(packages(&state, workspaces)?) })
}

/// The counted file at `path`, or every one under the folder there.
fn under(graph: &Graph, path: &str) -> Vec<usize> {
    if let Some(at) = graph.file_index(path) {
        return vec![at];
    }
    let folder = format!("{}/", path.trim_end_matches('/'));
    (0..graph.paths.len()).filter(|&at| graph.paths[at].starts_with(&folder)).collect()
}

/// Take the moved files out of what the packages they left offer, and add to
/// what `to` offers those that would be offered there. A package that offers
/// none of its files offers none after the move either: where its code starts
/// is computed.
fn offer(graph: &mut Graph, moved: &HashSet<usize>, importers: &[usize], left: &HashSet<u32>, to: u32) {
    let mut offered: HashSet<usize> = HashSet::new();
    for &package in left {
        graph.entries[package as usize].retain(|at| {
            let goes = moved.contains(at);
            if goes {
                offered.insert(*at);
            }
            !goes
        });
    }
    for &at in importers.iter().filter(|&&at| graph.owner[at] != to) {
        offered.extend(graph.out[at].iter().filter(|taken| moved.contains(taken)));
    }
    let entries = &mut graph.entries[to as usize];
    if !entries.is_empty() {
        entries.extend(offered);
        entries.sort_unstable();
        entries.dedup();
    }
}
