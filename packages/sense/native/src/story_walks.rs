//! The walks `--growth` and `--repeats` make over one story's visits, over the
//! regions of each module the story went through as a [`Tree`].
//!
//! The tape has no exits. `--growth` reads a call as running until its function
//! is entered again; `--repeats` reads a round as running until the next opens,
//! and a loop as left where a region around it or after it in its function is
//! visited.

// compass: variance-authority.reach.story

use rustc_hash::FxHashMap;

use crate::story_amplifiers_napi::written_in_a_call;

/// The bit a visit made while its module evaluated carries: `EVALUATING` in `story-bytes.cts`.
const EVALUATING: i32 = i32::MIN;

/// One module's regions by ordinal, as the record holds them.
pub(crate) struct Tree<'a> {
    pub name: Vec<&'a str>,
    /// The structure inside the declaration: `entry` on a function's own region.
    pub path: Vec<&'a str>,
    pub looped: Vec<bool>,
    /// The region around each, `u32::MAX` on the module's own.
    pub owner: Vec<u32>,
}

impl Tree<'_> {
    fn entry(&self, region: u32) -> bool {
        self.path[region as usize] == "entry"
    }

    /// The entry of the function `region` is in, or the module's own region where it is in none.
    pub fn around(&self, region: u32) -> u32 {
        let mut at = region;
        // A record's owners form a tree; one that loops stops after as many steps as there are regions.
        for _ in 0..self.owner.len() {
            if self.entry(at) || self.owner[at as usize] == u32::MAX {
                break;
            }
            at = self.owner[at as usize];
        }
        at
    }

    /// The entry of the function `region`'s work belongs to: the one it is in, and where that is written in a call, the
    /// function the call is written in, since the call handed the list pays for what its callback does. A callback the
    /// module itself hands over is written in no function, and is its own.
    fn caller_around(&self, region: u32) -> u32 {
        let within = self.around(region);
        let owner = self.owner[within as usize];
        if !self.entry(within) || owner == u32::MAX || !written_in_a_call(self.name[within as usize]) {
            return within;
        }
        let outer = self.caller_around(owner);
        if self.entry(outer) { outer } else { within }
    }

    /// The entry each region's work is charged to as `--growth` reads it, `-1` for none: a comparator's to none, since a
    /// sort compares more often than it has items, whatever it is handed.
    pub fn charged(&self) -> Vec<i32> {
        (0..self.name.len() as u32)
            .map(|region| {
                let comparator = self.name[region as usize].split('/').any(|segment| segment == "sort.arg0" || segment == "toSorted.arg0");
                let within = self.caller_around(region);
                if comparator || !self.entry(within) { -1 } else { within as i32 }
            })
            .collect()
    }

    /// The loops and the callbacks the module holds: each body, the function it is in, and the regions whose visit says
    /// it was left. Regions are numbered as they are written, so one written before the loop and not around it is either
    /// in its condition, seen in every round, or reached again only through a region around it.
    pub fn loops(&self) -> Vec<(u32, u32, Vec<u32>)> {
        let count = self.name.len() as u32;
        let mut held: Vec<Vec<u32>> = vec![Vec::new(); count as usize];
        for region in 0..count {
            held[self.around(region) as usize].push(region);
        }
        let mut loops = Vec::new();
        for region in 0..count {
            let owner = self.owner[region as usize];
            if owner == u32::MAX || !(self.looped[region as usize] || (self.entry(region) && written_in_a_call(self.name[region as usize]))) {
                continue;
            }
            let within = self.around(owner);
            let mut leaves = vec![within];
            let mut each = owner;
            while each != within {
                leaves.push(each);
                each = self.owner[each as usize];
            }
            // Inside the loop is under its coordinate: the same declaration, and a path beneath its own.
            let inside = format!("{}/", self.path[region as usize]);
            let name = self.name[region as usize];
            leaves.extend(held[within as usize].iter().filter(|each| **each > region && !(self.name[**each as usize] == name && self.path[**each as usize].starts_with(&inside))));
            loops.push((region, within, leaves));
        }
        loops
    }
}

