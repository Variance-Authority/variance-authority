//! Where a held module's regions stand among a cut of it recorded now, and
//! where their cases land over the edit between the two texts.
//!
//! A region the edit's `-U0` hunks leave whole keeps its cases at the lines
//! the hunks place it. A touched one keeps them only where the edit's reading
//! spares its kind; where it does not, they ran another text there and are
//! overwritten. A region with no seat pairs by address where both cuts
//! numbered their regions alike, and otherwise takes what the region around
//! it took.

use std::cmp::Reverse;

use rustc_hash::{FxHashMap, FxHashSet};

use crate::journey_record::{Block, NO_OWNER};
use crate::line_map::LineMap;
use crate::record_coverage_address::{addressed_alike, same_numbering};
use crate::record_coverage_recut::spares;

/// A region with no line of any file.
const NO_LINE: u32 = 0;

/// What an edit did to a module: its line map, and the selector's reading of the
/// two texts, absent where no module reader claims the file.
#[derive(Clone, Debug, Default)]
pub(crate) struct Edit {
    pub lines: LineMap,
    pub reading: Option<String>,
}

/// Whether an edit of `lines` read as `reading` reaches a region of `kind` it
/// did not leave whole; a text the edit left whole runs as it did.
fn edit_reaches(lines: &LineMap, reading: Option<&str>, kind: &str) -> bool {
    !spares(if lines.is_unchanged() { Some("none") } else { reading }, kind)
}

/// The lines an edit leaves a region at when it stays whole there, or `None`
/// when the edit touched it.
fn stays(lines: &LineMap, start: i64, end: i64) -> Option<(i64, i64)> {
    if start == i64::from(NO_LINE) {
        return Some((start, end));
    }
    match lines.place(start, end) {
        Some((start, end, false)) => Some((start, end)),
        _ => None,
    }
}

/// The lines a region of `kind` stands at after an edit that left it running
/// as it did: whole, or touched where the reading spares its kind. `None` when
/// the edit reached it. A spared region whose every line is gone keeps its own.
pub(crate) fn runs_on(lines: &LineMap, reading: Option<&str>, kind: &str, start: i64, end: i64) -> Option<(i64, i64)> {
    if let Some(whole) = stays(lines, start, end) {
        return Some(whole);
    }
    if edit_reaches(lines, reading, kind) {
        return None;
    }
    Some(lines.place(start, end).map_or((start, end), |(start, end, _)| (start, end)))
}

/// Where the cases a held cut held land in a recorded cut of it.
#[derive(Debug, PartialEq, Eq)]
pub(crate) struct Pairing {
    /// Per recorded region, the held region its cases carry from, or -1.
    pub lands: Vec<i32>,
    /// Whether a recorded region stands for no held one, and takes what the region around it took.
    pub inherits: Vec<bool>,
    /// Per recorded region the edit reached, the held region whose cases would
    /// have landed there, or -1.
    pub overwrote: Vec<i32>,
    /// The held regions whose cases neither of the above places — deleted,
    /// commented out by lines around them, or their address stands for another
    /// region now — each with the recorded region the nearest held one around
    /// it was placed at, whose text the edit therefore changed.
    pub displaced: Vec<(usize, usize)>,
    /// The edit could not be read: every held case ran another text everywhere.
    pub unread: bool,
}

fn address(block: &Block) -> (String, String) {
    (block.name.clone(), block.path.clone())
}

/// What names a region in every record of its module: its name and structural path, and which of the module's regions
/// of both it is.
pub(crate) type Address = ((String, String), u32);

/// The address of the next region of a module, whose earlier ones `seen` counted, `regionAddress` in `carried-rows.ts`.
pub(crate) fn region_address(name: &str, path: &str, seen: &mut FxHashMap<(String, String), u32>) -> Address {
    address_key((name.to_owned(), path.to_owned()), seen)
}

