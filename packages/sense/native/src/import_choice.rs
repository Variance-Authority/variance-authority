//! Which test files the imports choose where a record cannot answer, and the
//! sentences that say so. `select` asks it here and through Node.

// compass: variance-authority.reach

use std::collections::{BTreeSet, HashSet};

use crate::order::code_unit;
use crate::path::{is_test_name, is_test_path};

pub(crate) fn many(count: usize, noun: &str) -> String {
    format!("{count} {noun}{}", if count == 1 { "" } else { "s" })
}

fn named(files: &[&str]) -> String {
    let more = if files.len() > 5 { format!(", and {} more", files.len() - 5) } else { String::new() };
    format!("{}{more}", files[..files.len().min(5)].join(", "))
}

/// What the walk from the changed files found.
pub(crate) struct Walked<'a> {
    pub(crate) reached: HashSet<&'a str>,
    /// The tests a record holds only in part: what they reach is not known whole, so each runs.
    pub(crate) partial: HashSet<&'a str>,
    /// The changed files the source index does not hold.
    pub(crate) unheld: Vec<&'a str>,
    /// Nothing changed, so there was nothing to walk from.
    pub(crate) unchanged: bool,
    /// Why the source index stayed behind the checkout, when it did.
    pub(crate) stale: Option<&'a str>,
}

/// The test files chosen and left, and what is said of them.
pub(crate) struct Choice<'a> {
    pub(crate) selected: Vec<&'a str>,
    pub(crate) left: Vec<&'a str>,
    pub(crate) because: String,
    pub(crate) notes: Vec<String>,
}

/// `files` are the index's, `tests` those a record holds, which count whatever
/// their names say, and `from` is why the record could not answer.
pub(crate) fn choose<'a>(
    files: impl Iterator<Item = &'a str>,
    tests: impl Iterator<Item = &'a str>,
    walked: &Walked<'_>,
    from: &str,
) -> Choice<'a> {
    let every: BTreeSet<_> = files.filter(|file| is_test_path(file)).chain(tests).collect();
    let (mut selected, mut left): (Vec<_>, Vec<_>) = every.into_iter().partition(|test| walked.reached.contains(test) || walked.partial.contains(test));
    selected.sort_unstable_by(|a, b| code_unit(a, b));
    left.sort_unstable_by(|a, b| code_unit(a, b));

    let mut notes = Vec::new();
    if walked.unchanged {
        notes.push("nothing changed, so no test file is selected; a run that asks for no selection runs every test file and makes the record".to_owned());
    }
    if let Some(stale) = walked.stale {
        notes.push(format!("{stale}, so the imports are read as an earlier checkout left them"));
    }
    let mut partial: Vec<_> = walked.partial.iter().copied().collect();
    partial.sort_unstable_by(|a, b| code_unit(a, b));
    if !partial.is_empty() {
        let (is, it) = if partial.len() == 1 { ("is", "it runs") } else { ("are", "each runs") };
        notes.push(format!("{} {is} recorded only in part, so {it} whatever changed: {}", many(partial.len(), "test file"), named(&partial)));
    }
    let unheld = &walked.unheld;
    if !unheld.is_empty() {
        let it = if unheld.len() == 1 { "it selects" } else { "they select" };
        notes.push(format!(
            "the source index does not hold {}, so {it} no test file; a file a test reads without importing it is named by a `/// <depends>` in the module that reads it: {}",
            many(unheld.len(), "changed file"),
            named(unheld)
        ));
    }
    if !left.is_empty() {
        let (are, keeps) = if left.len() == 1 { ("is", "keeps its") } else { ("are", "each keeps its") };
        notes.push(format!("{} {are} left, and {keeps} stand: {}", many(left.len(), "test file"), named(&left)));
    }
    let because = format!(
        "{from}, so imports chose: the test files that import the changed files, by the source index{}, {} of {}",
        if partial.is_empty() { "" } else { ", and those recorded only in part" },
        selected.len(),
        many(selected.len() + left.len(), "test file")
    );
    Choice { selected, left, because, notes }
}

/// The test files a record does not hold, parted by the imports.
pub(crate) struct Unrecorded<'a> {
    pub(crate) reached: Vec<&'a str>,
    pub(crate) left: Vec<&'a str>,
    /// What is said of those left.
    pub(crate) note: Option<String>,
}

/// Of the index's `files`, the tests outside `held`: one that a changed file
/// reaches runs, and any other is left. The index names tests of every suite,
/// so what is left may be another suite's, which skipping costs nothing. A
/// file that only sits with the tests has no answer here and is in neither.
pub(crate) fn unrecorded<'a>(
    files: impl Iterator<Item = &'a str>,
    held: &HashSet<&str>,
    reaches: impl Fn(&str) -> bool,
) -> Unrecorded<'a> {
    let (mut reached, mut left): (Vec<_>, Vec<_>) =
        files.filter(|file| is_test_name(file) && !held.contains(file)).partition(|test| reaches(test));
    reached.sort_unstable_by(|a, b| code_unit(a, b));
    left.sort_unstable_by(|a, b| code_unit(a, b));
    let are = if left.len() == 1 { "is" } else { "are" };
    let note = (!left.is_empty())
        .then(|| format!("{} this record does not hold {are} left out: none imports a changed file", many(left.len(), "test file")));
    Unrecorded { reached, left, note }
}