/// The calls a story's tape holds that were handed a list: the one at `opens[open]`, the entry it is in, and each region
/// its work went into with the visits it made there, in the order first visited.
#[derive(Debug, Default, PartialEq)]
pub(crate) struct Calls {
    pub open: Vec<u32>,
    pub entry: Vec<u32>,
    /// Where each call's regions end in `regions` and `visits`.
    pub ends: Vec<u32>,
    pub regions: Vec<u32>,
    pub visits: Vec<u32>,
}

/// Each call that `opens`, ascending tape positions of entry visits, starts, closed when its function is entered again,
/// and where `whole` says the tape kept everything, at its end.
pub(crate) fn growth_calls(visits: &[i32], home: &[i32], opens: &[u32], whole: bool) -> Calls {
    let mut calls = Calls::default();
    let mut counts = vec![0u32; home.len()];
    // Each open call by its entry: the open it came from, its regions so far, and when it opened.
    let mut open: FxHashMap<u32, (u32, Vec<u32>, usize)> = FxHashMap::default();
    let mut close = |entry: u32, open: &mut FxHashMap<u32, (u32, Vec<u32>, usize)>, counts: &mut [u32]| {
        let Some((from, touched, _)) = open.remove(&entry) else { return };
        calls.open.push(from);
        calls.entry.push(entry);
        for region in touched {
            calls.regions.push(region);
            calls.visits.push(std::mem::take(&mut counts[region as usize]));
        }
        calls.ends.push(calls.regions.len() as u32);
    };
    let mut next = 0;
    for (at, visit) in visits.iter().enumerate() {
        while next < opens.len() && (opens[next] as usize) < at {
            next += 1;
        }
        if visit & EVALUATING != 0 {
            continue;
        }
        let Some(&entry) = home.get(*visit as usize) else { continue };
        if entry < 0 {
            continue;
        }
        let (visit, entry) = (*visit as u32, entry as u32);
        if visit == entry {
            close(entry, &mut open, &mut counts);
            if opens.get(next).is_some_and(|open| *open as usize == at) {
                open.insert(entry, (next as u32, Vec::new(), at));
            }
            continue;
        }
        if let Some((_, touched, _)) = open.get_mut(&entry) {
            if counts[visit as usize] == 0 {
                touched.push(visit);
            }
            counts[visit as usize] += 1;
        }
    }
    if whole {
        let mut left: Vec<(usize, u32)> = open.iter().map(|(entry, (_, _, at))| (*at, *entry)).collect();
        left.sort_unstable();
        for (_, entry) in left {
            close(entry, &mut open, &mut counts);
        }
    }
    calls
}

/// A loop to read: the region each round opens with, the function it is in, and the regions whose visit says it was left.
pub(crate) struct Loop<'a> {
    pub body: u32,
    pub within: u32,
    pub leaves: &'a [u32],
}

/// The time a loop repeated most: its rounds, the visits every round made, those beyond the first round, and the
/// visits of the shortest and the longest round before the last.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Rounds {
    pub rounds: u32,
    pub same: u32,
    pub again: f64,
    pub fewest: u32,
    pub most: u32,
}

const OPENS: u8 = 1;
const LEAVES: u8 = 2;

