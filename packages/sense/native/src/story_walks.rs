//! The walks `--growth` and `--repeats` make over one story's visits, over the
//! regions of each module the story went through as a
//! [`crate::story_regions::Tree`].
//!
//! The tape has no exits. `--growth` reads a call as the stack walk of
//! `--amplifiers` does, from its entry to its inferred return; `--repeats` reads
//! a round as running until the next opens, and a loop as left where a region
//! around it or after it in its function is visited.

// compass: variance-authority.reach.story

use rustc_hash::FxHashMap;

use crate::story_amplifiers::{walk_charging, Place, Shape};

/// The bit a visit made while its module evaluated carries: `EVALUATING` in `story-bytes.cts`.
const EVALUATING: i32 = i32::MIN;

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

/// Each call that `opens`, ascending tape positions of entry visits, starts, as the stack walk
/// ([`crate::story_amplifiers::walk_charging`]) reads `visits` over `places` and `shapes`: the visits charged to it, by
/// region in the order first visited. The entry visit is the call itself, not work it did. A call of the same function
/// made inside it, at any depth, is part of its work: its visits, its entry included, count in the outer call too. A
/// call the tape ended before it returned is read only where `whole` says the tape kept everything.
pub(crate) fn growth_calls(visits: &[i32], returns: &[(usize, u32)], places: &[Option<Place>], shapes: &[Shape], opens: &[u32], whole: bool) -> Calls {
    let function_at = |at: u32| visits.get(at as usize).filter(|visit| *visit & EVALUATING == 0).and_then(|visit| places.get(*visit as u32 as usize).copied().flatten());
    let mut wanted = vec![false; shapes.len()];
    for place in opens.iter().filter_map(|at| function_at(*at)).filter(|place| place.entry) {
        wanted[place.function as usize] = true;
    }
    // Each wanted call's regions: the region, its visits, and where it was first visited.
    let mut own: FxHashMap<usize, Vec<(u32, u32, usize)>> = FxHashMap::default();
    let (_, calls) = walk_charging(visits, returns, places, shapes, |calls, call, at| {
        let made = &calls[call];
        if !wanted[made.function as usize] || at == made.start {
            return;
        }
        let region = visits[at] as u32;
        let regions = own.entry(call).or_default();
        match regions.iter_mut().find(|(each, _, _)| *each == region) {
            Some((_, count, _)) => *count += 1,
            None => regions.push((region, 1, at)),
        }
    });
    // Each call's newest enclosing call of its function: the calls are in the order they began, and one ends before the
    // next of its function begins unless that one is inside it.
    let mut outer = vec![None; calls.len()];
    let mut open: FxHashMap<u32, Vec<usize>> = FxHashMap::default();
    for (index, call) in calls.iter().enumerate().filter(|(_, call)| wanted[call.function as usize]) {
        let enclosing = open.entry(call.function).or_default();
        while enclosing.last().is_some_and(|last| calls[*last].end <= call.start) {
            enclosing.pop();
        }
        outer[index] = enclosing.last().copied();
        enclosing.push(index);
    }
    let mut whole_of: FxHashMap<usize, Vec<(u32, u32, usize)>> = FxHashMap::default();
    let mut kept = Vec::new();
    for index in (0..calls.len()).rev() {
        let mut regions = own.remove(&index).unwrap_or_default();
        if let Some(inner) = whole_of.remove(&index) {
            for (region, count, first) in inner {
                match regions.iter_mut().find(|(each, _, _)| *each == region) {
                    Some(mine) => (mine.1, mine.2) = (mine.1 + count, mine.2.min(first)),
                    None => regions.push((region, count, first)),
                }
            }
        }
        regions.sort_by_key(|(_, _, first)| *first);
        if let Some(enclosing) = outer[index] {
            let call = &calls[index];
            let into = whole_of.entry(enclosing).or_default();
            into.push((visits[call.start] as u32, 1, call.start));
            into.extend(regions.iter().copied());
        }
        if let Ok(open) = opens.binary_search(&(calls[index].start as u32)) {
            if calls[index].closed || whole {
                kept.push((open, calls[index].start, regions));
            }
        }
    }
    let mut read = Calls::default();
    for (open, start, regions) in kept.into_iter().rev() {
        read.open.push(open as u32);
        read.entry.push(visits[start] as u32);
        for (region, count, _) in regions {
            read.regions.push(region);
            read.visits.push(count);
        }
        read.ends.push(read.regions.len() as u32);
    }
    read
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
