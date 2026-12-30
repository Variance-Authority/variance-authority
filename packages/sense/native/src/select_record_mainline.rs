//! What a checkout changed itself, where it left its mainline past the record.
//!
//! The mainline's commits since the record were tested on the mainline, so a
//! branch runs only what its own change reaches, and what the mainline's
//! change met of it. A pull request into a branch that is no mainline, as in a
//! stack, leaves that branch's commits to it the same way: "the mainline" below
//! is whichever of the two the checkout merges into.

// compass: variance-authority.reach

use std::cell::OnceCell;
use std::collections::{BTreeSet, HashMap, HashSet};
use std::path::Path;

use serde_json::Value;

use super::super::patch::{self, File};
use super::super::source::Worktree;
use super::lines::{in_record, place, without};
use super::charge::Charged;
use super::regions::{Selected, Selection};
use super::stands::Since;
use super::mainline_fork::{fork, own_line, said, Fork, Forked};
use crate::import_choice::many;
use crate::line_map::Hunk;
use crate::module_readers::references::ModuleReferences;
use crate::order::code_unit;
use crate::record_coverage::{Coverage, Text};
use crate::record_coverage_layer::OUTRUN;
use crate::resolve::Tsconfig;
use crate::source_query::RuntimeTree;

/// Both sides of a checkout whose merge base is past where some of its tests last ran.
pub(super) struct Past {
    /// The checkout's merge base with the mainline.
    base: String,
    /// Where each group of tests last ran and the commit that shares with the mainline, the journal's first,
    /// or none for a group whose change is all the checkout's.
    groups: Vec<Option<[String; 2]>>,
    /// The files the checkout changed since `base`, untracked ones included.
    ours: Vec<String>,
    /// Who the output says those are left to.
    to: String,
}

/// The checkout's part of the change since one group of tests last ran.
pub(super) struct Part<'p> {
    /// The stand those tests are of, or none for the journal's.
    pub(super) stand: Option<usize>,
    pub(super) files: Vec<File<'p>>,
    pub(super) ignored: Vec<String>,
}

/// The checkout's part of the change since the record.
pub(super) struct Own<'p> {
    pub(super) parts: Vec<Part<'p>>,
    /// The files its install reaches, which are the checkout's change whole.
    pub(super) installed: BTreeSet<String>,
    /// The tests the mainline added that the checkout's change does not reach.
    added: Vec<String>,
    commits: String,
    to: String,
}

/// What a selection leaves to the mainline.
#[derive(Default)]
pub(super) struct Left<'a> {
    pub(super) tests: HashSet<&'a str>,
    pub(super) added: Vec<&'a str>,
    /// "the mainline", or the base branch by name.
    pub(super) to: &'a str,
    pub(super) says: Vec<String>,
}

/// The two sides, or none where the whole change is the checkout's. `groups` says where each group of tests last
/// ran, the journal's first, and none for one no commit answers for.
pub(super) fn past(root: &str, config: Option<&Value>, groups: &[Option<&str>], now: &Worktree, notes: &mut Vec<String>) -> Option<Past> {
    let head = head(root)?;
    // A record of `HEAD` holds every merge base `HEAD` has.
    if groups.iter().flatten().all(|at| *at == head) {
        return None;
    }
    let Forked { fork, missed } = fork(root, config);
    notes.extend(missed.filter(|missed| !notes.contains(missed)));
    let Fork { commit: base, onto } = fork?;
    let shared = |at: &str| Some([at.to_owned(), said(root, &["merge-base", at, &base]).filter(|fork| *fork != base)?]);
    let groups: Vec<_> = groups.iter().map(|at| at.and_then(shared)).collect();
    if groups.iter().all(Option::is_none) || (head == base && !own_line(root, config)) {
        return None;
    }
    let ours = now.names(&base, None, false).filter(|ours| !ours.is_empty())?;
    let to = onto.map_or_else(|| "the mainline".to_owned(), |branch| format!("the base branch `{branch}`"));
    Some(Past { base, groups, ours, to })
}

