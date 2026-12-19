//! What the source index a tree was drawn from says of its files: each
//! file's name, and the packages that hold one.

// compass: variance-authority.reach.source-index

use napi_derive::napi;

use super::SourceTree;

#[napi]
impl SourceTree {
    /// The name the index's newest record gives the text of `file`, its git
    /// blob name where git named it, or `null` where the tree was drawn from
    /// no index or it holds none.
    #[napi]
    pub fn name(&self, file: String) -> Option<String> {
        crate::chain_lookup::digest(self.graph.index.as_ref()?.layers(), &file).map(str::to_owned)
    }

    /// Whether the index the tree was drawn from was read whole, `published`,
    /// or only up to a segment that was missing or bad, `damaged`; `null`
    /// where it was drawn from no index.
    #[napi]
    pub fn index_state(&self) -> Option<&'static str> {
        let chain = self.graph.index.as_ref()?.chain();
        let whole = chain.dropped == 0 && !chain.references.is_empty() && chain.references.len() == chain.segments.len();
        Some(if whole { "published" } else { "damaged" })
    }

    /// Each package directory but the root's that holds a file the index
    /// at `index` holds, in code-unit order: the nearest package the code
    /// map beside it read above each of its files, or without one the
    /// nearest manifest on disk, read here so no record crosses to ask it. `null` where the tree was drawn from no index.
    /// bound: the repository's packages.
    #[napi]
    pub fn package_directories(&self, root: String, index: String) -> Option<Vec<String>> {
        let opened = self.graph.index.as_ref()?;
        let layers = opened.layers();
        let live = crate::chain_lookup::live_records(layers);
        let files = || live.iter().map(|&(file, _)| file);
        let owners = crate::package_owners::Ownership::indexed(&root, &index, layers);
        let mut directories: Vec<String> = owners.holding(files())
            .into_iter()
            .filter(|package| !package.directory.is_empty())
            .map(|package| package.directory.clone())
            .collect();
        directories.sort_by(|left, right| crate::order::code_unit(left, right));
        Some(directories)
    }
}

