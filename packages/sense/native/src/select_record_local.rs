//! The passes and failures of runs over uncommitted edits, held against the checkout as it is.
//!
//! A pass answers for its test while nothing it ran, rests on or could now
//! resolve differs from what its run held: each region it entered has the digest
//! it had, each file without regions, each precondition and the install are the
//! same, and no file has appeared, or come back, that wins one of its imports. Everything is
//! compared by digest, never by line, and what cannot be compared does not hold.

// compass: variance-authority.reach

use std::collections::{BTreeSet, HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};

use napi_derive::napi;
use rayon::prelude::*;
use serde_json::Value;
use variance_sense_instrument::Mode;

use super::regions::pass_answers_kinds;
use super::source::{self, Worktree};
use crate::checkout_layers::{root_config, tsconfig};
use crate::crossing_sets::{decode_set, set_slice};
use crate::journey_columns::FileFrame;
use crate::last_run::last_finished;
use crate::record_coverage::{self, Coverage, Text};
use crate::source_query::{ChangeReach, RuntimeTree};
use crate::text_digests;

/// A test a change selects, as the selector holds it, before any pass is read.
#[napi(object)]
pub struct Obligation {
    pub test: String,
    /// The kinds of reason it is named for; none where the selector gives it none.
    pub kinds: Vec<String>,
    /// The record holds its last run as unfinished.
    pub incomplete: bool,
    /// The record read from has no row for it.
    pub unheld: bool,
}

/// Whether a pass over uncommitted edits can discharge a selection: the one rule both selectors
/// drop a test by. One the commits' record holds as unfinished runs, whatever passed since, and so
/// does one named for a reason a pass does not compare.
pub(super) fn discharges<'k>(incomplete: bool, unheld: bool, kinds: impl Iterator<Item = &'k str>) -> bool {
    (unheld || !incomplete) && pass_answers_kinds(kinds)
}

/// What the local record says of its tests, each list in code-unit order.
#[napi(object)]
#[derive(Debug, Default, PartialEq, Eq)]
pub struct LocalEntries {
    /// The tests asked about that a pass discharges: their last run passed over everything as it is now.
    pub held: Vec<String>,
    /// Every test whose last run failed or did not finish.
    pub failed: Vec<String>,
}

/// The texts of the checkout's own disk, read where a record names them.
struct Disk<'r> {
    root: &'r Path,
    digests: HashMap<&'r str, Option<String>>,
}

impl<'r> Disk<'r> {
    fn read(root: &'r Path, files: HashSet<&'r str>) -> Option<Self> {
        let digests = files
            .into_par_iter()
            .map(|file| match text_digests::of_file(&root.join(file)) {
                Ok(digest) => Some((file, Some(digest))),
                Err(error) if absent(&error) => Some((file, None)),
                Err(_) => None,
            })
            .collect::<Option<_>>()?;
        Some(Self { root, digests })
    }

    fn holds(&self, file: &str, digest: &str) -> bool {
        self.digests.get(file).is_some_and(|now| now.as_deref() == Some(digest))
    }
}

/// Which of `files` no longer holds the text its digest in `digests` names, or does not read: the
/// rule `select` holds a local pass to, for the readers in TypeScript.
/// bound: the files of one local record
#[napi(catch_unwind)]
#[allow(clippy::needless_pass_by_value)]
pub fn gone_texts(root: String, files: Vec<String>, digests: Vec<String>) -> Vec<bool> {
    let held = Disk::read(Path::new(&root), files.iter().map(String::as_str).collect());
    files.iter().zip(&digests).map(|(file, digest)| !held.as_ref().is_some_and(|disk| disk.holds(file, digest))).collect()
}

fn absent(error: &std::io::Error) -> bool {
    matches!(error.kind(), std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory)
}

/// A record read whole, with its dictionary beside it.
struct Record<'c> {
    coverage: &'c Coverage,
    text: Text<'c>,
}

impl<'c> Record<'c> {
    fn of(coverage: &'c Coverage) -> Option<Self> {
        Some(Self { coverage, text: coverage.text().ok()? })
    }

