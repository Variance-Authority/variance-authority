//! Where each test of a record last ran, and what is said of it.

// compass: variance-authority.reach

use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;

use serde_json::Value;

use super::prose_list;
use crate::commit_text::absent;
use crate::import_choice::many;
use crate::journey_columns::FileFrame;
use crate::last_run::last_finished;
use crate::order::code_unit;
use crate::record_coverage::{Coverage, Text};

/// The tests that last ran at one commit other than the record's.
pub(super) struct Stand {
    pub(super) commit: String,
    pub(super) tests: HashSet<u32>,
    /// Why no commit says what these tests read.
    pub(super) unread: Option<String>,
}

#[derive(Default)]
pub(super) struct Standing {
    pub(super) stands: Vec<Stand>,
    pub(super) notes: Vec<String>,
}

/// How the tests stand, or why the runs record cannot say. A `handed` patch is the whole
/// change, so its stands are named and not read.
pub(super) fn standing(root: &Path, file: &str, frame: &FileFrame, commit: &str, coverage: &Coverage, text: &Text<'_>, handed: bool) -> Result<Standing, String> {
    let stem = file.strip_suffix(".bin").unwrap_or(file);
    let runs = format!("{stem}.runs.json");
    let missing = || assumed(coverage, commit, handed, "no runs record lies beside the snapshot");
    let answer = match fs::read(&runs) {
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(missing()),
        Err(error) => Err(format!("the runs record at {runs} could not be read: {error}")),
        Ok(bytes) => serde_json::from_slice::<Value>(&bytes)
            .map_err(|error| format!("the runs record at {runs} is not JSON: {error}"))
            .and_then(|parsed| {
                if file.ends_with(".local.bin") && !parsed.get("snapshot").and_then(Value::as_str)
                    .is_some_and(|expected| frame.digest().is_ok_and(|actual| expected == actual)) {
                    return Ok(missing());
                }
                read(root, commit, coverage, text, handed, parsed)
                    .ok_or_else(|| format!("the runs record at {runs} could not be read"))
            }),
    };
    match answer {
        Err(why) if handed => Ok(Standing { stands: Vec::new(), notes: vec![format!(
            "{why}, so whether a test file last ran before the journal's commit is not said; a patch handed in with `--diff` is read as the whole change either way"
        )] }),
        answer => answer,
    }
}

fn assumed(coverage: &Coverage, commit: &str, handed: bool, why: &str) -> Standing {
    let notes = if handed || coverage.tests() == 0 { Vec::new() }
        else { vec![format!("{why}, so every test is read as though it last ran at {}", short(commit))] };
    Standing { stands: Vec::new(), notes }
}

fn read(root: &Path, commit: &str, coverage: &Coverage, text: &Text<'_>, handed: bool, runs: Value) -> Option<Standing> {
    let at = &commit[..12];
    let as_though = |why: String| Some(assumed(coverage, commit, handed, &why));
    let tests: Vec<_> = coverage.test_path.iter().map(|id| text.at(*id)).collect();
    match runs.get("commit") {
        None => return as_though(format!("the runs record beside the snapshot is a run outside a checkout, not {at}'s")),
        Some(other) if other.as_str()? != commit => {
            return as_though(format!("the runs record beside the snapshot is {}'s, not {at}'s", short(other.as_str()?)));
        }
        Some(_) => {}
    }
    let placed = placed(&runs, commit, &tests)?;
    let (mut by_commit, mut edited) = (HashMap::<&str, HashSet<u32>>::new(), HashMap::<&str, HashSet<u32>>::new());
    let (mut over, mut gone) = (Vec::new(), Vec::new());
    for (test, place) in placed.at.iter().enumerate().filter(|(_, place)| place.over_edits || place.at != commit) {
        if place.at != commit && !root.join(tests[test]).exists() {
            gone.push(tests[test]);
        } else if place.over_edits {
            over.push(place.at);
            edited.entry(place.at).or_default().insert(test as u32);
        } else {
            by_commit.entry(place.at).or_default().insert(test as u32);
        }
    }
    gone.sort_unstable_by(|left, right| code_unit(left, right));
    let edited = each_once(over.into_iter()).into_iter().filter_map(|at| {
        let tests = edited.remove(at)?;
        let unread = format!("{} test(s) last ran at {} over uncommitted edits an earlier build recorded, so no commit says what they read", tests.len(), short(at));
        Some(Stand { commit: at.to_owned(), tests, unread: Some(unread) })
    });
    let landed = placed.order.iter().filter_map(|at| Some(Stand { commit: (*at).to_owned(), tests: by_commit.remove(at)?, unread: None }));
    let mut stands: Vec<_> = edited.chain(landed).collect();
    if handed {
        let count = stands.iter().map(|stand| stand.tests.len()).sum::<usize>();
        let notes = if count == 0 { Vec::new() } else { vec![unread_by_patch(count, at)] };
        return Some(Standing { stands: Vec::new(), notes });
    }
    for stand in stands.iter_mut().filter(|stand| stand.unread.is_none()) {
        let why = root.to_str().and_then(|root| absent(root, &stand.commit));
        stand.unread = why.map(|why| format!("git could not diff {}, where {} test(s) last ran, against {at}: {why}", short(&stand.commit), stand.tests.len()));
    }
    let mut notes: Vec<_> = stands.iter().filter(|stand| stand.unread.is_none()).map(|stand| charged_from(stand, at)).collect();
    notes.extend(stands.iter().filter_map(|stand| stand.unread.clone()));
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

pub(super) fn charged_from(stand: &Stand, at: &str) -> String {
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

#[derive(Clone, Copy)]
struct Place<'v> {
    at: &'v str,
    /// No run says the test finished there.
    assumed: bool,
    /// The run also read text its commit does not hold.
    over_edits: bool,
}

/// Where each test last ran, in the record's order of tests.
struct Placed<'v> {
    at: Vec<Place<'v>>,
    /// Every commit a run stands at, each once, in the order the runs name them.
    order: Vec<&'v str>,
    over: Option<&'v str>,
}

