//! The part of a selection that stands at the hops `--at-distance` asked for.

// compass: variance-authority.reach

use std::collections::{BTreeMap, HashSet};

use napi_derive::napi;
use serde::{Serialize, Serializer};

use super::super::{Read, Reading, Unread};
use super::distance::{self, Distance, Ran};
use super::regions::Selected;
use crate::import_choice::many;
use crate::order::code_unit;
use crate::record_coverage::{Coverage, Text};
use crate::source_query::RuntimeTree;

/// The sentinel the public range uses for an open upper bound.
const OPEN: f64 = 9_007_199_254_740_991.0;

/// The hops asked for, both ends in; an open leg has no far end.
#[derive(Clone, Copy, Serialize)]
pub(crate) struct Leg {
    #[serde(flatten)]
    range: DistanceRange,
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
        Self::of(DistanceRange::parse(raw)?)
    }

    pub(crate) fn of(range: DistanceRange) -> Option<Self> {
        Some(Self { range: range.checked()?, environment: false, partition: false })
    }

    /// Whether an earlier leg runs what no hop places.
    pub(super) fn later(self) -> bool {
        self.partition && self.range.from > 0.0
    }

    fn spelled(self) -> String {
        let name = if self.environment { "VARIANCE_AUTHORITY_AT_DISTANCE=" } else { "--at-distance " };
        format!("`{name}{}`", self.range.spelled())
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
}

/// Hop counts as the public range represents them. An open range ends at `OPEN`.
#[napi(object)]
#[derive(Clone, Copy, Serialize)]
pub struct DistanceRange {
    #[serde(serialize_with = "serialize_hops")]
    pub from: f64,
    #[serde(skip_serializing_if = "open_end", serialize_with = "serialize_hops")]
    pub to: f64,
}

impl DistanceRange {
    fn parse(raw: &str) -> Option<Self> {
        let count = |text: &str| -> Option<f64> {
            text.bytes().all(|byte| byte.is_ascii_digit()).then(|| text.parse().ok()).flatten()
        };
        let raw = raw.trim_matches(crate::text_cut::blank);
        let (from, to) = match raw.split_once('-') {
            Some((from, "")) => (count(from)?, OPEN),
            Some((from, to)) => (count(from)?, count(to)?),
            None => {
                let at = count(raw)?;
                (at, at)
            }
        };
        Some(Self { from, to })
    }

    fn checked(self) -> Option<Self> {
        let count = |hops: f64| hops.is_infinite() || hops.fract() == 0.0;
        (self.from >= 0.0 && self.from <= self.to && count(self.from) && count(self.to)).then_some(self)
    }

    fn holds(self, hops: f64) -> bool {
        self.from <= hops && hops <= self.to
    }

    fn spelled(self) -> String {
        let from = hop_text(self.from);
        if open_end(&self.to) { return format!("{from}-") }
        if self.from == self.to { return from }
        format!("{from}-{}", hop_text(self.to))
    }
}

fn open_end(to: &f64) -> bool {
    *to == OPEN
}

fn serialize_hops<S: Serializer>(hops: &f64, serializer: S) -> Result<S::Ok, S::Error> {
    if *hops <= OPEN {
        return serializer.serialize_u64(*hops as u64);
    }
    if let Ok(integer) = hop_text(*hops).parse::<u64>() {
        return serializer.serialize_u64(integer);
    }
    serializer.serialize_f64(*hops)
}

fn hop_text(hops: f64) -> String {
    if hops.is_infinite() { return "Infinity".to_owned() }
    if hops >= 1e21 { return format!("{hops:e}").replace('e', "e+") }
    hops.to_string()
}

/// Read a distance flag or environment value in the same grammar as standalone selection.
#[napi]
pub fn parse_distance_range(raw: String) -> Option<DistanceRange> {
    DistanceRange::parse(&raw)?.checked()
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
pub(super) struct Counts<'t> {
    pub(super) skipped: usize,
    pub(super) whole: usize,
    pub(super) to_mainline: usize,
    /// Who those are left to.
    pub(super) to: &'t str,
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
fn within<'a>(measured: impl Iterator<Item = (&'a str, Option<f64>)> + Clone, range: DistanceRange) -> HashSet<&'a str> {
    let furthest = measured.clone().filter_map(|(_, hops)| hops).filter(|&hops| hops > -1.0).reduce(f64::max).unwrap_or(OPEN);
    measured.filter(|&(_, hops)| range.holds(hops.unwrap_or(furthest))).map(|(test, _)| test).collect()
}

