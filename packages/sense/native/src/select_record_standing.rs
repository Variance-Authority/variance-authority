//! Whether every test of a record ran over its commit's own texts.

// compass: variance-authority.reach

use std::collections::HashSet;
use std::fs;
use std::path::Path;

use serde_json::Value;

use crate::record_coverage::{Coverage, Text};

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
    let files = ran_clean(&runs, commit)?;
    coverage.test_path.iter().all(|id| files.contains(text.at(*id))).then(Vec::new)
}

/// The test files `runs` says ran at `commit` over its own texts and install,
/// or none when any may have run over something else.
fn ran_clean<'a>(runs: &'a Value, commit: &str) -> Option<HashSet<&'a str>> {
    if runs.get("commit")?.as_str()? != commit {
        return None;
    }
    let no_retained_text = no_retained;
    if !no_retained_text(runs, "installed") {
        return None;
    }
    let mut files = HashSet::new();
    if let Some(standing) = runs.get("standing") {
        for entry in standing.as_array()? {
            if entry.get("commit")?.as_str()? != commit
                || entry.get("assumed").is_some_and(|value| value != false)
                || !no_retained_text(entry, "installed")
                || !ran_over_commit(entry)
                || entry.get("partly").is_some()
            {
                return None;
            }
            for file in entry.get("files")?.as_array()? {
                files.insert(file.as_str()?);
            }
        }
    }
    if let Some(landings) = runs.get("landings") {
        let mut landed_files = HashSet::new();
        for landed in landings.as_array()? {
            if !no_retained_text(landed, "installed")
                || !ran_over_commit(landed)
                || landed.get("partly").is_some()
            {
                return None;
            }
            for file in landed.get("files")?.as_array()? {
                landed_files.insert(file.as_str()?);
            }
        }
        // An older writer can leave the list of landings beside a different
        // flat list. That list then owns the runs and their install.
        if let Some(legacy) = runs.get("files") {
            if parse_files(legacy)? != landed_files {
                return None;
            }
        }
        files.extend(landed_files);
    } else {
        // A flat list alone was written before a run named its edits.
        if !parse_files(runs.get("files")?)?.is_empty() {
            return None;
        }
    }
    Some(files)
}

/// Whether the runs of `value` say they ran over their commit's own texts.
/// One that says nothing, as every record an older build wrote, may have run
/// over an edit since undone, and only the Node selector says so.
fn ran_over_commit(value: &Value) -> bool {
    value.get("dirtyTexts").is_some() && no_retained(value, "dirtyTexts")
}

/// Whether `value` names nothing under `field`: runs that kept an install or a
/// text ran against something other than their commit's own, so the record
/// cannot be read as a clean stand and the Node selector reads it instead.
fn no_retained(value: &Value, field: &str) -> bool {
    value.get(field).is_none_or(|named| named.as_object().is_some_and(|object| object.is_empty()))
}

fn parse_files(value: &Value) -> Option<HashSet<&str>> {
    value.as_array()?.iter().map(Value::as_str).collect()
}

#[cfg(test)]
#[path = "select_record_tests.rs"]
mod tests;
