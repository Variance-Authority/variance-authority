//! The package layers the checkout would have with some of its files in
//! another package, for `variance layers --move`.
//!
//! A moved file keeps its path and its imports, and is held in the package it
//! moves to. It and the files that import it are put back into the kept state
//! the way an update puts back a file that moved (`orient_map_part.rs`), so the
//! answer is the map the index would give once the files are moved and every
//! import of them is written again. Nothing is written.
//!
//! The question names no folder to move to, so whether a file is a test or a
//! declared entry is still read from the path it has. What a package's
//! manifest would offer then is not in the index either: a moved file is taken
//! as offered by its new package when its old one offered it, and any file is
//! once the move puts an importer of it in another package.
//!
//! A folder takes along what is in it. A generated file there is counted in no
//! package and yet an import of it takes the package it sits in, so its
//! imports are read as of the new one. A package inside the folder stays the
//! package it is.

// compass: variance-authority.reach.relations

use std::collections::{HashMap, HashSet};

use rayon::prelude::*;

use super::counted::Recounted;
use super::without::{asking, packages};
use super::*;
use crate::orient_map_layers::OrientPackageLayer;
use crate::orient_map_read::{file, File};
use crate::orient_map_state::{Graph, State};
use crate::package_owners::{by_directory, nearest};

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
        let held = under(&state, path);
        if held.is_empty() {
            return unknown(path);
        }
        moved.extend(held);
    }
    let carried = carried(&state, paths, to);
    let read = |path: &str, owner: u32| -> Option<File> {
        let mut file = file(layers, path, owner)?;
        for request in &mut file.requests {
            if let Some(now) = request.to.and_then(|to| carried.get(to)) {
                request.to = Some(now);
            }
        }
        Some(file)
    };
    let graph = &mut state.graph;
    moved.retain(|&at| graph.owner[at] != to);
    if moved.is_empty() {
        return Ok(OrientMoving { unknown: None, files: 0, packages: None });
    }
    let mut importers: Vec<usize> = (0..graph.out.len()).filter(|&at| graph.out[at].iter().any(|taken| moved.contains(taken))).collect();
    if !carried.is_empty() {
        let takes = |at: &usize| file(layers, &graph.paths[*at], graph.owner[*at]).is_some_and(|file| file.requests.iter().any(|request| request.to.is_some_and(|to| carried.contains_key(to))));
        importers.par_extend((0..graph.paths.len()).into_par_iter().filter(takes));
    }
    let left: HashSet<u32> = moved.iter().map(|&at| graph.owner[at]).collect();
    for &at in &moved {
        graph.owner[at] = to;
    }
    offer(graph, &moved, &importers, &left, to);
    let names: Vec<String> = moved.iter().map(|&at| graph.paths[at].clone()).collect();
    let recounted = Recounted { added: Vec::new(), emptied: left.into_iter().collect(), listed: false, importers, moved: true, resolved: None };
    super::part::refile(&mut state, read, &names, Some(&recounted), &[]).map_err(|why| why.to_string())?;
    Ok(OrientMoving { unknown: None, files: names.len() as u32, packages: Some(packages(&state, workspaces)?) })
}

/// The counted file at `path`, or every one under the folder there that is in
/// no package of its own inside the folder.
fn under(state: &State, path: &str) -> Vec<usize> {
    let graph = &state.graph;
    if let Some(at) = graph.file_index(path) {
        return vec![at];
    }
    let folder = folder(path);
    (0..graph.paths.len()).filter(|&at| graph.paths[at].starts_with(&folder) && !inside(state, graph.owner[at], &folder)).collect()
}

fn folder(path: &str) -> String {
    format!("{}/", path.trim_end_matches('/'))
}

/// Whether `package` is below `folder`, so the folder takes it along whole.
fn inside(state: &State, package: u32, folder: &str) -> bool {
    state.manifests.get(package as usize).is_some_and(|package| package.directory.starts_with(folder))
}

/// The generated files the folders at `paths` take along, each with a path
/// that is in the package `to`. The path names no file: only the package it is
/// in, and that it is one file, are read of it.
fn carried(state: &State, paths: &[String], to: u32) -> HashMap<String, String> {
    if state.made.is_empty() {
        return HashMap::new();
    }
    let directories = by_directory(state.manifests.iter().map(|package| package.directory.as_str()));
    let folders: Vec<String> = paths.iter().map(|path| folder(path)).collect();
    // No directory is called `\0`, so no package is nearer than `to`, the root's included.
    let target = match state.manifests[to as usize].directory.as_str() {
        "" => "\0".to_owned(),
        directory => format!("{directory}/\0"),
    };
    let goes = |path: &str| {
        let owner = nearest(&directories, path);
        owner != Some(to) && folders.iter().any(|folder| path.starts_with(folder) && !owner.is_some_and(|owner| inside(state, owner, folder)))
    };
    state.made.iter().filter(|path| goes(path)).map(|path| (path.clone(), format!("{target}/{path}"))).collect()
}

/// Take the moved files out of what the packages they left offer, and add to
/// what each package offers the files a move puts an importer of in another
/// package, and to what `to` offers those their old package offered. A package
/// that offers none of its files offers none after the move either: where its
/// code starts is computed.
fn offer(graph: &mut Graph, moved: &HashSet<usize>, importers: &[usize], left: &HashSet<u32>, to: u32) {
    let offers: Vec<bool> = graph.entries.iter().map(|entries| !entries.is_empty()).collect();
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
    for at in moved {
        offered.extend(graph.out[*at].iter().filter(|&&taken| left.contains(&graph.owner[taken])));
    }
    let mut reached: HashSet<u32> = HashSet::new();
    for at in offered.into_iter().filter(|&at| offers[graph.owner[at] as usize]) {
        graph.entries[graph.owner[at] as usize].push(at);
        reached.insert(graph.owner[at]);
    }
    for package in reached {
        let entries = &mut graph.entries[package as usize];
        entries.sort_unstable();
        entries.dedup();
    }
}
