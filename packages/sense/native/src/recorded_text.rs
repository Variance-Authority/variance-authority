//! The text each file of a recording was recorded from, and how it differs from
//! the text held now. A recording numbers its lines in that text, so a
//! reader that places a line by the text the recording names asks here.

// compass: variance-authority.reach

use std::collections::{BTreeSet, HashMap, HashSet};
use std::path::Path;

use napi_derive::napi;

use crate::journey_columns::FileFrame;
use crate::record_coverage::{bounds, snapshot_id, text_of, Text};
use crate::record_layout::LAYOUT;

/// Whether this build follows the record's probe recipe.
pub(crate) fn follows_recipe(recipe: &str) -> bool {
    use variance_sense_instrument::{Mode, LOADS_INSTRUMENTATION};
    [Mode::Presence.instrumentation(), Mode::Entries.instrumentation(), LOADS_INSTRUMENTATION].contains(&recipe)
}

/// The recipe named by the record and whether this build still follows it.
#[napi(object)]
pub struct RecordedProbeRecipe {
    pub name: String,
    pub current: bool,
}

/// Read a coverage record's probe recipe, if it has one.
/// bound: one recipe from the coverage header and its dictionary
#[napi(catch_unwind)]
pub fn recorded_probe_recipe(file: String) -> Option<RecordedProbeRecipe> {
    probe_recipe(Path::new(&file))
}

/// Whether a named snapshot was cut under retired probes.
pub(crate) fn has_retired_probes(file: &Path) -> bool {
    probe_recipe(file).is_some_and(|recipe| !recipe.current)
}

fn probe_recipe(file: &Path) -> Option<RecordedProbeRecipe> {
    let mut frame = FileFrame::open(file).ok()??;
    if !LAYOUT.coverage.readable(frame.version) { return None }
    let mut columns = frame.selected(&["snapshot.instrumentation", "strings.blob", "strings.off"]).ok()?;
    let recipe = snapshot_id(&mut columns, "snapshot.instrumentation", false).ok()??;
    let offsets = columns.take_words("strings.off").ok()?;
    let strings = read_dictionary(columns.held("strings.blob").ok()?, &offsets).ok()?;
    let name = strings.get(recipe).ok()?;
    Some(RecordedProbeRecipe { name: name.to_owned(), current: follows_recipe(name) })
}

/// Open the dictionary when it was read without the rest of the coverage columns.
fn read_dictionary<'a>(blob: &'a [u8], offsets: &'a [u32]) -> Result<Text<'a>, String> {
    bounds("strings.off", offsets, blob.len())?;
    text_of(blob, offsets)
}

/// The texts a record instrumented, by digest, and the recipe that cut them.
pub(crate) struct Texts {
    recipe: String,
    of: HashMap<String, BTreeSet<String>>,
}

impl Texts {
    /// Whether the text was cut by a recipe this reading follows.
    pub(crate) fn follows(&self) -> bool {
        follows_recipe(&self.recipe)
    }

    /// The texts of `files` alone, or of every file. None for a record that keeps its cases alone, which has no digest to compare.
    pub(crate) fn read(record: &mut FileFrame, files: Option<&[&str]>) -> Result<Option<Self>, String> {
        let mut columns = record.selected(&[
            "strings.blob",
            "strings.off",
            "snapshot.instrumentation",
            "modules.path",
            "modules.source",
            "modules.instrumented",
        ])?;
        if columns.is_empty() {
            return Ok(None);
        }
        let recipe = snapshot_id(&mut columns, "snapshot.instrumentation", false)?.unwrap_or_default();
        let paths = columns.take_words("modules.path")?;
        let sources = columns.take_words("modules.source")?;
        let instrumented = columns.take_bytes("modules.instrumented")?;
        let offsets = columns.take_words("strings.off")?;
        let strings = read_dictionary(columns.held("strings.blob")?, &offsets)?;
        if sources.len() != paths.len() || instrumented.len() != paths.len() {
            return Err("coverage module columns disagree".to_owned());
        }
        let files: Option<HashSet<&str>> = files.map(|files| files.iter().copied().collect());
        let mut of: HashMap<String, BTreeSet<String>> = HashMap::new();
        for ((path, source), cut) in paths.into_iter().zip(sources).zip(instrumented) {
            if cut != 1 { continue }
            let path = strings.get(path)?;
            if files.as_ref().is_none_or(|files| files.contains(path)) { of.entry(path.to_owned()).or_default().insert(strings.get(source)?.to_owned()); }
        }
        Ok(Some(Self { recipe: strings.get(recipe)?.to_owned(), of }))
    }

