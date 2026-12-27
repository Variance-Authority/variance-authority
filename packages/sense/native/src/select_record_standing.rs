//! What every test of a record ran over: its commit's own texts, and the uncommitted ones a run named.

// compass: variance-authority.reach

use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;

use serde_json::Value;

use crate::record_coverage::{Coverage, Text};

/// The digests of the uncommitted texts runs held, by file: none where the run does not know
/// which text it held, so the file reads as edited since.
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
    let (files, dirty) = ran_at(&runs, commit)?;
    // A handed patch starts at the commit, and says nothing of the checkout a run held.
    if handed && !dirty.is_empty() {
        return None;
    }
    coverage.test_path.iter().all(|id| files.contains(text.at(*id))).then(|| (Vec::new(), dirty))
}

/// The test files `runs` says ran at `commit` over its install, with the uncommitted
/// texts they held, or none when any may have run over something it does not name.
fn ran_at<'a>(runs: &'a Value, commit: &str) -> Option<(HashSet<&'a str>, Dirty)> {
    if runs.get("commit")?.as_str()? != commit {
        return None;
    }
    if !no_retained(runs, "installed") {
        return None;
    }
    let (mut files, mut dirty) = (HashSet::new(), Dirty::new());
    if let Some(standing) = runs.get("standing") {
        for entry in standing.as_array()? {
            if entry.get("commit")?.as_str()? != commit
                || entry.get("assumed").is_some_and(|value| value != false)
                || !no_retained(entry, "installed")
            {
                return None;
            }
            ran_over(entry, &mut dirty)?;
            for file in entry.get("files")?.as_array()? {
                files.insert(file.as_str()?);
            }
        }
    }
    if let Some(landings) = runs.get("landings") {
        let mut landed_files = HashSet::new();
        for landed in landings.as_array()? {
            if !no_retained(landed, "installed") {
                return None;
            }
            ran_over(landed, &mut dirty)?;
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
    Some((files, dirty))
}

/// Add the uncommitted texts the runs of `value` held. One that says nothing, as
/// every record an older build wrote, may have run over an edit since undone.
fn ran_over(value: &Value, dirty: &mut Dirty) -> Option<()> {
    for (file, digest) in value.get("dirtyTexts")?.as_object()? {
        let digest = if digest.is_null() { None } else { Some(digest.as_str()?.to_owned()) };
        dirty.entry(file.clone()).or_default().insert(digest);
    }
    Some(())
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
