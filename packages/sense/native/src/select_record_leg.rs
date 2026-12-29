//! The part of a selection that stands at the hops `--at-distance` asked for.

// compass: variance-authority.reach

use std::collections::{BTreeMap, HashSet};

use serde::Serialize;

use super::super::{Read, Reading, Unread};
use super::distance::{self, Distance, Ran};
use super::regions::Selected;
use crate::import_choice::many;
use crate::order::code_unit;
use crate::record_coverage::{Coverage, Text};
use crate::source_query::RuntimeTree;

/// The hops asked for, both ends in; an open leg has no far end.
#[derive(Clone, Copy, Serialize)]
pub(crate) struct Leg {
    from: usize,
    #[serde(skip_serializing_if = "Option::is_none")]
    to: Option<usize>,
    /// The environment asked, so the notes name its variable.
    #[serde(skip)]
    pub(crate) environment: bool,
    /// Another leg runs what this one leaves, so what no hop places runs in the leg from 0 alone.
    #[serde(skip)]
    pub(crate) partition: bool,
}

impl Leg {
    /// `2`, `0-3`, or `3-` for three and beyond.
    pub(crate) fn parse(raw: &str) -> Option<Self> {
        let count = |text: &str| text.bytes().all(|byte| byte.is_ascii_digit()).then(|| text.parse().ok()).flatten();
        let raw = raw.trim();
        let Some((from, to)) = raw.split_once('-') else {
            let at = count(raw)?;
            return Some(Self::of(at, Some(at)));
        };
        let from = count(from)?;
        let to = if to.is_empty() { None } else { Some(count(to)?) };
        to.is_none_or(|to| to >= from).then_some(Self::of(from, to))
    }

    fn of(from: usize, to: Option<usize>) -> Self {
        Self { from, to, environment: false, partition: false }
    }

    /// Whether an earlier leg runs what no hop places.
    pub(super) fn later(self) -> bool {
        self.partition && self.from > 0
    }

    fn spelled(self) -> String {
        let name = if self.environment { "VARIANCE_AUTHORITY_AT_DISTANCE=" } else { "--at-distance " };
        match self.to {
            None => format!("`{name}{}-`", self.from),
            Some(to) if to == self.from => format!("`{name}{to}`"),
            Some(to) => format!("`{name}{}-{to}`", self.from),
        }
    }

    /// What a leg says where nothing was narrowed, so it runs everything.
    pub(super) fn unnarrowed(self) -> String {
        if self.later() {
            return self.nearest("nothing was narrowed");
        }
        format!("{} runs every test file: nothing was narrowed", self.spelled())
    }

    /// What a leg says where the imports chose, which count no hops.
    pub(super) fn fell(self) -> String {
        const WHY: &str = "hops are counted only on a record that narrowed";
        if self.later() {
            return self.nearest(WHY);
        }
        format!("{} runs every test file that imports the change: {WHY}", self.spelled())
    }

    pub(super) fn stale(self, index: &str) -> String {
        let why = format!("the hops are measured on a graph that is not the checkout's, because {index}");
        if self.later() {
            return self.nearest(&why);
        }
        format!("{} runs every selected test file: {why}", self.spelled())
    }

    fn nearest(self, why: &str) -> String {
        format!("{} runs no test file: {why}, so the leg that starts at 0 hops runs every one", self.spelled())
    }

    fn holds(self, hops: usize) -> bool {
        self.from <= hops && self.to.is_none_or(|to| hops <= to)
    }
}

/// A leg asked of a record, with what measures it.
pub(super) struct Asked<'a> {
    pub(super) leg: Leg,
    pub(super) coverage: &'a Coverage,
    pub(super) text: &'a Text<'a>,
    /// The tests that last ran before `HEAD`, where the record landed at `HEAD` without them.
    pub(super) unrun: HashSet<&'a str>,
}

/// The selection a leg cuts, as the answer counts it.
pub(super) struct Cutting<'b, 'a> {
    pub(super) tree: &'b RuntimeTree,
    pub(super) entered: &'b [Selected<'a>],
    /// The tests of `entered` the imports alone reach.
    pub(super) imported: &'b HashSet<&'a str>,
    pub(super) incomplete: &'b [&'a str],
    pub(super) readings: &'b [Reading],
}

pub(super) struct Cut<'a> {
    pub(super) left: Vec<&'a str>,
    pub(super) distances: Vec<Distance>,
    /// The tests of `distances` that hops placed and no recorded line did.
    pub(super) placed: Vec<&'a str>,
    pub(super) notes: Vec<String>,
}