/// For each of `loops`, the time it repeated most, where its rounds shared more than the loop itself. A loop is read
/// from one time it is reached to the time it is left.
pub(crate) fn repeated_rounds(visits: &[i32], home: &[u32], loops: &[Loop]) -> Vec<Option<Rounds>> {
    let total = home.len();
    // Where on the tape each function's regions were visited, in order.
    let mut starts = vec![0usize; total + 1];
    let at_home = |visit: i32| (visit & EVALUATING == 0).then(|| home.get(visit as usize).copied()).flatten();
    for visit in visits {
        if let Some(home) = at_home(*visit) {
            starts[home as usize + 1] += 1;
        }
    }
    for region in 0..total {
        starts[region + 1] += starts[region];
    }
    let mut placed = vec![0usize; starts[total]];
    let mut next = starts.clone();
    for (at, visit) in visits.iter().enumerate() {
        if let Some(home) = at_home(*visit) {
            placed[next[home as usize]] = at;
            next[home as usize] += 1;
        }
    }
    let visited = |region: u32| &placed[starts[region as usize]..starts[region as usize + 1]];
    let mut counts = vec![0u32; total];
    let mut role = vec![0u8; total];
    loops
        .iter()
        .map(|each| {
            let mut most: Option<Rounds> = None;
            let mut opened: Vec<usize> = Vec::new();
            let mut left = |end: usize, opened: &mut Vec<usize>, counts: &mut [u32]| {
                if opened.len() > 1 {
                    if let Some(read) = counted(visits, counts, opened, end) {
                        if read.again > most.map_or(0.0, |most| most.again) {
                            most = Some(read);
                        }
                    }
                }
                opened.clear();
            };
            role[each.body as usize] = OPENS;
            for region in each.leaves {
                role[*region as usize] = LEAVES;
            }
            // A callback is kept by a function the test may never enter, and is then no round of it.
            let mut entered = false;
            let other: &[usize] = if home[each.body as usize] == each.within { &[] } else { visited(each.body) };
            for at in in_order(visited(each.within), other) {
                let region = visits[at] as u32;
                if role[region as usize] == LEAVES {
                    left(at, &mut opened, &mut counts);
                    entered |= region == each.within;
                } else if role[region as usize] == OPENS && entered {
                    opened.push(at);
                }
            }
            // The last round ends where the loop is seen to be left, or with the tape: read too long, it adds to
            // `same` only what every other round made as well.
            left(visits.len(), &mut opened, &mut counts);
            role[each.body as usize] = 0;
            for region in each.leaves {
                role[*region as usize] = 0;
            }
            most
        })
        .collect()
}

/// Two ascending lists of positions as one.
fn in_order(one: &[usize], other: &[usize]) -> Vec<usize> {
    let mut merged = Vec::with_capacity(one.len() + other.len());
    let mut from = 0;
    for at in one {
        while from < other.len() && other[from] < *at {
            merged.push(other[from]);
            from += 1;
        }
        merged.push(*at);
    }
    merged.extend_from_slice(&other[from..]);
    merged
}

/// The rounds `opened` began, the last read to `end`, compared by the regions each went into over `counts`, which are
/// left at zero. `None` once the rounds share nothing but the loop itself.
fn counted(visits: &[i32], counts: &mut [u32], opened: &[usize], end: usize) -> Option<Rounds> {
    // What every round so far made, by region, and how many visits that is.
    let mut shared: FxHashMap<u32, u32> = FxHashMap::default();
    let mut order: Vec<u32> = Vec::new();
    let mut same = 0u32;
    let (mut fewest, mut most) = (u32::MAX, 0u32);
    for round in 0..opened.len() {
        let last = round + 1 == opened.len();
        let until = if last { end } else { opened[round + 1] };
        let mut touched: Vec<u32> = Vec::new();
        let mut made = 0u32;
        let mut missing = same;
        // The last round is read only until it has made all the others share: its own length is not known.
        let mut at = opened[round];
        while at < until && !(last && missing == 0) {
            let visit = visits[at];
            at += 1;
            if visit & EVALUATING != 0 {
                continue;
            }
            let visit = visit as u32;
            made += 1;
            if counts[visit as usize] == 0 {
                touched.push(visit);
            }
            counts[visit as usize] += 1;
            if last && counts[visit as usize] <= shared.get(&visit).copied().unwrap_or(0) {
                missing = missing.saturating_sub(1);
            }
        }
        if !last {
            fewest = fewest.min(made);
            most = most.max(made);
        }
        if round == 0 {
            for region in &touched {
                shared.insert(*region, counts[*region as usize]);
                order.push(*region);
            }
        } else {
            // Kept at nothing, a long first round would be walked again by every short one after it.
            order.retain(|region| {
                let times = shared[region];
                let kept = times.min(counts[*region as usize]);
                if kept == 0 {
                    shared.remove(region);
                    return false;
                }
                shared.insert(*region, kept);
                true
            });
        }
        for region in touched {
            counts[region as usize] = 0;
        }
        same = shared.values().sum();
        if same < 2 {
            return None;
        }
    }
    Some(Rounds { rounds: opened.len() as u32, same, again: f64::from(same) * (opened.len() - 1) as f64, fewest, most })
}

#[cfg(test)]
#[path = "story_walks_tests.rs"]
mod tests;