    /// The digest each instrumented row of `file` names, once.
    fn digests(&self, file: &str) -> impl Iterator<Item = &str> {
        self.of.get(file).into_iter().flatten().map(String::as_str)
    }

    /// Whether `file` was cut from the text `digest` names, and from no other. None when it was not instrumented.
    pub(crate) fn holds(&self, file: &str, digest: &str) -> Option<bool> {
        self.of.get(file).map(|held| held.iter().all(|held| held == digest))
    }
}

/// Whether rows naming `digests` were cut from the recorded commit's text, `committed` being its
/// digest. A digest proves the text, so every row has to name it, and no row names none.
pub(crate) fn cut_from<'d>(mut digests: impl Iterator<Item = &'d str>, committed: &str) -> bool {
    digests.next() == Some(committed) && digests.all(|digest| digest == committed)
}

/// [`cut_from`] for the selector, which reads the text itself, under each name a file is held by.
/// bound: the rows of one file
#[napi(catch_unwind)]
pub fn cut_from_text(digests: Vec<String>, committed: String) -> bool {
    cut_from(digests.iter().map(String::as_str), &committed)
}

/// The text a file was recorded from, beside the one held now.
pub(crate) enum Recorded {
    /// The held text is the one that was recorded.
    Held,
    /// The recorded text, found at the recorded commit.
    Found(String),
    /// The commit does not hold it.
    Lost,
    /// It was found, and git wrote no line between it and the one held, as for binary texts.
    Unmapped,
}

/// How one file was recorded, with the hunks from the recorded text to the one held.
type Framed = Result<Option<(Recorded, String)>, String>;

/// The texts one recording was cut from, and where they are found again.
pub(crate) struct RecordedTexts {
    texts: Texts,
    commit: Option<String>,
}

impl RecordedTexts {
    pub(crate) fn new(texts: Texts, commit: Option<String>) -> Self { Self { texts, commit } }

    /// [`Texts::follows`].
    pub(crate) fn follows(&self) -> bool { self.texts.follows() }

    /// The text each file of `held` was recorded from, beside the hunks from it to the text held of the
    /// file now, from one git process. None for a file that was not instrumented, an error for one
    /// whose commit git refused.
    pub(crate) fn framed(&self, root: &str, held: &[(&str, &str)]) -> Result<Vec<Framed>, String> {
        self.fetch(root, held);
        let found: Vec<_> = held.iter().map(|(file, text)| self.of(root, file, text)).collect();
        let pairs: Vec<_> = found.iter().zip(held).filter_map(|(found, (_, now))| match found {
            Ok(Some(Recorded::Found(text))) => Some((text.as_str(), *now)),
            _ => None,
        }).collect();
        let mut diffs = crate::text_diff::diff_pairs(&pairs)?.into_iter();
        Ok(found.into_iter().map(|found| found.map(|found| found.map(|recorded| {
            if !matches!(recorded, Recorded::Found(_)) { return (recorded, String::new()) }
            diffs.next().flatten().map_or((Recorded::Unmapped, String::new()), |diff| (recorded, diff))
        }))).collect())
    }

    fn of(&self, root: &str, file: &str, held: &str) -> Result<Option<Recorded>, String> {
        match self.texts.holds(file, &crate::digest::of_string(held)) {
            None => return Ok(None),
            Some(true) => return Ok(Some(Recorded::Held)),
            Some(false) => {}
        }
        let committed = self.committed(root, file)?;
        let committed = committed.filter(|text| cut_from(self.texts.digests(file), &crate::digest::of_string(text)));
        Ok(Some(committed.map_or(Recorded::Lost, Recorded::Found)))
    }

