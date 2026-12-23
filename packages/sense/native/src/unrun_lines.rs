//! Whether a recorded case ran a line, for many lines of many files at once:
//! the reading `covering --line` gives one line, over every declared suite.

// compass: variance-authority.reach

use std::cell::OnceCell;
use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};

use crate::covering_answer::stopped_reach;
use crate::journey_journal::{FINISHED, STOPPED};
use crate::journey_read::{charge_line, Journey, Region};
use crate::journeys_read::{line_then, texts_since};
use crate::source_query::RuntimeTree;

/// What the recordings hold of one line, weakest claim first: a later one wins across suites.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) enum Held {
    /// No recording holds the line: its file was not recorded, or the line was written since.
    Unrecorded,
    /// The file was recorded, and no region the recorder counts is on the line.
    Uncounted,
    /// No case ran the line.
    Unrun,
    /// No case ran the line, and one that could have reached it stopped first.
    Hole,
    /// A case ran the line, a load did, or which case did was not kept.
    Ran,
}

/// Every declared suite's recording that reads, and why each other one does not.
pub(crate) struct Recordings {
    root: PathBuf,
    suites: Vec<Suite>,
    pub unread: Vec<String>,
    tree: OnceCell<Option<RuntimeTree>>,
}

struct Suite {
    journey: Journey,
    commit: String,
    /// Whether each case stopped, `None` where its end was not recorded.
    stopped: OnceCell<Vec<Option<bool>>>,
}

impl Recordings {
    pub(crate) fn open(root: &str) -> Result<Self, String> {
        let mut suites = Vec::new();
        let mut unread = Vec::new();
        for recorded in crate::recordings::recorded(Path::new(root))? {
            match (recorded.unread, recorded.commit) {
                (None, Some(commit)) => match Journey::open(&recorded.recording) {
                    Ok(journey) => suites.push(Suite { journey, commit, stopped: OnceCell::new() }),
                    Err(why) => unread.push(why),
                },
                (why, _) => unread.extend(why),
            }
        }
        Ok(Self { root: root.into(), suites, unread, tree: OnceCell::new() })
    }

    /// Whether no recording reads.
    pub(crate) fn is_empty(&self) -> bool { self.suites.is_empty() }

    /// What the recordings hold of each line of `lines`, keyed as it is.
    pub(crate) fn held<'l>(&self, lines: &BTreeMap<&'l str, Vec<u32>>) -> Result<HashMap<(&'l str, u32), Held>, String> {
        let mut held: HashMap<_, _> = lines.iter().flat_map(|(&file, lines)| lines.iter().map(move |&line| ((file, line), Held::Unrecorded))).collect();
        let mut since: HashMap<&str, HashMap<String, String>> = HashMap::new();
        for suite in &self.suites {
            let recorded = suite.modules(lines)?;
            if recorded.is_empty() { continue }
            // One diff for every suite recorded at the commit. A commit this checkout does not hold places no line.
            let since = since.entry(&suite.commit).or_insert_with(|| {
                let files: Vec<_> = lines.keys().copied().collect();
                texts_since(&self.root.to_string_lossy(), &suite.commit, &files).unwrap_or_default()
            });
            for (&file, regions) in &recorded {
                let Some(diff) = since.get(file) else { continue };
                let kinds = regions.iter().map(|region| suite.journey.text(region.kind)).collect::<Result<Vec<_>, _>>()?;
                let mut reached = None;
                for &line in &lines[file] {
                    let Some(then) = line_then(diff, line) else { continue };
                    let mut charged = Vec::new();
                    charge_line(regions, &kinds, then, &mut charged);
                    let mut found = suite.ran(&charged)?;
                    if found == Held::Unrun {
                        if reached.is_none() { reached = Some(self.stopped_before(suite, file, regions)?); }
                        if reached == Some(true) { found = Held::Hole; }
                    }
                    if let Some(known) = held.get_mut(&(file, line)) { *known = found.max(*known); }
                }
            }
        }
        Ok(held)
    }

    /// Whether a case that could have reached `file` is known to have stopped first.
    fn stopped_before(&self, suite: &Suite, file: &str, regions: &[Region]) -> Result<bool, String> {
        let stopped = suite.stopped()?;
        if !stopped.contains(&Some(true)) { return Ok(false) }
        let Some(tree) = self.tree.get_or_init(|| crate::cli::runtime_tree(&self.root)) else { return Ok(false) };
        let Some(walk) = tree.importers(file) else { return Ok(false) };
        let mut by_file = HashMap::new();
        let mut importing = Vec::new();
        for row in 0..suite.journey.tests() {
            let test = suite.journey.test_file(row)?;
            if *by_file.entry(test).or_insert_with(|| walk.includes(test)) { importing.push(row as u32); }
        }
        Ok(stopped_reach(&suite.journey, regions, &importing, |row| stopped.get(row as usize).copied().flatten())?.is_some_and(|rows| !rows.is_empty()))
    }
}

impl Suite {
    /// The regions of each file of `lines` this recording holds.
    fn modules<'l>(&self, lines: &BTreeMap<&'l str, Vec<u32>>) -> Result<BTreeMap<&'l str, Vec<Region>>, String> {
        let mut modules = BTreeMap::new();
        for &file in lines.keys() {
            if let Some(module) = self.journey.module_of(file)? { modules.insert(file, self.journey.regions(module)?); }
        }
        Ok(modules)
    }

    fn ran(&self, charged: &[Region]) -> Result<Held, String> {
        if charged.is_empty() { return Ok(Held::Uncounted) }
        for region in charged {
            if region.loaded || !self.journey.members(region.called)?.is_empty() || !self.journey.overwritten(region)?.is_empty() { return Ok(Held::Ran) }
        }
        Ok(Held::Unrun)
    }

    fn stopped(&self) -> Result<&[Option<bool>], String> {
        if self.stopped.get().is_none() {
            let settled = (0..self.journey.tests()).map(|row| Ok(match self.journey.test_settled(row)? { Some(STOPPED) => Some(true), Some(FINISHED) => Some(false), _ => None }));
            let _ = self.stopped.set(settled.collect::<Result<_, String>>()?);
        }
        Ok(self.stopped.get().map_or(&[], Vec::as_slice))
    }
}
