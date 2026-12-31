use super::RuntimeTree;
use crate::repo_path::Listing;
use crate::resolve::Tsconfig;
use crate::side_effects::landings;

impl Listing for RuntimeTree {
    fn holds(&self, file: &str) -> bool {
        self.tree.graph.id(file).is_some()
    }
}

impl RuntimeTree {
    /// Where each source `file` imports from lands, by the files the graph holds.
    pub(crate) fn lands(&self, root: &str, file: &str, sources: Vec<String>, tsconfig: Tsconfig) -> Vec<String> {
        landings(root, file, &sources, Some(self), tsconfig, None)
    }
}
