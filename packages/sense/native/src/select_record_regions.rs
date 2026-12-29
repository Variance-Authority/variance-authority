//! Charge the coverage's crossings for the regions a change reaches.

use super::local::discharges;
use std::collections::{BTreeSet, HashMap, HashSet};

use serde::Serialize;

use crate::crossing_sets::{decode_set, set_slice};
use crate::governed_tests::{self, Declared};
use crate::journey_read::{laid, pairs, Region};
use crate::line_runs::LineRuns;
use crate::record_coverage::{Coverage, Text};
use crate::record_layout::LAYOUT;
use crate::source_query::RuntimeTree;

use super::erased;
use super::super::{patch, Read};

#[derive(Clone, Eq, Hash, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub(super) enum Reason<'a> {
    #[serde(rename_all = "camelCase")]
    Region {
        file: &'a str,
        name: &'a str,
        path: &'a str,
        start_line: u32,
        end_line: u32,
    },
    Precondition {
        name: &'a str,
    },
    /// The imports reach the test from a changed file no row holds.
    Importer {
        trail: Vec<String>,
    },
    /// A value the change moved is read there.
    Reader {
        name: String,
        file: String,
        reader: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        region: Option<Box<Reason<'a>>>,
    },
}

/// The reasons a pass over uncommitted edits compares: the regions, what is loaded before them, the
/// install and what an import resolves to. A reason added later is not one, so its tests run.
const COMPARED: [&str; 4] = ["region", "precondition", "reader", "importer"];

impl Reason<'_> {
    fn kind(&self) -> &'static str {
        match self {
            Self::Region { .. } => "region",
            Self::Precondition { .. } => "precondition",
            Self::Importer { .. } => "importer",
            Self::Reader { .. } => "reader",
        }
    }
}

pub(super) fn pass_answers_kinds<'k>(mut kinds: impl Iterator<Item = &'k str>) -> bool {
    let compared = |kind| COMPARED.contains(&kind);
    kinds.next().is_some_and(compared) && kinds.all(compared)
}

pub(super) struct Selection<'a, 'record> {
    coverage: &'record Coverage,
    text: &'a Text<'record>,
    selected: HashMap<u32, Vec<Reason<'record>>>,
    sets: HashMap<u32, Vec<u32>>,
    shadows: HashMap<u32, HashSet<String>>,
    /// At function use, the blocks each charged declaration has already charged.
    widened: Option<HashSet<usize>>,
}

impl<'a, 'record> Selection<'a, 'record> {
    pub(super) fn new(coverage: &'record Coverage, text: &'a Text<'record>, function_use: bool) -> Self {
        let widened = function_use.then(HashSet::new);
        Self { coverage, text, selected: HashMap::new(), sets: HashMap::new(), shadows: HashMap::new(), widened }
    }

    pub(super) fn charge(
        &mut self,
        tree: &RuntimeTree,
        file: &patch::File<'_>,
        rows: &[usize],
        read: &Read,
    ) -> Option<()> {
        let compared = match read {
            Read::Compared { verdict, .. } => verdict.as_str(),
            _ => "",
        };
        if compared == "none" {
            return Some(());
        }
        let body = compared == "bodies";
        let ranges: Vec<_> = if body {
            pairs(&file.change.ranges)
        } else {
            // A gap that only binds names runs nothing by its lines.
            let runs = |range: &patch::Range| range.text.as_deref().is_none_or(|text| !erased::binds_only(text));
            file.ranges().iter().filter(|range| runs(range)).map(|range| (range.start, range.end)).collect()
        };
        let coverage = self.coverage;
        let layout = &LAYOUT.coverage;
        for &row in rows {
            let regions = self.regions_of(row);
            let kind = |region: &Region| layout.block_kinds[region.kind as usize].as_str();
            let kinds: Vec<_> = regions.iter().map(kind).collect();
            let by_line = laid(&regions, &kinds);
            let spans: Vec<_> = regions.iter().filter(|region| region.start != layout.no_line).map(|region| (region.start, region.end)).collect();
            let lines = LineRuns::of(&spans);
            let mut gathered = Vec::new();
            let mut seen = HashSet::new();
            for range @ (start, end) in ranges.iter().copied() {
                if body && file.insertion(range) && end == start + 1 && !by_line.inside(start, end) {
                    continue;
                }
                if body && !lines.meet(start, end) {
                    continue;
                }
                let charged = by_line.charge_range(start, end);
                gathered.extend(charged.rows.into_iter().filter(|row| seen.insert(*row)));
                if !charged.held {
                    // Every region with a line is in, so no range after this one adds any.
                    let placed = (0..regions.len()).filter(|row| regions[*row].start != layout.no_line);
                    gathered.extend(placed.filter(|row| seen.insert(*row)));
                    break;
                }
            }
            let name = self.text.at(coverage.module_path[row]);
            for region in gathered.into_iter().map(|row| regions[row]).filter(|region| !body || kind(region) != "module") {
                self.charge_block(tree, name, region.at)?;
            }
        }
        Some(())
    }

