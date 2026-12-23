//! What a `uses` answer says of the use lines it prints that no recorded case
//! ran. A line a case ran is not mentioned, so an answer whose uses all ran
//! reads as it would without a recording.

// compass: variance-authority.report.agent-surface

use std::cell::{OnceCell, RefCell};
use std::collections::{BTreeMap, BTreeSet, HashMap};

use crate::help_symbol_rows::Site;
use crate::help_usage::kind_of;
use crate::unrun_lines::{Held, Recordings};

use super::{list, site_line, Asking};

/// The recordings one answer read, opened at the first source use it prints, and the lines they do not hold.
#[derive(Default)]
pub(crate) struct Unrun {
    recordings: OnceCell<Result<Recordings, String>>,
    unrecorded: RefCell<BTreeSet<(String, u32)>>,
    unread: RefCell<BTreeSet<String>>,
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
        site.lines.unwrap_or_default().iter().take(limit).copied().collect()
    };
    let rows: Vec<_> = shown.iter().map(|site| (site.at, used(site))).collect();
    let held = held(asking, &rows);
    rows.iter().map(|(at, lines)| said(&held, at, lines).iter().map(|clause| format!("; {clause}")).collect()).collect()
}

/// What is said of `lines` of the one file `at`, under a list of them.
pub(super) fn sentences(asking: &Asking<'_>, at: &str, lines: &[u32]) -> Vec<String> {
    if kind_of(at) != "source" { return Vec::new() }
    let said = said(&held(asking, &[(at, lines.to_vec())]), at, lines);
    said.iter().map(|clause| format!("  {}{}.", clause[..1].to_uppercase(), &clause[1..])).collect()
}

fn said(held: &HashMap<(&str, u32), Held>, at: &str, lines: &[u32]) -> Vec<String> {
    let which = |state: Held| -> Vec<String> { lines.iter().filter(|&&line| held.get(&(at, line)) == Some(&state)).map(u32::to_string).collect() };
    let mut clauses = Vec::new();
    match which(Held::Unrun).as_slice() {
        [] => {}
        [line] => clauses.push(format!("no case ran line {line}")),
        unrun => clauses.push(format!("no case ran lines {}", unrun.join(", "))),
    }
    match which(Held::Hole).as_slice() {
        [] => {}
        [line] => clauses.push(format!("line {line} is a hole: a case that could have reached it stopped first")),
        holes => clauses.push(format!("lines {} are holes: a case that could have reached them stopped first", holes.join(", "))),
    }
    clauses
}

fn held<'l>(asking: &Asking<'_>, rows: &[(&'l str, Vec<u32>)]) -> HashMap<(&'l str, u32), Held> {
    let mut lines: BTreeMap<&str, Vec<u32>> = BTreeMap::new();
    for (at, used) in rows.iter().filter(|(_, used)| !used.is_empty()) { lines.entry(at).or_default().extend(used); }
    if lines.is_empty() { return HashMap::new() }
    let Ok(recordings) = asking.unrun.recordings.get_or_init(|| Recordings::open(asking.root)) else { return HashMap::new() };
    if recordings.is_empty() { return HashMap::new() }
    match recordings.held(&lines) {
        Ok(held) => {
            asking.unrun.unrecorded.borrow_mut().extend(held.iter().filter(|(_, held)| **held == Held::Unrecorded).map(|((at, line), _)| ((*at).to_owned(), *line)));
            held
        }
        Err(why) => {
            asking.unrun.unread.borrow_mut().insert(why);
            HashMap::new()
        }
    }
}

/// What closes the answer: the use lines no recording holds, and why a recording was not read.
pub(super) fn closing(asking: &Asking<'_>) -> String {
    let unmarked = "so no line is marked as unrun";
    let recordings = match asking.unrun.recordings.get() {
        None => return String::new(),
        Some(Err(why)) => return format!("\nNo recording was read, {unmarked}: {why}."),
        Some(Ok(recordings)) => recordings,
    };
    let mut unread = asking.unrun.unread.take();
    unread.extend(recordings.unread.iter().cloned());
    let why: Vec<_> = unread.into_iter().collect();
    if recordings.is_empty() {
        let why = if why.is_empty() { String::new() } else { format!(": {}", why.join("; ")) };
        return format!("\nNo recording was read, {unmarked}{why}.");
    }
    let mut closing: String = why.iter().map(|why| format!("\nNot every recording was read: {why}.")).collect();
    let unrecorded = asking.unrun.unrecorded.borrow();
    if !unrecorded.is_empty() {
        let limit = asking.shown();
        let shown: Vec<_> = unrecorded.iter().take(limit).map(|(at, line)| format!("{at}:{line}")).collect();
        let more = if unrecorded.len() > limit { format!(" and {} more", unrecorded.len() - limit) } else { String::new() };
        closing.push_str(&format!("\nNot in the recording: {}{more}.", shown.join(", ")));
    }
    closing
}
