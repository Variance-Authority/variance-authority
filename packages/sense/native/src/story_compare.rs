//! Sets of readings compared: what some sides do every time and the rest never do.
//!
//! A difference between two readings is no answer by itself: async work finishes in another order on every run, so two
//! readings of a case that passed both times already differ. It becomes one when it holds on every reading of some sides
//! and on none of the rest. So a side is a set of readings, and three things are compared: where (a region every reading
//! of some sides went into and none of the rest did), what was said (a note the same way), and in what order (two
//! moments every side reaches, each side in one order every time, not every side in the same one). Everything that
//! differs within a side as well is counted as unsteady and left out. `compareReadings` in `story/compare.ts` asks it
//! through [`crate::story_compare_napi`]; what crosses is the bounded answer, never a visit.

// compass: variance-authority.reach.story

use rustc_hash::FxHashSet;
use serde_json::{json, Map, Value};

use crate::story_compare_read::{left_out_files, read_reading, Moment, Names, Ordered, PlaceDifference, Read, Reading};
use crate::story_places::{in_checkout, Place};

/// One side of a comparison: what to call it, and its readings.
pub(crate) struct Side {
    pub name: String,
    pub readings: Vec<Reading>,
}

/// Compare two sides or more, in the order given; the first side's case names the comparison. The answer is the
/// `Comparison` of `story/compare.ts`, its fields in the order and presence that type gives them.
pub(crate) fn compare(root: &str, sides: &[Side]) -> Value {
    let all: Vec<&Reading> = sides.iter().flat_map(|side| &side.readings).collect();
    // What ran before a case is a difference between readings of one case, and between different cases only their
    // places in the file.
    let cases: FxHashSet<(&str, &str)> = all.iter().map(|reading| (reading.told.file.as_str(), reading.told.name.as_str())).collect();
    let before = cases.len() == 1;
    let unmatched = left_out_files(root, &all, before);
    let mut names = Names::default();
    let reads: Vec<Vec<Read>> = sides.iter().map(|side| side.readings.iter().map(|reading| read_reading(root, reading, &mut names, before, &unmatched)).collect()).collect();

    let places = steady(&reads, |read| &read.regions);
    let said = steady(&reads, |read| &read.said);
    let (differing, unsteady_order) = ordered_pairs(&reads);
    let mut groups: Vec<&Vec<usize>> = places.0.iter().chain(&said.0).map(|(group, _)| group).collect();
    groups.sort();
    groups.dedup();
    let named = |positions: &mut dyn Iterator<Item = usize>| -> Vec<Value> { positions.map(|at| Value::from(sides[at].name.as_str())).collect() };
    let held = |of: &[(Vec<usize>, Vec<u32>)], group: &Vec<usize>| of.iter().find(|(each, _)| each == group).map(|(_, keys)| keys.clone()).unwrap_or_default();

    let only: Vec<Value> = groups
        .iter()
        .map(|group| {
            let mut only = Map::new();
            only.insert("sides".into(), Value::Array(named(&mut group.iter().copied())));
            only.insert("places".into(), held(&places.0, group).iter().map(|key| difference(&names.places[key])).collect());
            only.insert("said".into(), held(&said.0, group).iter().map(|key| Value::from(names.said_text[*key as usize].as_str())).collect());
            Value::Object(only)
        })
        .collect();
    let orders: Vec<Value> = differing
        .iter()
        .map(|((first, then), before)| {
            let after = (0..sides.len()).filter(|at| !before.contains(at));
            json!({
                "pair": [moment(&names.moment[*first as usize]), moment(&names.moment[*then as usize])],
                "before": named(&mut before.iter().copied()),
                "after": named(&mut after.into_iter()),
            })
        })
        .collect();
    let mut left_out: Vec<String> = unmatched.into_iter().collect();
    left_out.sort_by(|one, two| crate::order::code_unit(one, two));
    let case = all.first().map(|reading| &reading.told);
    json!({
        "file": case.map_or_else(String::new, |told| in_checkout(root, &told.file)),
        "name": case.map_or("", |told| told.name.as_str()),
        "sides": sides.iter().map(|side| json!({
            "name": side.name,
            "readings": side.readings.len(),
            "stopped": side.readings.iter().filter(|reading| reading.told.stopped == Some(true)).count(),
        })).collect::<Vec<_>>(),
        "only": only,
        "orders": orders,
        "unsteady": { "places": places.1.len(), "said": said.1.len(), "order": unsteady_order },
        "leftOut": left_out,
        "incomplete": all.iter().filter(|reading| reading.told.lost_some).count(),
        "single": reads.iter().any(|side| side.len() < 2),
    })
}

/// A place as `Place` in `story/entries.ts` spells it.
fn place(place: &Place) -> Value {
    let mut out = Map::new();
    out.insert("file".into(), Value::from(&*place.file));
    out.insert("name".into(), Value::from(&*place.name));
    out.insert("kind".into(), Value::from(&*place.kind));
    out.insert("at".into(), Value::from(&*place.at));
    if let Some((start, end)) = place.lines {
        out.insert("startLine".into(), Value::from(start));
        out.insert("endLine".into(), Value::from(crate::story_js::end_line(end)));
    }
    Value::Object(out)
}

