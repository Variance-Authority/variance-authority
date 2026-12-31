//! How far each selected test stands from the change.

// compass: variance-authority.reach

use std::collections::{HashMap, HashSet};

use serde::Serialize;

use super::regions::{Reason, Selected};
use crate::crossing_sets::{decode_set, set_slice};
use crate::order::code_unit;
use crate::record_coverage::{Coverage, Text};
use crate::source_query::{RuntimeTree, WalkedBack as Walked};

#[derive(Default, Serialize)]
pub(super) struct Distance {
    pub(super) test: String,
    pub(super) bearing: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) hops: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    from: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    trail: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    enters: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    because: Option<String>,
}

impl Distance {
    fn along(test: &str, trail: Vec<String>, enters: Vec<String>) -> Self {
        let hops = trail.len() - 1;
        Self {
            test: test.to_owned(),
            bearing: if hops <= 1 { "direct" } else { "transitive" },
            hops: Some(hops),
            from: trail.first().cloned(),
            trail: Some(trail),
            enters: (!enters.is_empty()).then_some(enters),
            because: None,
        }
    }

    fn precondition(test: &str, name: &str) -> Self {
        Self { bearing: "precondition", ..Self::along(test, vec![name.to_owned()], Vec::new()) }
    }

    /// A test the imports alone reach, by the trail that reached it.
    pub(super) fn imported(one: &Selected<'_>) -> Self {
        match one.via.first() {
            Some(Reason::Importer { trail }) => Self::along(one.test, trail.clone(), Vec::new()),
            _ => Self::precondition(one.test, one.test),
        }
    }
}

/// The files each test ran, of the tests asked about.
pub(super) struct Ran<'a>(HashMap<&'a str, HashSet<&'a str>>);

impl<'a> Ran<'a> {
    pub(super) fn read(coverage: &'a Coverage, text: &Text<'a>, asked: &HashSet<&str>) -> Option<Self> {
        let names: Vec<_> = coverage.test_path.iter().map(|&id| text.at(id)).collect();
        let mut files: HashMap<&str, HashSet<&str>> = HashMap::new();
        let mut sets: HashMap<u32, Vec<u32>> = HashMap::new();
        for row in 0..coverage.module_path.len() {
            let file = text.at(coverage.module_path[row]);
            let mut seen = HashSet::new();
            for block in coverage.blocks(row) {
                for id in [coverage.block_set[block], coverage.block_loaded_set[block]] {
                    if !seen.insert(id) {
                        continue;
                    }
                    if let std::collections::hash_map::Entry::Vacant(entry) = sets.entry(id) {
                        let bytes = set_slice(&coverage.set_bytes, &coverage.set_offsets, id).ok()?;
                        let mut tests = decode_set(bytes, coverage.tests()).ok()?;
                        tests.retain(|&test| asked.contains(names[test as usize]));
                        entry.insert(tests);
                    }
                    for &test in &sets[&id] {
                        files.entry(names[test as usize]).or_default().insert(file);
                    }
                }
            }
        }
        Some(Self(files))
    }

    fn of(&self, test: &str) -> HashSet<&'a str> {
        self.0.get(test).cloned().unwrap_or_default()
    }
}

/// Where a test the record charged stands, by why it was charged.
pub(super) fn charged(tree: &RuntimeTree, ran: &Ran<'_>, one: &Selected<'_>) -> Distance {
    let mut seeds: Vec<&str> = Vec::new();
    let mut changed: HashSet<&str> = HashSet::new();
    let mut chains: HashMap<&str, &[String]> = HashMap::new();
    let mut unrecorded: Vec<&str> = Vec::new();
    for why in &one.via {
        match why {
            Reason::Precondition { name } => return Distance::precondition(one.test, name),
            Reason::Region { file, .. } => {
                seeds.push(file);
                changed.insert(file);
            }
            Reason::Reader { file, .. } => {
                seeds.push(file);
                changed.insert(file);
            }
            Reason::Importer { trail } => {
                let (Some(first), Some(last)) = (trail.first(), trail.last()) else { continue };
                seeds.push(last);
                chains.insert(last, trail);
                if last == one.test {
                    unrecorded.push(first);
                    changed.insert(first);
                }
            }
        }
    }
    match tree.walk(one.test, &seeds, &ran.of(one.test), &unrecorded) {
        Walked::Trail { trail, mut enters } => {
            let mut whole: Vec<String> = chains.get(trail[0].as_str()).map_or_else(Vec::new, |chain| chain[..chain.len() - 1].to_vec());
            whole.extend(trail);
            enters.retain(|file| changed.contains(file.as_str()) || !chains.contains_key(file.as_str()));
            Distance::along(one.test, whole, enters)
        }
        Walked::Lost(Some(because)) => {
            Distance { test: one.test.to_owned(), bearing: "unmeasured", because: Some(because), ..Distance::default() }
        }
        Walked::Lost(None) => Distance { test: one.test.to_owned(), bearing: "unexplained", ..Distance::default() },
    }
}

/// Where a test nobody saw whole stands, from the changed files it ran.
pub(super) fn partly(tree: &RuntimeTree, ran: &Ran<'_>, test: &str, reaching: &[&str]) -> Option<Distance> {
    let ran = ran.of(test);
    let seeds: Vec<&str> = reaching.iter().copied().filter(|file| ran.contains(file)).collect();
    match tree.walk(test, &seeds, &ran, &[]) {
        Walked::Trail { trail, enters } => Some(Distance::along(test, trail, enters)),
        Walked::Lost(_) => None,
    }
}

pub(super) fn sorted(mut distances: Vec<Distance>) -> Vec<Distance> {
    distances.sort_by(|a, b| code_unit(&a.test, &b.test));
    distances
}
