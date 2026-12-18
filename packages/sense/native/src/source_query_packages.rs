//! A file walk projected onto the packages a reader already holds.

// compass: variance-authority.reach.relations

use std::collections::{BTreeMap, BTreeSet, HashSet};

use napi_derive::napi;

use super::{Graph, SourceTree, SourceWalk};
use crate::index_chain::OpenedChain;
use crate::orient_map_pages::layers_of;
use crate::package_owners::{by_directory, nearest};
use crate::source_tree::{tree, Mocking};
use std::sync::Arc;
use crate::segment::NONE;

/// One reached package, named by the position of its directory in the input.
#[napi(object)]
pub struct ProjectedPackage {
    pub id: u32,
    pub layer: u32,
    pub takes: Vec<u32>,
    /// Targets for which every reached import is type-only.
    pub type_only_takes: Vec<u32>,
}

/// The packages a file walk reaches and the files it could not account for.
#[napi(object)]
pub struct ProjectedPackages {
    pub packages: Vec<ProjectedPackage>,
    pub start_packages: Vec<u32>,
    pub files: u32,
    pub unresolved: u32,
    pub unowned: u32,
}

pub(super) fn from_index(index: OpenedChain, mocking: &Mocking) -> Result<SourceTree, String> {
    let mut graph = Graph::read(&tree(index.layers(), mocking), "")?;
    graph.index = Some(index);
    Ok(SourceTree { graph: Arc::new(graph) })
}

pub(super) fn index_digest(index: &OpenedChain) -> Option<String> {
    let chain = index.chain();
    (chain.dropped == 0).then(|| crate::help_store::graph_digest(chain.published()))
}

pub(super) fn project(walk: &SourceWalk, directories: &[String], names: &[String]) -> ProjectedPackages {
    let by_directory = by_directory(directories.iter().map(String::as_str));
    let workspace_names: HashSet<&str> = names.iter().map(String::as_str).collect();
    let graph = &walk.graph;
    let mut owners = vec![NONE; graph.nodes()];
    let mut packages: BTreeMap<u32, BTreeMap<u32, bool>> = BTreeMap::new();
    let mut start_packages = BTreeSet::new();
    let (mut files, mut unresolved, mut unowned) = (0, 0, 0);
    for file in walk.reached() {
        files += 1;
        let path = graph.path(file);
        let missing = graph.unknown[file as usize] || graph.index.as_ref().is_some_and(|index| {
            let layers = index.layers();
            crate::chain_lookup::record(layers, path).is_some_and(|(_, (layer, row))| {
                let layer = &layers[layer];
                layer.records.missing_local_import(&layer.stored, row, &workspace_names)
            })
        });
        unresolved += u32::from(missing);
        if let Some(owner) = nearest(&by_directory, path) {
            owners[file as usize] = owner;
            packages.entry(owner).or_default();
            if walk.walked.depth[file as usize] == 0 {
                start_packages.insert(owner);
            }
        } else {
            unowned += 1;
        }
    }
    for file in walk.reached() {
        let from = owners[file as usize];
        let Some(takes) = packages.get_mut(&from) else { continue };
        for edge in graph.forward.of(file) {
            let to = owners[graph.forward.target[edge] as usize];
            if to != NONE && to != from {
                let type_only = graph.forward.is_type(edge);
                *takes.entry(to).or_insert(true) &= type_only;
            }
        }
    }

    let mut next = vec![Vec::new(); directories.len()];
    for (&id, takes) in &packages {
        next[id as usize] = takes.keys().map(|&to| to as usize).collect();
    }
    let layers = layers_of(&next);
    let packages = packages.into_iter().map(|(id, takes)| {
        let type_only_takes = takes.iter().filter_map(|(&to, &type_only)| type_only.then_some(to)).collect();
        ProjectedPackage { id, layer: layers[id as usize], takes: takes.into_keys().collect(), type_only_takes }
    }).collect();
    ProjectedPackages { files, unresolved, unowned, start_packages: start_packages.into_iter().collect(), packages }
}
