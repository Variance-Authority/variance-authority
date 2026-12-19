//! The packages that hold some files, read from the manifests above them alone.
//!
//! A question about a handful of files, such as which packages the unmerged
//! changes of a repository edit, is answered without the source index: the
//! manifests in those files' ancestor directories say which package each is in.

// compass: variance-authority.reach.relations

use napi_derive::napi;

use std::collections::HashMap;

use crate::orient_map_pages::layers_of;
use crate::package_owners::packages_above;

/// One package a file of the question is in: its directory, `''` at the root,
/// its name, the names its manifest says it takes, runtime and development,
/// and its layer among the packages of the answer, by the code map's rule:
/// 1 for one that takes none of them, and packages that take each other share one.
#[napi(object)]
pub struct HoldingPackage {
    pub directory: String,
    pub name: String,
    pub takes: Vec<String>,
    pub layer: u32,
}

/// Every package the manifests above `files`, spelled from `root`, declare, in
/// directory order. A file under none is held by none.
/// bound: the manifests of the directories above the files the caller names
#[napi]
pub fn packages_holding(root: String, files: Vec<String>) -> Vec<HoldingPackage> {
    let above = packages_above(&root, files.iter().map(String::as_str));
    let at: HashMap<&str, usize> = above.iter().enumerate().map(|(i, package)| (package.name.as_str(), i)).collect();
    let next: Vec<Vec<usize>> = above.iter().map(|package| package.depends.iter().chain(&package.develops).filter_map(|name| at.get(name.as_str()).copied()).collect()).collect();
    let layers = layers_of(&next);
    above
        .into_iter()
        .zip(layers)
        .map(|(package, layer)| HoldingPackage {
            takes: package.depends.into_iter().chain(package.develops).collect(),
            directory: package.directory,
            name: package.name,
            layer,
        })
        .collect()
}