    fn test(&self, test: u32) -> &'c str {
        self.text.at(self.coverage.test_path[test as usize])
    }

    fn tests(&self, complete: bool) -> impl Iterator<Item = u32> + '_ {
        (0..self.coverage.tests() as u32).filter(move |&test| (self.coverage.test_complete[test as usize] == 1) == complete)
    }

    /// The files every row of which was cut into regions.
    fn cut_files(&self) -> HashSet<&'c str> {
        let named = |instrumented: bool| {
            let rows = (0..self.coverage.modules()).filter(move |&row| (self.coverage.module_instrumented[row] == 1) == instrumented);
            rows.map(|row| self.text.at(self.coverage.module_path[row])).collect::<HashSet<_>>()
        };
        &named(true) - &named(false)
    }

    /// The tests that entered one of `blocks`, a stand-in's load included.
    fn entered(&self, blocks: impl Iterator<Item = usize>) -> Option<HashSet<u32>> {
        let coverage = self.coverage;
        let sets: HashSet<u32> = blocks.flat_map(|block| [coverage.block_set[block], coverage.block_loaded_set[block]]).collect();
        let mut tests = HashSet::new();
        for set in sets {
            let bytes = set_slice(&coverage.set_bytes, &coverage.set_offsets, set).ok()?;
            tests.extend(decode_set(bytes, coverage.tests()).ok()?);
        }
        Some(tests)
    }

    /// The tests that entered a region `disk` no longer holds as it was: moved, gone or of a file that is gone.
    fn moved(&self, disk: &Disk) -> Option<HashSet<u32>> {
        let coverage = self.coverage;
        let entries = self.text.at(coverage.instrumentation) == Mode::Entries.instrumentation();
        let rows: Vec<_> = (0..coverage.modules())
            .filter(|&row| coverage.module_instrumented[row] == 1)
            .filter(|&row| !disk.holds(self.text.at(coverage.module_path[row]), self.text.at(coverage.module_source[row])))
            .collect();
        let moved = rows.par_iter().map(|&row| self.entered(self.moved_regions(disk, row, entries).into_iter()));
        moved.try_reduce(HashSet::new, |mut all, some| {
            all.extend(some);
            Some(all)
        })
    }

    /// The regions of `row` that the file as it is has no equal of at the same address.
    fn moved_regions(&self, disk: &Disk, row: usize, entries: bool) -> Vec<usize> {
        let (coverage, text) = (self.coverage, &self.text);
        let file = text.at(coverage.module_path[row]);
        let source = fs::read(disk.root.join(file)).ok().map(|bytes| String::from_utf8_lossy(&bytes).into_owned());
        let cut = source.as_deref().and_then(|source| Some((source, crate::instrument::cut_of(source, file, entries)?)));
        let Some((source, cut)) = cut else {
            return coverage.blocks(row).collect();
        };
        let digests = crate::line_digests::line_digests(source, &cut);
        let mut seen = HashMap::new();
        let now: HashMap<_, _> = cut
            .blocks
            .iter()
            .zip(&digests)
            .map(|(block, digest)| (nth(&mut seen, &block.name, &block.path), digest.as_str()))
            .collect();
        let mut seen = HashMap::new();
        let at = |block: usize| (text.at(coverage.block_name[block]), text.at(coverage.block_path[block]));
        coverage
            .blocks(row)
            .filter(|&block| now.get(&nth(&mut seen, at(block).0, at(block).1)) != Some(&text.at(coverage.block_digest[block])))
            .collect()
    }

    /// Whether every precondition `test` ran under has the text it had.
    fn stands(&self, disk: &Disk, test: u32) -> bool {
        let coverage = self.coverage;
        let of = coverage.test_preconditions[test as usize] as usize..coverage.test_preconditions[test as usize + 1] as usize;
        of.into_iter().all(|at| disk.holds(self.text.at(coverage.precondition_name[at]), self.text.at(coverage.precondition_digest[at])))
    }
}

/// A region's address: its name, its path, and which of those that share both it is.
fn nth<'a>(seen: &mut HashMap<(&'a str, &'a str), u32>, name: &'a str, path: &'a str) -> (&'a str, &'a str, u32) {
    let count = seen.entry((name, path)).or_insert(0);
    *count += 1;
    (name, path, *count)
}

/// One run of the local record: the commit it ran at and the uncommitted texts it held.
struct Ran<'v> {
    commit: &'v str,
    texts: &'v serde_json::Map<String, Value>,
}

impl Ran<'_> {
    /// The digest the run held of `file`, where it was uncommitted then and the run knows its text.
    fn held(&self, file: &str) -> Option<&str> { self.texts.get(file).and_then(Value::as_str) }

    /// The uncommitted files the run saw no text of.
    fn unseen(&self) -> impl Iterator<Item = &String> {
        self.texts.iter().filter(|(_, held)| held.as_str().is_none()).map(|(file, _)| file)
    }

    /// The files that differ from what this run held, those it did not see among them told apart.
    /// None where git cannot say.
    fn since(&self, now: &Worktree, root: &Path) -> Option<Since> {
        let mut moved: BTreeSet<_> = now.names(self.commit, None, false)?.into_iter().collect();
        moved.extend(self.texts.keys().cloned());
        let same = |file: &str| {
            let Some(held) = self.held(file) else { return false };
            text_digests::of_file(&root.join(file)).is_ok_and(|now| now == held)
        };
        moved.retain(|file| !same(file));
        let mut arrived: HashSet<_> = now.names(self.commit, None, true)?.into_iter().collect();
        arrived.retain(|file| self.held(file).is_none());
        arrived.extend(self.unseen().cloned());
        Some(Since { moved, arrived })
    }
}

