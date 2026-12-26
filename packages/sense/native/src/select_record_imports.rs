//! What the imports choose where the record holds no answer.

// compass: variance-authority.reach

use std::collections::HashSet;

use serde::Serialize;

use super::super::Reading;
use super::regions::{Reason, Selected};
use super::render;
use crate::import_choice::{choose, Choice, Walked};
use crate::order::code_unit;
use crate::path::is_test_name;
use crate::source_query::RuntimeTree;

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
    let walked = Walked {
        reached: reach.files().into_iter().collect(),
        unheld: reach.missing.iter().map(String::as_str).collect(),
        unchanged: changed.is_empty(),
        stale: None,
    };
    let Choice { selected, left, because, mut notes } = choose(tree.files(), tests, &walked, &fell.from);
    notes.extend(measured.notes);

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
