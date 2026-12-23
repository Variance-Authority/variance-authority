//! What a `uses` answer says of the use lines it prints that no recorded case
//! ran. A line a case ran is not mentioned, so an answer whose uses all ran
//! reads as it would without a recording.

// compass: variance-authority.report.agent-surface

use std::cell::{Cell, OnceCell, RefCell};
use std::collections::{BTreeMap, BTreeSet, HashMap};

use crate::help_symbol_rows::Site;
use crate::help_usage::kind_of;
use crate::covering_answer::seen::{no_case_ran, stopped_first, Seen};
use crate::read_any::{language_of, Language};
use crate::unrun_lines::{Reading, Recordings};

use super::{list, site_line, Asking};

/// The recordings one answer reads, opened at the first source use it prints.
pub(crate) type Opened = OnceCell<Result<Recordings, String>>;

/// What one answer read of its recordings, and what kept a line from being looked up.
#[derive(Default)]
pub(crate) struct Unrun<'q> {
    reading: OnceCell<Reading<'q>>,
    /// Why a printed line was not looked up.
    unknown: RefCell<BTreeSet<String>>,
    /// The files of printed lines that no recording holds.
    unrecorded: RefCell<BTreeSet<String>>,
    /// Whether a printed line is marked, which a recording that was not read could contradict.
    marked: Cell<bool>,
}

/// The rows of `sites` under `heading`, each with what is said of its use lines.
pub(super) fn list_sites(lines: &mut Vec<String>, asking: &Asking<'_>, heading: &str, sites: &[&Site<'_>], inside: bool) {
    let limit = asking.shown();
    let beside = beside(asking, &sites[..sites.len().min(limit)]);
    list(lines, asking, heading, sites.iter().enumerate().map(|(row, site)| site_line(site, asking.name, inside, limit) + beside.get(row).map_or("", String::as_str)));
}

/// What is said of each of the `shown` rows after its use lines, in their order.
fn beside(asking: &Asking<'_>, shown: &[&Site<'_>]) -> Vec<String> {
    let limit = asking.shown();
    let used = |site: &Site<'_>| -> Vec<u32> {
        if site.kind != "source" || site.type_only { return Vec::new() }
        // A name read through a namespace or an `import()` is used on the site's own line, unless it only may be.
        if site.whole || site.off { return Vec::new() }
        if site.through.is_some() { return vec![site.line] }
        site.lines.unwrap_or_default().iter().take(limit).copied().collect()
    };
    marks(asking, &shown.iter().map(|site| (site.at, used(site))).collect::<Vec<_>>())
}

/// `rows` under `heading`, each the file and line of one use beside its text, with what is said of that line.
pub(super) fn list_uses(lines: &mut Vec<String>, asking: &Asking<'_>, heading: &str, rows: &[(&str, u32, String)]) {
    let used = |&(at, line, _): &(&str, u32, String)| if kind_of(at) == "source" { vec![line] } else { Vec::new() };
    let shown: Vec<_> = rows.iter().take(asking.shown()).map(|row| (row.0, used(row))).collect();
    let marks = marks(asking, &shown);
    list(lines, asking, heading, rows.iter().enumerate().map(|(row, (_, _, text))| text.clone() + marks.get(row).map_or("", String::as_str)));
}

/// What is said of the use lines of each of `rows`, in their order.
fn marks(asking: &Asking<'_>, rows: &[(&str, Vec<u32>)]) -> Vec<String> {
    let held = held(asking, rows);
    rows.iter().map(|(at, lines)| said(&held, at, lines).iter().map(|clause| format!("; {clause}")).collect()).collect()
}

/// What is said of `lines` of the one file `at`, under a list of them.
pub(super) fn sentences(asking: &Asking<'_>, at: &str, lines: &[u32]) -> Vec<String> {
    if kind_of(at) != "source" { return Vec::new() }
    let said = said(&held(asking, &[(at, lines.to_vec())]), at, lines);
    said.iter().map(|clause| format!("  {}{}.", clause[..1].to_uppercase(), &clause[1..])).collect()
}

fn said(held: &HashMap<(&str, u32), Seen>, at: &str, lines: &[u32]) -> Vec<String> {
    let which = |state: &Seen| -> Vec<String> { lines.iter().filter(|&&line| held.get(&(at, line)) == Some(state)).map(u32::to_string).collect() };
    let mut clauses = Vec::new();
    match which(&Seen::Unrun).as_slice() {
        [] => {}
        [line] => clauses.push(no_case_ran(&format!("line {line}"))),
        unrun => clauses.push(no_case_ran(&format!("lines {}", unrun.join(", ")))),
    }
    match which(&Seen::Hole).as_slice() {
        [] => {}
        [line] => clauses.push(format!("line {line} is a hole: {}", stopped_first("a case", "it"))),
        holes => clauses.push(format!("lines {} are holes: {}", holes.join(", "), stopped_first("a case", "them"))),
    }
    clauses
}

