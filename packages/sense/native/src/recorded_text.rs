//! The text each file of a recording was recorded from, and how it differs from
//! the text held now. A recording numbers its lines in that text, so a
//! reader that places a line by the text the recording names asks here.

// compass: variance-authority.reach

use std::collections::{BTreeSet, HashMap, HashSet};
use std::path::Path;

use napi_derive::napi;

use crate::journey_columns::FileFrame;
use crate::record_layout::LAYOUT;

/// The texts a record instrumented, by digest, and the recipe that cut them.
pub(crate) struct Texts {
    recipe: String,
    of: HashMap<String, BTreeSet<String>>,
}

impl Texts {
    /// Whether the text was cut by a recipe this reading follows.
    pub(crate) fn follows(&self) -> bool {
        use variance_sense_instrument::Mode;
        [Mode::Presence.instrumentation(), Mode::Entries.instrumentation(), "sense:instrument/loads-v1"].contains(&self.recipe.as_str())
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
        let recipe = columns.take_words("snapshot.instrumentation")?;
        let paths = columns.take_words("modules.path")?;
        let sources = columns.take_words("modules.source")?;
        let instrumented = columns.take_bytes("modules.instrumented")?;
        let offsets = columns.take_words("strings.off")?;
        let strings = std::str::from_utf8(columns.held("strings.blob")?).map_err(|why| why.to_string())?;
        let word = |id: u32| {
            let bound = |at: usize| offsets.get(at).map(|&at| at as usize);
            let held = bound(id as usize).zip(bound(id as usize + 1)).and_then(|(start, end)| strings.get(start..end));
            held.ok_or_else(|| format!("coverage string id {id} is out of bounds"))
        };
        let [recipe] = recipe.as_slice() else { return Err("the record names no one instrumentation".to_owned()) };
        if sources.len() != paths.len() || instrumented.len() != paths.len() {
            return Err("coverage module columns disagree".to_owned());
        }
        let files: Option<HashSet<&str>> = files.map(|files| files.iter().copied().collect());
        let mut of: HashMap<String, BTreeSet<String>> = HashMap::new();
        for ((path, source), cut) in paths.into_iter().zip(sources).zip(instrumented) {
            if cut != 1 { continue }
            let path = word(path)?;
            if files.as_ref().is_none_or(|files| files.contains(path)) { of.entry(path.to_owned()).or_default().insert(word(source)?.to_owned()); }
        }
        Ok(Some(Self { recipe: word(*recipe)?.to_owned(), of }))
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

/// Where the text a file's rows were cut from is.
#[derive(Debug, PartialEq, Eq)]
pub(crate) enum Cut<'d> {
    /// The recorded commit holds it.
    Committed,
    /// The commit does not, so it is the one a landing kept under this digest, if one did.
    Kept(&'d str),
    /// The rows name several texts, so no one text is theirs.
    Unknown,
}

/// Which text rows naming `digests` were cut from, `committed` being the digest of the
/// recorded commit's. A digest proves the text: every row has to name it.
pub(crate) fn cut_from<'d>(mut digests: impl Iterator<Item = &'d str>, committed: Option<&str>) -> Cut<'d> {
    let Some(first) = digests.next() else { return Cut::Unknown };
    if digests.any(|digest| digest != first) { return Cut::Unknown }
    if committed == Some(first) { Cut::Committed } else { Cut::Kept(first) }
}

/// The text a file's rows were cut from.
pub(crate) enum Source {
    /// The recorded commit's own.
    Committed,
    /// One a run held and a landing kept.
    Kept(String),
}

/// The text rows naming `digests` were cut from, beside the recorded commit's text and the `layers`
/// landings kept texts in. None where the rows name several, or nobody kept theirs.
pub(crate) fn source_text<'d>(digests: impl Iterator<Item = &'d str>, committed: Option<&str>, layers: &[String]) -> Option<Source> {
    let committed = committed.map(crate::digest::of_string);
    match cut_from(digests, committed.as_deref()) {
        Cut::Committed => Some(Source::Committed),
        Cut::Kept(digest) => crate::kept_texts::kept(layers, digest).map(Source::Kept),
        Cut::Unknown => None,
    }
}

