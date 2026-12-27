//! The texts a landing kept because no commit holds them: `.texts` in a cache
//! layer, each compressed and named by its digest. Kept, read, listed and dropped here alone, so no
//! caller holds a path into it.
//!
//! An empty file is a text that was dropped. Its name stays a day, because the list of names is
//! evidence of its own: a row cut from a listed text whose file is back at its commit is an edit undone.

// compass: variance-authority.reach

use std::collections::{BTreeSet, HashSet};
use std::io;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use napi_derive::napi;

use crate::checkout_layers::Layers;
use crate::journey_columns::{compress, decompress, FileFrame};
use crate::journey_output::replace;
use crate::record_layout::LAYOUT;

/// How long a dropped text's name stays. It outlives every landing and worktree seeding in
/// flight, which may be about to write a record that names it.
const NAME_STAYS: Duration = Duration::from_secs(24 * 60 * 60);

/// What starts the name of a note in `.texts` that holds the path of a record outside the layer.
const OUTSIDE: &str = "at-";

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

/// The text stored at `at`, when it decompresses to the one `digest` names.
fn stored(at: &Path, digest: &str) -> Option<String> {
    let text = String::from_utf8(decompress(&std::fs::read(at).ok()?, u32::MAX as usize).ok()?).ok()?;
    (crate::digest::of_string(&text) == digest).then_some(text)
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
/// it is there. One that reads back is not written again: the name is the content.
#[napi(catch_unwind)]
pub fn keep_text(layer: String, digest: String, text: String) -> bool {
    let at = directory(Path::new(&layer)).join(name(&digest));
    stored(&at, &digest).is_some() || compress(text.as_bytes(), 3).is_ok_and(|packed| write(&at, &packed).is_ok())
}

fn write(at: &Path, bytes: &[u8]) -> Result<(), String> {
    replace(at.to_str().ok_or("the path is not UTF-8")?, bytes)
}

/// Drop every text of the layer at `layer` that no record names, after a landing in `record`.
/// The records are the layer's own, its suites', in a primary checkout's layer those of each
/// worktree, whose record was seeded from this one, and each that landed here from outside the
/// layer. A dropped text is emptied at once, and its name goes [`NAME_STAYS`] later. A record
/// that cannot be read may name any of them, so it drops none and answers why.
#[napi(catch_unwind)]
pub fn drop_unnamed_texts(layer: String, record: String) -> napi::Result<()> {
    drop_unnamed(Path::new(&layer), Path::new(&record)).map_err(napi::Error::from_reason)
}

fn drop_unnamed(layer: &Path, record: &Path) -> Result<(), String> {
    let texts = directory(layer);
    // Listed before any record is read: a text kept meanwhile is not looked at.
    let mut unnamed: HashSet<String> = listed(&texts).map_err(|why| why.to_string())?.into_iter().collect();
    if unnamed.is_empty() { return Ok(()) }
    let mut records = Vec::new();
    for top in std::iter::once(layer.to_owned()).chain(directories_in(&layer.join(".work"))?) {
        for place in directories_in(&top.join("suites"))?.into_iter().chain([top]) { records.push(place.join("coverage.bin")); }
    }
    if !records.iter().any(|known| known == record) {
        let path = record.to_str().ok_or("the record's path is not UTF-8")?;
        write(&texts.join(format!("{OUTSIDE}{}", name(&crate::digest::of_string(path)))), path.as_bytes())?;
    }
    records.extend(outside(&texts)?);
    for record in records {
        forget_named(&record, &mut unnamed).map_err(|why| format!("{}: {why}", record.display()))?;
    }
    for digest in unnamed {
        let at = texts.join(name(&digest));
        let Ok(held) = std::fs::metadata(&at) else { continue };
        if held.len() > 0 {
            write(&at, &[])?;
        } else if held.modified().is_ok_and(|then| SystemTime::now().duration_since(then).is_ok_and(|age| age > NAME_STAYS)) {
            std::fs::remove_file(&at).map_err(|why| why.to_string())?;
        }
    }
    Ok(())
}

/// The records outside the layer that a landing kept texts in `texts` for.
fn outside(texts: &Path) -> Result<Vec<PathBuf>, String> {
    let notes = paths_in(texts)?.into_iter().filter(|path| path.file_name().and_then(|name| name.to_str()).is_some_and(|name| name.starts_with(OUTSIDE) && !name.contains('.')));
    notes.map(|note| std::fs::read_to_string(note).map(PathBuf::from).map_err(|why| why.to_string())).collect()
}

/// What `parent` holds, nothing where it does not exist.
fn paths_in(parent: &Path) -> Result<Vec<PathBuf>, String> {
    match std::fs::read_dir(parent) {
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(Vec::new()),
        entries => entries.and_then(|entries| entries.map(|entry| entry.map(|entry| entry.path())).collect()).map_err(|why| why.to_string()),
    }
}

fn directories_in(parent: &Path) -> Result<Vec<PathBuf>, String> {
    Ok(paths_in(parent)?.into_iter().filter(|path| path.is_dir()).collect())
}

/// Take from `unnamed` each digest that the record at `file`, or its runs record, spells anywhere.
fn forget_named(file: &Path, unnamed: &mut HashSet<String>) -> Result<(), String> {
    if let Some(mut record) = FileFrame::open(file)? {
        if !LAYOUT.coverage.readable(record.version) { return Err("not a recording this build reads".to_owned()) }
        let columns = record.selected(&["strings.blob"])?;
        // A record of cases alone has no rows, so it names no text.
        if !columns.is_empty() { forget_spelled(columns.held("strings.blob")?, unnamed); }
    }
    // `commitRunsFile` in TypeScript: only a `.bin` is replaced.
    let mut runs = if file.extension().is_some_and(|extension| extension == "bin") { file.with_extension("") } else { file.to_owned() }.into_os_string();
    runs.push(".runs.json");
    match std::fs::read(runs) {
        Err(error) if error.kind() == io::ErrorKind::NotFound => {}
        runs => {
            let runs = runs.map_err(|why| why.to_string())?;
            serde_json::from_slice::<serde::de::IgnoredAny>(&runs).map_err(|why| why.to_string())?;
            forget_spelled(&runs, unnamed);
        }
    }
    Ok(())
}

fn forget_spelled(bytes: &[u8], unnamed: &mut HashSet<String>) {
    const LENGTH: usize = "v1:".len() + 32;
    for at in memchr::memmem::find_iter(bytes, "v1:") {
        if let Some(Ok(digest)) = bytes.get(at..at + LENGTH).map(std::str::from_utf8) { unnamed.remove(digest); }
    }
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
    fn a_text_no_record_names_is_emptied_at_once_and_its_name_goes_a_day_later() {
        let top = std::env::temp_dir().join(format!("variance-dropped-texts-{}", std::process::id()));
        let layer = top.to_str().unwrap().to_owned();
        let [named, unnamed] = ["named", "unnamed"].map(crate::digest::of_string);
        for (digest, text) in [(&named, "named"), (&unnamed, "unnamed")] { assert!(keep_text(layer.clone(), digest.clone(), text.to_owned())); }
        std::fs::write(top.join("coverage.runs.json"), format!("{{\"a.ts\":\"{named}\"}}")).unwrap();
        let at = directory(&top).join(name(&unnamed));

        drop_unnamed(&top, &top.join("coverage.bin")).unwrap();
        drop_unnamed(&top, &top.join("coverage.bin")).unwrap();
        assert_eq!(std::fs::metadata(&at).unwrap().len(), 0);
        assert_eq!(kept_digests(vec![layer.clone()]).len(), 2);
        assert_eq!(kept_text(vec![layer.clone()], unnamed.clone()), None);

        let dated = |age| std::fs::File::options().write(true).open(&at).unwrap().set_modified(SystemTime::now() - age).unwrap();
        dated(NAME_STAYS + Duration::from_secs(60));
        drop_unnamed(&top, &top.join("coverage.bin")).unwrap();
        assert_eq!(kept_digests(vec![layer.clone()]), [named.clone()]);
        assert_eq!(kept_text(vec![layer], named), Some("named".to_owned()));
        std::fs::remove_dir_all(top).unwrap();
    }
}
