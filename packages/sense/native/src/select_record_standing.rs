//! What every test of a record ran over: its commit's own texts, and the uncommitted ones a run named.

// compass: variance-authority.reach

use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;

use serde_json::Value;

use crate::last_run::last_finished;
use crate::record_coverage::{Coverage, Text};

/// Each file a run held uncommitted, with the digests of the texts tests last finished over: none
/// where the run does not know its text, so the file reads as edited since. A file with no digest
/// was held only by runs that were cut short or have been run again since.
pub(super) type Dirty = HashMap<String, HashSet<Option<String>>>;

/// The notes on how the tests stand, and the uncommitted texts they ran over.
pub(super) fn standing(
    file: &Path,
    commit: &str,
    coverage: &Coverage,
    text: &Text<'_>,
    handed: bool,
) -> Option<(Vec<String>, Dirty)> {
    let bytes = match fs::read(file.with_extension("runs.json")) {
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            let notes = if handed || coverage.tests() == 0 {
                Vec::new()
            } else {
                vec![format!(
                    "no runs record lies beside the snapshot, so every test is read as though it last ran at {}",
                    &commit[..12]
                )]
            };
            return Some((notes, Dirty::new()));
        }
        Err(_) => return None,
        Ok(bytes) => bytes,
    };
    let runs: Value = serde_json::from_slice(&bytes).ok()?;
    let tests: Vec<_> = coverage.test_path.iter().map(|id| text.at(*id)).collect();
    let dirty = ran_at(&runs, commit, &tests)?;
    // A handed patch starts at the commit, and says nothing of the checkout a run held.
    if handed && !dirty.is_empty() {
        return None;
    }
    Some((Vec::new(), dirty))
}

/// The uncommitted files the runs held, with the texts `tests` last finished over, or none when
/// one of them did not finish at `commit` over its install or may have run over something unnamed.
/// A test stands at the last run that finished it (`last_run.rs`). A run that only started it is
/// not listed for it, so the test keeps its earlier text and is owed for what moved since.
fn ran_at(runs: &Value, commit: &str, tests: &[&str]) -> Option<Dirty> {
    if runs.get("commit")?.as_str()? != commit {
        return None;
    }
    if !no_retained(runs, "installed") {
        return None;
    }
    let (mut runs_read, mut standing, mut landed) = (Vec::new(), Vec::new(), Vec::new());
    let mut dirty = Dirty::new();
    if let Some(entries) = runs.get("standing") {
        for entry in entries.as_array()? {
            if entry.get("commit")?.as_str()? != commit
                || entry.get("assumed").is_some_and(|value| value != false)
                || !no_retained(entry, "installed")
            {
                return None;
            }
            for file in ran_over(entry)?.keys() {
                dirty.entry(file.clone()).or_default();
            }
            runs_read.push(entry);
            standing.push(files_of(entry)?);
        }
    }
    if let Some(landings) = runs.get("landings") {
        for landing in landings.as_array()? {
            if !no_retained(landing, "installed") {
                return None;
            }
            for file in ran_over(landing)?.keys() {
                dirty.entry(file.clone()).or_default();
            }
            runs_read.push(landing);
            landed.push(files_of(landing)?);
        }
        // An older writer can leave the list of landings beside a different
        // flat list. That list then owns the runs and their install.
        if let Some(legacy) = runs.get("files") {
            if parse_files(legacy)? != landed.iter().flatten().copied().collect() {
                return None;
            }
        }
    } else {
        // A flat list alone was written before a run named its edits.
        if !parse_files(runs.get("files")?)?.is_empty() {
            return None;
        }
    }
    let last = last_finished(&standing, &landed);
    let mut read = HashSet::new();
    for test in tests {
        let at = *last.get(test)?;
        if read.insert(at) {
            for (file, digest) in ran_over(runs_read[at])? {
                let digest = if digest.is_null() { None } else { Some(digest.as_str()?.to_owned()) };
                dirty.entry(file.clone()).or_default().insert(digest);
            }
        }
    }
    Some(dirty)
}

/// The uncommitted texts the runs of `value` held. One that says nothing, as every
/// record an older build wrote, may have run over an edit since undone.
fn ran_over(value: &Value) -> Option<&serde_json::Map<String, Value>> {
    value.get("dirtyTexts")?.as_object()
}

/// Whether `value` names nothing under `field`: runs that kept an install ran
/// against something other than their commit's own, so the Node selector reads it instead.
fn no_retained(value: &Value, field: &str) -> bool {
    value.get(field).is_none_or(|named| named.as_object().is_some_and(|object| object.is_empty()))
}

fn files_of(run: &Value) -> Option<Vec<&str>> {
    run.get("files")?.as_array()?.iter().map(Value::as_str).collect()
}

fn parse_files(value: &Value) -> Option<HashSet<&str>> {
    value.as_array()?.iter().map(Value::as_str).collect()
}

#[cfg(test)]
#[path = "select_record_tests.rs"]
mod tests;
