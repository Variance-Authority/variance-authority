//! The test files a recorded run failed, answered from the record in one pass
//! over its cases and its crossings (`recorded-failures.ts`). The runs record
//! says which files the run landed and which of a file's cases are its own.

// compass: variance-authority.reach

use std::collections::{BTreeSet, HashMap, HashSet};
use std::path::Path;

use napi_derive::napi;

use crate::crossing_sets::{decode_set, set_slice};
use crate::journey_columns::FileFrame;
use crate::journey_journal::{FINISHED, STOPPED, UNSETTLED};
use crate::order::code_unit;
use crate::record_attempts::read_section;
use crate::record_case_names::readable;
use crate::record_coverage::{from_file, text_of, Coverage, Text};
use crate::record_layout::LAYOUT;

/// A file the runs at the record's commit landed, and the ids of the cases
/// they laid of it; `cases` absent when one ran the whole file or did not say.
#[napi(object)]
pub struct LandedFile {
    pub file: String,
    pub cases: Option<Vec<String>>,
}

/// How the run left one case: the end of its last attempt, absent where none was
/// kept, and whether its body stopped, absent where the index does not say.
/// `failedCase` decides from both whether the case failed.
#[napi(object)]
#[derive(Debug, PartialEq)]
pub struct CaseEnd {
    pub name: String,
    pub ended: Option<String>,
    pub stopped: Option<bool>,
}

/// A file the run did not finish, with the cases the run laid of it in index order.
#[napi(object)]
#[derive(Debug, PartialEq)]
pub struct UnfinishedFile {
    pub file: String,
    pub cases: Vec<CaseEnd>,
    pub read: Option<Vec<String>>,
}

/// The files a run did not finish and the ones it passed, each in code-unit
/// order; `kept` says whether the record kept attempts at all.
#[napi(object)]
#[derive(Debug, Default, PartialEq)]
pub struct RecordedFailures {
    pub unfinished: Vec<UnfinishedFile>,
    pub kept: bool,
    pub beside: Vec<String>,
}

/// The failures of the record at `recording`, of the files `landed` names;
/// absent when no runs record says, which leaves every file and no case's run.
/// bound: the test files of one record, and the cases of those it did not finish
#[napi(catch_unwind)]
pub fn recorded_failures_of(recording: String, landed: Option<Vec<LandedFile>>) -> napi::Result<RecordedFailures> {
    failures(Path::new(&recording), landed.as_deref()).map_err(napi::Error::from_reason)
}

/// Which of a file's cases in the index the run laid.
enum Own<'a> {
    Every,
    Only(HashSet<&'a str>),
}

/// An unfinished file while its cases are read.
struct Unfinished<'a> {
    own: Own<'a>,
    cases: Vec<CaseEnd>,
}

pub(crate) fn failures(recording: &Path, landed: Option<&[LandedFile]>) -> Result<RecordedFailures, String> {
    let mut record = FileFrame::open(recording)?.ok_or_else(|| format!("no record at {}", recording.display()))?;
    let coverage = from_file(&mut record)?.ok_or("the record holds no coverage")?;
    let text = coverage.text()?;
    let landed: Option<HashMap<&str, Option<&Vec<String>>>> =
        landed.map(|files| files.iter().map(|one| (one.file.as_str(), one.cases.as_ref())).collect());
    let mut unfinished: HashMap<&str, Unfinished<'_>> = HashMap::new();
    let mut rows = Vec::new();
    let mut beside = Vec::new();
    for (row, path) in coverage.test_path.iter().enumerate() {
        let file = text.at(*path);
        let own = match &landed {
            None => Own::Only(HashSet::new()),
            Some(landed) => match landed.get(file) {
                None => continue,
                Some(None) => Own::Every,
                Some(Some(ids)) => Own::Only(ids.iter().map(String::as_str).collect()),
            },
        };
        if coverage.test_complete[row] == 1 {
            beside.push(file.to_owned());
        } else {
            rows.push(row);
            unfinished.insert(file, Unfinished { own, cases: Vec::new() });
        }
    }
    if rows.is_empty() {
        return Ok(RecordedFailures::default());
    }
    let kept = settle(&mut record, &mut unfinished)?;
    let mut read = reads(&coverage, &text, &rows)?;
    let mut files = Vec::with_capacity(rows.len());
    for row in rows {
        let file = text.at(coverage.test_path[row]);
        let Some(Unfinished { cases, .. }) = unfinished.remove(file) else { continue };
        files.push(UnfinishedFile { file: file.to_owned(), cases, read: read.remove(&(row as u32)) });
    }
    files.sort_by(|left, right| code_unit(&left.file, &right.file));
    beside.sort_by(|left, right| code_unit(left, right));
    Ok(RecordedFailures { unfinished: files, kept, beside })
}

