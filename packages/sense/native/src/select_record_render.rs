//! The skip stream and the recorded selection's explanation.

use super::install::Install;
use std::collections::{HashMap, HashSet};

use serde::Serialize;

use super::super::{Read, Reading, Unread};
use super::imports;
use super::distance::Distance;
use super::leg::{Asked, Counts as Before, Cutting, Leg};
use super::local::LocalEntries;
use super::mainline::{Left, Own};
use super::notes::{Notes, Positioned};
use super::regions::{Reason, Selected, Selection};
use super::unmeasured::Missing;
use crate::import_choice::many;
use crate::order::code_unit;
use crate::reading_lines::lines;
use crate::source_query::RuntimeTree;

#[derive(Serialize)]
struct Answer<'a> {
    ground: &'static str,
    skip: Vec<&'a str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    widened: Option<String>,
    /// The tests a leg that another completes runs of those the record holds.
    #[serde(skip_serializing_if = "Option::is_none")]
    only: Option<Vec<&'a str>>,
    because: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    reasons: Option<Vec<Reason<'a>>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    selected: Option<Vec<Cause<'a>>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    incomplete: Option<Vec<&'a str>>,
    notes: Notes<'a>,
    journal: Journal<'a>,
    unread: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    install: Option<Install>,
    #[serde(skip_serializing_if = "Option::is_none")]
    declined: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    ignored: Option<Vec<String>>,
    stale: Vec<String>,
    readings: Vec<Reading>,
    #[serde(skip_serializing_if = "Option::is_none")]
    leg: Option<Leg>,
    #[serde(skip_serializing_if = "Option::is_none")]
    left: Option<Vec<&'a str>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    distances: Option<Vec<Distance>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    held: Option<Held<'a>>,
}

/// The format the Node side asks for: the JSON answer, with what it `held`.
pub(crate) const NODE: &str = "node";

/// What a caller in process reads beside the printed answer.
#[derive(Serialize)]
struct Held<'a> {
    /// The tests recorded whole.
    whole: Vec<&'a str>,
    changed: Vec<&'a str>,
    /// The tests left to the mainline, and those it added.
    mainline: Vec<&'a str>,
    added: Vec<&'a str>,
    /// The tests no record holds that run because they import the change.
    unheld: Vec<&'a str>,
    job: bool,
    /// The tests that last ran before the commit the record landed at.
    #[serde(rename = "unrunAtHead")]
    unrun: Vec<&'a str>,
    unentered: Vec<String>,
    /// Whether a test was measured from another commit than the record's.
    stands: bool,
    #[serde(rename = "staleIndex", skip_serializing_if = "Option::is_none")]
    stale_index: Option<&'a str>,
    /// The tests hops placed and no recorded line did, and how many of the first notes are the leg's:
    /// what `recut` needs to cut another leg from this answer.
    placed: Vec<&'a str>,
    #[serde(rename = "legNotes")]
    leg_notes: usize,
}

pub(super) fn sorted<'a>(names: impl IntoIterator<Item = &'a str>) -> Vec<&'a str> {
    let mut names: Vec<_> = names.into_iter().collect();
    names.sort_unstable_by(|a, b| code_unit(a, b));
    names
}

/// An answer as `format` prints it, where it is not the plain list.
pub(super) fn structured(format: Option<&str>, answer: &impl Serialize) -> Option<Option<String>> {
    Some(match format {
        Some("json") => Some(format!("{}\n", serde_json::to_string_pretty(answer).ok()?)),
        Some(NODE) => Some(serde_json::to_string(answer).ok()?),
        _ => None,
    })
}

/// A leg that cut nothing, as an answer names it.
#[derive(Serialize)]
pub(super) struct Uncut {
    leg: Leg,
    left: [(); 0],
}

impl Uncut {
    pub(super) fn of(leg: Leg) -> Self {
        Self { leg, left: [] }
    }
}

#[derive(Serialize)]
pub(super) struct Journal<'a> {
    pub(super) at: &'a str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) commit: Option<&'a str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) recorded: Option<Counts>,
}

#[derive(Serialize)]
pub(super) struct Counts {
    pub(super) whole: usize,
    pub(super) entered: usize,
}

#[derive(Serialize)]
struct Cause<'a> {
    test: &'a str,
    reasons: Vec<usize>,
}

/// Why any doubt runs a job.
const JOB: &str = "a job is a command that no import reaches, so every doubt runs it";

