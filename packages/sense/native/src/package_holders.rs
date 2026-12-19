//! The packages that hold some files, read from the manifests above them alone.
//!
//! A question about a handful of files, such as which packages the unmerged
//! changes of a repository edit, is answered without the source index: the
//! manifests in those files' ancestor directories say which package each is in.

// compass: variance-authority.reach.relations

use napi_derive::napi;

use crate::package_owners::packages_above;

/// One package a file of the question is in: its directory, `''` at the root,
/// its name, and the names its manifest says it takes, runtime and development.
#[napi(object)]
pub struct HoldingPackage {
    pub directory: String,
    pub name: String,
    pub takes: Vec<String>,
}

/// Every package the manifests above `files`, spelled from `root`, declare, in
/// directory order. A file under none is held by none.
/// bound: the manifests of the directories above the files the caller names
#[napi]
pub fn packages_holding(root: String, files: Vec<String>) -> Vec<HoldingPackage> {
    packages_above(&root, files.iter().map(String::as_str))
        .into_iter()
        .map(|package| HoldingPackage {
            takes: package.depends.into_iter().chain(package.develops).collect(),
            directory: package.directory,
            name: package.name,
        })
        .collect()
}
