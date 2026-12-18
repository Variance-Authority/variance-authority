//! A file walk projected onto the packages a reader already holds.

// compass: variance-authority.reach.relations

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};

use napi_derive::napi;

use super::{Graph, SourceTree, SourceWalk};
use crate::index_chain::OpenedChain;
use crate::orient_map_pages::{layer_span, layers_of};
use crate::package_owners::{by_directory, nearest};
use crate::source_tree::{tree, Mocking};
use std::sync::Arc;
use crate::segment::NONE;

/// A package already named by the Map.
#[napi(object)]
pub struct PackageToProject {
    pub directory: String,
    pub name: String,
    /// Its innermost area's id, such as `4.1`.
    pub area: Option<String>,
}

/// One reached package, named by the position of its directory in the input.
#[napi(object)]
pub struct ProjectedPackage {
    pub id: u32,
    pub layer: u32,
    pub takes: Vec<u32>,
    /// Targets for which every reached import is type-only.
    pub type_only_takes: Vec<u32>,
}

/// A Map area with the layers of the packages reached within it.
#[napi(object)]
pub struct ProjectedArea {
    pub id: String,
    pub packages: u32,
    pub low: u32,
    pub high: u32,
    pub median: u32,
}

/// The packages a file walk reaches and the files it could not account for.
#[napi(object)]
pub struct ProjectedPackages {
    pub packages: Vec<ProjectedPackage>,
    pub areas: Vec<ProjectedArea>,
    pub start_packages: Vec<u32>,
    pub seeds: u32,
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

#[napi]
impl SourceTree {
    /// Project the forward walk from files owned by the declared workspace members.
    /// bound: declared member directories, the supplied packages, their crossings and ancestor areas.
    #[napi]
    pub fn project_workspace(&self, inputs: Vec<PackageToProject>, members: Vec<String>) -> ProjectedPackages {
        let mut directories = by_directory(inputs.iter().map(|package| package.directory.as_str()));
        // A declared member can own the starting files even without a Map box.
        let member_ids: HashSet<u32> = members.iter().map(|directory| {
            let directory = if directory == "." { "" } else { directory.as_str() };
            *directories.entry(directory).or_insert(NONE)
        }).collect();
        let graph = &self.graph;
        let seeds: Vec<u32> = (graph.lo..graph.hi)
            .filter(|&id| nearest(&directories, graph.path(id)).is_some_and(|owner| member_ids.contains(&owner)))
            .collect();
        let walk = SourceWalk { walked: graph.walk(&seeds, false), graph: Arc::clone(graph) };
        project(&walk, &inputs, &directories)
    }
}

#[napi]
impl SourceWalk {
    /// The reached files grouped by their nearest package, with crossings between reached files.
    /// bound: the supplied packages, their crossings, and their ancestor areas.
    #[napi]
    pub fn project_packages(&self, inputs: Vec<PackageToProject>) -> ProjectedPackages {
        let directories = by_directory(inputs.iter().map(|package| package.directory.as_str()));
        project(self, &inputs, &directories)
    }
}

fn project(walk: &SourceWalk, inputs: &[PackageToProject], directories: &HashMap<&str, u32>) -> ProjectedPackages {
    let workspace_names: HashSet<&str> = inputs.iter().map(|package| package.name.as_str()).collect();
    let graph = &walk.graph;
    let mut owners = vec![NONE; graph.nodes()];
    let mut packages: BTreeMap<u32, BTreeMap<u32, bool>> = BTreeMap::new();
    let mut start_packages = BTreeSet::new();
    let (mut files, mut seeds, mut unresolved, mut unowned) = (0, 0, 0, 0);
    for file in walk.reached() {
        files += 1;
        let starting = walk.walked.depth[file as usize] == 0;
        seeds += u32::from(starting);
        let path = graph.path(file);
        let missing = graph.unknown[file as usize] || graph.index.as_ref().is_some_and(|index| {
            let layers = index.layers();
            crate::chain_lookup::record(layers, path).is_some_and(|(_, (layer, row))| {
                let layer = &layers[layer];
                layer.records.missing_local_import(&layer.stored, row, &workspace_names)
            })
        });
        unresolved += u32::from(missing);
        if let Some(owner) = nearest(directories, path).filter(|&owner| owner != NONE) {
            owners[file as usize] = owner;
            packages.entry(owner).or_default();
            if starting {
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
                let type_only = graph.forward.by_type(Some((file, edge)));
                *takes.entry(to).or_insert(true) &= type_only;
            }
        }
    }

    let mut next = vec![Vec::new(); inputs.len()];
    for (&id, takes) in &packages {
        next[id as usize] = takes.keys().map(|&to| to as usize).collect();
    }
    let layers = layers_of(&next);
    let packages: Vec<_> = packages.into_iter().map(|(id, takes)| {
        let type_only_takes = takes.iter().filter_map(|(&to, &type_only)| type_only.then_some(to)).collect();
        ProjectedPackage { id, layer: layers[id as usize], takes: takes.into_keys().collect(), type_only_takes }
    }).collect();
    let areas = areas_of(&packages, inputs);
    ProjectedPackages { files, seeds, unresolved, unowned, start_packages: start_packages.into_iter().collect(), packages, areas }
}


fn areas_of(packages: &[ProjectedPackage], inputs: &[PackageToProject]) -> Vec<ProjectedArea> {
    let mut by_area: BTreeMap<&str, Vec<u32>> = BTreeMap::new();
    for package in packages {
        let mut area = inputs[package.id as usize].area.as_deref();
        while let Some(id) = area {
            by_area.entry(id).or_default().push(package.layer);
            area = id.rsplit_once('.').map(|(parent, _)| parent);
        }
    }
    by_area.into_iter().map(|(id, layers)| {
        let packages = layers.len() as u32;
        let (low, high, median) = layer_span(layers);
        ProjectedArea { id: id.to_owned(), packages, low, high, median }
    }).collect()
}

#[napi]
impl SourceTree {
    /// The git blob name the index's newest record gives the text of `file`,
    /// or `null` where the tree was drawn from no index or it holds none.
    #[napi]
    pub fn name(&self, file: String) -> Option<String> {
        let layers = self.graph.index.as_ref()?.layers();
        let (_, (layer, row)) = crate::chain_lookup::record(layers, &file)?;
        let (stored, records) = (&layers[layer].stored, &layers[layer].records);
        stored.optional(records.digest.at(row)).map(str::to_owned)
    }

    /// Each package directory but the root's that holds a file the index
    /// holds, in code-unit order: the packages the code map beside the index
    /// at `index` read, or the manifests above its files, read here so no
    /// record crosses to ask it.
    /// bound: the repository's packages.
    #[napi]
    pub fn package_directories(&self, root: String, index: String) -> Vec<String> {
        let Some(opened) = self.graph.index.as_ref() else { return Vec::new() };
        let layers = opened.layers();
        let owners = crate::package_owners::Ownership::indexed(&root, &index, layers);
        let live = crate::chain_lookup::live_records(layers);
        let mut directories: Vec<String> = owners.holding(live.iter().map(|&(file, _)| file))
            .into_iter()
            .filter(|package| !package.directory.is_empty())
            .map(|package| package.directory.clone())
            .collect();
        directories.sort_by(|left, right| crate::order::code_unit(left, right));
        directories
    }
}
