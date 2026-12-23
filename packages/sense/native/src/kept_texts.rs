//! The texts a landing kept because no commit holds them: `.texts` in a cache
//! layer, each named by its digest. `kept-texts.ts` writes them.

// compass: variance-authority.reach.coverage

use std::path::{Path, PathBuf};

use crate::cli::cache::Layers;

/// Where each layer keeps its texts, this checkout's before its primary's.
pub(crate) fn directories(layers: &Layers) -> impl Iterator<Item = PathBuf> + '_ {
    std::iter::once(&layers.top).chain((layers.base != layers.top).then_some(&layers.base)).map(|layer| layer.join(".texts"))
}

/// The file that holds the text `digest` names, for the checkout at `root`.
/// None when no layer kept it, or what is there does not have that digest.
pub(crate) fn kept(root: &Path, digest: &str) -> Option<PathBuf> {
    let (_, name) = digest.split_once(':')?;
    let layers = Layers::at(root)?;
    let found = directories(&layers).map(|directory| directory.join(name)).find(|at| {
        std::fs::read_to_string(at).is_ok_and(|text| crate::digest::of_string(&text) == digest)
    });
    found
}
