//! What the imports choose where the record holds no answer.

// compass: variance-authority.reach

use std::collections::{BTreeSet, HashSet};

use serde::Serialize;

use super::super::Reading;
use super::regions::{Reason, Selected};
use super::render;
use crate::order::code_unit;
use crate::path::{is_test_name, is_test_path};
use crate::source_query::RuntimeTree;

pub(super) fn many(count: usize, noun: &str) -> String {
    format!("{count} {noun}{}", if count == 1 { "" } else { "s" })
}

fn named(files: &[&str]) -> String {
    let more = if files.len() > 5 { format!(", and {} more", files.len() - 5) } else { String::new() };
    format!("{}{more}", files[..files.len().min(5)].join(", "))
}

/// The test files a record does not hold: those a changed file reaches, with why, and those left out.
pub(super) fn unrecorded<'a>(
    tree: &'a RuntimeTree,
    changed: &HashSet<&str>,
    held: &HashSet<&str>,
) -> (Vec<Selected<'a>>, Vec<&'a str>) {
    let reach = tree.reach(changed.iter().copied());
    let (mut reached, mut left) = (Vec::new(), Vec::new());
    for test in tree.files().filter(|file| is_test_name(file) && !held.contains(file)) {
        if !reach.holds(test) {
            left.push(test);
            continue;
        }
        let trail = reach.trail(test);
        let why = if trail.len() == 1 {
            Reason::Precondition { name: test }
        } else {
            Reason::Importer { trail: trail.into_iter().map(str::to_owned).collect() }
        };
        reached.push(Selected { test, via: vec![why] });
    }
    left.sort_unstable_by(|a, b| code_unit(a, b));
    (reached, left)
}

/// What a record that chose nothing still said.
#[derive(Default)]
pub(super) struct Measured<'a> {
    pub(super) commit: Option<&'a str>,
    pub(super) recorded: Option<render::Counts>,
    pub(super) incomplete: Option<Vec<&'a str>>,
    pub(super) notes: Vec<String>,
    pub(super) unread: Vec<String>,
    pub(super) stale: Vec<String>,
    pub(super) readings: Option<Vec<Reading>>,
}

/// Why the imports choose, and where the record would have been.
pub(super) struct Fell<'a> {
    pub(super) ground: &'static str,
    pub(super) from: String,
    pub(super) at: &'a str,
    pub(super) format: Option<&'a str>,
}

#[derive(Serialize)]
struct Answer<'a> {
    ground: &'static str,
    skip: &'a [&'a str],
    fell: Rung<'a>,
    only: Vec<&'a str>,
    because: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    incomplete: Option<Vec<&'a str>>,
    notes: Vec<String>,
    journal: render::Journal<'a>,
    unread: Vec<String>,
    stale: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    readings: Option<Vec<Reading>>,
}

#[derive(Serialize)]
struct Rung<'a> {
    rung: &'static str,
    from: &'a str,
    left: &'a [&'a str],
    selected: &'a [&'a str],
}

/// The test files the imports reach from a changed file, of those the checkout and the record hold.
pub(super) fn fallback<'a>(
    tree: &'a RuntimeTree,
    changed: &HashSet<&str>,
    tests: impl Iterator<Item = &'a str>,
    fell: Fell<'a>,
    measured: Measured<'a>,
) -> Option<(String, String)> {
    let reach = tree.reach(changed.iter().copied());
    let every: BTreeSet<_> = tree.files().filter(|file| is_test_path(file)).chain(tests).collect();
    let (mut selected, mut left): (Vec<_>, Vec<_>) = every.into_iter().partition(|test| reach.holds(test));
    selected.sort_unstable_by(|a, b| code_unit(a, b));
    left.sort_unstable_by(|a, b| code_unit(a, b));

    let mut notes = Vec::new();
    if changed.is_empty() {
        notes.push("nothing changed, so no test file is selected; a run that asks for no selection runs every test file and makes the record".to_owned());
    }
    let unheld: Vec<_> = reach.missing.iter().map(String::as_str).collect();
    if !unheld.is_empty() {
        let it = if unheld.len() == 1 { "it selects" } else { "they select" };
        notes.push(format!(
            "the source index does not hold {}, so {it} no test file; a file a test reads without importing it is named by a `/// <depends>` in the module that reads it: {}",
            many(unheld.len(), "changed file"),
            named(&unheld)
        ));
    }
    if !left.is_empty() {
        let (are, keeps) = if left.len() == 1 { ("is", "keeps its") } else { ("are", "each keeps its") };
        notes.push(format!("{} {are} left, and {keeps} stand: {}", many(left.len(), "test file"), named(&left)));
    }
    notes.extend(measured.notes);

    let because = format!(
        "{}, so imports chose: the test files that import the changed files, by the source index, {} of {}",
        fell.from,
        selected.len(),
        many(selected.len() + left.len(), "test file")
    );
    let mut err = format!("{because}.\n");
    render::say(&mut err, &notes, measured.readings.as_deref().unwrap_or_default());
    let out = if fell.format == Some("json") {
        let skipped: HashSet<_> = left.iter().copied().collect();
        let incomplete = measured.incomplete.map(|files| files.into_iter().filter(|file| !skipped.contains(file)).collect());
        let answer = Answer {
            ground: fell.ground,
            skip: &left,
            fell: Rung { rung: "importers", from: &fell.from, left: &left, selected: &selected },
            only: reach.files(),
            because,
            incomplete,
            notes,
            journal: render::Journal { at: fell.at, commit: measured.commit, recorded: measured.recorded },
            unread: measured.unread,
            stale: measured.stale,
            readings: measured.readings,
        };
        format!("{}\n", serde_json::to_string_pretty(&answer).ok()?)
    } else {
        left.iter().map(|test| format!("{test}\n")).collect()
    };
    Some((out, err))
}

#[cfg(test)]
#[path = "select_record_imports_tests.rs"]
mod tests;
