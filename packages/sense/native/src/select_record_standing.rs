//! Where each test of a record last ran, and what is said of it.

// compass: variance-authority.reach

use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;

use serde_json::Value;

use super::prose_list;
use crate::commit_text::absent;
use crate::import_choice::many;
use crate::last_run::last_finished;
use crate::order::code_unit;
use crate::record_coverage::{Coverage, Text};

/// The tests that last ran at one commit other than the record's.
pub(super) struct Stand {
    pub(super) commit: String,
    pub(super) tests: HashSet<u32>,
}

#[derive(Default)]
pub(super) struct Standing {
    pub(super) stands: Vec<Stand>,
    pub(super) notes: Vec<String>,
}

/// How the tests stand, or none where a run read more than its commit holds. A `handed` patch is
/// the whole change, so its stands are named and not read.
pub(super) fn standing(root: &Path, file: &Path, commit: &str, coverage: &Coverage, text: &Text<'_>, handed: bool) -> Option<Standing> {
    let at = &commit[..12];
    let as_though = |why: String| {
        let notes = if handed || coverage.tests() == 0 { Vec::new() } else { vec![format!("{why}, so every test is read as though it last ran at {at}")] };
        Some(Standing { stands: Vec::new(), notes })
    };
    let bytes = match fs::read(file.with_extension("runs.json")) {
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return as_though("no runs record lies beside the snapshot".to_owned());
        }
        Err(_) => return None,
        Ok(bytes) => bytes,
    };
    let runs: Value = serde_json::from_slice(&bytes).ok()?;
    let tests: Vec<_> = coverage.test_path.iter().map(|id| text.at(*id)).collect();
    if ran_at(&runs, commit, &tests) {
        return Some(Standing::default());
    }
    match runs.get("commit") {
        None => return as_though(format!("the runs record beside the snapshot is a run outside a checkout, not {at}'s")),
        Some(other) if other.as_str()? != commit => {
            return as_though(format!("the runs record beside the snapshot is {}'s, not {at}'s", short(other.as_str()?)));
        }
        Some(_) => {}
    }
    let placed = placed(&runs, commit, &tests)?;
    let mut by_commit = HashMap::<&str, HashSet<u32>>::new();
    let mut gone = Vec::new();
    for (test, place) in placed.at.iter().enumerate().filter(|(_, place)| **place != commit) {
        if root.join(tests[test]).exists() {
            by_commit.entry(place).or_default().insert(test as u32);
        } else {
            gone.push(tests[test]);
        }
    }
    gone.sort_unstable_by(|left, right| code_unit(left, right));
    let order = placed.order.iter().filter_map(|at| Some(Stand { commit: (*at).to_owned(), tests: by_commit.remove(at)? }));
    let stands: Vec<_> = order.collect();
    if handed {
        let count = stands.iter().map(|stand| stand.tests.len()).sum::<usize>();
        let notes = if count == 0 { Vec::new() } else { vec![unread_by_patch(count, at)] };
        return Some(Standing { stands: Vec::new(), notes });
    }
    let mut notes: Vec<_> = stands.iter().map(|stand| match root.to_str().and_then(|root| absent(root, &stand.commit)) {
        Some(why) => format!("git could not diff {}, where {} test(s) last ran, against {at}: {why}", short(&stand.commit), stand.tests.len()),
        None => charged_from(stand, at),
    }).collect();
    notes.extend(placed.assumed(commit));
    if !gone.is_empty() {
        let (is, it) = if gone.len() == 1 { ("is", "it") } else { ("are", "them") };
        notes.push(format!(
            "{} the runs record places before the journal's commit {at} {is} not on disk, so no stand is read for {it}: {}",
            many(gone.len(), "test file"),
            prose_list(&gone)
        ));
    }
    Some(Standing { stands, notes })
}

fn short(commit: &str) -> &str {
    commit.get(..12).unwrap_or(commit)
}

fn charged_from(stand: &Stand, at: &str) -> String {
    let (count, from) = (stand.tests.len(), short(&stand.commit));
    let they = if count == 1 { "it is" } else { "they are" };
    format!(
        "{} last ran at {from}, before the journal's commit {at}, so {they} charged what changed from {from} to the tree, read in the journal's lines",
        many(count, "test file")
    )
}

