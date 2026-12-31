//! The runtime tree as the graph a module's verdict is settled by
//! (`module_settled.rs`).

// compass: variance-authority.reach

use std::convert::Infallible;

use crate::module_settled::{settled, Graph, ModuleVerdict};
use crate::side_effects::resolve_sources;
use crate::source_query::RuntimeTree;

/// The setting as the resolver's JavaScript callers spell it.
pub(super) fn spelled(tsconfig: &crate::resolve::Tsconfig) -> Option<napi::Either<String, bool>> {
    use crate::resolve::Tsconfig;
    match tsconfig {
        Tsconfig::Auto => None,
        Tsconfig::Named(path) => Some(napi::Either::A(path.to_string_lossy().into_owned())),
        Tsconfig::Off => Some(napi::Either::B(false)),
    }
}

struct Held<'a> {
    root: &'a str,
    tree: &'a RuntimeTree,
    tsconfig: Option<napi::Either<String, bool>>,
}

impl Graph for Held<'_> {
    type Error = Infallible;
    fn lands(&self, file: &str, sources: Vec<String>) -> Result<Vec<String>, Infallible> {
        Ok(resolve_sources(self.root.to_owned(), file.to_owned(), sources, None, self.tsconfig.clone(), None))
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
    tsconfig: Option<napi::Either<String, bool>>,
    file: &str,
    before: &str,
    after: &str,
) -> Option<ModuleVerdict> {
    let Ok(verdict) = settled(Some(root), Some(&Held { root, tree, tsconfig }), file, before, after);
    verdict
}