/// A region's difference as `PlaceDifference` in `story/compare.ts` spells it.
fn difference(difference: &PlaceDifference) -> Value {
    let mut out = Map::new();
    out.insert("place".into(), place(&difference.place));
    out.insert("path".into(), Value::from(difference.path.as_str()));
    if let Some(at) = &difference.at {
        out.insert("at".into(), Value::from(&**at));
    }
    if let Some((start, end)) = difference.lines {
        out.insert("startLine".into(), Value::from(start));
        out.insert("endLine".into(), Value::from(crate::story_js::end_line(end)));
    }
    if let Some(line) = difference.construct_line {
        out.insert("constructLine".into(), Value::from(line));
    }
    Value::Object(out)
}

fn moment(moment: &Moment) -> Value {
    match moment {
        Moment::Place(at) => json!({ "place": place(at) }),
        Moment::Loaded(file) => json!({ "loaded": &**file }),
        Moment::Said(text) => json!({ "said": text }),
    }
}

/// What every reading of some sides has and no reading of the rest, by the positions of the sides that hold it, in the
/// order each set of sides was first met; and the things some side has on some of its readings only, as first met. What every
/// side holds is no difference. A group's keys come in the order the readings first reached them.
pub(crate) fn steady<R>(sides: &[Vec<R>], of: impl Fn(&R) -> &Ordered) -> (Vec<(Vec<usize>, Vec<u32>)>, Vec<u32>) {
    let mut held: Vec<(Vec<usize>, Vec<u32>)> = Vec::new();
    let mut unsteady = Vec::new();
    let mut seen: FxHashSet<u32> = FxHashSet::default();
    for key in sides.iter().flatten().flat_map(|read| of(read).order.iter().copied()) {
        if !seen.insert(key) {
            continue;
        }
        let counts: Vec<usize> = sides.iter().map(|reads| reads.iter().filter(|read| of(read).set.contains(&key)).count()).collect();
        if counts.iter().zip(sides).any(|(count, reads)| *count > 0 && *count < reads.len()) {
            unsteady.push(key);
            continue;
        }
        let holders: Vec<usize> = (0..sides.len()).filter(|at| counts[*at] > 0).collect();
        if holders.len() == sides.len() {
            continue;
        }
        match held.iter_mut().find(|(group, _)| *group == holders) {
            Some((_, keys)) => keys.push(key),
            None => held.push((holders, vec![key])),
        }
    }
    (held, unsteady)
}

/// A pair of moments, and the positions of the sides that reach the first of it first.
type Differing = ((u32, u32), Vec<usize>);

/// Pairs of moments every reading reaches, in an order each side holds on every reading and not every side the same,
/// first in the order the first reading reached the earlier of the two; and how many pairs changed order between
/// readings of one side. Two moments of a page case reached in two frames under one test line have no order: the story
/// holds the order their drains reached the runner in, so no reading compares them.
pub(crate) fn ordered_pairs(sides: &[Vec<Read>]) -> (Vec<Differing>, usize) {
    let all: Vec<&Read> = sides.iter().flatten().collect();
    let Some(newest) = all.first() else { return (Vec::new(), 0) };
    let mut moments: Vec<(i64, u32)> = newest.first.iter().filter(|(key, _)| all.iter().all(|read| read.first.contains_key(key))).map(|(key, tick)| (*tick, *key)).collect();
    // Each moment's first arrival is a tick of its own, so the order is whole.
    moments.sort_unstable();
    let ahead = |read: &Read, one: u32, two: u32| -> Option<bool> {
        if let Some(realms) = &read.realms {
            if let (Some(left), Some(right)) = (realms.get(&one), realms.get(&two)) {
                if left.0 != right.0 && left.1 == right.1 {
                    return None;
                }
            }
        }
        Some(read.first[&one] < read.first[&two])
    };
    let mut differing = Vec::new();
    let mut unsteady = 0;
    let mut held: Vec<Option<bool>> = vec![None; sides.len()];
    for at in 0..moments.len() {
        'pairs: for next in at + 1..moments.len() {
            let (one, two) = (moments[at].1, moments[next].1);
            for (side, reads) in sides.iter().enumerate() {
                let mut lead: Option<Option<bool>> = None;
                let mut steady = true;
                for read in reads {
                    let Some(ahead) = ahead(read, one, two) else { continue 'pairs };
                    match lead {
                        None => lead = Some(Some(ahead)),
                        Some(Some(first)) if first != ahead => steady = false,
                        _ => {}
                    }
                }
                held[side] = if steady { lead.flatten() } else { None };
            }
            if held.iter().any(Option::is_none) {
                unsteady += 1;
            } else if held.iter().any(|lead| *lead == Some(false)) {
                differing.push(((one, two), (0..sides.len()).filter(|side| held[*side] == Some(true)).collect()));
            }
        }
    }
    (differing, unsteady)
}

#[cfg(test)]
#[path = "story_compare_fixtures.rs"]
mod fixtures;
#[cfg(test)]
#[path = "story_compare_tests.rs"]
mod tests;
#[cfg(test)]
#[path = "story_compare_left_out_tests.rs"]
mod left_out_tests;
