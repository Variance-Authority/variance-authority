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
use crate::help_called::{calls, Calls, Reached, Slot};
use crate::help_symbol_rows::Site;
use crate::order::code_unit;
use crate::parse_origin::checked_source;
use crate::read_any::{language_of, Language};

use super::{more_line, Asking};

/// How many files write one slot, and how many each literal and each key of it.
#[derive(Default)]
struct Tally<'c> {
    files: usize,
    literals: BTreeMap<&'c str, usize>,
    keys: BTreeMap<&'c str, (usize, BTreeMap<&'c str, usize>)>,
}

/// The lines saying how the source files among `sites` write the name.
/// None when every file was read and no one calls or renders it.
pub(super) fn list_written(lines: &mut Vec<String>, asking: &Asking<'_>, sites: &[Site<'_>]) {
    let mut files: BTreeMap<&str, Reached<'_>> = BTreeMap::new();
    for site in sites.iter().filter(|site| site.kind == "source" && site.certain() && !site.type_only && language_of(site.at) == Some(Language::Module)) {
        let reached = files.entry(site.at).or_default();
        let named = site.local.unwrap_or(asking.name);
        if site.through.is_some() { reached.members.insert((site.line, named)); } else { reached.locals.insert(named); }
    }
    let root = asking.root;
    let files: Vec<_> = files.into_iter().map(|(at, reached)| (at, reached, chain_lookup::digest(asking.layers, at))).collect();
    let read: Vec<Option<Calls>> = files.par_iter().map(|(at, reached, digest)| calls(at, &checked_source(root, at, *digest).ok()?, reached)).collect();
    let unread = read.iter().filter(|read| read.is_none()).count();
    let called: Vec<&Calls> = read.iter().flatten().filter(|calls| calls.any).collect();
    if called.is_empty() {
        if unread > 0 {
            lines.push(format!("{unread} source {} changed since the index or did not parse, so how the name is written there is not counted.", if unread == 1 { "file that imports it" } else { "files that import it" }));
            lines.push(String::new());
        }
        return;
    }

    let mut tallies: BTreeMap<&Slot, Tally<'_>> = BTreeMap::new();
    for (slot, written) in called.iter().flat_map(|calls| &calls.slots) {
        let tally = tallies.entry(slot).or_default();
        tally.files += 1;
        for literal in &written.literals { *tally.literals.entry(literal).or_default() += 1; }
        for (key, literals) in &written.keys {
            let (files, under) = tally.keys.entry(key).or_default();
            *files += 1;
            for literal in literals { *under.entry(literal).or_default() += 1; }
        }
    }
    let mut rows: Vec<_> = tallies.into_iter().collect();
    rows.sort_by_key(|(_, tally)| Reverse(tally.files));

    let shown = asking.shown();
    lines.push(match called.len() {
        1 => "How the 1 source file that imports it and calls or renders it writes it:".into(),
        count => format!("How the {count} source files that import it and call or render it write it:"),
    });
    for (slot, tally) in rows.iter().take(shown) {
        let literals = shared(tally.literals.iter().map(|(literal, files)| (*literal, *files)), shown);
        let keys = shared(tally.keys.iter().map(|(key, (files, _))| (*key, *files)), shown).into_iter().map(|(key, files)| {
            let under = shared(tally.keys[key].1.iter().map(|(literal, files)| (*literal, *files)), shown);
            let under = if under.is_empty() { String::new() } else { format!(" ({})", said(under)) };
            format!(".{key} {files}{under}")
        });
        let both: Vec<String> = literals.into_iter().map(|(literal, files)| format!("{literal} {files}")).chain(keys).collect();
        let both = if both.is_empty() { String::new() } else { format!(": {}", both.join(", ")) };
        lines.push(format!("  {} {}{both}", spelled(slot), tally.files));
    }
    if rows.len() > shown { lines.push(format!("  {}", more_line(asking, rows.len() - shown))); }
    let bare = called.iter().filter(|calls| calls.slots.is_empty() && !calls.open).count();
    if bare > 0 { lines.push(format!("  {bare} {} nothing to it.", if bare == 1 { "passes" } else { "pass" })); }
    let open = called.iter().filter(|calls| calls.open).count();
    if open > 0 { lines.push(format!("  {open} {} there.", if open == 1 { "spreads into it or computes a key, so more may be set" } else { "spread into it or compute a key, so more may be set" })); }
    if unread > 0 { lines.push(format!("  {unread} more changed since the index or did not parse, and {} not counted here.", if unread == 1 { "is" } else { "are" })); }
    lines.push(String::new());
}

/// What two files or more write, the most written first, at most `shown` of them.
fn shared<T: AsRef<str>>(written: impl Iterator<Item = (T, usize)>, shown: usize) -> Vec<(T, usize)> {
    let mut held: Vec<_> = written.filter(|(_, files)| *files > 1).collect();
    held.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| code_unit(a.0.as_ref(), b.0.as_ref())));
    held.truncate(shown);
    held
}

fn said(held: Vec<(&str, usize)>) -> String {
    held.into_iter().map(|(literal, files)| format!("{literal} {files}")).collect::<Vec<_>>().join(", ")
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
