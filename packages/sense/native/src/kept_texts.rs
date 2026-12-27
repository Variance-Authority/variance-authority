//! The texts a landing kept because no commit holds them: `.texts` in a cache
//! layer, each compressed and named by its digest. Kept, read, listed and dropped here alone, so no
//! caller holds a path into it.
//!
//! An empty file is a text that was dropped. Its name stays, because the list of names is evidence
//! of its own: a row cut from a listed text whose file is back at its commit is an edit undone.

// compass: variance-authority.reach

use std::collections::{BTreeSet, HashSet};
use std::io;
use std::path::{Path, PathBuf};

use napi_derive::napi;

use crate::checkout_layers::Layers;
use crate::journey_columns::{compress, decompress, FileFrame};
use crate::journey_output::replace;
use crate::record_layout::LAYOUT;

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

/// The text `digest` names, when `bytes` are its bytes.
fn verified(bytes: Vec<u8>, digest: &str) -> Option<String> {
    String::from_utf8(bytes).ok().filter(|text| crate::digest::of_string(text) == digest)
}

/// The text `digest` names, when `bytes` decompress to it.
fn packed(bytes: &[u8], digest: &str) -> Option<String> {
    verified(decompress(bytes, u32::MAX as usize).ok()?, digest)
}

/// The text stored at `at`, when it is the one `digest` names. 0.42 and older stored it as it was,
/// and a record written then still needs it.
fn stored(at: &Path, digest: &str) -> Option<String> {
    let bytes = std::fs::read(at).ok()?;
    packed(&bytes, digest).or_else(|| verified(bytes, digest))
}

/// The text `digest` names in the first of `directories` that holds it. None when
/// none does, or what is there does not have that digest.
fn read(mut directories: impl Iterator<Item = PathBuf>, digest: &str) -> Option<String> {
    directories.find_map(|directory| stored(&directory.join(name(digest)), digest))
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

/// Every digest `layers` once kept a text for, dropped since or not. An error where a layer that exists does not read.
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

/// Every digest `layers` once kept a text for, dropped since or not, no text read. A layer
/// that does not read adds none.
/// bound: the texts landings kept over uncommitted edits, not the checkout's files
#[napi(catch_unwind)]
pub fn kept_digests(layers: Vec<String>) -> Vec<String> {
    let found: BTreeSet<String> = layers.iter().filter_map(|layer| listed(&directory(Path::new(layer))).ok()).flatten().collect();
    found.into_iter().collect()
}

/// Keep `text` in the layer at `layer` under `digest`, its own digest, and answer whether
/// it is there. One compressed already is not written again: the name is the content.
#[napi(catch_unwind)]
pub fn keep_text(layer: String, digest: String, text: String) -> bool {
    let at = directory(Path::new(&layer)).join(name(&digest));
    std::fs::read(&at).is_ok_and(|bytes| packed(&bytes, &digest).is_some()) || compress(text.as_bytes(), 3).is_ok_and(|packed| write(&at, &packed).is_ok())
}

fn write(at: &Path, bytes: &[u8]) -> Result<(), String> {
    replace(at.to_str().ok_or("the path is not UTF-8")?, bytes)
}

/// Those of `digests` that a recording among `records`, or a runs record among `runs`, spells
/// anywhere, in their order. One that does not exist names none; one that cannot be read may name
/// any of them, and is the error.
/// bound: the texts landings kept over uncommitted edits, and one record a suite and worktree
#[napi(catch_unwind)]
pub fn digests_named(digests: Vec<String>, records: Vec<String>, runs: Vec<String>) -> napi::Result<Vec<String>> {
    named(digests, &records, &runs).map_err(napi::Error::from_reason)
}

fn named(mut digests: Vec<String>, records: &[String], runs: &[String]) -> Result<Vec<String>, String> {
    let mut unnamed: HashSet<String> = digests.iter().cloned().collect();
    for (files, forget) in [(records, in_recording as fn(&Path, &mut HashSet<String>) -> _), (runs, in_runs)] {
        for file in files { forget(Path::new(file), &mut unnamed).map_err(|why| format!("{file}: {why}"))?; }
    }
    digests.retain(|digest| !unnamed.contains(digest));
    Ok(digests)
}

/// Take from `unnamed` each digest the recording at `file` spells.
fn in_recording(file: &Path, unnamed: &mut HashSet<String>) -> Result<(), String> {
    let Some(mut record) = FileFrame::open(file)? else { return Ok(()) };
    if !LAYOUT.coverage.readable(record.version) { return Err("not a recording this build reads".to_owned()) }
    let columns = record.selected(&["strings.blob"])?;
    // A record of cases alone has no rows, so it names no text.
    if !columns.is_empty() { forget_spelled(columns.held("strings.blob")?, unnamed); }
    Ok(())
}

/// Take from `unnamed` each digest the runs record at `file` spells.
fn in_runs(file: &Path, unnamed: &mut HashSet<String>) -> Result<(), String> {
    let runs = match std::fs::read(file) {
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(()),
        runs => runs.map_err(|why| why.to_string())?,
    };
    serde_json::from_slice::<serde::de::IgnoredAny>(&runs).map_err(|why| why.to_string())?;
    forget_spelled(&runs, unnamed);
    Ok(())
}

fn forget_spelled(bytes: &[u8], unnamed: &mut HashSet<String>) {
    for digest in crate::digest::spelled_in(bytes) { unnamed.remove(digest); }
}

/// Empty the text the layer at `layer` keeps for each of `digests`. Its name stays listed.
/// bound: the texts landings kept over uncommitted edits
#[napi(catch_unwind)]
pub fn empty_texts(layer: String, digests: Vec<String>) -> napi::Result<()> {
    let texts = directory(Path::new(&layer));
    for at in digests.iter().map(|digest| texts.join(name(digest))) {
        if std::fs::metadata(&at).is_ok_and(|held| held.len() > 0) { write(&at, &[]).map_err(napi::Error::from_reason)?; }
    }
    Ok(())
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

    #[test]
    fn a_text_no_record_names_is_emptied_and_stays_listed() {
        let top = std::env::temp_dir().join(format!("variance-dropped-texts-{}", std::process::id()));
        let layer = top.to_str().unwrap().to_owned();
        let [named, unnamed] = ["named", "unnamed"].map(crate::digest::of_string);
        for (digest, text) in [(&named, "named"), (&unnamed, "unnamed")] { assert!(keep_text(layer.clone(), digest.clone(), text.to_owned())); }
        std::fs::write(top.join("coverage.runs.json"), format!("{{\"a.ts\":\"{named}\"}}")).unwrap();
        let at = directory(&top).join(name(&unnamed));

        let runs = |name: &str| vec![top.join(name).to_str().unwrap().to_owned()];
        let listed = kept_digests(vec![layer.clone()]);
        assert_eq!(super::named(listed.clone(), &runs("coverage.bin"), &runs("coverage.runs.json")).unwrap(), [named.clone()]);
        std::fs::write(top.join("torn.runs.json"), "{").unwrap();
        assert!(super::named(listed, &[], &runs("torn.runs.json")).unwrap_err().contains("torn.runs.json"));
        for _ in 0..2 { empty_texts(layer.clone(), vec![unnamed.clone()]).unwrap(); }
        assert_eq!(std::fs::metadata(&at).unwrap().len(), 0);
        assert_eq!(kept_digests(vec![layer.clone()]).len(), 2);
        assert_eq!(kept_text(vec![layer.clone()], unnamed), None);
        assert_eq!(kept_text(vec![layer], named), Some("named".to_owned()));
        std::fs::remove_dir_all(top).unwrap();
    }
}