/// The n-th occurrence of `address` among those `seen` counted.
fn address_key<K: std::hash::Hash + Eq + Clone>(address: K, seen: &mut FxHashMap<K, u32>) -> (K, u32) {
    let nth = seen.entry(address.clone()).or_default();
    *nth += 1;
    (address, *nth)
}

/// Where each recorded region takes its cases from among `held`: the held
/// region the edit left alone at its lines, else the one at its address or
/// what the region around it took, landing where the edit's reading spares
/// its kind and overwritten where it does not. Without `change`, nothing lands.
// FIXME: the snapshot's `carried` in `record_coverage_recut.rs` pairs rows
// across an edit by the same rule, except that it seats by address first and
// withholds a disputed one; the two should share one pairing. `matchedThrough` in
// `paired-regions.ts` pairs a third way, over the whole edit since its base, so
// among siblings of one name a mark set here can stand beside the region it
// reads, and it reads marks for the whole module.
pub(crate) fn landed_through(held: &[Block], recorded: &[Block], owners: Option<&[u32]>, change: Option<&Edit>) -> Pairing {
    let mut lands = vec![-1; recorded.len()];
    let mut inherits = vec![false; recorded.len()];
    let mut overwrote = vec![-1; recorded.len()];
    let Some(change) = change else { return Pairing { lands, inherits, overwrote, displaced: Vec::new(), unread: true } };
    let mut seats: FxHashMap<(&str, i64, i64), Vec<i32>> = FxHashMap::default();
    for (at, block) in held.iter().enumerate() {
        if let Some((start, end)) = stays(&change.lines, i64::from(block.start_line), i64::from(block.end_line)) {
            seats.entry((block.kind.as_str(), start, end)).or_default().push(at as i32);
        }
    }
    let mut taken: FxHashMap<(&str, i64, i64), usize> = FxHashMap::default();
    let seated: Vec<i32> = recorded
        .iter()
        .map(|block| {
            let key = (block.kind.as_str(), i64::from(block.start_line), i64::from(block.end_line));
            let nth = taken.entry(key).or_default();
            let found = seats.get(&key).and_then(|at| at.get(*nth)).copied().unwrap_or(-1);
            *nth += 1;
            found
        })
        .collect();
    let occupied: FxHashSet<i32> = seated.iter().copied().filter(|from| *from >= 0).collect();
    let top = held.iter().position(|block| block.kind == "module");
    // A cut the edit left at its lines seats every region, and takes no address apart.
    let by_address = recorded.iter().enumerate().any(|(at, block)| seated[at] < 0 && !(top.is_some() && block.kind == "module"));
    let addresses = by_address.then(|| {
        let alike = addressed_alike(held.iter().map(address), recorded.iter().map(address));
        let mut held_seen = FxHashMap::default();
        let mut addressed = FxHashMap::default();
        for (at, block) in held.iter().enumerate() {
            addressed.insert(region_address(&block.name, &block.path, &mut held_seen), at);
        }
        let mut seen = FxHashMap::default();
        let found: Vec<Option<usize>> = recorded
            .iter()
            .map(|block| {
                let key = region_address(&block.name, &block.path, &mut seen);
                if alike(&block.name, &block.path) { addressed.get(&key).copied() } else { None }
            })
            .collect();
        found
    });
    let mut decided = vec![-1_i32; recorded.len()];
    for (at, block) in recorded.iter().enumerate() {
        if seated[at] >= 0 {
            (decided[at], lands[at]) = (seated[at], seated[at]);
            continue;
        }
        let was = match top {
            Some(top) if block.kind == "module" => Some(top),
            _ => addresses.as_ref().and_then(|found| found[at]),
        };
        let owner = owners.and_then(|owners| owners.get(at)).copied().unwrap_or(NO_OWNER);
        decided[at] = match was {
            Some(was) if !occupied.contains(&(was as i32)) && held[was].kind == block.kind => was as i32,
            _ if owner == NO_OWNER => -1,
            _ => {
                inherits[at] = true;
                decided.get(owner as usize).copied().unwrap_or(-1)
            }
        };
        if edit_reaches(&change.lines, change.reading.as_deref(), &block.kind) {
            overwrote[at] = decided[at];
        } else {
            lands[at] = decided[at];
        }
    }
    // An owner is decided before the regions that inherit from it, so the first
    // recorded region a held one is placed at is its own.
    let mut placed: FxHashMap<usize, usize> = FxHashMap::default();
    for (at, from) in decided.iter().enumerate().filter(|(_, from)| **from >= 0) {
        placed.entry(*from as usize).or_insert(at);
    }
    let displaced = around_each(held, &placed);
    Pairing { lands, inherits, overwrote, displaced, unread: false }
}

