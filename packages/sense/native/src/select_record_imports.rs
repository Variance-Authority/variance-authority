//! What the imports choose where the record holds no answer.

// compass: variance-authority.reach

use std::collections::HashSet;

use serde::Serialize;

use super::install::Installed;
use super::regions::{Reason, Selected};
use super::render;
use super::unmeasured::Missing;
use super::Leg;
use crate::import_choice::{self, choose, Choice, Walked};
use crate::source_query::{ChangeReach, RuntimeTree};

/// The test files a record does not hold: those a changed file reaches, with why, those left out, and what is said of these.
pub(super) fn unrecorded<'a>(
    tree: &'a RuntimeTree,
    changed: &HashSet<&str>,
    held: &HashSet<&str>,
) -> (Vec<Selected<'a>>, Vec<&'a str>, Option<String>) {
    let reach = tree.reach(changed.iter().copied());
    let parted = import_choice::unrecorded(tree.files(), held, |test| reach.holds(test));
    let reached = parted.reached.into_iter().map(|test| Selected { test, via: vec![why(&reach, test)] });
    (reached.collect(), parted.left, parted.note)
}

/// Why `reach` holds `test`: it changed itself, or it imports a file that did.
pub(super) fn why<'a>(reach: &ChangeReach, test: &'a str) -> Reason<'a> {
    let trail = reach.trail(test);
    if trail.len() == 1 {
        return Reason::Precondition { name: test };
    }
    Reason::Importer { trail: trail.into_iter().map(str::to_owned).collect() }
}

/// Why the imports choose, and where the record would have been.
pub(super) struct Fell<'a> {
    pub(super) missing: Missing<'a>,
    pub(super) at: &'a str,
    pub(super) format: Option<&'a str>,
    pub(super) leg: Option<Leg>,
    pub(super) stale: Option<&'a str>,
    /// What is said of where the record was looked for.
    pub(super) source: Vec<String>,
}

#[derive(Serialize)]
struct Answer<'a> {
    ground: &'static str,
    skip: &'a [&'a str],
    fell: Rung<'a>,
    only: Vec<&'a str>,
    because: String,
    notes: Vec<String>,
    journal: render::Journal<'a>,
    unread: Vec<String>,
    stale: Vec<String>,
    #[serde(flatten)]
    leg: Option<render::Uncut>,
    #[serde(skip_serializing_if = "Option::is_none")]
    held: Option<Held<'a>>,
}

/// What only a caller in process reads.
#[derive(Serialize)]
struct Held<'a> {
    unheld: Vec<&'a str>,
}

#[derive(Serialize)]
struct Rung<'a> {
    rung: &'static str,
    from: &'a str,
    left: &'a [&'a str],
    selected: &'a [&'a str],
}

/// The test files the imports reach from a changed file, and those whose last run here `failed`.
pub(super) fn fallback<'a>(
    tree: &'a RuntimeTree,
    changed: &HashSet<&str>,
    failed: &'a [String],
    install: &Installed,
    fell: Fell<'a>,
) -> Option<(String, String)> {
    let reach = tree.reach(changed.iter().copied());
    let walked = Walked {
        reached: reach.files().into_iter().collect(),
        partial: failed.iter().map(String::as_str).collect(),
        unheld: reach.missing.iter().filter(|file| !install.read.contains(*file)).chain(&install.unplaced).map(String::as_str).collect(),
        unchanged: changed.is_empty(),
        stale: fell.stale,
    };
    let unheld = render::sorted(walked.unheld.iter().copied());
    let Choice { selected, left, because, mut notes } = choose(tree.files(), failed.iter().map(String::as_str).chain(fell.missing.tests.iter().copied()), &walked, &fell.missing.from);

    let says = install.notes(false).into_iter().chain(install.says.iter().cloned());
    notes.splice(0..0, fell.leg.map(Leg::fell).into_iter().chain(says));
    notes.extend(fell.source);
    let mut only = reach.files();
    only.extend(failed.iter().map(String::as_str).filter(|test| !reach.holds(test)));
    if fell.leg.is_some_and(Leg::later) {
        only.clear();
    }
    let mut err = format!("{because}.\n");
    render::say(&mut err, &notes, &[], false);
    let out = if matches!(fell.format, Some("json" | render::NODE)) {
        let answer = Answer {
            ground: fell.missing.ground,
            skip: &left,
            fell: Rung { rung: "importers", from: &fell.missing.from, left: &left, selected: &selected },
            only,
            because,
            notes,
            journal: render::Journal { at: fell.at, commit: fell.missing.commit, recorded: None },
            unread: Vec::new(),
            stale: Vec::new(),
            leg: fell.leg.map(render::Uncut::of),
            held: (fell.format == Some(render::NODE) && !unheld.is_empty()).then_some(Held { unheld }),
        };
        render::structured(fell.format, &answer)??
    } else {
        left.iter().map(|test| format!("{test}\n")).collect()
    };
    Some((out, err))
}

#[cfg(test)]
#[path = "select_record_imports_tests.rs"]
mod tests;
