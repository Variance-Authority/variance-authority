//! The texts a landing kept because no commit holds them: `.texts` in a cache
//! layer, each named by its digest. `kept-texts.ts` writes them.

// compass: variance-authority.reach

use std::path::{Path, PathBuf};

use crate::cli::cache::Layers;

/// Where each layer keeps its texts, this checkout's before its primary's.
pub(crate) fn directories(layers: &Layers) -> impl Iterator<Item = PathBuf> + '_ {
    std::iter::once(&layers.top).chain((layers.base != layers.top).then_some(&layers.base)).map(|layer| layer.join(".texts"))
}

/// The text `digest` names, as a landing kept it for the checkout at `root`.
/// None when no layer kept it, or what is there does not have that digest.
pub(crate) fn kept(root: &Path, digest: &str) -> Option<String> {
    let (_, name) = digest.split_once(':')?;
    // A layer is named by its checkout's top with the links resolved, as `cache-layers.ts` names it.
    let root = crate::checkout_layers::physical(root);
    let layers = Layers::at(root.ancestors().find(|at| at.join(".git").exists()).unwrap_or(&root))?;
    let found = directories(&layers).find_map(|directory| {
        std::fs::read_to_string(directory.join(name)).ok().filter(|text| crate::digest::of_string(text) == digest)
    });
    found
}
