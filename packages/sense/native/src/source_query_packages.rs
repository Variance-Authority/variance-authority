//! A file walk projected onto the packages a reader already holds.

// compass: variance-authority.reach.relations

use std::collections::{BTreeMap, BTreeSet, HashSet};

use napi_derive::napi;

use super::{Graph, SourceTree, SourceWalk};
use crate::index_chain::OpenedChain;
use crate::package_owners::{by_directory, nearest};
use crate::source_tree::{tree, Mocking};
use std::sync::Arc;
use crate::segment::NONE;

/// One reached package, named by the position of its directory in the input.
#[napi(object)]
pub struct ProjectedPackage {
    pub id: u32,
    pub takes: Vec<u32>,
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
    let mut packages: BTreeMap<u32, BTreeSet<u32>> = BTreeMap::new();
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
        let Some(takes) = packages.get_mut(&owners[file as usize]) else { continue };
        for edge in graph.forward.of(file) {
            let from = owners[file as usize];
            let to = owners[graph.forward.target[edge] as usize];
            if to != NONE && to != from {
                takes.insert(to);
            }
        }
    }
    ProjectedPackages { files, unresolved, unowned, start_packages: start_packages.into_iter().collect(), packages: packages.into_iter().map(|(id, takes)| {
        ProjectedPackage { id, takes: takes.into_iter().collect() }
    }).collect() }
}
