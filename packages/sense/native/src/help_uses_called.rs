//! How the source files that import a name write it where they call or render
//! it: how many write each prop or argument, and the values two of them share.
//!
//! The index keeps where a name is used and not how, so the files are read
//! when the question is asked. A file counts once however often it writes one.

// compass: variance-authority.report.agent-surface

use std::cmp::Reverse;
use std::collections::BTreeMap;

use rayon::prelude::*;

use crate::chain_lookup;
use crate::help_called::{calls, Calls, Reached, Read, Slot};
use crate::help_grep_collapse::plural;
use crate::help_usage::{HeldBy, Holding};
use crate::order::code_unit;
use crate::parse_origin::checked_source;
use crate::read_any::{language_of, Language};

use super::{more_line, Asking};

/// How many files write one slot, and how many each literal and each key of it.
#[derive(Default)]
struct Tally<'c> {
    files: usize,
    literals: BTreeMap<&'c str, usize>,
    keys: BTreeMap<&'c str, usize>,
}

/// The lines saying how the source files that hold the name, as `held` says, write it.
/// None when every one was read and none calls or renders it.
pub(super) fn list_written(lines: &mut Vec<String>, asking: &Asking<'_>, held: &[Holding]) {
    let read = read_calls(asking, held);
    let called: Vec<&Calls> = read.iter().flatten().filter(|calls| calls.any).collect();
    let unread = read.iter().filter(|read| read.is_none()).count();
    if called.is_empty() {
        if unread > 0 {
            let files = if unread == 1 { "1 source file that imports it writes".into() } else { format!("{unread} source files that import it write") };
            lines.extend([format!("How the {files} it is not known: {} changed since the index or did not parse.", plural(unread, "it", "they")), String::new()]);
        }
        return;
    }
    lines.push(match called.len() {
        1 => "How the 1 source file that imports it and calls or renders it writes it:".into(),
        count => format!("How the {count} source files that import it and call or render it write it:"),
    });
    let shown = asking.shown();
    let rows = tallied(&called);
    lines.extend(rows.iter().take(shown).map(|(slot, tally)| row(slot, tally, shown)));
    if rows.len() > shown { lines.push(format!("  {}", more_line(asking, rows.len() - shown))); }
    let nothing = called.iter().filter(|calls| calls.slots.is_empty() && !calls.open).count();
    if nothing > 0 { lines.push(format!("  {nothing} {} nothing to it.", plural(nothing, "passes", "pass"))); }
    let open = called.iter().filter(|calls| calls.open).count();
    if open > 0 { lines.push(format!("  {open} {} into it, so more may be set there.", plural(open, "spreads", "spread"))); }
    if unread > 0 { lines.push(format!("  {unread} more changed since the index or did not parse, and {} not counted here.", plural(unread, "is", "are"))); }
    lines.push(String::new());
}

/// What each script file of `held` writes; none for one that is not the text the index read, or does not parse.
fn read_calls(asking: &Asking<'_>, held: &[Holding]) -> Vec<Option<Calls>> {
    let mut files: BTreeMap<&str, Reached<'_>> = BTreeMap::new();
    for Holding { at, key, by } in held.iter().filter(|held| language_of(&held.at) == Some(Language::Module)) {
        let reached = files.entry(at).or_default();
        match by {
            HeldBy::Member { path, line, through } => _ = reached.members.insert(Read { path, line: *line, specifier: key, through: *through }),
            HeldBy::Local(name) => _ = reached.locals.insert(name),
        }
    }
    let root = asking.root;
    let files: Vec<_> = files.into_iter().map(|(at, reached)| (at, reached, chain_lookup::digest(asking.layers, at))).collect();
    files.par_iter().map(|(at, reached, digest)| calls(at, &checked_source(root, at, *digest).ok()?, reached)).collect()
}

/// How many of the files `called` write each slot, the most written first.
fn tallied<'c>(called: &[&'c Calls]) -> Vec<(&'c Slot, Tally<'c>)> {
    let mut tallies: BTreeMap<&Slot, Tally<'_>> = BTreeMap::new();
    for (slot, written) in called.iter().flat_map(|calls| &calls.slots) {
        let tally = tallies.entry(slot).or_default();
        tally.files += 1;
        for literal in &written.literals { *tally.literals.entry(literal).or_default() += 1; }
        for key in &written.keys { *tally.keys.entry(key).or_default() += 1; }
    }
    let mut rows: Vec<_> = tallies.into_iter().collect();
    rows.sort_by_key(|(_, tally)| Reverse(tally.files));
    rows
}

fn row(slot: &Slot, tally: &Tally<'_>, shown: usize) -> String {
    let both: Vec<String> = shared(&tally.literals, "", shown).into_iter().chain(shared(&tally.keys, ".", shown)).collect();
    let both = if both.is_empty() { String::new() } else { format!(": {}", both.join(", ")) };
    format!("  {} {}{both}", spelled(slot), tally.files)
}

/// What two files or more write, the most written first: at most `shown` of them, then how many more.
fn shared(written: &BTreeMap<&str, usize>, mark: &str, shown: usize) -> Vec<String> {
    let mut held: Vec<_> = written.iter().filter(|(_, files)| **files > 1).collect();
    held.sort_by(|a, b| b.1.cmp(a.1).then_with(|| code_unit(a.0, b.0)));
    let more = held.len().saturating_sub(shown);
    let said = held.into_iter().take(shown).map(|(text, files)| format!("{mark}{text} {files}"));
    said.chain((more > 0).then(|| format!("+{more} more"))).collect()
}

fn spelled(slot: &Slot) -> String {
    match slot {
        Slot::Attribute(name) => name.clone(),
        Slot::Argument(at) => {
            let end = match (at % 10, at % 100) { (_, 11..=13) => "th", (1, _) => "st", (2, _) => "nd", (3, _) => "rd", _ => "th" };
            format!("{at}{end} argument")
        }
    }
}
