//! The texts a landing kept because no commit holds them: `.texts` in a cache
//! layer, each named by its digest. Kept, read and listed here alone, so no caller holds a path into it.

// compass: variance-authority.reach

use std::collections::{BTreeSet, HashSet};
use std::io;
use std::path::{Path, PathBuf};

use napi_derive::napi;

use crate::checkout_layers::Layers;

/// Where the layer at `layer` keeps its texts.
fn directory(layer: &Path) -> PathBuf { layer.join(".texts") }

/// The name `digest`'s text has there: the digest without its version.
fn name(digest: &str) -> &str { digest.split_once(':').map_or(digest, |(_, name)| name) }

/// The layers a checkout looks for a kept text in: its own before its primary's.
fn nearest(layers: &Layers) -> impl Iterator<Item = &PathBuf> {
    std::iter::once(&layers.top).chain((layers.base != layers.top).then_some(&layers.base))
}

/// Where each layer keeps its texts, this checkout's before its primary's.
fn directories(layers: &Layers) -> impl Iterator<Item = PathBuf> + '_ {
    nearest(layers).map(|layer| directory(layer))
}

/// The layers [`kept`] reads for this checkout: `keptLayers` in TypeScript.
pub(crate) fn layers(layers: &Layers) -> Vec<String> {
    nearest(layers).map(|layer| layer.to_string_lossy().into_owned()).collect()
}

/// The text `digest` names in the first of `directories` that holds it. None when
/// none does, or what is there does not have that digest.
fn read(mut directories: impl Iterator<Item = PathBuf>, digest: &str) -> Option<String> {
    directories.find_map(|directory| {
        std::fs::read_to_string(directory.join(name(digest))).ok().filter(|text| crate::digest::of_string(text) == digest)
    })
}

/// The digests of the texts in `directory`, none where it does not exist. A name that is
/// not a digest's, a write in flight among them, is no kept text.
fn listed(directory: &Path) -> io::Result<Vec<String>> {
    let names = match std::fs::read_dir(directory) {
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(Vec::new()),
        names => names?,
    };
    names.filter_map(|entry| entry.map(|entry| entry.file_name().to_str().and_then(crate::digest::of_hex)).transpose()).collect()
}

/// Every digest `layers` keep a text for. An error where a layer that exists does not read.
pub(crate) fn digests(layers: &Layers) -> io::Result<HashSet<String>> {
    let mut found = HashSet::new();
    for directory in directories(layers) { found.extend(listed(&directory)?); }
    Ok(found)
}

/// [`kept_text`], borrowed: `layers` are the caller's, so every reader of one checkout looks in the same ones.
pub(crate) fn kept(layers: &[String], digest: &str) -> Option<String> {
    read(layers.iter().map(|layer| directory(Path::new(layer))), digest)
}

/// The text `digest` names, as a landing kept it in the first of `layers` that holds it.
/// bound: the two layers a checkout reads, its own and its primary's
#[napi(catch_unwind)]
pub fn kept_text(layers: Vec<String>, digest: String) -> Option<String> {
    kept(&layers, &digest)
}

/// Every digest `layers` keep a text for, no text read. A layer
/// that does not read adds none.
/// bound: the texts landings kept over uncommitted edits, not the checkout's files
#[napi(catch_unwind)]
pub fn kept_digests(layers: Vec<String>) -> Vec<String> {
    let found: BTreeSet<String> = layers.iter().filter_map(|layer| listed(&directory(Path::new(layer))).ok()).flatten().collect();
    found.into_iter().collect()
}

/// Keep `text` in the layer at `layer` under `digest`, its own digest, and answer whether
/// it is there. One already there is not written again: the name is the content.
#[napi(catch_unwind)]
pub fn keep_text(layer: String, digest: String, text: String) -> bool {
    let at = directory(Path::new(&layer)).join(name(&digest));
    at.exists() || at.to_str().is_some_and(|at| crate::journey_output::replace(at, text.as_bytes()).is_ok())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_text_kept_is_listed_and_read_back_and_a_write_in_flight_is_neither() {
        let top = std::env::temp_dir().join(format!("variance-kept-texts-{}", std::process::id()));
        let layer = top.to_str().unwrap().to_owned();
        let digest = crate::digest::of_string("text");
        assert_eq!(listed(&directory(&top)).unwrap(), Vec::<String>::new());

        assert!(keep_text(layer.clone(), digest.clone(), "text".to_owned()));
        std::fs::write(directory(&top).join(format!("{}.tmp-1-2", name(&digest))), "te").unwrap();

        assert_eq!(kept_digests(vec![layer.clone()]), [digest.clone()]);
        assert_eq!(kept_text(vec![layer], digest), Some("text".to_owned()));
        std::fs::remove_dir_all(top).unwrap();
    }
}