/// Part the checkout's change from the mainline's, a group at a time. `changed` is all of it since each group last
/// ran, the first since the record's `commit`, and `job` says a doubt runs it whole. The outer none hands the
/// question to the Node selector.
#[allow(clippy::option_option)]
pub(super) fn own<'p>(
    root: &Path,
    past: Past,
    commit: &str,
    now: &Worktree,
    changed: &'p [Vec<File<'p>>],
    tree: &RuntimeTree,
    tsconfig: &Tsconfig,
    job: bool,
) -> Option<Option<Own<'p>>> {
    let Past { base, groups, ours, to } = past;
    // The mainline's install is its own to test, so the checkout's is compared from the merge base.
    let installed = match super::install::reached(root, &base, &ours, tree) {
        None if job => return Some(None),
        reached => reached.unwrap_or_default(),
    };
    let reach = tree.reach(ours.iter().chain(&installed).map(String::as_str));
    let mine: HashSet<_> = ours.iter().map(String::as_str).collect();
    let met = |file: &str| mine.contains(file) || installed.contains(file) || reach.holds(file);
    let (to_base, since) = (OnceCell::new(), OnceCell::new());
    let (mut parts, mut added, mut forks) = (Vec::new(), Vec::new(), Vec::new());
    for (group, (sides, full)) in groups.iter().zip(changed).enumerate() {
        let Some([at, fork]) = sides else { continue };
        let theirs = now.names(fork, Some(&base), false)?;
        if theirs.is_empty() {
            continue;
        }
        let apart: HashSet<_> = if at == fork { theirs.iter().cloned().collect() } else { now.names(at, Some(&base), false)?.into_iter().collect() };
        let needed = ours.iter().any(|file| apart.contains(file));
        let since = if needed { since.get_or_init(|| now.diff(&base, None)).as_deref()? } else { "" };
        let since = patch::changes(since)?;
        let since: HashMap<_, _> = since.iter().map(|file| (file.change.file.as_str(), file)).collect();
        let asked: Vec<_> = theirs.iter().filter(|file| met(file)).cloned().collect();
        let diff = if asked.is_empty() { String::new() } else { now.diff(fork, Some(&base))? };
        let diff = patch::changes(&diff)?;
        let joined = joined(root, [fork, &base], &asked, &diff, &since, tree, tsconfig, &met)?;
        let kept: Vec<_> = theirs.iter().map(String::as_str).filter(|file| !joined.contains(*file)).collect();
        if kept.is_empty() {
            continue;
        }
        let mainlines: HashSet<_> = kept.iter().copied().filter(|file| !mine.contains(file)).collect();
        let mut names: Vec<_> = ours.iter().map(String::as_str).chain(full.iter().map(|file| file.change.file.as_str())).collect();
        names.retain(|file| !mainlines.contains(file));
        names.sort_unstable_by(|a, b| code_unit(a, b));
        names.dedup();

        let both: Vec<_> = kept.into_iter().filter(|file| mine.contains(file)).collect();
        let written = if both.is_empty() { HashMap::new() } else {
            let to_base = to_base.get_or_init(|| now.diff(commit, Some(&base))).as_deref()?;
            written(&diff, &patch::changes(to_base)?, &both)
        };
        let whole: HashMap<_, _> = full.iter().map(|file| (file.change.file.as_str(), file)).collect();
        let mut files = Vec::new();
        for name in names {
            let (moved, theirs) = (whole.get(name).copied(), written.get(name));
            if !(mine.contains(name) && apart.contains(name)) {
                // Git held the file still from where the group ran to the merge base.
                files.extend(moved.map(File::again));
                continue;
            }
            let left = |ranges| without(ranges, theirs.map_or(&[], Vec::as_slice));
            let stand = since.get(name)?;
            let hunks: Vec<Hunk> = stand.hunks.iter().map(|hunk| hunk.at).collect();
            let record = changed[0].iter().find(|file| file.change.file == name);
            let sides = [moved.and_then(|moved| left(moved.ranges())), Some(in_record(record, &hunks, &stand.ranges()))];
            let named: Vec<_> = sides.into_iter().flatten().collect();
            let mut ranges: Vec<_> = if named.iter().any(Vec::is_empty) { Vec::new() } else { named.concat() };
            ranges.sort_by_key(place);
            files.push(File::part(name.to_owned(), ranges));
        }
        if theirs.iter().any(|file| crate::path::is_test_path(file) && !met(file)) {
            added.extend(now.names(fork, Some(&base), true)?.into_iter().filter(|file| crate::path::is_test_path(file) && !met(file)));
        }
        forks.push(fork);
        parts.push(Part { stand: group.checked_sub(1), files, ignored: Vec::new() });
    }
    let Some(first) = forks.first() else { return Some(None) };
    let from = if forks.iter().all(|fork| fork == first) { format!("from {} to", &first[..12]) } else { "up to".to_owned() };
    added.sort_unstable_by(|a, b| code_unit(a, b));
    added.dedup();
    Some(Some(Own { parts, installed, added, commits: format!("{from} {}", &base[..12]), to }))
}

