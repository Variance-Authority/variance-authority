//! The directories one entry's lookups chose a file from.
//!
//! A lookup asks for names in order and takes the first that is there, so its answer changes when a file it asked for
//! appears or the one it took goes, with no file the entry read moving. Both change the names of the directory the file
//! is in, or of the nearest one above it that exists, so the entry holds each of those up to its package's own, which
//! also shows a nested manifest that appears. A `node_modules` and its scope directories are held for the owners.

// compass: variance-authority.reach.relations

use std::collections::{BTreeSet, HashSet};
use std::path::{Path, PathBuf};

use super::relative;
use crate::emitted::published;
use crate::resolve::Resolvers;

pub(super) struct Looked<'a> { root: &'a Path, resolver: &'a Resolvers, visited: HashSet<PathBuf>, at: BTreeSet<String> }

/// Whether packages are installed in `directory`: a `node_modules`, or a scope directory in one.
fn holds_packages(directory: &Path) -> bool {
    let modules = |path: &Path| path.file_name().is_some_and(|name| name == "node_modules");
    modules(directory) || directory.file_name().is_some_and(|name| name.to_string_lossy().starts_with('@')) && directory.parent().is_some_and(modules)
}

impl<'a> Looked<'a> {
    pub(super) fn new(root: &'a Path, resolver: &'a Resolvers) -> Self {
        Self { root, resolver, visited: HashSet::new(), at: BTreeSet::new() }
    }

    /// Hold what a lookup that probed `paths` chose from, of the directories in `within` where one is given. One
    /// outside every `node_modules` is a workspace package's, and a pair that reaches one is never carried.
    pub(super) fn probed(&mut self, paths: Vec<PathBuf>, within: Option<&Path>) {
        for path in &paths {
            for directory in path.ancestors().skip(1).take_while(|at| published(at) && !holds_packages(at)) {
                if self.visited.contains(directory) { break; }
                self.visited.insert(directory.to_owned());
                let Some(real) = self.resolver.canonical_if_present(directory) else { continue };
                if published(&real) && within.is_none_or(|within| real.starts_with(within)) { self.at.insert(relative(self.root, &real)); }
            }
        }
    }

    pub(super) fn held(self) -> Vec<String> { self.at.into_iter().collect() }
}
