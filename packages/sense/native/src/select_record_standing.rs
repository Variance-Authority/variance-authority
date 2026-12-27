//! What every test of a record ran over: its commit's own texts, and the uncommitted ones a run named.

// compass: variance-authority.reach

use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;

use serde_json::Value;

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
/// A test stands at the last run that finished it, as `testPlaces` (`test-places.ts`) places it.
fn ran_at(runs: &Value, commit: &str, tests: &[&str]) -> Option<Dirty> {
    if runs.get("commit")?.as_str()? != commit {
        return None;
    }
    if !no_retained(runs, "installed") {
        return None;
    }
    let (mut last, mut dirty) = (HashMap::new(), Dirty::new());
    if let Some(standing) = runs.get("standing") {
        for entry in standing.as_array()? {
            if entry.get("commit")?.as_str()? != commit
                || entry.get("assumed").is_some_and(|value| value != false)
                || !no_retained(entry, "installed")
            {
                return None;
            }
            for file in ran_over(entry)?.keys() {
                dirty.entry(file.clone()).or_default();
            }
            for file in entry.get("files")?.as_array()? {
                last.insert(file.as_str()?, entry);
            }
        }
    }
    if let Some(landings) = runs.get("landings") {
        let mut landed_files = HashSet::new();
        for landed in landings.as_array()? {
            if !no_retained(landed, "installed") {
                return None;
            }
            for file in ran_over(landed)?.keys() {
                dirty.entry(file.clone()).or_default();
            }
            for file in landed.get("files")?.as_array()? {
                landed_files.insert(file.as_str()?);
                last.insert(file.as_str()?, landed);
            }
        }
        // An older writer can leave the list of landings beside a different
        // flat list. That list then owns the runs and their install.
        if let Some(legacy) = runs.get("files") {
            if parse_files(legacy)? != landed_files {
                return None;
            }
        }
    } else {
        // A flat list alone was written before a run named its edits.
        if !parse_files(runs.get("files")?)?.is_empty() {
            return None;
        }
    }
    let mut read = HashSet::new();
    for test in tests {
        let entry: &Value = last.get(test)?;
        if read.insert(std::ptr::from_ref(entry)) {
            for (file, digest) in ran_over(entry)? {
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

fn parse_files(value: &Value) -> Option<HashSet<&str>> {
    value.as_array()?.iter().map(Value::as_str).collect()
}

#[cfg(test)]
#[path = "select_record_tests.rs"]
mod tests;