/// [`cut_from`] for the selector, which reads the texts itself, under each name a file is held by:
/// `committed`, `kept` or `unknown`.
/// bound: the rows of one file
#[napi(catch_unwind)]
pub fn recorded_text_from(digests: Vec<String>, committed: Option<String>) -> String {
    match cut_from(digests.iter().map(String::as_str), committed.as_deref()) {
        Cut::Committed => "committed",
        Cut::Kept(_) => "kept",
        Cut::Unknown => "unknown",
    }.to_owned()
}

/// The text a file was recorded from, beside the one held now.
pub(crate) enum Recorded {
    /// The held text is the one that was recorded.
    Held,
    /// The recorded text, found at the recorded commit or among the texts a landing kept.
    Found(String),
    /// Neither holds it.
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
    /// The cache layers a landing kept texts in, nearest first.
    layers: Vec<String>,
}

impl RecordedTexts {
    pub(crate) fn new(texts: Texts, commit: Option<String>, layers: Vec<String>) -> Self { Self { texts, commit, layers } }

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
        Ok(Some(match source_text(self.texts.digests(file), committed.as_deref(), &self.layers) {
            Some(Source::Committed) => committed.map_or(Recorded::Lost, Recorded::Found),
            Some(Source::Kept(text)) => Recorded::Found(text),
            None => Recorded::Lost,
        }))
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
/// found at its commit or among the texts kept in `layers`, and the hunks from it to
/// `held[at]`, the text the caller holds: an editor's buffer as well as the file on disk.
/// bound: the files whose text the caller holds
#[napi(catch_unwind)]
pub fn recorded_diffs(root: String, snapshot: String, layers: Vec<String>, files: Vec<String>, held: Vec<String>) -> napi::Result<RecordedDiffs> {
    read(&root, &snapshot, layers, &files, &held).map_err(napi::Error::from_reason)
}

fn read(root: &str, snapshot: &str, layers: Vec<String>, files: &[String], held: &[String]) -> Result<RecordedDiffs, String> {
    if files.len() != held.len() { return Err("each file is asked about with the text held of it".to_owned()) }
    let unknown = || format!("{snapshot} is not a recording this build reads");
    let mut record = FileFrame::open(Path::new(snapshot)).map_err(|why| format!("{snapshot}: {why}"))?.ok_or_else(unknown)?;
    if !LAYOUT.coverage.readable(record.version) { return Err(unknown()) }
    let mut found = RecordedDiffs { commit: None, file: vec![], frame: vec![], text: vec![], diff: vec![] };
    let asked: Vec<_> = files.iter().map(String::as_str).collect();
    let texts = Texts::read(&mut record, Some(&asked))?.ok_or(crate::record_coverage::WITHOUT_COVERAGE)?;
    found.commit = crate::recordings::commit(&mut record)?;
    let texts = RecordedTexts::new(texts, found.commit.clone(), layers);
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
        assert_eq!(cut_from(["a", "a"].into_iter(), Some("a")), Cut::Committed);
        assert_eq!(cut_from(["a", "a"].into_iter(), Some("b")), Cut::Kept("a"));
        assert_eq!(cut_from(["a"].into_iter(), None), Cut::Kept("a"));
        assert_eq!(cut_from(["a", "b"].into_iter(), Some("a")), Cut::Unknown);
        assert_eq!(cut_from([].into_iter(), Some("a")), Cut::Unknown);
    }
}

/// The digest a text read from a file is known by, none where its bytes were not all text.
/// bound: one file's text
#[napi(catch_unwind)]
pub fn decoded_digest(text: String) -> Option<String> {
    crate::digest::of_decoded(&text)
}