/// Where a test the selection runs stands from the change.
#[derive(Clone, Copy)]
pub(super) enum Place {
    /// The change entered it, at these hops where they could be counted.
    Entered(Option<usize>),
    /// No record saw the change enter it, and the hops it ran to a changed file place it.
    Hopped(Option<usize>),
    /// Never seen whole, and nothing it ran leads to a changed file.
    Unseen,
}

impl Place {
    /// The hops of a test that was measured, itself nothing where they could not be counted.
    fn measured(self) -> Option<Option<usize>> {
        match self {
            Self::Entered(hops) | Self::Hopped(hops) => Some(hops),
            Self::Unseen => None,
        }
    }
}

/// How many tests an uncut selection holds.
pub(super) struct Counts {
    pub(super) skipped: usize,
    pub(super) whole: usize,
    pub(super) to_mainline: usize,
    pub(super) added: usize,
}

impl<'a> Asked<'a> {
    pub(super) fn cut(&self, on: &Cutting<'_, 'a>) -> Option<Cut<'a>> {
        let entering: HashSet<_> = on.entered.iter().map(|one| one.test).collect();
        let partial: Vec<_> = on.incomplete.iter().copied().filter(|test| !entering.contains(test)).collect();
        let asked = entering.iter().chain(&partial).copied().collect();
        let ran = Ran::read(self.coverage, self.text, &asked)?;
        let reaching: Vec<_> = on.readings.iter().filter(|one| reaches(&one.reading)).map(|one| one.file.as_str()).collect();
        let (mut tests, mut distances, mut placed) = (Vec::new(), Vec::new(), Vec::new());
        for one in on.entered {
            // No record entered a test the imports alone reach, so it is placed like one nobody saw whole.
            let distance = if on.imported.contains(one.test) {
                placed.push(one.test);
                let distance = Distance::imported(one);
                tests.push((one.test, Place::Hopped(distance.hops)));
                distance
            } else {
                let distance = distance::charged(on.tree, &ran, one);
                tests.push((one.test, Place::Entered(distance.hops)));
                distance
            };
            distances.push(distance);
        }
        for test in partial {
            let Some(distance) = distance::partly(on.tree, &ran, test, &reaching) else {
                tests.push((test, Place::Unseen));
                continue;
            };
            placed.push(test);
            tests.push((test, Place::Hopped(distance.hops)));
            distances.push(distance);
        }
        let (left, notes) = self.leg.cut(&tests, &self.unrun);
        Some(Cut { left, distances: distance::sorted(distances), placed, notes })
    }
}

/// The tests in `leg`. Those at no measured distance run with the furthest that are.
fn within<'a>(tests: &[(&'a str, Place)], leg: Leg) -> HashSet<&'a str> {
    let measured = || tests.iter().filter_map(|&(test, place)| Some((test, place.measured()?)));
    let furthest = measured().filter_map(|(_, hops)| hops).max();
    let open = furthest.map_or(leg.to.is_none(), |hops| leg.holds(hops));
    measured().filter(|&(_, hops)| hops.map_or(open, |hops| leg.holds(hops))).map(|(test, _)| test).collect()
}

