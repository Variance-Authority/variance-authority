//! What a checkout changed itself, where it left its mainline past the record.
//!
//! The mainline's commits since the record were tested on the mainline, so a
//! branch runs only what its own change reaches, and what the mainline's
//! change met of it.

// compass: variance-authority.reach

use std::collections::{BTreeSet, HashMap, HashSet};
use std::path::Path;

use serde_json::Value;

use super::super::patch::{self, File};
use super::super::source::Worktree;
use super::lines::{in_record, place, without};
use super::mainline_fork::{fork, own_line, said};
use crate::import_choice::many;
use crate::line_map::Hunk;
use crate::order::code_unit;
use crate::resolve::Tsconfig;
use crate::source_query::RuntimeTree;

/// Both sides of a checkout whose merge base is past its record.
pub(super) struct Past {
    /// The commit the record's history shares with the mainline.
    fork: String,
    /// The checkout's merge base with the mainline.
    base: String,
    /// The files the checkout changed since `base`, untracked ones included.
    ours: Vec<String>,
    /// The files the mainline changed from `fork` to `base`.
    theirs: Vec<String>,
}

/// The checkout's part of the change since the record.
pub(super) struct Own<'p> {
    pub(super) files: Vec<File<'p>>,
    /// The files its install reaches, which are the checkout's change whole.
    pub(super) installed: BTreeSet<String>,
    /// The tests the mainline added that the checkout's change does not reach.
    added: Vec<String>,
    commits: String,
}

/// What a selection leaves to the mainline.
#[derive(Default)]
pub(super) struct Left<'a> {
    pub(super) tests: HashSet<&'a str>,
    pub(super) added: Vec<&'a str>,
    pub(super) says: Vec<String>,
}

/// The two sides, or none where the whole change is the checkout's.
pub(super) fn past(root: &str, config: Option<&Value>, commit: &str, now: &Worktree) -> Option<Past> {
    let head = head(root)?;
    // A record of `HEAD` holds every merge base `HEAD` has.
    if head == commit {
        return None;
    }
    let base = fork(root, config).filter(|base| base != commit)?;
    let fork = said(root, &["merge-base", commit, &base]).filter(|fork| *fork != base)?;
    if head == base && !own_line(root, config) {
        return None;
    }
    let ours = now.names(&base, None, false).filter(|ours| !ours.is_empty())?;
    let theirs = now.names(&fork, Some(&base), false)?;
    Some(Past { fork, base, ours, theirs })
}

/// Part the checkout's change from the mainline's. `full` is all of it since
/// the record, and `job` says a doubt runs it whole. The outer none hands the question to the Node selector.
#[allow(clippy::option_option)]
pub(super) fn own<'p>(
    root: &Path,
    past: Past,
    commit: &str,
    now: &Worktree,
    full: &'p [File<'p>],
    tree: &RuntimeTree,
    tsconfig: &Tsconfig,
    job: bool,
) -> Option<Option<Own<'p>>> {
    let Past { fork, base, ours, theirs } = past;
    // The mainline's install is its own to test, so the checkout's is compared from the merge base.
    let installed = match super::install::reached(root, &base, &ours, tree) {
        None if job => return Some(None),
        reached => reached.unwrap_or_default(),
    };
    let reach = tree.reach(ours.iter().chain(&installed).map(String::as_str));
    let changed: HashSet<_> = ours.iter().map(String::as_str).collect();
    let met = |file: &str| changed.contains(file) || installed.contains(file) || reach.holds(file);
    let asked: Vec<_> = theirs.iter().filter(|file| met(file)).cloned().collect();
    let joined = joined(root, [&fork, &base], &asked, tree, tsconfig, &met)?;
    let kept: Vec<_> = theirs.iter().map(String::as_str).filter(|file| !joined.contains(*file)).collect();
    if kept.is_empty() {
        return Some(None);
    }
    let mainlines: HashSet<_> = kept.iter().copied().filter(|file| !changed.contains(file)).collect();
    let mut names: Vec<_> = ours.iter().map(String::as_str).chain(full.iter().map(|file| file.change.file.as_str())).collect();
    names.retain(|file| !mainlines.contains(file));
    names.sort_unstable_by(|a, b| code_unit(a, b));
    names.dedup();

    let apart: HashSet<_> = now.names(commit, Some(&base), false)?.into_iter().collect();
    let both: Vec<_> = kept.into_iter().filter(|file| changed.contains(file)).collect();
    let written = written(now, [&fork, &base], commit, &both)?;
    let whole: HashMap<_, _> = full.iter().map(|file| (file.change.file.as_str(), file)).collect();
    let needed = names.iter().any(|file| changed.contains(file) && apart.contains(*file));
    let since = if needed { now.diff(&base, None)? } else { String::new() };
    let since = patch::changes(&since)?;
    let since: HashMap<_, _> = since.iter().map(|file| (file.change.file.as_str(), file)).collect();
    let mut files = Vec::new();
    for name in names {
        let (record, theirs) = (whole.get(name).copied(), written.get(name));
        let left = |ranges| without(ranges, theirs.map_or(&[], Vec::as_slice));
        if !(changed.contains(name) && apart.contains(name)) {
            // Git held the file still from the record to the merge base.
            files.extend(record.map(File::again));
            continue;
        }
        let stand = since.get(name)?;
        let at: Vec<Hunk> = stand.hunks.iter().map(|hunk| hunk.at).collect();
        let sides = [record.and_then(|record| left(record.ranges())), Some(in_record(record, &at, &stand.ranges()))];
        let named: Vec<_> = sides.into_iter().flatten().collect();
        let mut ranges: Vec<_> = if named.iter().any(Vec::is_empty) { Vec::new() } else { named.concat() };
        ranges.sort_by_key(place);
        files.push(File::part(name.to_owned(), ranges));
    }
    let mut added = now.names(&fork, Some(&base), true)?;
    added.retain(|file| crate::path::is_test_path(file) && !met(file));
    Some(Some(Own { files, installed, added, commits: format!("from {} to {}", &fork[..12], &base[..12]) }))
}