/// Each held region `placed` does not name, ascending, with where the smallest
/// region of `held` around it was placed, among those it does name. A module is
/// around every region, and the last resort; of two regions as long, the later
/// is the inner one.
///
/// One pass by ascending start: the regions that start at or before the one
/// asked about are in `least`, a Fenwick tree from the furthest end to the
/// nearest that holds the smallest of each range, so a region costs the
/// logarithm of the cut and not the cut.
fn around_each(held: &[Block], placed: &FxHashMap<usize, usize>) -> Vec<(usize, usize)> {
    const NONE: (u32, Reverse<usize>) = (u32::MAX, Reverse(0));
    let size = |at: usize| (held[at].end_line - held[at].start_line, Reverse(at));
    let module = placed.keys().copied().filter(|at| held[*at].kind == "module").min_by_key(|at| size(*at));
    let by_start = |mut at: Vec<usize>| {
        at.sort_unstable_by_key(|at| held[*at].start_line);
        at
    };
    let standing = by_start(placed.keys().copied().filter(|at| held[*at].kind != "module" && held[*at].start_line != NO_LINE).collect());
    let mut ends: Vec<u32> = standing.iter().map(|at| held[*at].end_line).collect();
    ends.sort_unstable();
    ends.dedup();
    // How many ends stand at `line` or after it.
    let from_last = |line: u32| ends.len() - ends.partition_point(|end| *end < line);
    let mut least = vec![NONE; ends.len() + 1];
    let mut next = standing.into_iter().peekable();
    let mut displaced = Vec::new();
    for inner in by_start((0..held.len()).filter(|at| !placed.contains_key(at)).collect()) {
        while let Some(at) = next.next_if(|at| held[*at].start_line <= held[inner].start_line) {
            let mut slot = from_last(held[at].end_line);
            while slot < least.len() {
                least[slot] = least[slot].min(size(at));
                slot += slot & slot.wrapping_neg();
            }
        }
        let (mut slot, mut nearest) = (from_last(held[inner].end_line), NONE);
        while slot > 0 {
            nearest = nearest.min(least[slot]);
            slot &= slot - 1;
        }
        let around = if nearest == NONE { module } else { Some(nearest.1 .0) };
        displaced.extend(around.map(|around| (inner, placed[&around])));
    }
    displaced.sort_unstable();
    displaced
}

/// For each recorded region, the held region of the same cut it stands for,
/// or -1: by address, and by lines among siblings the cuts hold a different
/// number of times.
pub(crate) fn landing_of(recorded: &[Block], before: &[Block]) -> Vec<i32> {
    let counts = |blocks: &[Block]| {
        let mut counts: FxHashMap<(String, String), u32> = FxHashMap::default();
        for block in blocks {
            *counts.entry(address(block)).or_default() += 1;
        }
        counts
    };
    let (held_count, recorded_count) = (counts(before), counts(recorded));
    let key_of = |block: &Block, seen: &mut FxHashMap<(String, String, Option<(u32, u32)>), u32>| {
        let address = address(block);
        let lines = (held_count.get(&address) != recorded_count.get(&address)).then_some((block.start_line, block.end_line));
        address_key((address.0, address.1, lines), seen)
    };
    let mut seen = FxHashMap::default();
    let mut held_at = FxHashMap::default();
    for (at, block) in before.iter().enumerate() {
        held_at.insert(key_of(block, &mut seen), at);
    }
    seen.clear();
    recorded
        .iter()
        .map(|block| match held_at.get(&key_of(block, &mut seen)) {
            Some(at) if before[*at].kind == block.kind => *at as i32,
            _ => -1,
        })
        .collect()
}

