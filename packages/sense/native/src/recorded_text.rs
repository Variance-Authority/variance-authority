//! The text each file of a recording was recorded from, and how it differs from
//! the text held now. A recording numbers its lines in that text, so every
//! reader that places a recorded line in the text on screen asks here.

// compass: variance-authority.reach

use std::cell::OnceCell;
use std::path::Path;

use napi_derive::napi;

use crate::covering_answer::seen::Texts;
use crate::journey_columns::FileFrame;
use crate::record_layout::LAYOUT;

/// The text a file was recorded from, beside the one held now.
pub(crate) enum Recorded {
    /// The held text is the one that was recorded.
    Held,
    /// The recorded text, found at the recorded commit or among the texts a landing kept.
    Found(String),
    /// Neither holds it.
    Lost,
}

/// The texts one recording was cut from, and where they are found again.
pub(crate) struct RecordedTexts {
    texts: Texts,
    commit: Option<String>,
    /// Why the checkout does not hold `commit`, when it does not.
    absent: OnceCell<Option<String>>,
}

impl RecordedTexts {
    pub(crate) fn new(texts: Texts, commit: Option<String>) -> Self { Self { texts, commit, absent: OnceCell::new() } }

    /// Whether the texts were cut by a recipe this reading follows.
    pub(crate) fn follows(&self) -> bool { self.texts.follows() }

    /// The text `file` was recorded from, `held` being its text now. None when it was not instrumented,
    /// an error when git refused the commit's and no landing kept one.
    /// A digest proves the text: the commit's is taken only when every row of the file was cut from it,
    /// and one a landing kept over an uncommitted edit only when the rows name that one text.
    pub(crate) fn of(&self, root: &str, file: &str, held: &str) -> Result<Option<Recorded>, String> {
        let is_recorded = |text: &str| self.texts.holds(file, &crate::digest::of_string(text));
        match is_recorded(held) {
            None => return Ok(None),
            Some(true) => return Ok(Some(Recorded::Held)),
            Some(false) => {}
        }
        let committed = match self.committed(root, file) {
            Ok(Some(text)) if is_recorded(&text) == Some(true) => return Ok(Some(Recorded::Found(text))),
            committed => committed,
        };
        let kept = self.texts.only(file).and_then(|digest| crate::kept_texts::kept(Path::new(root), digest));
        match kept {
            Some(text) => Ok(Some(Recorded::Found(text))),
            None => committed.map(|_| Some(Recorded::Lost)),
        }
    }

    /// Bring to a partial clone, in one request, the committed texts [`Self::of`] will read.
    fn fetch(&self, root: &str, files: &[String], held: &[String]) {
        let Some(commit) = &self.commit else { return };
        let moved = files.iter().zip(held).filter(|(file, held)| self.texts.holds(file, &crate::digest::of_string(held)) == Some(false));
        let moved: Vec<String> = moved.map(|(file, _)| file.clone()).collect();
        if !moved.is_empty() { crate::commit_text::fetch_texts_at(root.to_owned(), commit.clone(), moved); }
    }

    /// The text of `file` at the recorded commit. None when the commit does not hold it.
    fn committed(&self, root: &str, file: &str) -> Result<Option<String>, String> {
        let Some(commit) = &self.commit else { return Ok(None) };
        if let Some(why) = self.absent.get_or_init(|| crate::commit_text::absent(root, commit)) { return Err(why.clone()) }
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
/// and the hunks from it to `held[at]`, the text the caller holds: an editor's
/// buffer as well as the file on disk.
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
    let Some(texts) = Texts::read(&mut record)? else { return Ok(found) };
    found.commit = crate::recordings::commit(&mut record)?;
    let texts = RecordedTexts::new(texts, found.commit.clone());
    texts.fetch(root, files, held);
    let mut mapped = Vec::new();
    for (at, (file, held)) in files.iter().zip(held).enumerate() {
        let Some(recorded) = texts.of(root, file, held)? else { continue };
        let (frame, text) = match recorded {
            Recorded::Held => ("recorded", String::new()),
            Recorded::Found(text) => {
                mapped.push((found.file.len(), at));
                ("mapped", text)
            }
            Recorded::Lost => ("stale", String::new()),
        };
        found.file.push(at as u32);
        found.frame.push(frame.to_owned());
        found.text.push(text);
        found.diff.push(String::new());
    }
    let pairs: Vec<_> = mapped.iter().map(|&(row, at)| (found.text[row].as_str(), held[at].as_str())).collect();
    let diffs = crate::text_diff::diff_pairs(&pairs)?;
    for ((row, _), diff) in mapped.into_iter().zip(diffs) { found.diff[row] = diff; }
    Ok(found)
}