/// The lines the mainline's change `theirs` wrote in `files`, in the numbers of the record that is `since` behind it.
fn written(theirs: &[File<'_>], since: &[File<'_>], files: &[&str]) -> HashMap<String, Vec<patch::Range>> {
    let mut found = HashMap::new();
    for file in theirs.iter().filter(|file| files.contains(&file.change.file.as_str())) {
        let at: Vec<_> = file.hunks.iter().map(|hunk| hunk.at).collect();
        let record = since.iter().find(|one| one.change.file == file.change.file);
        let ranges = in_record(record, &at, &file.ranges());
        if !ranges.is_empty() {
            found.insert(file.change.file.clone(), ranges);
        }
    }
    found
}

/// Those of the mainline's files whose own change `diff` reaches the checkout's: one it created, or one it made
/// import or use what the checkout changed or reached, in another file or, as `since` says, in the same one.
fn joined(
    root: &Path,
    [fork, base]: [&String; 2],
    files: &[String],
    diff: &[File<'_>],
    since: &HashMap<&str, &File<'_>>,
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
        let references = |text: &String| crate::module_readers::references::module_references(file.to_owned(), text.clone());
        let (Some(was), Some(now)) = (references(before), references(after)) else { return true };
        let resolved = |sources: Vec<String>| {
            crate::side_effects::resolve_sources(root.to_owned(), file.to_owned(), sources, None, super::rowless::spelled(tsconfig), None)
        };
        let then = resolved(was.sources.clone());
        if was.sources.iter().zip(&then).any(|(from, to)| to.is_empty() && relative(from)) {
            return true;
        }
        let hunks = diff.iter().find(|one| one.change.file == file).map_or(&[][..], |change| change.hunks.as_slice());
        let wrote = |line: u32| hunks.iter().any(|hunk| (hunk.at.new_start..hunk.at.new_start + hunk.at.new_count).contains(&i64::from(line)));
        let Some(within) = crate::module_readers::references::used_within(file, after, wrote) else { return true };
        if since.get(file).is_some_and(|own| own.hunks.iter().any(|hunk| within.iter().any(|lines| changes(&hunk.at, lines)))) {
            return true;
        }
        let used = resolved(used(&was, &now, |line| wrote(line) || within.iter().any(|[first, last]| (*first..=*last).contains(&line))));
        let held = tree.runtime_targets(file);
        let reached = |to: &String| held.iter().any(|one| *one == to.as_str()) && met(to);
        resolved(now.sources).iter().any(|to| !then.contains(to) && reached(to)) || used.iter().any(reached)
    };
    Some(files.iter().filter(|file| joins(file)).cloned().collect())
}

/// Whether a hunk replaces one of these lines of its old side, or adds one between them.
fn changes(hunk: &Hunk, [first, last]: &[u32; 2]) -> bool {
    let (first, last) = (i64::from(*first), i64::from(*last));
    if hunk.old_count == 0 { (first..last).contains(&hunk.old_start) } else { hunk.old_start <= last && hunk.old_start + hunk.old_count > first }
}

/// The specifiers a file uses on `wrote` lines, or newly hands on, or all of them where one is loaded by no name.
fn used(was: &ModuleReferences, now: &ModuleReferences, wrote: impl Fn(u32) -> bool) -> Vec<String> {
    if now.untraced {
        return now.sources.clone();
    }
    let named = now.references.iter().filter(|one| wrote(one.line)).map(|one| &one.source);
    let mut used: Vec<_> = named.chain(now.passed.iter().filter(|one| !was.passed.contains(one)).map(|one| &one.source)).cloned().collect();
    used.sort_unstable_by(|a, b| code_unit(a, b));
    used.dedup();
    used
}

fn relative(request: &str) -> bool {
    matches!(request, "." | "..") || request.starts_with("./") || request.starts_with("../")
}

/// What the checkout's part charged, and the tests it answers for.
pub(super) struct Mine<'a> {
    pub(super) own: &'a Own<'a>,
    pub(super) state: Selection<'a, 'a>,
    /// Those of the groups that were parted: only they can be left to the mainline.
    pub(super) tests: HashSet<&'a str>,
    /// Those of `tests` that finished before another run recorded what they entered under other text.
    pub(super) outrun: HashSet<&'a str>,
    /// The files the selection was read from, a group that was not parted by all of its change.
    pub(super) walked: HashSet<&'a str>,
}