/// Each held region a recorded one lands on, and the recorded one, ascending by held region.
fn landed_on(held: &[Block], recorded: &[Block]) -> Vec<(usize, usize)> {
    let mut to = FxHashMap::default();
    for (block, from) in landing_of(recorded, held).into_iter().enumerate() {
        if from >= 0 {
            to.insert(from as usize, block);
        }
    }
    let mut pairs: Vec<(usize, usize)> = to.into_iter().collect();
    pairs.sort_unstable();
    pairs
}

/// Whether `held` was cut at the text `recorded` was: every region both hold
/// an address for stands at the same lines in each.
pub(crate) fn cut_alike(held: &[Block], recorded: &[Block]) -> bool {
    landed_on(held, recorded)
        .into_iter()
        .all(|(from, block)| held[from].start_line == recorded[block].start_line && held[from].end_line == recorded[block].end_line)
}

/// Whether a case index's cut of a module stands at other text than a
/// snapshot's: not one cut of one text, and either a region both hold stands
/// at other lines, or both hold regions and share no address, since one text
/// cuts one set of addresses.
pub(crate) fn cut_apart(index: &[Block], snapshot: &[Block]) -> bool {
    let same = index.len() == snapshot.len()
        && index.iter().zip(snapshot).all(|(one, other)| {
            one.start_line == other.start_line && one.end_line == other.end_line && one.kind == other.kind && one.name == other.name && one.path == other.path
        });
    !same && (!cut_alike(index, snapshot) || (!index.is_empty() && !snapshot.is_empty() && landed_on(index, snapshot).is_empty()))
}

/// How `held` reads at the lines `recorded` stands its regions on.
#[derive(Debug, PartialEq, Eq)]
pub(crate) enum Relined {
    /// Cut at the same text: `held` as it is.
    Same,
    /// Each kept held region, ascending, with the recorded region whose lines it takes.
    Kept(Vec<(usize, usize)>),
}

/// `held` at the lines `recorded` stands on, or `None` where `held` was cut at
/// another text whose numbering differs and cannot be carried onto this one.
pub(crate) fn relined(held: &[Block], recorded: &[Block]) -> Option<Relined> {
    if cut_alike(held, recorded) {
        return Some(Relined::Same);
    }
    if !same_numbering(held.iter().map(address), recorded.iter().map(address)) {
        return None;
    }
    Some(Relined::Kept(landed_on(held, recorded)))
}

/// Whether a held region went unmatched among siblings the two cuts hold a
/// different number of times.
pub(crate) fn strayed(held: &[Block], recorded: &[Block]) -> bool {
    let matched: FxHashSet<i32> = landing_of(recorded, held).into_iter().collect();
    let counts = |blocks: &[Block]| {
        let mut counts: FxHashMap<(String, String), u32> = FxHashMap::default();
        for block in blocks {
            *counts.entry(address(block)).or_default() += 1;
        }
        counts
    };
    let (held_count, recorded_count) = (counts(held), counts(recorded));
    held.iter().enumerate().any(|(at, block)| {
        let address = address(block);
        !matched.contains(&(at as i32)) && recorded_count.contains_key(&address) && held_count.get(&address) != recorded_count.get(&address)
    })
}

#[cfg(test)]
#[path = "case_layer_landing_tests.rs"]
mod tests;