struct Since {
    moved: BTreeSet<String>,
    arrived: HashSet<String>,
}

/// The checkout as a pass is held against it, and the commits the asked tests were charged from.
pub(super) struct Checkout<'c> {
    pub(super) root: &'c Path,
    pub(super) now: &'c Worktree,
    pub(super) tree: &'c RuntimeTree,
    pub(super) since: &'c [&'c str],
}

/// The entries of the local record at `file`: which of `asked` hold, and every failure. None
/// where there is no such record or it does not read; no pass holds where git or the source
/// graph cannot say what moved.
pub(super) fn entries(file: &Path, checkout: &Checkout, asked: &HashSet<&str>) -> Option<LocalEntries> {
    let mut frame = FileFrame::open(file).ok()??;
    let coverage = record_coverage::from_file(&mut frame).ok()??;
    let record = Record::of(&coverage)?;
    let held = runs_of(file, &frame).and_then(|runs| passes(&runs, &record, checkout, asked)).and_then(|held| answered(held, checkout));
    Some(LocalEntries { held: sorted(held.unwrap_or_default().into_iter()), failed: failures(&record) })
}

/// The failures of the local record at `file`, which hold over any checkout.
pub(super) fn failed(file: &Path) -> Option<Vec<String>> {
    let coverage = read(file)?;
    Some(failures(&Record::of(&coverage)?))
}

fn failures(record: &Record) -> Vec<String> {
    sorted(record.tests(false).map(|test| record.test(test)))
}

/// `held` without the tests a pass does not answer for: those that reach a declared reader of a
/// changed file, or a module whose `import.meta.glob` could load an added one.
fn answered<'c>(mut held: Vec<&'c str>, checkout: &Checkout) -> Option<Vec<&'c str>> {
    if held.is_empty() {
        return Some(held);
    }
    let (mut changed, mut added) = (HashSet::new(), HashSet::new());
    for commit in checkout.since {
        changed.extend(checkout.now.names(commit, None, false)?);
        added.extend(checkout.now.names(commit, None, true)?);
    }
    let mut asking: HashSet<_> =
        checkout.tree.declared_readers(changed.iter().map(String::as_str)).into_iter().map(str::to_owned).collect();
    if !added.is_empty() {
        let index = crate::published_index::source_index(checkout.root)?;
        let added: Vec<_> = added.into_iter().collect();
        let code = super::super::super::source::code_extensions().into_iter().collect();
        asking.extend(crate::glob_importers::importing(index.to_str()?, &added, &code).ok()??.into_iter().map(|one| one.file));
    }
    let reach = checkout.tree.reach(asking.iter().map(String::as_str));
    held.retain(|test| !reach.holds(test));
    Some(held)
}

fn read(file: &Path) -> Option<Coverage> {
    record_coverage::from_file(&mut FileFrame::open(file).ok()??).ok()?
}

fn sorted<'a>(tests: impl Iterator<Item = &'a str>) -> Vec<String> {
    let mut tests: Vec<_> = tests.map(str::to_owned).collect();
    tests.sort_unstable_by(|a, b| crate::order::code_unit(a, b));
    tests
}

/// The runs beside the local record at `file`, where they name the snapshot `frame` is open on. A write
/// that never finished leaves none, or those of another snapshot, and then no pass is known.
fn runs_of(file: &Path, frame: &FileFrame) -> Option<Value> {
    let runs: Value = serde_json::from_slice(&fs::read(file.with_extension("runs.json")).ok()?).ok()?;
    (runs.get("snapshot")?.as_str()? == frame.digest().ok()?).then_some(runs)
}

/// Passes that could still hold, before comparing imports and files outside the recording.
fn candidates(root: &Path, record: &Record, asked: &HashSet<&str>) -> Option<Vec<u32>> {
    let tests: Vec<_> = record.tests(true).filter(|&test| asked.contains(record.test(test))).collect();
    if tests.is_empty() {
        return Some(Vec::new());
    }
    let coverage = record.coverage;
    let named = coverage.module_path.iter().chain(&coverage.precondition_name).map(|&id| record.text.at(id));
    let disk = Disk::read(root, named.collect())?;
    let moved = record.moved(&disk)?;
    Some(tests.into_iter().filter(|test| !moved.contains(test) && record.stands(&disk, *test)).collect())
}