/// What a reading of the record found, beside the tests it charged.
pub(super) struct Told<'a> {
    pub(super) at: &'a str,
    /// The commit the record is of, which a journey file does not name.
    pub(super) commit: Option<&'a str>,
    pub(super) has_coverage: bool,
    pub(super) format: Option<&'a str>,
    pub(super) job: bool,
    pub(super) tree: &'a RuntimeTree,
    pub(super) changed: &'a HashSet<&'a str>,
    /// Per-file verdicts describe the journal's change. Stand-only files can contribute unread or stale evidence.
    pub(super) journal_paths: &'a HashSet<&'a str>,
    pub(super) notes: Vec<String>,
    pub(super) probes: Option<Positioned<'a>>,
    pub(super) readings: Vec<Reading>,
    pub(super) unentered: Vec<String>,
    pub(super) stale: Vec<String>,
    /// The changed files neither the record nor the graph holds.
    pub(super) unread: Vec<String>,
    pub(super) install: Option<Install>,
    /// Those the record did not measure, where the suite declines relations.
    pub(super) declined: Option<Vec<String>>,
    /// Those the suite's `ignore` names, where it has one.
    pub(super) ignored: Option<Vec<String>>,
    pub(super) own: Option<Mine<'a>>,
    /// What runs over uncommitted edits said, those it holds already left out of the charged tests.
    pub(super) local: &'a LocalEntries,
    pub(super) leg: Option<Asked<'a>>,
    pub(super) stands: bool,
    pub(super) stale_index: Option<&'a str>,
}

/// The checkout's part of a change its mainline moved too, and what it charged.
pub(super) struct Mine<'a> {
    pub(super) own: &'a Own<'a>,
    pub(super) state: Selection<'a, 'a>,
}

/// The notes, then how each changed file was read.
pub(super) fn say(err: &mut String, notes: &[String], readings: &[Reading]) {
    for note in notes {
        err.push_str(&format!("{note}.\n"));
    }
    for line in lines(readings.iter().map(Reading::said)) {
        err.push_str(&line);
        err.push('\n');
    }
}

