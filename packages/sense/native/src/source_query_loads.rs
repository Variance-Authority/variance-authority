//! The arrows of a tree by file number, for a reader that keeps its own numbers.

// compass: variance-authority.reach.source-index

use super::{SourceTree, EDGE_KINDS};

impl SourceTree {
    /// Every file, from the graph's root, by number.
    pub(crate) fn files(&self) -> impl Iterator<Item = &str> {
        (0..self.graph.nodes() as u32).map(|id| self.graph.path(id))
    }

    /// What `file` depends on, each by number with the kind of its edge.
    pub(crate) fn targets(&self, file: usize) -> impl Iterator<Item = (usize, &'static str)> + '_ {
        let rows = &self.graph.forward;
        rows.of(file as u32).map(|edge| (rows.target[edge] as usize, EDGE_KINDS[rows.kind[edge] as usize]))
    }
}
