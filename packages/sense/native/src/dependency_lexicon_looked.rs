//! What one entry's or one pair's lookups chose a file from: directories, and the manifests that sent them there.
//!
//! A lookup asks for names in order and takes the first that is there, so its answer changes when a file it asked for
//! appears or the one it took goes, with no file the entry read moving. Both change the names of the directory the file
//! is in, or of the nearest one above it that exists, so the entry holds each of those up to its package's own, which
//! also shows a nested manifest that appears. A manifest is held itself, since its bytes choose too, and a lookup that
//! fails on one names it nowhere else. A `node_modules` and its scope directories are held for the owners.

// compass: variance-authority.reach.relations

use std::collections::{BTreeSet, HashSet};
use std::path::{Path, PathBuf};

use super::{relative, stamps};
use crate::emitted::published;
use crate::resolve::Resolvers;

pub(super) struct Looked<'a> { root: &'a Path, resolver: &'a Resolvers, visited: HashSet<PathBuf>, at: BTreeSet<String> }

/// Whether packages are installed in `directory`: a `node_modules`, or a scope directory in one.
fn holds_packages(directory: &Path) -> bool {
    let modules = |path: &Path| path.file_name().is_some_and(|name| name == "node_modules");
    modules(directory) || directory.file_name().is_some_and(stamps::is_scope) && directory.parent().is_some_and(modules)
}

impl<'a> Looked<'a> {
    pub(super) fn new(root: &'a Path, resolver: &'a Resolvers) -> Self {
        Self { root, resolver, visited: HashSet::new(), at: BTreeSet::new() }
    }

    /// Hold what a lookup that probed `paths` chose from, of the directories in `within` where one is given. One
    /// outside every `node_modules` is a workspace package's, and a pair that reaches one is never carried.
    pub(super) fn probed(&mut self, paths: Vec<PathBuf>, within: Option<&Path>) {
        for path in &paths {
            if path.ends_with("package.json") && published(path) && self.visited.insert(path.clone()) { self.hold(path, within); }
            for directory in path.ancestors().skip(1).take_while(|at| published(at) && !holds_packages(at)) {
                if self.visited.contains(directory) { break; }
                self.visited.insert(directory.to_owned());
                self.hold(directory, within);
            }
        }
    }

    fn hold(&mut self, path: &Path, within: Option<&Path>) {
        let Some(real) = self.resolver.canonical_if_present(path) else { return };
        if published(&real) && within.is_none_or(|within| real.starts_with(within)) { self.at.insert(relative(self.root, &real)); }
    }

    /// Whether everything held so far is in `looked`, which is sorted.
    pub(super) fn are_in(&self, looked: &[String]) -> bool { self.at.iter().all(|at| looked.binary_search(at).is_ok()) }

    pub(super) fn held(self) -> Vec<String> { self.at.into_iter().collect() }
}