pub(super) fn answer<'a>(told: Told<'a>, found: (Vec<&'a str>, Vec<&'a str>, Vec<Selected<'a>>)) -> Option<(String, String)> {
    let Told { at, commit, has_coverage, format, job, tree, changed, journal_paths, mut notes, probes, mut readings, mut unentered, stale, unread, install, declined, ignored, own, local, leg, stands, stale_index } = told;
    let (mut whole, mut incomplete, entered) = found;
    let failed: HashSet<_> = local.failed.iter().map(String::as_str).collect();
    whole.retain(|test| !failed.contains(test));
    // A test that failed here runs whatever the change says, and is still told what the change says of it.
    let (owed, mut entered): (Vec<_>, Vec<_>) = entered.into_iter().partition(|one| failed.contains(one.test));
    incomplete.retain(|test| !failed.contains(test));
    incomplete.extend(&failed);
    incomplete.sort_unstable_by(|a, b| code_unit(a, b));
    let mut walked = HashSet::new();
    let parted = own.map(|mine| (mine.own, mine.state.finish().2));
    let split = parted.is_some();
    let mut mainline = Left::default();
    if let Some((own, mine)) = parted {
        let named = |rows: &[Selected<'a>]| -> HashSet<_> { rows.iter().map(|one| one.test).collect() };
        let (all, reached) = (named(&entered), named(&mine));
        mainline = own.left(&whole, &incomplete, &all, &reached);
        notes.append(&mut mainline.says);
        if !(mainline.tests.is_empty() && mainline.added.is_empty()) {
            entered.retain(|one| !reached.contains(one.test) && !mainline.tests.contains(one.test));
            entered.splice(0..0, mine.into_iter().filter(|one| all.contains(one.test)));
        }
        walked = own.files.iter().map(|file| file.change.file.as_str()).collect();
    }
    let recorded = Counts { whole: whole.len(), entered: entered.len() };
    let from = if split { &walked } else { changed };
    let tests_left = mainline.tests.len();

    let mut left = Vec::new();
    let kept: HashSet<_> = entered.iter().map(|one| one.test).collect();
    let mut skip: Vec<_> = whole.iter().copied().filter(|test| !kept.contains(test) && !mainline.tests.contains(test)).collect();
    let unreached = skip.len();
    if !owed.is_empty() {
        entered.extend(owed);
        entered.sort_by(|a, b| code_unit(a.test, b.test));
    }
    let mut imported = HashSet::new();
    let (mut unheld, mut may_have_entered) = (Vec::new(), false);
    if !job {
        let held: HashSet<_> = whole.iter().chain(&incomplete).copied().chain(kept).collect();
        let (mut reached, others, note) = imports::unrecorded(tree, from, &held);
        notes.extend(note);
        may_have_entered = !reached.is_empty();
        let passed: HashSet<_> = local.held.iter().map(String::as_str).collect();
        left = others;
        left.extend(reached.iter().map(|one| one.test).filter(|test| passed.contains(test)));
        reached.retain(|one| !passed.contains(one.test));
        unheld = reached.iter().map(|one| one.test).collect();
        incomplete.extend(reached.iter().map(|one| one.test));
        incomplete.sort_unstable_by(|a, b| code_unit(a, b));
        imported = reached.iter().map(|one| one.test).collect();
        entered.extend(reached);
    }
    let theirs = mainline.tests.iter().copied().chain(mainline.added.iter().copied());
    skip.extend(theirs);
    skip.extend(left);
    skip.sort_unstable_by(|a, b| code_unit(a, b));
    skip.dedup();
    if may_have_entered || recorded.entered + incomplete.len() + tests_left + mainline.added.len() + leg.as_ref().map_or(0, |asked| asked.unrun.len()) > 0 { unentered.clear() }
    incomplete.retain(|test| !mainline.added.contains(test));
    if !unread.is_empty() {
        if let Some(why) = stale_index {
            notes.push(format!("{why}, and the record holds no measurement of {}", unread.join(", ")));
        }
        let it = if unread.len() == 1 { "it keeps" } else { "they keep" };
        notes.push(format!("the journal records nothing about {}, so {it} no test in the run; a file read without importing it is named by a `/// <depends>` in the module that reads it", many(unread.len(), "changed file")));
    }
    if let Some(declined) = declined.as_ref().filter(|files| !files.is_empty()) {
        let keep = if declined.len() == 1 { "keeps" } else { "keep" };
        notes.push(format!("the suite declines relations, so {} its record did not measure {keep} no test in the run; a file the suite rests on is declared in its `before`", many(declined.len(), "changed file")));
    }
    if let Some(ignored) = ignored.as_ref().filter(|files| !files.is_empty()) {
        let (it, them) = if ignored.len() == 1 { ("it", "it") } else { ("one", "them") };
        notes.push(format!("the suite ignores {} by its `ignore`, so only a `/// <depends>` on {it} runs a test for {them}, or a `preconditions` entry, which runs every test of its run", many(ignored.len(), "changed file")));
    }
    if has_coverage && commit.is_none() {
        notes.push("the journal names no commit, so none of its line ranges could be checked against the text they were cut from; every changed module with a row was charged whole".to_owned());
    }
    if !stale.is_empty() {
        let (module, was, it) = if stale.len() == 1 { ("module", "was", "it") } else { ("modules", "were", "them") };
        notes.push(format!("{} changed {module} {was} recorded from a text the journal's own commit does not hold, so every region of {it} was charged rather than read; the next run that loads {it} records {it} again", stale.len()));
    }
    let read = |files: &[String], why: fn() -> Unread| -> Vec<Reading> {
        files.iter().map(|file| Reading { file: file.clone(), reading: Read::Unread { unread: why() } }).collect()
    };
    readings.extend(read(&unread, || Unread::Nothing));
    // A journey's changed module is read before the suite's relations are asked, and keeps that reading.
    let unlisted: Vec<_> = declined.iter().flatten().filter(|file| readings.iter().all(|one| one.file != **file)).cloned().collect();
    readings.extend(read(&unlisted, || Unread::Declined));
    readings.extend(read(&stale, || Unread::Stale));
    let mut had: HashSet<_> = readings.iter().map(|one| one.file.as_str()).collect();
    let ignored_readings: Vec<_> = ignored.iter().flatten().filter(|file| had.insert(file.as_str())).cloned().collect();
    let mut rest: Vec<_> = journal_paths.iter().filter(|file| had.insert(file)).map(|file| (*file).to_owned()).collect();
    rest.sort_unstable_by(|a, b| code_unit(a, b));
    readings.extend(read(&ignored_readings, || Unread::Ignored));
    readings.extend(read(&rest, || Unread::Answered));

    let widened = (whole.is_empty() && job).then(|| "the journal holds no whole observation of the job, so the job runs".to_owned());
    let mut because = if widened.is_some() {
        JOB.to_owned()
    } else if whole.is_empty() {
        "no test file is recorded whole, so the record skips none; a test file this record does not hold runs when it imports a changed file".to_owned()
    } else {
        let tail = if job { "every doubt runs the job" } else { "a test file this record does not hold runs when it imports a changed file" };
        let to_mainline = if tests_left == 0 { String::new() } else { format!("{tests_left} left to the mainline; ") };
        let entered_moved = if install.is_some() { " or entered a file the install moved" } else { "" };
        format!(
            "skipping {unreached} of {} recorded whole: none covered a changed line{entered_moved}; {to_mainline}{tail}",
            many(whole.len(), "test file")
        )
    };
    let before_leg = notes.len();
    let (mut outside, mut distances, mut only) = (None, None, None);
    let (mut placed, mut leg_notes) = (Vec::new(), 0);
    match &leg {
        Some(asked) if widened.is_none() && stale_index.is_some() => {
            notes.insert(0, asked.leg.stale(stale_index.unwrap_or_default()));
            outside = Some(Vec::new());
            only = asked.leg.later().then(Vec::new);
        }
        Some(asked) if widened.is_none() => {
            let before = Before { skipped: skip.len(), whole: whole.len(), to_mainline: tests_left, added: mainline.added.len() };
            let cut = asked.cut(&Cutting { tree, entered: &entered, imported: &imported, incomplete: &incomplete, readings: &readings })?;
            skip.extend(&cut.left);
            skip.sort_unstable_by(|a, b| code_unit(a, b));
            skip.dedup();
            because = asked.leg.because(&before, cut.left.len(), skip.len());
            leg_notes = cut.notes.len();
            notes.splice(0..0, cut.notes);
            placed = sorted(cut.placed);
            if asked.leg.later() {
                let kept: HashSet<_> = skip.iter().copied().collect();
                let held: HashSet<_> = whole.iter().chain(&incomplete).copied().chain(entered.iter().map(|one| one.test)).collect();
                only = Some(sorted(held.difference(&kept).copied()));
            }
            let gone: HashSet<_> = cut.left.iter().copied().collect();
            entered.retain(|one| !gone.contains(one.test));
            incomplete.retain(|test| !gone.contains(test));
            (outside, distances) = (Some(cut.left), Some(cut.distances));
        }
        Some(asked) => {
            notes.insert(0, asked.leg.unnarrowed());
            outside = Some(Vec::new());
            only = asked.leg.later().then(Vec::new);
        }
        None => {}
    }
    let unrun = leg.as_ref().map(|asked| sorted(asked.unrun.iter().copied())).unwrap_or_default();
    let prefix = notes.len() - before_leg;
    let notes = Notes::with_probe(notes, probes, prefix, format == Some(NODE));
    let journal = Journal { at, commit, recorded: Some(recorded) };
    let mut err = String::new();
    if let Some(notes) = notes.terminal(format) {
        err = widened.as_ref().map_or_else(|| format!("{because}.\n"), |why| format!("skipping nothing: {why}.\n"));
        say(&mut err, notes, &readings);
    }
    let out = if matches!(format, Some("json" | NODE)) {
        let mut positions = HashMap::new();
        let mut reasons = Vec::new();
        let selected: Vec<_> = entered
            .into_iter()
            .filter(|cause| !cause.via.is_empty())
            .map(|cause| {
                let mut seen = HashSet::new();
                let named = cause
                    .via
                    .into_iter()
                    .filter_map(|why| {
                        let id = positions.get(&why).copied().unwrap_or_else(|| {
                            let id = reasons.len();
                            reasons.push(why.clone());
                            positions.insert(why, id);
                            id
                        });
                        seen.insert(id).then_some(id)
                    })
                    .collect();
                Cause { test: cause.test, reasons: named }
            })
            .collect();
        let explained = widened.is_none() && has_coverage;
        let answer = Answer {
            ground: "read",
            skip,
            only,
            because,
            reasons: explained.then_some(reasons),
            selected: explained.then_some(selected),
            widened,
            incomplete: has_coverage.then_some(incomplete),
            notes,
            journal,
            unread,
            install,
            declined,
            ignored,
            stale,
            readings,
            leg: leg.map(|asked| asked.leg),
            left: outside,
            distances,
            held: (format == Some(NODE)).then(|| Held {
                whole: sorted(whole.iter().copied()),
                changed: sorted(changed.iter().copied()),
                mainline: sorted(mainline.tests.iter().copied()),
                added: sorted(mainline.added.iter().copied()),
                unheld: sorted(unheld),
                job,
                unrun,
                unentered,
                stands,
                stale_index,
                placed,
                leg_notes,
            }),
        };
        structured(format, &answer)??
    } else {
        skip.into_iter().map(|test| format!("{test}\n")).collect()
    };
    Some((out, err))
}

/// A job without a usable record runs: no import reaches a command.
pub(super) fn unmeasured(at: &str, format: Option<&str>, missing: &Missing<'_>, leg: Option<Leg>, notes: &[String]) -> Option<(String, String)> {
    let Missing { ground, from, commit, .. } = missing;
    let widened = format!("{from}, so the job runs");
    let answer = serde_json::json!({
        "ground": ground,
        "skip": [],
        "widened": widened,
        "because": JOB,
        "notes": notes,
        "journal": Journal { at, commit: *commit, recorded: None },
        "unread": [],
        "stale": [],
    });
    whole(format, &widened, notes, leg, None, answer)
}

pub(super) struct Rests<'a> {
    pub(super) at: &'a str,
    pub(super) commit: Option<&'a str>,
    pub(super) format: Option<&'a str>,
    pub(super) job: bool,
    pub(super) leg: Option<Leg>,
    pub(super) changed: &'a HashSet<&'a str>,
    pub(super) probes: Option<Positioned<'a>>,
}