fn passes<'c>(runs: &Value, record: &Record<'c>, checkout: &Checkout, asked: &HashSet<&str>) -> Option<Vec<&'c str>> {
    let &Checkout { root, now, tree, .. } = checkout;
    let tests = candidates(root, record, asked)?;
    let ran = Runs::of(runs)?;
    let cut = record.cut_files();
    let mut since = HashMap::new();
    let mut held = Vec::new();
    for test in tests {
        let name = record.test(test);
        let Some(&at) = ran.last.get(name) else { continue };
        let reach = since.entry(at).or_insert_with(|| {
            let ran = ran.at[at].as_ref()?;
            Reached::of(&ran.since(now, root)?, root, tree, &cut)
        });
        let Some(reach) = reach else { continue };
        if !reach.holds(record, test)? {
            held.push(name);
        }
    }
    Some(held)
}

/// Every run of the sidecar, oldest first, and the one each test last finished in.
struct Runs<'v> {
    at: Vec<Option<Ran<'v>>>,
    last: HashMap<&'v str, usize>,
}

impl<'v> Runs<'v> {
    fn of(runs: &'v Value) -> Option<Self> {
        let listed = |field: &str| runs.get(field).map_or(Some([].as_slice()), |list| list.as_array().map(Vec::as_slice));
        let (standing, landings) = (listed("standing")?, listed("landings")?);
        let files = |entries: &'v [Value]| {
            let of = |entry: &'v Value| entry.get("files")?.as_array()?.iter().map(Value::as_str).collect();
            entries.iter().map(of).collect::<Option<Vec<Vec<_>>>>()
        };
        let last = last_finished(&files(standing)?, &files(landings)?);
        let ran = |entry: &'v Value, commit: Option<&'v Value>| {
            let assumed = entry.get("assumed").is_some_and(|value| value != false);
            let texts = entry.get("dirtyTexts")?.as_object()?;
            (!assumed).then_some(Ran { commit: commit?.as_str()?, texts })
        };
        let at = standing.iter().map(|entry| ran(entry, entry.get("commit"))).chain(landings.iter().map(|entry| ran(entry, runs.get("commit"))));
        Some(Self { at: at.collect(), last })
    }
}

/// What a run's tests reach of the files that moved since it and that no region of theirs answers for.
struct Reached<'t> {
    reach: ChangeReach<'t>,
    /// Cut files that appeared since, each with the tests it newly answers an import of.
    arrived: Vec<(String, ChangeReach<'t>)>,
    declared: ChangeReach<'t>,
}

impl<'t> Reached<'t> {
    fn of(since: &Since, root: &Path, tree: &'t RuntimeTree, cut: &HashSet<&str>) -> Option<Self> {
        let moved = since.moved.iter().map(String::as_str).collect();
        if since.moved.iter().any(|file| super::installs(file)) || rests_before(root, tree, &moved)? {
            return None;
        }
        let regionless: Vec<_> = since.moved.iter().map(String::as_str).filter(|file| !cut.contains(file)).collect();
        // The graph no longer says who read a file that is gone.
        if regionless.iter().any(|file| !root.join(file).exists()) {
            return None;
        }
        let arrived = since.moved.iter().filter(|file| cut.contains(file.as_str()) && since.arrived.contains(*file));
        Some(Self {
            declared: tree.reach(tree.declared_readers(since.moved.iter().map(String::as_str)).into_iter()),
            arrived: arrived.map(|file| (file.clone(), tree.reach(std::iter::once(file.as_str())))).collect(),
            reach: tree.reach(regionless.into_iter()),
        })
    }

    /// Whether `test` reaches a moved file its own regions do not answer for.
    fn holds(&self, record: &Record, test: u32) -> Option<bool> {
        let name = record.test(test);
        if self.reach.holds(name) || self.declared.holds(name) {
            return Some(true);
        }
        for (file, _) in self.arrived.iter().filter(|(_, reach)| reach.holds(name)) {
            let rows = (0..record.coverage.modules()).filter(|&row| record.text.at(record.coverage.module_path[row]) == file);
            if !record.entered(rows.flat_map(|row| record.coverage.blocks(row)))?.contains(&test) {
                return Some(true);
            }
        }
        Some(false)
    }
}

