//! The runtime tree as the graph a module's verdict is settled by
//! (`module_settled.rs`).

// compass: variance-authority.reach

use std::convert::Infallible;

use crate::module_settled::{settled, Graph, ModuleVerdict};
use crate::resolve::Tsconfig;
use crate::source_query::RuntimeTree;

struct Held<'a> {
    root: &'a str,
    tree: &'a RuntimeTree,
    tsconfig: &'a Tsconfig,
}

impl Graph for Held<'_> {
    type Error = Infallible;
    fn lands(&self, file: &str, sources: Vec<String>) -> Result<Vec<String>, Infallible> {
        Ok(self.tree.lands(self.root, file, sources, self.tsconfig.clone()))
    }
    fn imports(&self, file: &str) -> Result<Vec<String>, Infallible> {
        Ok(self.tree.runtime_targets(file).into_iter().map(str::to_owned).collect())
    }
    fn loads(&self, files: Vec<String>) -> Result<Vec<String>, Infallible> {
        Ok(self.tree.loaded_from(files.iter().map(String::as_str)))
    }
}

/// The verdict on `file`'s change, settled by what `tree` says it loads.
pub(super) fn verdict(
    root: &str,
    tree: &RuntimeTree,
    tsconfig: &Tsconfig,
    file: &str,
    before: &str,
    after: &str,
) -> Option<ModuleVerdict> {
    let Ok(verdict) = settled(Some(root), Some(&Held { root, tree, tsconfig }), file, before, after);
    verdict
}

#[cfg(test)]
#[path = "select_record_settled_tests.rs"]
mod tests;