fn unread_by_patch(count: usize, at: &str) -> String {
    format!(
        concat!(
            "{} last ran before the journal's commit {}, and a patch handed in with `--diff` is read as the whole change, ",
            "so what changed before {} is not read for {}. Leave out `--diff` to read the working tree against where each test last ran"
        ),
        many(count, "test file"),
        at,
        at,
        if count == 1 { "it" } else { "them" }
    )
}

/// The commit each test last ran at, in the record's order of tests.
struct Placed<'v> {
    at: Vec<&'v str>,
    /// Every commit a run stands at, each once, in the order the runs name them.
    order: Vec<&'v str>,
    /// The places of the tests no run says finished.
    fell: Vec<&'v str>,
    over: Option<&'v str>,
}

impl Placed<'_> {
    fn assumed(&self, commit: &str) -> Option<String> {
        let mut from = Vec::new();
        for at in &self.fell {
            if !from.contains(at) {
                from.push(at);
            }
        }
        let place = match (from.as_slice(), self.over) {
            ([], _) => return None,
            ([one], None) if **one == *commit => format!("{}, where the snapshot was recorded", short(one)),
            ([one], Some(over)) if **one == *over => format!("{}, where its runs started", short(one)),
            _ => format!("the commits they were assumed at, {}", from.iter().map(|at| short(at)).collect::<Vec<_>>().join(", ")),
        };
        Some(format!("the runs record beside the snapshot does not say where {} test(s) last ran, so they are read from {place}", self.fell.len()))
    }
}

/// None where a run held uncommitted text or an install of its own, which no commit says.
fn placed<'v>(runs: &'v Value, commit: &'v str, tests: &[&'v str]) -> Option<Placed<'v>> {
    if !no_retained(runs, "installed") {
        return None;
    }
    let over = runs.get("over").map(|over| over.as_str().ok_or(())).transpose().ok()?;
    let (mut files, mut stands) = (Vec::new(), Vec::new());
    for entry in listed(runs, "standing")? {
        let assumed = match entry.get("assumed") {
            None => false,
            Some(value) => value.as_bool()?,
        };
        if !clean(entry) {
            return None;
        }
        files.push(files_of(entry)?);
        stands.push((entry.get("commit")?.as_str()?, assumed));
    }
    let mut landings = Vec::new();
    for landing in listed(runs, "landings")? {
        if !clean(landing) {
            return None;
        }
        landings.push(files_of(landing)?);
    }
    // An older writer can leave the list of landings beside a different flat list.
    if let Some(flat) = runs.get("files") {
        if parse_files(flat)? != landings.iter().flatten().copied().collect() {
            return None;
        }
    }
    let last = last_finished(&files, &landings);
    let mut fell = Vec::new();
    let at = tests.iter().map(|test| {
        let (at, assumed) = match last.get(test) {
            Some(run) => stands.get(*run).copied().unwrap_or((commit, false)),
            None => (over.unwrap_or(commit), true),
        };
        if assumed {
            fell.push(at);
        }
        at
    }).collect();
    let mut order = Vec::new();
    for at in stands.iter().map(|(at, _)| *at).chain(over) {
        if !order.contains(&at) {
            order.push(at);
        }
    }
    Some(Placed { at, order, fell, over })
}

fn listed<'v>(runs: &'v Value, field: &str) -> Option<&'v [Value]> {
    runs.get(field).map_or(Some([].as_slice()), |entries| entries.as_array().map(Vec::as_slice))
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
    for entry in listed(runs, "standing")? {
        if entry.get("commit")?.as_str()? != commit || entry.get("assumed").is_some_and(|value| value != false) || !clean(entry) {
            return None;
        }
        finished.extend(files_of(entry)?);
    }
    let mut landed = HashSet::new();
        for landing in listed(runs, "landings")? {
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

/// What a record cut under another build's probes leaves open. It is read as it holds it.
pub(super) fn probes(at: &str, under: &str) -> Option<String> {
    use variance_sense_instrument::Mode;
    let placed = Mode::Presence.instrumentation();
    (under != placed && under != Mode::Entries.instrumentation()).then(|| {
        format!(concat!(
            "`{at}` was cut under the probes `{under}`, and this build places `{placed}`: ",
            "what ran and which cases ran it is read from the record as it holds it, at its own commit",
            "; a region this build cuts that those probes did not is not in it, so whether such a region ran is not answered, ",
            "and `variance covering --file <path>` names any such region in one file",
        ), at = at, under = under, placed = placed)
    })
}

#[cfg(test)]
#[path = "select_record_tests.rs"]
mod tests;
