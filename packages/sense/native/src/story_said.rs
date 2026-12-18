//! The stops of a route drawn for what was said at them: the stops something was said at, in the order it was, then one
//! stop for each other place visited, with nothing said. It costs the notes and one pass over the visits, where a whole
//! route builds a stop for every visit and folds them.

// compass: variance-authority.reach.story

use std::rc::Rc;

use rustc_hash::{FxHashMap, FxHashSet};

use crate::story_places::Place;
use crate::story_route::{Stop, Walk, EVALUATING};

/// The stops of `visits` for what `notes` said, a note said at no visit going to `opening`, with the visit each stands on.
pub(crate) fn said_stops(walk: &mut Walk, visits: &[i32], notes: &[(u64, Rc<str>)], opening: &mut Vec<Rc<str>>, total: usize) -> (Vec<Stop>, Vec<usize>) {
    // Each index visited once, with whether a call stood on it or a file loaded through it.
    const CALLED: u8 = 1;
    const LOADED: u8 = 2;
    let mut kinds = vec![0u8; total];
    for entry in visits {
        kinds[(entry & 0x7fff_ffff) as usize] |= if entry & EVALUATING != 0 { LOADED } else { CALLED };
    }
    let mut places: Vec<(usize, Rc<Place>)> = Vec::new();
    for (index, kind) in kinds.iter().enumerate() {
        if *kind == 0 {
            continue;
        }
        let row = walk.row_of(index);
        if kind & LOADED != 0 {
            walk.visit(index, row, true);
        }
        if kind & CALLED != 0 {
            if let Some(place) = walk.visit(index, row, false) {
                places.push((index, place));
            }
        }
    }
    let at_index: FxHashMap<usize, Rc<Place>> = places.iter().cloned().collect();
    let mut stops: Vec<Stop> = Vec::new();
    let mut firsts = Vec::new();
    let mut at: Option<usize> = None;
    for (visited, said) in notes {
        if *visited == 0 || visits.is_empty() {
            opening.push(said.clone());
            continue;
        }
        let last = (*visited as usize).min(visits.len()) - 1;
        if at != Some(last) {
            at = Some(last);
            let entry = visits[last];
            let index = (entry & 0x7fff_ffff) as usize;
            firsts.push(last);
            stops.push(if entry & EVALUATING != 0 {
                Stop::Loaded { loaded: vec![walk.shown[walk.row_of(index)].clone()], said: Some(Vec::new()), time: None, late: false }
            } else {
                Stop::Place { place: at_index[&index].clone(), entered: 0, arms: Vec::new(), said: Some(Vec::new()), time: None }
            });
        }
        let (Stop::Place { said: Some(heard), .. } | Stop::Loaded { said: Some(heard), .. }) = stops.last_mut().unwrap() else { unreachable!() };
        heard.push(said.clone());
    }
    // Then each other place it visited, once, with nothing said: a reader still sees that the case stopped there.
    let mut spoken: FxHashSet<Rc<str>> = stops.iter().filter_map(|stop| match stop {
        Stop::Place { place, .. } => Some(place.at.clone()),
        Stop::Loaded { .. } => None,
    }).collect();
    for (_, place) in places {
        if spoken.insert(place.at.clone()) {
            firsts.push(visits.len().saturating_sub(1));
            stops.push(Stop::Place { place, entered: 0, arms: Vec::new(), said: None, time: None });
        }
    }
    (stops, firsts)
}