fn held<'l>(asking: &Asking<'_>, rows: &[(&'l str, Vec<u32>)]) -> HashMap<(&'l str, u32), Seen> {
    let mut lines: BTreeMap<&str, Vec<u32>> = BTreeMap::new();
    // A recording counts JavaScript and TypeScript alone, so a line of another language is not one it is missing.
    let counted = |at: &str| language_of(at) == Some(Language::Module);
    for (at, used) in rows.iter().filter(|(at, used)| !used.is_empty() && counted(at)) { lines.entry(at).or_default().extend(used); }
    if lines.is_empty() { return HashMap::new() }
    let Ok(recordings) = asking.recordings.get_or_init(|| Recordings::open(asking.root)) else { return HashMap::new() };
    if recordings.is_empty() { return HashMap::new() }
    let reading = asking.unrun.reading.get_or_init(|| Reading::of(recordings));
    let unknown = |why: &String| { asking.unrun.unknown.borrow_mut().insert(why.clone()); };
    match reading.held(&lines, |file| crate::chain_lookup::digest(asking.layers, file)) {
        Ok(held) => {
            let mut since: BTreeMap<&str, BTreeSet<u32>> = BTreeMap::new();
            for (&(at, line), state) in &held {
                match state {
                    Seen::Unrecorded => { asking.unrun.unrecorded.borrow_mut().insert(at.to_owned()); }
                    Seen::Since => { since.entry(at).or_default().insert(line); }
                    Seen::Unknown(why) => unknown(why),
                    Seen::Unrun | Seen::Hole => asking.unrun.marked.set(true),
                    Seen::Uncounted | Seen::Ran => {}
                }
            }
            for (at, lines) in since {
                let were = if lines.len() == 1 { "was" } else { "were" };
                let lines = lines.iter().map(u32::to_string).collect::<Vec<_>>().join(", ");
                unknown(&format!("{at}:{lines} {were} written since the file was recorded"));
            }
            held
        }
        Err(why) => {
            unknown(&why);
            HashMap::new()
        }
    }
}

/// The files a closing sentence names before it counts the rest.
const NAMED: usize = 3;

/// Which files no recording holds, the first of them by name.
fn unheld(files: &BTreeSet<String>) -> Option<String> {
    let named = files.iter().take(NAMED).map(String::as_str).collect::<Vec<_>>().join(", ");
    let more = match files.len().saturating_sub(NAMED) {
        0 => String::new(),
        1 => " and 1 more file".to_owned(),
        more => format!(" and {more} more files"),
    };
    (!files.is_empty()).then(|| format!("no recording holds {named}{more}"))
}

/// What closes the answer: why a use line was not looked up, and why a recording was not read.
pub(super) fn closing(asking: &Asking<'_>) -> String {
    let unmarked = "so no line is marked as unrun";
    let recordings = match asking.recordings.get() {
        None => return String::new(),
        Some(Err(why)) => return format!("\nNo recording was read, {unmarked}: {why}."),
        Some(Ok(recordings)) => recordings,
    };
    let unread = recordings.unread();
    if recordings.is_empty() {
        let why = if unread.is_empty() { String::new() } else { format!(": {unread}") };
        return format!("\nNo recording was read, {unmarked}{why}.");
    }
    let mut closing = String::new();
    let mut unknown = asking.unrun.unknown.take();
    unknown.extend(unheld(&asking.unrun.unrecorded.take()));
    if !unknown.is_empty() {
        closing.push_str(&format!("\nNot every use line was looked up: {}.", unknown.into_iter().collect::<Vec<_>>().join("; ")));
    }
    if (asking.unrun.marked.get() || !closing.is_empty()) && !unread.is_empty() {
        closing.push_str(&format!("\nNot every recording was read: {unread}."));
    }
    closing
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn files_no_recording_holds_are_named_up_to_three_and_counted_past_them() {
        let of = |names: &[&str]| unheld(&names.iter().map(|&name| name.to_owned()).collect());
        assert_eq!(of(&[]), None);
        assert_eq!(of(&["c", "a", "b"]).as_deref(), Some("no recording holds a, b, c"));
        assert_eq!(of(&["d", "c", "a", "b"]).as_deref(), Some("no recording holds a, b, c and 1 more file"));
        assert_eq!(of(&["e", "d", "c", "a", "b"]).as_deref(), Some("no recording holds a, b, c and 2 more files"));
    }
}
