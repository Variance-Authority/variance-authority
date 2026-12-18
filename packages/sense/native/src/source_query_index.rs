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
        let layers = self.graph.index.as_ref()?.layers();
        let (_, (layer, row)) = crate::chain_lookup::record(layers, &file)?;
        let (stored, records) = (&layers[layer].stored, &layers[layer].records);
        stored.optional(records.digest.at(row)).map(str::to_owned)
    }

    /// Each package directory but the root's that holds a file the index
    /// holds, in code-unit order: the nearest manifest above each of its
    /// files, read here so no record crosses to ask it. `null` where the
    /// tree was drawn from no index.
    /// bound: the repository's packages.
    #[napi]
    pub fn package_directories(&self, root: String) -> Option<Vec<String>> {
        let opened = self.graph.index.as_ref()?;
        let layers = opened.layers();
        let owners = crate::package_owners::Ownership::read(&root, layers);
        let live = crate::chain_lookup::live_records(layers);
        let mut directories: Vec<String> = owners.holding(live.iter().map(|&(file, _)| file))
            .into_iter()
            .filter(|package| !package.directory.is_empty())
            .map(|package| package.directory.clone())
            .collect();
        directories.sort_by(|left, right| crate::order::code_unit(left, right));
        Some(directories)
    }
}
