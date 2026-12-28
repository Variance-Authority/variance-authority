//! Whether every test of a record last ran at its commit.

// compass: variance-authority.reach

use std::collections::HashSet;
use std::fs;
use std::path::Path;

use serde_json::Value;

use crate::record_coverage::{Coverage, Text};

/// The notes on how the tests stand, or none where one of them did not last run at `commit` alone.
pub(super) fn standing(file: &Path, commit: &str, coverage: &Coverage, text: &Text<'_>, handed: bool) -> Option<Vec<String>> {
    let bytes = match fs::read(file.with_extension("runs.json")) {
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return Some(if handed || coverage.tests() == 0 {
                Vec::new()
            } else {
                vec![format!(
                    "no runs record lies beside the snapshot, so every test is read as though it last ran at {}",
                    &commit[..12]
                )]
            });
        }
        Err(_) => return None,
        Ok(bytes) => bytes,
    };
    let runs: Value = serde_json::from_slice(&bytes).ok()?;
    let tests: Vec<_> = coverage.test_path.iter().map(|id| text.at(*id)).collect();
    ran_at(&runs, commit, &tests).then(Vec::new)
}

/// Whether every one of `tests` finished at `commit` over nothing uncommitted. A run that only
/// started a test is not listed for it, so the test keeps its earlier run (`last_run.rs`).
fn ran_at(runs: &Value, commit: &str, tests: &[&str]) -> bool {
    ran(runs, commit).is_some_and(|ran| tests.iter().all(|test| ran.contains(test)))
}

/// The tests the runs finished, or none where one of the runs did not hold `commit` alone.
fn ran<'v>(runs: &'v Value, commit: &str) -> Option<HashSet<&'v str>> {
    if runs.get("commit")?.as_str()? != commit || !no_retained(runs, "installed") {
        return None;
    }
    let mut finished = HashSet::new();
    for entry in runs.get("standing").map_or(Some([].as_slice()), |entries| entries.as_array().map(Vec::as_slice))? {
        if entry.get("commit")?.as_str()? != commit || entry.get("assumed").is_some_and(|value| value != false) || !clean(entry) {
            return None;
        }
        finished.extend(files_of(entry)?);
    }
    let mut landed = HashSet::new();
    let landings = runs.get("landings").map_or(Some([].as_slice()), |landings| landings.as_array().map(Vec::as_slice))?;
    for landing in landings {
        if !clean(landing) {
            return None;
        }
        landed.extend(files_of(landing)?);
    }
    // An older writer can leave the list of landings beside a different flat list.
    if let Some(flat) = runs.get("files") {
        if parse_files(flat)? != landed {
            return None;
        }
    }
    finished.extend(landed);
    Some(finished)
}

/// Whether a run names no uncommitted text and no install of its own. One that says nothing, as an
/// older build wrote it, may have run over an edit since undone, so the Node selector reads it.
fn clean(run: &Value) -> bool {
    run.get("dirtyTexts").and_then(Value::as_object).is_some_and(serde_json::Map::is_empty) && no_retained(run, "installed")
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
