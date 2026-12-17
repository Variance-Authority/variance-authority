//! A file walk projected onto the packages a reader already holds.

// compass: variance-authority.reach.relations

use std::collections::{BTreeMap, BTreeSet, HashMap};

use napi_derive::napi;

use super::SourceWalk;
use crate::package_owners::nearest;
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
    pub files: u32,
    pub unresolved: u32,
    pub unowned: u32,
}

pub(super) fn project(walk: &SourceWalk, directories: &[String]) -> ProjectedPackages {
    let by_directory: HashMap<&str, u32> = directories.iter().enumerate().map(|(id, directory)| {
        (if directory == "." { "" } else { directory.as_str() }, id as u32)
    }).collect();
    let graph = &walk.graph;
    let mut owners = vec![NONE; graph.nodes()];
    let mut packages: BTreeMap<u32, BTreeSet<u32>> = BTreeMap::new();
    let (mut files, mut unresolved, mut unowned) = (0, 0, 0);
    for file in walk.reached() {
        files += 1;
        unresolved += u32::from(graph.unknown[file as usize]);
        if let Some(owner) = nearest(&by_directory, graph.path(file)) {
            owners[file as usize] = owner;
            packages.entry(owner).or_default();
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
    ProjectedPackages { files, unresolved, unowned, packages: packages.into_iter().map(|(id, takes)| {
        ProjectedPackage { id, takes: takes.into_iter().collect() }
    }).collect() }
}