/// The lines the mainline's commits changed in `files`, in the record's numbers.
fn written(now: &Worktree, [fork, base]: [&str; 2], commit: &str, files: &[&str]) -> Option<HashMap<String, Vec<patch::Range>>> {
    if files.is_empty() {
        return Some(HashMap::new());
    }
    let (theirs, since) = (now.diff(fork, Some(base))?, now.diff(commit, Some(base))?);
    let (theirs, since) = (patch::changes(&theirs)?, patch::changes(&since)?);
    let mut found = HashMap::new();
    for file in theirs.iter().filter(|file| files.contains(&file.change.file.as_str())) {
        let at: Vec<_> = file.hunks.iter().map(|hunk| hunk.at).collect();
        let record = since.iter().find(|one| one.change.file == file.change.file);
        let ranges = in_record(record, &at, &file.ranges());
        if !ranges.is_empty() {
            found.insert(file.change.file.clone(), ranges);
        }
    }
    Some(found)
}

/// Those of the mainline's files whose own change reaches the checkout's: one
/// it created, or one it made import what the checkout changed or reached.
fn joined(
    root: &Path,
    [fork, base]: [&String; 2],
    files: &[String],
    tree: &RuntimeTree,
    tsconfig: &Tsconfig,
    met: &dyn Fn(&str) -> bool,
) -> Option<HashSet<String>> {
    if files.is_empty() {
        return Some(HashSet::new());
    }
    let root = root.to_str()?;
    let read = |at: &String| -> Option<HashMap<String, String>> {
        let held = crate::commit_text::read(root, std::slice::from_ref(at), &[files.to_vec()]).ok()?;
        held.refused.is_empty().then(|| held.file.into_iter().zip(held.text).collect())
    };
    let (before, after) = (read(fork)?, read(base)?);
    let joins = |file: &str| -> bool {
        let Some(before) = before.get(file) else { return tree.holds(file) };
        let Some(after) = after.get(file) else { return true };
        let sources = |text: &String| crate::module_readers::references::module_references(file.to_owned(), text.clone()).map(|read| read.sources);
        let (Some(was), Some(now)) = (sources(before), sources(after)) else { return true };
        let resolved = |sources: Vec<String>| {
            crate::side_effects::resolve_sources(root.to_owned(), file.to_owned(), sources, None, super::rowless::spelled(tsconfig), None)
        };
        let then = resolved(was.clone());
        if was.iter().zip(&then).any(|(from, to)| to.is_empty() && relative(from)) {
            return true;
        }
        let held = tree.runtime_targets(file);
        resolved(now).iter().any(|to| !then.contains(to) && held.iter().any(|one| *one == to.as_str()) && met(to))
    };
    Some(files.iter().filter(|file| joins(file)).cloned().collect())
}

fn relative(request: &str) -> bool {
    matches!(request, "." | "..") || request.starts_with("./") || request.starts_with("../")
}

impl Own<'_> {
    /// What only the mainline's change selected of a record's `whole` tests:
    /// those `entered` by all of the change and not `reached` by this part.
    pub(super) fn left<'a>(
        &'a self,
        whole: &[&'a str],
        incomplete: &[&'a str],
        entered: &HashSet<&'a str>,
        reached: &HashSet<&'a str>,
    ) -> Left<'a> {
        if whole.is_empty() {
            return Left::default();
        }
        let tests: HashSet<_> = whole.iter().copied().filter(|test| entered.contains(test) && !reached.contains(test)).collect();
        let added: Vec<_> =
            self.added.iter().map(String::as_str).filter(|file| !whole.contains(file) && !incomplete.contains(file)).collect();
        let why = "nothing this checkout changed since then reaches";
        let mut says = Vec::new();
        if !tests.is_empty() {
            let (are, them) = if tests.len() == 1 { ("is", "it") } else { ("are", "them") };
            says.push(format!(
                "{} {are} left to the mainline, whose commits {} selected {them}: {why} {them}",
                many(tests.len(), "test file"),
                self.commits
            ));
        }
        if !added.is_empty() {
            says.push(format!("a test file the mainline added {} is left to it too, where this suite collects one: {why} it", self.commits));
        }
        Left { tests, added, says }
    }
}

pub(super) fn head(root: &str) -> Option<String> {
    said(root, &["rev-parse", "HEAD"])
}