impl Leg {
    /// The tests outside this leg, and what is said of them.
    pub(super) fn cut<'a>(self, tests: &[(&'a str, Place)], unrun: &HashSet<&str>) -> (Vec<&'a str>, Vec<String>) {
        let leg = self;
        let here = within(tests, leg);
        let nearer_than = leg.from.checked_sub(1).map(|to| Leg { from: 0, to: Some(to), ..leg });
        let before = nearer_than.map_or_else(HashSet::new, |near| within(tests, near));
        let (mut cut, mut nearer, mut overdue, mut held) = (Vec::new(), 0, 0, 0);
        for &(test, place) in tests {
            let due = !leg.partition && before.contains(test) && unrun.contains(test);
            let elsewhere = place.measured().is_some() && !here.contains(test);
            if elsewhere && !due {
                cut.push(test);
                nearer += usize::from(before.contains(test));
                continue;
            }
            overdue += usize::from(elsewhere);
            held += usize::from(matches!(place, Place::Hopped(_)));
        }
        let unseen: Vec<_> = tests.iter().filter(|(_, place)| leg.to.is_some() && matches!(place, Place::Unseen)).map(|&(test, _)| test).collect();
        let further = cut.len() - nearer;

        let again = |leg: Leg| format!("the same {} with {}", if leg.environment { "run" } else { "command" }, leg.spelled());
        let one = |count: usize, one: &'static str, more: &'static str| if count == 1 { one } else { more };
        let mut notes = Vec::new();
        notes.extend(by_distance(tests).map(|(said, unplaced)| {
            if unplaced == 0 {
                return said;
            }
            let run = one(unplaced, "runs", "run");
            match tests.iter().filter_map(|(_, place)| place.measured()?).max() {
                Some(hops) => format!("{said}, which {run} in the leg that holds {}, the furthest measured", many(hops, "hop")),
                None => format!("{said}, which {run} in the open leg"),
            }
        }));
        let unwhole = |count: usize| format!("{} the record never saw whole and the change did not enter {}", many(count, "test file"), one(count, "is", "are"));
        if held > 0 {
            notes.push(format!("{} placed in this leg by the hops {} ran to a changed file", unwhole(held), one(held, "it", "they")));
        }
        if let Some(to) = leg.to {
            let next = again(Leg { from: to + 1, to: None, ..leg });
            if further > 0 {
                notes.push(format!("{} {} left for a later leg: {next} runs {}", many(further, "selected test file"), one(further, "is", "are"), one(further, "it", "them")));
            }
            if !unseen.is_empty() {
                notes.push(format!("{} left for the open leg: {next} runs {}", unwhole(unseen.len()), one(unseen.len(), "it", "them")));
            }
        }
        if let Some(near) = nearer_than.filter(|_| nearer > 0) {
            notes.push(format!(
                "{} {} left for an earlier leg, nearer than {}: {} runs {}",
                many(nearer, "selected test file"),
                one(nearer, "is", "are"),
                many(leg.from, "hop"),
                again(near),
                one(nearer, "it", "them")
            ));
        }
        if overdue > 0 {
            notes.push(format!(
                "{} of an earlier leg {} in this leg: {} last ran before HEAD, and the run that landed at HEAD did not run {}",
                many(overdue, "selected test file"),
                one(overdue, "runs", "run"),
                one(overdue, "it", "they"),
                one(overdue, "it", "them")
            ));
        }
        cut.extend(unseen);
        cut.sort_unstable_by(|a, b| code_unit(a, b));
        (cut, notes)
    }

    /// Why the tests outside the leg are skipped, over `skipped` in all.
    pub(super) fn because(self, on: &Counts, left: usize, skipped: usize) -> String {
        let to_mainline = if on.to_mainline == 0 { String::new() } else { format!("{} left to the mainline, ", on.to_mainline) };
        format!(
            "skipping {}: {} of {} recorded whole covered no changed line, {to_mainline}and {left} {} outside {}; every other test file runs",
            many(skipped - on.added, "test file"),
            on.skipped - on.to_mainline - on.added,
            on.whole,
            if left == 1 { "is" } else { "are" },
            self.spelled()
        )
    }
}

/// Whether a changed file read so can have changed what a test that ran it does.
fn reaches(read: &Read) -> bool {
    match read {
        Read::Unread { unread } => !matches!(unread, Unread::Nothing | Unread::Stale | Unread::Declined | Unread::Ignored | Unread::Answered),
        Read::RanOver(_) => true,
        Read::Compared { verdict, .. } => verdict != "none",
    }
}

/// How many tests the change entered at each distance, and how many of them at none.
fn by_distance(tests: &[(&str, Place)]) -> Option<(String, usize)> {
    let reading: Vec<_> = tests.iter().filter_map(|&(_, place)| if let Place::Entered(hops) = place { Some(hops) } else { None }).collect();
    if reading.is_empty() {
        return None;
    }
    let mut at: BTreeMap<usize, usize> = BTreeMap::new();
    for hops in reading.iter().copied().flatten() {
        *at.entry(hops).or_default() += 1;
    }
    let unplaced = reading.iter().filter(|hops| hops.is_none()).count();
    let mut parts: Vec<_> = at.into_iter().map(|(hops, count)| format!("{count} at {}", many(hops, "hop"))).collect();
    if unplaced > 0 {
        parts.push(format!("{unplaced} at no measured distance"));
    }
    let last = parts.pop()?;
    let said = if parts.is_empty() { last } else { format!("{}, and {last}", parts.join(", ")) };
    Some((format!("the change entered {}: {said}", many(reading.len(), "test file")), unplaced))
}