pub(super) fn before(on: &Rests<'_>, widened: &str, rests: &[String], notes: &[String], install: Option<&Install>) -> Option<(String, String)> {
    let because =
        if on.job { JOB } else { "what a suite rests on runs before every test in it, so every test file runs" };
    let mut answer = serde_json::json!({
        "ground": "before",
        "skip": [],
        "widened": widened,
        "because": because,
        "rests": rests,
        "notes": notes,
        "journal": Journal { at: on.at, commit: on.commit, recorded: None },
        "unread": [],
    });
    if let Some(install) = install {
        answer["install"] = serde_json::to_value(install).ok()?;
    }
    answer["stale"] = serde_json::json!([]);
    if on.format == Some(NODE) {
        answer["held"] = serde_json::json!({ "changed": sorted(on.changed.iter().copied()) });
    }
    whole(on.format, widened, notes, on.leg, on.probes, answer)
}

/// A job runs where no install it could be read from can be compared.
pub(super) fn no_install(on: &Rests<'_>, why: &str, notes: &[String]) -> Option<(String, String)> {
    let widened = format!("{why}, so the job runs");
    let answer = serde_json::json!({
        "ground": "no-install",
        "skip": [],
        "widened": widened,
        "because": JOB,
        "notes": notes,
        "journal": Journal { at: on.at, commit: on.commit, recorded: None },
        "unread": [],
        "stale": [],
    });
    whole(on.format, &widened, notes, on.leg, on.probes, answer)
}

fn whole(format: Option<&str>, widened: &str, notes: &[String], leg: Option<Leg>, probes: Option<Positioned<'_>>, mut answer: serde_json::Value) -> Option<(String, String)> {
    let notes: Vec<_> = leg.map(Leg::unnarrowed).into_iter().chain(notes.iter().cloned()).collect();
    let notes = Notes::with_probe(notes, probes, usize::from(leg.is_some()), format == Some(NODE));
    answer["notes"] = serde_json::to_value(&notes).ok()?;
    if let Some(leg) = leg {
        answer["leg"] = serde_json::to_value(leg).ok()?;
        answer["left"] = serde_json::json!([]);
        if leg.later() {
            answer["only"] = serde_json::json!([]);
        }
    }
    if format == Some(NODE) && answer["because"] == JOB {
        answer["held"]["job"] = true.into();
    }
    let mut err = String::new();
    if let Some(notes) = notes.terminal(format) {
        err = format!("skipping nothing: {widened}.\n");
        say(&mut err, notes, &[]);
    }
    Some((structured(format, &answer)?.unwrap_or_default(), err))
}