/// A report's already measured test. A missing hop count is distinct from zero.
#[napi(object, object_to_js = false)]
pub struct MeasuredTest {
    pub test: String,
    pub hops: Option<f64>,
}

/// Cut an already measured set by the same placement rule as a recorded suite.
/// bound: the supplied test distances
#[napi]
pub fn cut_measured_distance(distances: Vec<MeasuredTest>, from: f64, to: f64, outside: bool) -> Vec<String> {
    let measured = distances.iter().map(|one| (one.test.as_str(), one.hops));
    let runs = within(measured.clone(), DistanceRange { from, to });
    let mut names: Vec<_> = measured.map(|(name, _)| name).filter(|name| runs.contains(name) != outside).collect();
    names.sort_unstable_by(|a, b| code_unit(a, b));
    names.dedup();
    names.into_iter().map(str::to_owned).collect()
}

fn nearer_range(from: f64) -> Option<DistanceRange> {
    (from > 0.0).then_some(DistanceRange { from: 0.0, to: from - 1.0 })
}

fn is_overdue(test: &str, before: &HashSet<&str>, unrun: &HashSet<&str>, partition: bool) -> bool {
    !partition && before.contains(test) && unrun.contains(test)
}

/// The nearer tests an unpartitioned leg also runs because HEAD left them unrun.
/// bound: at most one name per supplied unrun test
#[napi]
pub fn overdue_measured_tests(distances: Vec<MeasuredTest>, from: f64, unrun: Vec<String>) -> Vec<String> {
    let Some(near) = nearer_range(from) else { return Vec::new() };
    let before = within(distances.iter().map(|one| (one.test.as_str(), one.hops)), near);
    let unrun: HashSet<_> = unrun.iter().map(String::as_str).collect();
    let mut overdue: Vec<_> = unrun.iter().copied().filter(|test| is_overdue(test, &before, &unrun, false)).collect();
    overdue.sort_unstable_by(|a, b| code_unit(a, b));
    overdue.into_iter().map(str::to_owned).collect()
}

impl Leg {
    /// The tests outside this leg, and what is said of them.
    pub(super) fn cut<'a>(self, tests: &[(&'a str, Place)], unrun: &HashSet<&str>) -> (Vec<&'a str>, Vec<String>) {
        let leg = self;
        let measured = tests.iter().filter_map(|&(test, place)| Some((test, place.measured()?.map(|hops| hops as f64))));
        let here = within(measured.clone(), leg.range);
        let nearer_than = nearer_range(leg.range.from).map(|range| Leg { range, ..leg });
        let before = nearer_than.map_or_else(HashSet::new, |near| within(measured, near.range));
        let (mut cut, mut nearer, mut overdue, mut held) = (Vec::new(), 0, 0, 0);
        for &(test, place) in tests {
            let due = is_overdue(test, &before, unrun, leg.partition);
            let elsewhere = place.measured().is_some() && !here.contains(test);
            if elsewhere && !due {
                cut.push(test);
                nearer += usize::from(before.contains(test));
                continue;
            }
            overdue += usize::from(elsewhere);
            held += usize::from(matches!(place, Place::Hopped(_)));
        }
        let unseen: Vec<_> = tests.iter().filter(|(_, place)| !open_end(&leg.range.to) && matches!(place, Place::Unseen)).map(|&(test, _)| test).collect();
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
        if leg.range.to < OPEN {
            let next = again(Leg { range: DistanceRange { from: leg.range.to + 1.0, to: OPEN }, ..leg });
            if further > 0 {
                notes.push(format!("{} {} left for a later leg: {next} runs {}", many(further, "selected test file"), one(further, "is", "are"), one(further, "it", "them")));
            }
            if !unseen.is_empty() {
                notes.push(format!("{} left for the open leg: {next} runs {}", unwhole(unseen.len()), one(unseen.len(), "it", "them")));
            }
        }
        if let Some(near) = nearer_than.filter(|_| nearer > 0) {
            let from = hop_text(leg.range.from);
            let hops = if leg.range.from == 1.0 { "hop" } else { "hops" };
            notes.push(format!(
                "{} {} left for an earlier leg, nearer than {from} {hops}: {} runs {}",
                many(nearer, "selected test file"),
                one(nearer, "is", "are"),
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
    pub(super) fn because(self, on: &Counts<'_>, left: usize, skipped: usize) -> String {
        let to_mainline = if on.to_mainline == 0 { String::new() } else { format!("{} left to {}, ", on.to_mainline, on.to) };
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