    pub(super) fn charge_whole(&mut self, tree: &RuntimeTree, file: &str, rows: &[usize]) -> Option<()> {
        for &row in rows {
            let name = self.text.at(self.coverage.module_path[row]);
            if name != file {
                return None;
            }
            for block in self.coverage.blocks(row) {
                self.charge_block(tree, name, block)?;
            }
        }
        Some(())
    }

    fn regions_of(&self, row: usize) -> Vec<Region> {
        let coverage = self.coverage;
        coverage
            .blocks(row)
            .map(|at| Region {
                at,
                kind: coverage.block_kind[at].into(),
                name: coverage.block_name[at],
                path: coverage.block_path[at],
                start: coverage.block_start[at],
                end: coverage.block_end[at],
                source: coverage.block_source[at] == 1,
                loaded: false,
                called: coverage.block_set[at],
                overwritten: None,
                owner: None,
            })
            .collect()
    }

    fn region(&self, file: &'record str, block: usize) -> Reason<'record> {
        let coverage = self.coverage;
        Reason::Region {
            file,
            name: self.text.at(coverage.block_name[block]),
            path: self.text.at(coverage.block_path[block]),
            start_line: coverage.block_start[block],
            end_line: coverage.block_end[block],
        }
    }

    fn charge_block(&mut self, tree: &RuntimeTree, file: &'record str, block: usize) -> Option<()> {
        let reason = self.region(file, block);
        self.charge_as(tree, file, block, &reason)
    }

    /// Charges a region, or at function use the declaration it stands in.
    fn charge_as(&mut self, tree: &RuntimeTree, file: &'record str, block: usize, reason: &Reason<'record>) -> Option<()> {
        if self.widened.is_none() {
            return self.charge_one(tree, file, block, reason);
        }
        for one in self.declaration_of(block) {
            if self.widened.as_mut().is_some_and(|widened| widened.insert(one)) {
                let own = matches!(reason, Reason::Region { .. }).then(|| self.region(file, one));
                self.charge_one(tree, file, one, own.as_ref().unwrap_or(reason))?;
            }
        }
        Some(())
    }

    fn charge_one(&mut self, tree: &RuntimeTree, file: &str, block: usize, reason: &Reason<'record>) -> Option<()> {
        for test in self.entering(tree, file, block)? {
            self.pick(test, reason.clone());
        }
        Some(())
    }

    /// Every block whose nearest declaration, a function or the module's top level, is `block`'s.
    fn declaration_of(&self, block: usize) -> Vec<usize> {
        let coverage = self.coverage;
        let row = coverage.module_blocks.partition_point(|&first| first as usize <= block) - 1;
        let at: HashMap<u32, usize> = coverage.blocks(row).map(|one| (coverage.block_ordinal[one], one)).collect();
        let nearest = |from: usize| {
            let (mut one, mut seen) = (from, HashSet::new());
            while seen.insert(one) {
                if matches!(LAYOUT.coverage.block_kinds[coverage.block_kind[one] as usize].as_str(), "module" | "function") {
                    return Some(one);
                }
                one = *at.get(coverage.block_owner.get(one)?)?;
            }
            None
        };
        let declaration = nearest(block);
        coverage.blocks(row).filter(|&one| nearest(one) == declaration).collect()
    }

    /// The tests that entered one region, without those whose stand-in loaded the file.
    fn entering(&mut self, tree: &RuntimeTree, file: &str, block: usize) -> Option<Vec<u32>> {
        let coverage = self.coverage;
        let (set, loading) = (coverage.block_set[block], coverage.block_loaded_set[block]);
        for id in [set, loading] {
            if let std::collections::hash_map::Entry::Vacant(entry) = self.sets.entry(id) {
                let bytes = set_slice(&coverage.set_bytes, &coverage.set_offsets, id).ok()?;
                entry.insert(decode_set(bytes, coverage.tests()).ok()?);
            }
        }
        let loaded = &self.sets[&loading];
        let members: Vec<_> = self.sets[&set].iter().map(|&test| (test, loaded.binary_search(&test).is_ok())).collect();
        Some(members.into_iter().filter(|&(test, loaded)| !(loaded && self.shadowed(tree, test, file))).map(|(test, _)| test).collect())
    }

    /// Select `test` for a doubt that names no cause.
    pub(super) fn run(&mut self, test: u32) {
        self.selected.entry(test).or_default();
    }

    pub(super) fn pick(&mut self, test: u32, reason: Reason<'record>) {
        self.selected.entry(test).or_default().push(reason);
    }

    /// Drop what was picked for each of `tests`, which another part of the change answers for.
    pub(super) fn without(&mut self, tests: &HashSet<u32>) {
        self.selected.retain(|test, _| !tests.contains(test));
    }

    /// Take over what `other` picked for `tests`, whose last run it was read from.
    pub(super) fn take_from(&mut self, mut other: Self, tests: &HashSet<u32>) {
        for test in tests {
            if let Some(via) = other.selected.remove(test) {
                self.selected.insert(*test, via);
            }
        }
    }

    pub(super) fn shadowed(&mut self, tree: &RuntimeTree, test: u32, file: &str) -> bool {
        let (coverage, text) = (self.coverage, self.text);
        self.shadows
            .entry(test)
            .or_insert_with(|| tree.shadowed_by(text.at(coverage.test_path[test as usize])).into_iter().map(str::to_owned).collect())
            .contains(file)
    }

    /// The tests that entered these rows, a stand-in's too, or those that ran only the module's own regions of them.
    pub(super) fn ran(&self, rows: &[usize], module: bool) -> Option<HashSet<u32>> {
        let coverage = self.coverage;
        let (mut sets, mut tests) = (HashSet::new(), HashSet::new());
        for block in rows.iter().flat_map(|&row| coverage.blocks(row)) {
            let own = LAYOUT.coverage.block_kinds[coverage.block_kind[block] as usize] == "module";
            if (own || !module) && sets.insert(coverage.block_set[block]) {
                let bytes = set_slice(&coverage.set_bytes, &coverage.set_offsets, coverage.block_set[block]).ok()?;
                tests.extend(decode_set(bytes, coverage.tests()).ok()?);
            }
        }
        Some(tests)
    }

    /// Every test that entered these rows, first seen first.
    pub(super) fn entered(&mut self, tree: &RuntimeTree, file: &str, rows: &[usize]) -> Option<Vec<u32>> {
        let (mut sets, mut seen, mut tests) = (HashSet::new(), HashSet::new(), Vec::new());
        let coverage = self.coverage;
        for block in rows.iter().flat_map(|&row| coverage.blocks(row)) {
            if sets.insert((coverage.block_set[block], coverage.block_loaded_set[block])) {
                tests.extend(self.entering(tree, file, block)?.into_iter().filter(|&test| seen.insert(test)));
            }
        }
        Some(tests)
    }

    /// Charge what ran as the file loaded.
    pub(super) fn charge_module(
        &mut self,
        tree: &RuntimeTree,
        rows: &[usize],
        reason: &dyn Fn(Box<Reason<'record>>) -> Reason<'record>,
    ) -> Option<()> {
        for &row in rows {
            let file = self.text.at(self.coverage.module_path[row]);
            for block in self.coverage.blocks(row) {
                if LAYOUT.coverage.block_kinds[self.coverage.block_kind[block] as usize] == "module" {
                    let why = reason(Box::new(self.region(file, block)));
                    self.charge_as(tree, file, block, &why)?;
                }
            }
        }
        Some(())
    }

    /// Charge the functions that hold these reads, each a line and the name read there.
    pub(super) fn charge_reads(
        &mut self,
        tree: &RuntimeTree,
        row: usize,
        reads: &[(u32, String)],
        reason: &dyn Fn(&str, Box<Reason<'record>>) -> Reason<'record>,
    ) -> Option<()> {
        let regions = self.regions_of(row);
        let kinds: Vec<_> = regions.iter().map(|region| LAYOUT.coverage.block_kinds[region.kind as usize].as_str()).collect();
        let by_line = laid(&regions, &kinds);
        let file = self.text.at(self.coverage.module_path[row]);
        for (line, name) in reads {
            for at in by_line.charge_range(*line, *line).rows.into_iter().filter(|&at| kinds[at] != "module") {
                let why = reason(name, Box::new(self.region(file, regions[at].at)));
                self.charge_as(tree, file, regions[at].at, &why)?;
            }
        }
        Some(())
    }

    /// The tests whose preconditions name one of `paths`. A test that ran over the text `arrived`
    /// answers for a file is not governed by it: what the change brings is what the test already saw.
    pub(super) fn governed(&self, paths: &HashSet<&str>, arrived: &dyn Fn(&str) -> Option<String>) -> Governed<'record> {
        let coverage = self.coverage;
        let text = self.text;
        let wanted: HashSet<_> = (0..text.len() as u32).filter(|&id| paths.contains(text.at(id))).collect();
        if wanted.is_empty() {
            return Governed::default();
        }
        let declared = Declared {
            paths: &coverage.test_path,
            complete: &coverage.test_complete,
            offsets: &coverage.test_preconditions,
            names: &coverage.precondition_name,
            digests: &coverage.precondition_digest,
        };
        let mut now = HashMap::<u32, Option<String>>::new();
        let found = governed_tests::governed(&declared, |name| wanted.contains(&name), |name, digest| {
            now.entry(name).or_insert_with(|| arrived(text.at(name))).as_deref() == Some(text.at(digest))
        });
        let named = |ids: BTreeSet<u32>| ids.into_iter().map(|id| text.at(id)).collect();
        let mut by = Vec::<(u32, Vec<_>)>::new();
        for (test, name) in found.by {
            match by.last_mut() {
                Some((last, names)) if *last == test => names.push(text.at(name)),
                _ => by.push((test, vec![text.at(name)])),
            }
        }
        Governed { by, matched: named(found.matched), over: named(found.over) }
    }

    /// The tests charged so far.
    pub(super) fn tests(&self) -> impl Iterator<Item = &'record str> + '_ {
        self.selected.keys().map(|&test| self.text.at(self.coverage.test_path[test as usize]))
    }

    /// Leave out each of `held`, tests that passed since over all they rest on, where
    /// `discharges` lets a pass answer for it.
    pub(super) fn answered(&mut self, held: &HashSet<&str>) {
        let (coverage, text) = (self.coverage, self.text);
        self.selected.retain(|&test, via| {
            let row = test as usize;
            let discharged = discharges(coverage.test_complete[row] != 1, false, via.iter().map(Reason::kind));
            !(discharged && held.contains(text.at(coverage.test_path[row])))
        });
    }

    pub(super) fn finish(self) -> (Vec<&'record str>, Vec<&'record str>, Vec<Selected<'record>>) {
        let sort = |tests: &mut Vec<&str>| tests.sort_unstable_by(|left, right| crate::order::code_unit(left, right));
        let mut whole = Vec::new();
        let mut incomplete = Vec::new();
        for (test, &id) in self.coverage.test_path.iter().enumerate() {
            let name = self.text.at(id);
            if self.coverage.test_complete[test] == 1 {
                whole.push(name)
            } else {
                incomplete.push(name)
            }
        }
        sort(&mut whole);
        sort(&mut incomplete);
        let mut entered: Vec<_> = self
            .selected
            .into_iter()
            .map(|(test, via)| Selected { test: self.text.at(self.coverage.test_path[test as usize]), via })
            .collect();
        entered.sort_by(|left, right| crate::order::code_unit(left.test, right.test));
        (whole, incomplete, entered)
    }
}

#[derive(Default)]
pub(super) struct Governed<'a> {
    /// The files that govern each test.
    pub(super) by: Vec<(u32, Vec<&'a str>)>,
    /// The files any test names.
    pub(super) matched: HashSet<&'a str>,
    /// Those every test that names them ran over as they are now.
    pub(super) over: HashSet<&'a str>,
}

pub(super) struct Selected<'a> {
    pub(super) test: &'a str,
    pub(super) via: Vec<Reason<'a>>,
}