/// Lay onto each unfinished file how its own cases ended; whether the record kept attempts.
fn settle(record: &mut FileFrame, unfinished: &mut HashMap<&str, Unfinished<'_>>) -> Result<bool, String> {
    let layout = &LAYOUT.coverage;
    let Some(mut index) = record.frame(layout.part("index"))? else { return Ok(false) };
    readable(index.version)?;
    let mut columns = index.selected(&["strings.blob", "strings.off", "tests.id", "tests.file", "tests.name", "tests.stopped"])?;
    let offsets = columns.take_words("strings.off")?;
    let [ids, files, names] = [columns.take_words("tests.id")?, columns.take_words("tests.file")?, columns.take_words("tests.name")?];
    let stopped = if columns.has("tests.stopped") { Some(columns.take_bytes("tests.stopped")?) } else { None };
    if files.len() != ids.len() || names.len() != ids.len() || stopped.as_ref().is_some_and(|flags| flags.len() != ids.len()) {
        return Err("test columns disagree".to_owned());
    }
    let text = text_of(columns.held("strings.blob")?, &offsets)?;
    if ids.iter().chain(&files).chain(&names).any(|id| *id as usize >= text.len()) {
        return Err("the case index names a string outside its dictionary".to_owned());
    }
    let part = layout.part("attempts");
    let mut held = record.selected(&[part])?;
    // A section that does not read against its index is attempts not kept.
    let attempts = if held.has(part) { read_section(&held.take_bytes(part)?, ids.len()).ok() } else { None };
    for row in 0..ids.len() {
        let Some(file) = unfinished.get_mut(text.at(files[row])) else { continue };
        if matches!(&file.own, Own::Only(laid) if !laid.contains(text.at(ids[row]))) {
            continue;
        }
        file.cases.push(CaseEnd {
            name: text.at(names[row]).to_owned(),
            // Attempts come in order, so the last of a case is its outcome.
            ended: attempts.as_ref().and_then(|rows| Some(rows[row].as_ref()?.last()?.ended.clone())),
            stopped: match stopped.as_ref().map(|flags| flags[row]) {
                None | Some(UNSETTLED) => None,
                Some(FINISHED) => Some(false),
                Some(STOPPED) => Some(true),
                Some(flag) => return Err(format!("unknown end of a case: {flag}")),
            },
        });
    }
    Ok(attempts.is_some())
}

/// What each of `rows` read, by the file and not by the case: no case is
/// credited with a module its file only loaded. A row that loaded none is absent.
fn reads(coverage: &Coverage, text: &Text<'_>, rows: &[usize]) -> Result<HashMap<u32, Vec<String>>, String> {
    let mut loaded: HashMap<u32, BTreeSet<u32>> = rows.iter().map(|row| (*row as u32, BTreeSet::new())).collect();
    // A set's rows among `rows`, decoded once however many regions name it.
    let mut members: HashMap<u32, Vec<u32>> = HashMap::new();
    for module in 0..coverage.modules() {
        let sets: BTreeSet<u32> = coverage.block_set[coverage.blocks(module)].iter().copied().collect();
        for set in sets {
            if !members.contains_key(&set) {
                let mut of = decode_set(set_slice(&coverage.set_bytes, &coverage.set_offsets, set)?, coverage.tests())?;
                of.retain(|row| loaded.contains_key(row));
                members.insert(set, of);
            }
            for row in &members[&set] {
                if let Some(modules) = loaded.get_mut(row) {
                    modules.insert(coverage.module_path[module]);
                }
            }
        }
    }
    loaded.retain(|_, modules| !modules.is_empty());
    Ok(loaded
        .into_iter()
        .map(|(row, mut read)| {
            read.insert(coverage.test_path[row as usize]);
            read.extend(&coverage.precondition_name[coverage.preconditions(row as usize)]);
            let mut files: Vec<String> = read.into_iter().map(|id| text.at(id).to_owned()).collect();
            files.sort_by(|left, right| code_unit(left, right));
            // Two ids of one string are one file.
            files.dedup();
            (row, files)
        })
        .collect())
}

#[cfg(test)]
#[path = "recorded_failures_tests.rs"]
mod tests;
