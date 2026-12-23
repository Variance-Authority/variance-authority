//! Read the test files and names from a case section without loading coverage.

// compass: variance-authority.reach

use std::path::Path;

use crate::journey_columns::{Decoded, FileFrame};
use crate::record_coverage::{bounds, text_of, Text};
use crate::record_layout::LAYOUT;

/// Refuses a case index of a version this build does not read.
pub(crate) fn readable(version: u8) -> Result<(), String> {
    let versions = &LAYOUT.cases;
    if version != versions.format && version != versions.loaded_sets && ![5, 4, 1].contains(&version) {
        return Err(format!("unsupported execution index version: {version}"));
    }
    Ok(())
}

/// The case index of a record as far as its cases' files and names, and the columns a reader asked for beside them.
pub(crate) struct CaseIndex {
    pub(crate) columns: Decoded,
    pub(crate) files: Vec<u32>,
    pub(crate) names: Vec<u32>,
    offsets: Vec<u32>,
}

impl CaseIndex {
    /// The index in `file` with the `beside` columns, or none where the record keeps no cases.
    pub(crate) fn open(file: &mut FileFrame, beside: &[&str]) -> Result<Option<Self>, String> {
        let Some(mut index) = file.frame(LAYOUT.coverage.part("index"))? else { return Ok(None) };
        readable(index.version)?;
        let mut columns = index.selected(&[&["strings.blob", "strings.off", "tests.file", "tests.name"], beside].concat())?;
        let [offsets, files, names] = [columns.take_words("strings.off")?, columns.take_words("tests.file")?, columns.take_words("tests.name")?];
        if files.len() != names.len() {
            return Err("test columns disagree".to_owned());
        }
        Ok(Some(Self { columns, files, names, offsets }))
    }

    /// The index's dictionary, refused where a file, a name or one of `ids` is no string of it.
    pub(crate) fn text(&self, ids: &[u32]) -> Result<Text<'_>, String> {
        let blob = self.columns.held("strings.blob")?;
        bounds("strings.off", &self.offsets, blob.len())?;
        let text = text_of(blob, &self.offsets)?;
        if self.files.iter().chain(&self.names).chain(ids).any(|id| *id as usize >= text.len()) {
            return Err("the case index names a string outside its dictionary".to_owned());
        }
        Ok(text)
    }
}

pub(crate) fn case_names(path: &Path) -> Result<Option<Vec<(String, String)>>, String> {
    let Some(mut file) = FileFrame::open(path)? else { return Ok(None) };
    if !LAYOUT.coverage.readable(file.version) { return Err(format!("unsupported record version: {}", file.version)) }
    let Some(cases) = CaseIndex::open(&mut file, &[])? else { return Ok(None) };
    let text = cases.text(&[])?;
    Ok(Some(cases.files.iter().zip(&cases.names).map(|(file, name)| (text.at(*file).to_owned(), text.at(*name).to_owned())).collect()))
}
