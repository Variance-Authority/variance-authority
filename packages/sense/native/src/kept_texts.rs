//! The texts a landing kept because no commit holds them: `.texts` in a cache
//! layer, each named by its digest. `kept-texts.ts` writes them where [`kept_text_path`] says.

// compass: variance-authority.reach

use std::path::{Path, PathBuf};

use napi_derive::napi;

use crate::checkout_layers::Layers;

/// Where the layer at `layer` keeps its texts.
fn directory(layer: &Path) -> PathBuf { layer.join(".texts") }

/// The name `digest`'s text has there: the digest without its version.
fn name(digest: &str) -> &str { digest.split_once(':').map_or(digest, |(_, name)| name) }

/// Where each layer keeps its texts, this checkout's before its primary's.
pub(crate) fn directories(layers: &Layers) -> impl Iterator<Item = PathBuf> + '_ {
    std::iter::once(&layers.top).chain((layers.base != layers.top).then_some(&layers.base)).map(|layer| directory(layer))
}

/// The text `digest` names in the first of `directories` that holds it. None when
/// none does, or what is there does not have that digest.
fn read(mut directories: impl Iterator<Item = PathBuf>, digest: &str) -> Option<String> {
    directories.find_map(|directory| {
        std::fs::read_to_string(directory.join(name(digest))).ok().filter(|text| crate::digest::of_string(text) == digest)
    })
}

/// The text `digest` names, as a landing kept it for the checkout at `root`.
pub(crate) fn kept(root: &Path, digest: &str) -> Option<String> {
    // A layer is named by its checkout's top with the links resolved, as `cache-layers.ts` names it.
    let root = crate::checkout_layers::physical(root);
    let layers = Layers::at(root.ancestors().find(|at| at.join(".git").exists()).unwrap_or(&root))?;
    read(directories(&layers), digest)
}

/// The text `digest` names, as a landing kept it in the first of `layers` that holds it.
/// bound: the two layers a checkout reads, its own and its primary's
#[napi(catch_unwind)]
pub fn kept_text(layers: Vec<String>, digest: String) -> Option<String> {
    read(layers.iter().map(|layer| directory(Path::new(layer))), &digest)
}

/// Where the layer at `layer` keeps the text `digest` names, or every text it keeps with no digest.
#[napi(catch_unwind)]
pub fn kept_text_path(layer: String, digest: Option<String>) -> String {
    let directory = directory(Path::new(&layer));
    digest.map_or(directory.clone(), |digest| directory.join(name(&digest))).to_string_lossy().into_owned()
}