impl<'a> Mine<'a> {
    /// Takes what is left to the mainline out of `entered`, whose rows then say how the checkout's
    /// own change reaches each test. Answers with it, and with the files that change walks from.
    pub(super) fn split(
        self,
        whole: &[&'a str],
        incomplete: &mut Vec<&'a str>,
        entered: &mut Vec<Selected<'a>>,
    ) -> (Left<'a>, HashSet<&'a str>) {
        let Mine { own, state, tests, outrun, walked } = self;
        let mine = state.finish().2;
        let named = |rows: &[Selected<'a>]| -> HashSet<_> { rows.iter().map(|one| one.test).collect() };
        let (mut all, reached) = (named(entered), named(&mine));
        all.retain(|test| tests.contains(test));
        // One the mainline has outrun is owed a run for the mainline's own edit alone.
        let answers: Vec<_> = whole.iter().chain(incomplete.iter().filter(|test| outrun.contains(*test))).copied().collect();
        let moved = all.union(&outrun).copied().collect();
        let left = own.left(&answers, incomplete, &moved, &reached);
        incomplete.retain(|test| !left.tests.contains(test));
        if !(left.tests.is_empty() && left.added.is_empty()) {
            entered.retain(|one| !reached.contains(one.test) && !left.tests.contains(one.test));
            entered.extend(mine.into_iter().filter(|one| all.contains(one.test)));
            entered.sort_by(|a, b| code_unit(a.test, b.test));
        }
        (left, walked)
    }
}

impl Own<'_> {
    /// Whether the change since this group last ran was parted.
    pub(super) fn parts(&self, stand: Option<usize>) -> bool {
        self.parts.iter().any(|part| part.stand == stand)
    }

    /// Charge each group's tests its own part. `journal` is every file changed since the record.
    pub(super) fn charge<'a>(
        &'a self,
        coverage: &'a Coverage,
        text: &'a Text<'a>,
        since: &'a [Since<'a>],
        journal: &HashSet<&'a str>,
        charged: impl Fn(&'a [File<'a>], &'a [String]) -> Option<Charged<'a, 'a>>,
    ) -> Option<Mine<'a>> {
        let stood: HashSet<u32> = since.iter().flat_map(|one| &one.stand.tests).copied().collect();
        let mut state: Option<Selection<'a, 'a>> = None;
        let (mut tests, mut walked) = (HashSet::new(), HashSet::new());
        for part in &self.parts {
            let group = match part.stand {
                Some(stand) => since[stand].stand.tests.clone(),
                None => (0..coverage.test_path.len() as u32).filter(|test| !stood.contains(test)).collect(),
            };
            let mut one = charged(&part.files, &part.ignored)?.state;
            match &mut state {
                Some(state) => state.take_from(one, &group),
                None => {
                    one.without(&(0..coverage.test_path.len() as u32).filter(|test| !group.contains(test)).collect());
                    state = Some(one);
                }
            }
            tests.extend(group.iter().map(|&test| text.at(coverage.test_path[test as usize])));
            walked.extend(part.files.iter().map(|file| file.change.file.as_str()));
        }
        if !self.parts(None) {
            walked.extend(journal);
        }
        since.iter().enumerate().filter(|(stand, _)| !self.parts(Some(*stand))).for_each(|(_, one)| walked.extend(one.names()));
        let outrun = (0..coverage.tests()).filter(|&test| coverage.test_complete[test] == OUTRUN).map(|test| text.at(coverage.test_path[test]));
        let outrun = outrun.filter(|test| tests.contains(test)).collect();
        Some(Mine { own: self, state: state?, tests, outrun, walked })
    }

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
        let to = self.to.as_str();
        let mut says = Vec::new();
        if !tests.is_empty() {
            let (are, them, reach) = if tests.len() == 1 { ("is", "it", "it reaches") } else { ("are", "them", "they reach") };
            says.push(format!(
                "{} {are} left to {to}, whose commits {} selected {them}: as recorded, {reach} nothing this checkout changed since then",
                many(tests.len(), "test file"),
                self.commits
            ));
        }
        if !added.is_empty() {
            says.push(format!("a test file {to} added {} is left to it too, where this suite collects one: nothing this checkout changed since then reaches it", self.commits));
        }
        Left { tests, added, to, says }
    }
}

pub(super) fn head(root: &str) -> Option<String> {
    said(root, &["rev-parse", "HEAD"])
}