    /// Bring to a partial clone, in one request, the committed texts [`Self::of`] will read.
    fn fetch(&self, root: &str, held: &[(&str, &str)]) {
        let Some(commit) = &self.commit else { return };
        let moved = held.iter().filter(|(file, held)| self.texts.holds(file, &crate::digest::of_string(held)) == Some(false));
        let moved: Vec<String> = moved.map(|(file, _)| (*file).to_owned()).collect();
        if !moved.is_empty() { crate::commit_text::fetch_texts_at(root.to_owned(), commit.clone(), moved); }
    }

    /// The text of `file` at the recorded commit. None when the commit does not hold it.
    fn committed(&self, root: &str, file: &str) -> Result<Option<String>, String> {
        let Some(commit) = &self.commit else { return Ok(None) };
        crate::commit_text::text_at(root.to_owned(), commit.clone(), file.to_owned()).map_err(|why| why.reason.to_string())
    }
}

/// How each file asked about was recorded, as columns: `file[at]` indexes the
/// files asked, and a file with no instrumented row is left out.
#[napi(object)]
pub struct RecordedDiffs {
    /// The commit the recording stands at, when it names one.
    pub commit: Option<String>,
    pub file: Vec<u32>,
    /// `recorded`, `mapped` or `stale`.
    pub frame: Vec<String>,
    /// The recorded text under `mapped`, else empty.
    pub text: Vec<String>,
    /// The `-U0` hunks from the recorded text to the held one under `mapped`, else empty.
    pub diff: Vec<String>,
}

/// The text each of `files` was recorded from in the recording at `snapshot`,
/// found at its commit, and the hunks from it to `held[at]`, the text the caller holds: an editor's buffer as well as the file on disk.
/// bound: the files whose text the caller holds
#[napi(catch_unwind)]
pub fn recorded_diffs(root: String, snapshot: String, files: Vec<String>, held: Vec<String>) -> napi::Result<RecordedDiffs> {
    read(&root, &snapshot, &files, &held).map_err(napi::Error::from_reason)
}

fn read(root: &str, snapshot: &str, files: &[String], held: &[String]) -> Result<RecordedDiffs, String> {
    if files.len() != held.len() { return Err("each file is asked about with the text held of it".to_owned()) }
    let unknown = || format!("{snapshot} is not a recording this build reads");
    let mut record = FileFrame::open(Path::new(snapshot)).map_err(|why| format!("{snapshot}: {why}"))?.ok_or_else(unknown)?;
    if !LAYOUT.coverage.readable(record.version) { return Err(unknown()) }
    let mut found = RecordedDiffs { commit: None, file: vec![], frame: vec![], text: vec![], diff: vec![] };
    let asked: Vec<_> = files.iter().map(String::as_str).collect();
    let texts = Texts::read(&mut record, Some(&asked))?.ok_or(crate::record_coverage::WITHOUT_COVERAGE)?;
    found.commit = crate::recordings::commit(&mut record)?;
    let texts = RecordedTexts::new(texts, found.commit.clone());
    let held: Vec<_> = files.iter().map(String::as_str).zip(held.iter().map(String::as_str)).collect();
    for (at, framed) in texts.framed(root, &held)?.into_iter().enumerate() {
        let Some((recorded, diff)) = framed? else { continue };
        let (frame, text) = match recorded {
            Recorded::Held => ("recorded", String::new()),
            Recorded::Found(text) => ("mapped", text),
            Recorded::Lost | Recorded::Unmapped => ("stale", String::new()),
        };
        found.file.push(at as u32);
        found.frame.push(frame.to_owned());
        found.text.push(text);
        found.diff.push(diff);
    }
    Ok(found)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rows_are_cut_from_the_one_text_they_all_name() {
        assert!(cut_from(["a", "a"].into_iter(), "a"));
        assert!(!cut_from(["a", "a"].into_iter(), "b"));
        assert!(!cut_from(["a", "b"].into_iter(), "a"));
        assert!(!cut_from([].into_iter(), "a"));
    }
}

/// The digest a text read from a file is known by, none where its bytes were not all text.
/// bound: one file's text
#[napi(catch_unwind)]
pub fn decoded_digest(text: String) -> Option<String> {
    crate::digest::of_decoded(&text)
}
