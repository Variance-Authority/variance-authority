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
    older: bool,
}

impl Graph for Held<'_> {
    type Error = Infallible;
    fn holds(&self, file: &str) -> Result<bool, Infallible> {
        Ok(!self.older && self.tree.holds(file))
    }
    fn lands(&self, file: &str, sources: Vec<String>) -> Result<Vec<String>, Infallible> {
        Ok(self.tree.lands(self.root, file, sources, self.tsconfig.clone()))
    }
    fn imports(&self, files: Vec<String>) -> Result<Vec<String>, Infallible> {
        Ok(files.iter().flat_map(|file| self.tree.runtime_targets(file)).map(str::to_owned).collect())
    }
}

/// The verdict on `file`'s change, settled by what `tree` says it loads. An
/// `older` tree may lack the import an effect arrives through, so it follows none.
pub(super) fn verdict(
    root: &str,
    tree: &RuntimeTree,
    tsconfig: &Tsconfig,
    older: bool,
    file: &str,
    before: &str,
    after: &str,
) -> Option<ModuleVerdict> {
    let Ok(verdict) = settled(Some(root), Some(&Held { root, tree, tsconfig, older }), file, before, after);
    verdict
}

#[cfg(test)]
#[path = "select_record_settled_tests.rs"]
mod tests;