impl Placed<'_> {
    fn assumed(&self, commit: &str) -> Option<String> {
        let fell = || self.at.iter().filter(|place| place.assumed).map(|place| place.at);
        let from = each_once(fell());
        let place = match (from.as_slice(), self.over) {
            ([], _) => return None,
            ([one], None) if *one == commit => format!("{}, where the snapshot was recorded", short(one)),
            ([one], Some(over)) if *one == over => format!("{}, where its runs started", short(one)),
            _ => format!("the commits they were assumed at, {}", from.iter().map(|at| short(at)).collect::<Vec<_>>().join(", ")),
        };
        Some(format!("the runs record beside the snapshot does not say where {} test(s) last ran, so they are read from {place}", fell().count()))
    }
}

/// None where the runs are not shaped as any build wrote them.
fn placed<'v>(runs: &'v Value, commit: &'v str, tests: &[&'v str]) -> Option<Placed<'v>> {
    let over = runs.get("over").map(|over| over.as_str().ok_or(())).transpose().ok()?;
    let (mut files, mut places) = (Vec::new(), Vec::new());
    for entry in listed(runs, "standing")? {
        let assumed = entry.get("assumed").is_some_and(|value| value == true);
        files.push(files_of(entry)?);
        places.push(Place { at: entry.get("commit")?.as_str()?, assumed, over_edits: !assumed && over_edits(entry) });
    }
    let order = each_once(places.iter().map(|place| place.at).chain(over));
    let landings = landings(runs)?;
    places.extend(landings.iter().map(|(_, over_edits)| Place { at: commit, assumed: false, over_edits: *over_edits }));
    // A case that ran alone read its run's text, though its file did not finish there.
    let mut partly = HashSet::new();
    let entries = listed(runs, "standing")?.iter().chain(listed(runs, "landings")?);
    for (entry, _) in entries.zip(&places).filter(|(_, place)| place.over_edits) {
        partly.extend(entry.get("partly").and_then(parse_files).unwrap_or_default());
    }
    let landed: Vec<_> = landings.into_iter().map(|(files, _)| files).collect();
    let last = last_finished(&files, &landed);
    let at = tests.iter().map(|test| {
        let place = last.get(test).map_or(Place { at: over.unwrap_or(commit), assumed: true, over_edits: false }, |run| places[*run]);
        Place { over_edits: place.over_edits || partly.contains(test), ..place }
    }).collect();
    Some(Placed { at, order, over })
}

/// The tests each run landed since the record was made finished, and whether it ran over edits.
fn landings(runs: &Value) -> Option<Vec<(Vec<&str>, bool)>> {
    let landings = listed(runs, "landings")?.iter().map(|run| Some((files_of(run)?, over_edits(run)))).collect::<Option<Vec<_>>>()?;
    let Some(flat) = runs.get("files").filter(|flat| flat.is_array()) else {
        return runs.get("landings").map(|_| landings);
    };
    let landed: HashSet<_> = landings.iter().flat_map(|(files, _)| files).copied().collect();
    if runs.get("landings").is_some() && parse_files(flat)? == landed {
        return Some(landings);
    }
    // An older writer keeps the flat list alone, and can leave the list of landings behind it.
    let files = files_of(runs)?;
    Some(if files.is_empty() { Vec::new() } else { vec![(files, false)] })
}

fn each_once<'v>(commits: impl Iterator<Item = &'v str>) -> Vec<&'v str> {
    let mut once = Vec::new();
    for at in commits {
        if !once.contains(&at) {
            once.push(at);
        }
    }
    once
}

/// Whether a run read text its commit does not hold. The `texts` an earlier build kept name what the
/// run measured and not what it read, so a run that has them alone may have read an edit since undone.
fn over_edits(run: &Value) -> bool {
    let kept = |field| run.get(field).and_then(Value::as_object).filter(|texts| texts.values().all(|text| text.is_string() || text.is_null()));
    kept("dirtyTexts").map_or_else(|| kept("texts").is_some(), |texts| !texts.is_empty())
}

fn listed<'v>(runs: &'v Value, field: &str) -> Option<&'v [Value]> {
    runs.get(field).map_or(Some([].as_slice()), |entries| entries.as_array().map(Vec::as_slice))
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