/// [`entries`] for the selector in TypeScript, the asked tests charged from the commits `since`.
/// `null` where the local record at `file` does not read.
/// bound: the tests asked and the files their record names
#[napi(catch_unwind)]
#[allow(clippy::needless_pass_by_value)]
pub fn local_entries(root: String, file: String, asked: Vec<Obligation>, since: Vec<String>, no_git: bool) -> Option<LocalEntries> {
    let (at, root) = (PathBuf::from(file), PathBuf::from(root));
    let coverage = read(&at)?;
    let record = Record::of(&coverage)?;
    let failed = failures(&record);
    let asked = asked.iter().filter(|one| discharges(one.incomplete, one.unheld, one.kinds.iter().map(String::as_str)));
    let asked: HashSet<_> = asked.map(|one| one.test.as_str()).collect();
    let since: Vec<_> = since.iter().map(String::as_str).collect();
    // Reject only. A surviving pass is checked again after the checkout scan, including
    // any edits made while the graph and tree were being read.
    let compared = || {
        if asked.is_empty() || candidates(&root, &record, &asked)?.is_empty() {
            return None;
        }
        let now = Worktree::take(&root, no_git)?;
        let tree = refreshed(&root, no_git)?;
        entries(&at, &Checkout { root: &root, now: &now, tree: &tree, since: &since }, &asked)
    };
    compared().or(Some(LocalEntries { held: Vec::new(), failed }))
}

fn refreshed(root: &Path, no_git: bool) -> Option<RuntimeTree> {
    let config = root_config(root)?;
    let indexed = source::read(root, no_git, tsconfig(root, config.as_ref())?, &[])?;
    indexed.stale.is_none().then_some(indexed.tree)
}

/// The passes of the local record at `file` that a run may not carry: each entered a region
/// the disk no longer holds as it was, or one of a file `files` names, in the order of
/// `digests`, that the run read in another text than the disk has now.
/// bound: the files the local record names
#[napi(catch_unwind)]
#[allow(clippy::needless_pass_by_value)]
pub fn moved_entries(root: String, file: String, files: Vec<String>, digests: Vec<String>) -> Option<Vec<String>> {
    let root = PathBuf::from(root);
    let coverage = read(Path::new(&file))?;
    let record = Record::of(&coverage)?;
    let named = |row: usize| record.text.at(coverage.module_path[row]);
    let disk = Disk::read(&root, (0..coverage.modules()).map(named).chain(files.iter().map(String::as_str)).collect())?;
    let passed_by: HashSet<_> = files.iter().zip(&digests).filter(|(file, digest)| !disk.holds(file, digest)).map(|(file, _)| file.as_str()).collect();
    let mut moved = record.moved(&disk)?;
    let rows = (0..coverage.modules()).filter(|&row| passed_by.contains(named(row)));
    moved.extend(record.entered(rows.flat_map(|row| coverage.blocks(row)))?);
    Some(sorted(record.tests(true).filter(|test| moved.contains(test)).map(|test| record.test(test))))
}

/// Whether one of `files` is one that every test runs under: a `before` entry of the repository, or
/// of any of its suites, covers it. None where the configuration does not read.
fn rests_before(root: &Path, tree: &RuntimeTree, files: &HashSet<&str>) -> Option<bool> {
    let config = root_config(root)?;
    let before = |value: Option<&Value>| super::listed(value.and_then(|value| value.get("before")));
    let mut entries = before(config.as_ref())?;
    for suite in config.as_ref().and_then(|config| config.get("suites")).and_then(Value::as_object).into_iter().flat_map(|suites| suites.values()) {
        entries.extend(before(Some(suite))?);
    }
    Some(entries.iter().any(|entry| !tree.before_reaches(entry, files).1.is_empty()))
}

/// Whether one of `tests` rests on one of the uncommitted `files`: imports it, declares it, or runs
/// under a `before` entry that covers it. `null` where the source graph cannot say.
/// bound: the uncommitted files the run did not load
#[napi(catch_unwind)]
#[allow(clippy::needless_pass_by_value)]
pub fn run_rests_on(root: String, tests: Vec<String>, files: Vec<String>, no_git: bool) -> Option<bool> {
    let root = PathBuf::from(root);
    let tree = refreshed(&root, no_git)?;
    let files: HashSet<_> = files.iter().map(String::as_str).collect();
    if rests_before(&root, &tree, &files)? {
        return Some(true);
    }
    let (reach, declared) = (tree.reach(files.iter().copied()), tree.declared_readers(files.iter().copied()));
    Some(tests.iter().any(|test| reach.holds(test) || declared.contains(&test.as_str())))
}
