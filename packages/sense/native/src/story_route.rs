//! A story read as a route: the declarations one case went through, in order, at the grain of a declaration. A run of
//! visits inside one declaration is one stop, a run made while modules were evaluating is one `loaded` stop naming the
//! files, and a loop is drawn once ([`crate::story_fold`]). What happened inside a stop is carried on it: how many times
//! the declaration was entered, every other region it went into with how many times, what the code said there, and
//! when it ran where the story was stamped. `untaken` lists each arm of a declaration on the route that no visit
//! reached. A row the record beside the story does not hold is still on the route, as its file, and is `unresolved`.

// compass: variance-authority.reach.story

use std::rc::Rc;

use rustc_hash::{FxHashMap, FxHashSet};
use serde_json::Value;

use crate::story_file::Story;
use crate::story_fold::{fold_steps, Step};
use crate::story_places::{code_unit_order, in_checkout, places_of, Place, Placed, Region};

/// A visit made while a module was evaluating: the sign bit, `EVALUATING` in `story-bytes.cts`.
pub(crate) const EVALUATING: i32 = i32::MIN;

/// When a step ran, in milliseconds since the epoch, and the time to the next recorded step where there is one.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Timing {
    pub at: f64,
    pub leg: Option<f64>,
    pub crossed: bool,
}

/// A region inside a declaration that a stop went into, and how many times.
#[derive(Clone, Debug, PartialEq)]
pub(crate) struct Arm {
    pub path: Rc<str>,
    pub at: Rc<str>,
    pub lines: Option<(u32, u32)>,
    pub times: u64,
}

/// One stop on a route: a declaration, or modules evaluated one inside another.
#[derive(Clone, Debug, PartialEq)]
pub(crate) enum Stop {
    Place { place: Rc<Place>, entered: u64, arms: Vec<Arm>, said: Option<Vec<Rc<str>>>, time: Option<Timing> },
    /// `late` when what was said came after the time, as two passes merged put it: the JSON keeps the order JS gave it.
    Loaded { loaded: Vec<Rc<str>>, said: Option<Vec<Rc<str>>>, time: Option<Timing>, late: bool },
}

impl Stop {
    pub fn said(&self) -> Option<&[Rc<str>]> {
        match self {
            Stop::Place { said, .. } | Stop::Loaded { said, .. } => said.as_deref(),
        }
    }
    pub fn time(&self) -> Option<&Timing> {
        match self {
            Stop::Place { time, .. } | Stop::Loaded { time, .. } => time.as_ref(),
        }
    }
    fn said_mut(&mut self) -> &mut Option<Vec<Rc<str>>> {
        match self {
            Stop::Place { said, .. } | Stop::Loaded { said, .. } => said,
        }
    }
    fn time_mut(&mut self) -> &mut Option<Timing> {
        match self {
            Stop::Place { time, .. } | Stop::Loaded { time, .. } => time,
        }
    }
}

/// The arms of one declaration on the route that the case never went into.
pub(crate) struct Untaken {
    pub place: Rc<Place>,
    /// Each arm, its `times` unused.
    pub arms: Vec<Arm>,
}

/// When one telling's steps ran.
#[derive(Clone, Copy, Debug)]
pub(crate) struct Extent {
    pub first: f64,
    pub last: f64,
    pub end: Option<f64>,
}

/// One case's route.
pub(crate) struct Route {
    pub file: String,
    pub name: String,
    pub before: Vec<Step<Stop>>,
    pub route: Vec<Step<Stop>>,
    /// What was said before the first step of each part, which no stop was there to hold.
    pub opening_before: Vec<Rc<str>>,
    pub opening_route: Vec<Rc<str>>,
    pub unnoted: u64,
    pub files: Vec<Rc<str>>,
    pub unresolved: Vec<Rc<str>>,
    pub untaken: Vec<Untaken>,
    pub untaped: u64,
    pub interleaved: u64,
    pub stopped: Option<bool>,
    pub project: Option<String>,
    pub lost: Option<bool>,
    pub documents: Option<u64>,
    pub extent: Option<Extent>,
}

/// Whether a route is drawn whole, or for what was said at it: the stops something was said at, unfolded, then each
/// other place visited once, with no entries, arms or times. It costs the notes and one pass over the visits.
#[derive(Clone, Copy, PartialEq)]
pub(crate) enum Drawing {
    Whole,
    Said,
}

fn number(header: &serde_json::Map<String, Value>, key: &str) -> u64 {
    header.get(key).and_then(Value::as_f64).unwrap_or(0.0) as u64
}

/// `[[a, b, ...], ...]` read as rows of numbers, the text of a note aside.
fn rows(header: &serde_json::Map<String, Value>, key: &str) -> Vec<Vec<f64>> {
    header.get(key).and_then(Value::as_array).map_or_else(Vec::new, |rows| {
        rows.iter().map(|row| row.as_array().map_or_else(Vec::new, |row| row.iter().map(|one| one.as_f64().unwrap_or(0.0)).collect())).collect()
    })
}

fn notes(header: &serde_json::Map<String, Value>, key: &str) -> Vec<(u64, Rc<str>)> {
    header.get(key).and_then(Value::as_array).map_or_else(Vec::new, |notes| {
        notes.iter().filter_map(|note| Some((note.get(0)?.as_f64()? as u64, Rc::from(note.get(1)?.as_str()?)))).collect()
    })
}

/// A test line or hook line as a route says it, among its notes: `cutText` in `story/cut.ts`.
pub(crate) fn cut_text(line: u64, hook: bool) -> String {
    format!("{} line {line}", if hook { "hook" } else { "test" })
}

/// What a route says at each place: the notes, each test line spelled as where the case was, and each part as the
/// realm the case moved into, in the order they came in. A part placed where a line is comes after it.
fn heard(notes: Vec<(u64, Rc<str>)>, lines: &[Vec<f64>], parts: &[Vec<f64>]) -> Vec<(u64, Rc<str>)> {
    let mut cuts: Vec<(f64, f64, Rc<str>)> = lines
        .iter()
        .map(|line| (line[0], line[2], Rc::from(cut_text(line[1] as u64, line.get(3) == Some(&1.0)))))
        .chain(parts.iter().map(|part| {
            let text = if part[3] == 0.0 { "in the runner".to_owned() } else { format!("in document {}", part[3] as u64) };
            (part[0], part[1], Rc::from(text))
        }))
        .collect();
    cuts.sort_by(|left, right| left.1.total_cmp(&right.1).then(left.0.total_cmp(&right.0)));
    let mut all = Vec::with_capacity(notes.len() + cuts.len());
    let mut cut = 0;
    for (index, note) in notes.into_iter().enumerate() {
        while cut < cuts.len() && cuts[cut].1 <= index as f64 {
            all.push((cuts[cut].0 as u64, cuts[cut].2.clone()));
            cut += 1;
        }
        all.push(note);
    }
    all.extend(cuts[cut..].iter().map(|(at, _, text)| (*at as u64, text.clone())));
    all
}

/// Two passes of one stop, as the one stop that stands for both.
pub(crate) fn added(kept: Stop, folded: Stop) -> Stop {
    let said: Vec<Rc<str>> = kept.said().unwrap_or_default().iter().chain(folded.said().unwrap_or_default()).cloned().collect();
    let time = added_time(kept.time(), folded.time());
    match (kept, folded) {
        (Stop::Place { place, entered, mut arms, .. }, Stop::Place { entered: more, arms: others, .. }) => {
            for arm in others {
                match arms.iter_mut().find(|known| known.path == arm.path) {
                    Some(known) => known.times += arm.times,
                    None => arms.push(arm),
                }
            }
            Stop::Place { place, entered: entered + more, arms, said: (!said.is_empty()).then_some(said), time }
        }
        (mut kept, _) => {
            if let Stop::Loaded { said: None, time: Some(_), late, .. } = &mut kept {
                *late = !said.is_empty();
            }
            if !said.is_empty() {
                *kept.said_mut() = Some(said);
            }
            *kept.time_mut() = time;
            kept
        }
    }
}

/// Two passes of one step as one time: when the first ran, and the legs of both.
fn added_time(kept: Option<&Timing>, folded: Option<&Timing>) -> Option<Timing> {
    let (kept, folded) = match (kept, folded) {
        (Some(kept), Some(folded)) => (kept, folded),
        (kept, _) => return kept.copied(),
    };
    match (kept.leg, folded.leg) {
        (Some(one), Some(two)) => Some(Timing { at: kept.at, leg: Some(one + two), crossed: kept.crossed || folded.crossed }),
        _ => Some(Timing { at: kept.at, leg: None, crossed: false }),
    }
}

/// What makes two stops the same step.
fn key_of(stop: &Stop) -> String {
    match stop {
        Stop::Loaded { loaded, .. } => loaded.iter().fold(String::new(), |key, file| format!("{key}\0{file}")),
        Stop::Place { place, .. } => place.at.to_string(),
    }
}

fn fold(stops: Vec<Stop>, drawing: Drawing) -> Vec<Step<Stop>> {
    if drawing == Drawing::Said {
        return stops.into_iter().map(Step::Token).collect();
    }
    let mut ids: FxHashMap<String, u32> = FxHashMap::default();
    let shapes = stops.iter().map(|stop| {
        let next = ids.len() as u32;
        *ids.entry(key_of(stop)).or_insert(next)
    }).collect();
    fold_steps(stops, shapes, &added)
}

/// The route of `story`, whose rows are `files`, each module's regions by ordinal where the record holds them.
pub(crate) fn draw_route(root: &str, story: &Story, files: &[String], regions: &[Option<Vec<Region>>], drawing: Drawing) -> Route {
    let header = &story.header;
    let mut bases = Vec::with_capacity(story.rows.len());
    let mut total = 0usize;
    for (_, count) in &story.rows {
        bases.push(total);
        total += *count as usize;
    }
    let shown: Vec<Rc<str>> = files.iter().map(|file| Rc::from(in_checkout(root, file))).collect();
    let declarations: Vec<Option<Placed>> = regions.iter().enumerate().map(|(row, own)| own.as_ref().map(|own| places_of(&shown[row], own))).collect();
    let mut walk = Walk { bases: &bases, shown: &shown, regions, declarations: &declarations, seen: FxHashSet::default(), unresolved: FxHashSet::default(), taken: vec![false; total], placed: Vec::new(), placed_at: FxHashSet::default() };

    let parts = rows(header, "parts");
    let pages: FxHashSet<u64> = parts.iter().filter(|part| part.get(3).is_some_and(|document| *document != 0.0)).map(|part| part[3] as u64).collect();
    let documents = (pages.len() > 1).then_some(pages.len() as u64);
    let mut opening_before = Vec::new();
    let mut opening_route = Vec::new();
    let before_notes = heard(notes(header, "beforeNotes"), &rows(header, "beforeLines"), &[]);
    let route_notes = heard(notes(header, "notes"), &rows(header, "lines"), if documents.is_none() { &[] } else { &parts });
    let (before, _) = match drawing {
        Drawing::Whole => walk.stops(&story.before, &before_notes, &mut opening_before),
        Drawing::Said => crate::story_said::said_stops(&mut walk, &story.before, &before_notes, &mut opening_before, total),
    };
    let (stops, firsts) = match drawing {
        Drawing::Whole => walk.stops(&story.visits, &route_notes, &mut opening_route),
        Drawing::Said => crate::story_said::said_stops(&mut walk, &story.visits, &route_notes, &mut opening_route, total),
    };
    let end = header.get("end").and_then(Value::as_f64);
    let stops = if drawing == Drawing::Said { stops } else { time_stops(stops, &firsts, story, end) };
    let before = fold(before, drawing);
    let route = fold(stops, drawing);
    let extent = story.stamps.as_ref().filter(|stamps| !stamps.is_empty()).map(|stamps| Extent { first: stamps[0], last: *stamps.last().unwrap(), end });

    let mut untaken = Vec::new();
    for (place, row) in &walk.placed {
        let Placed { places, at } = declarations[*row].as_ref().unwrap();
        let mut arms: Vec<Arm> = Vec::new();
        for (ordinal, region) in regions[*row].as_ref().unwrap().iter().enumerate() {
            if places[ordinal].at != place.at || region.own() || walk.taken[bases[*row] + ordinal] {
                continue;
            }
            // An arm's regions come after the arm, so the one around it is already listed.
            if arms.iter().any(|arm| region.path.len() > arm.path.len() && region.path.starts_with(&*arm.path) && region.path.as_bytes()[arm.path.len()] == b'/') {
                continue;
            }
            arms.push(Arm { path: region.path.clone(), at: at[ordinal].clone(), lines: region.lines, times: 0 });
        }
        if !arms.is_empty() {
            untaken.push(Untaken { place: place.clone(), arms });
        }
    }
    let sorted = |set: FxHashSet<Rc<str>>| {
        let mut list: Vec<Rc<str>> = set.into_iter().collect();
        list.sort_by(|one, two| code_unit_order(one, two));
        list
    };
    let string = |key: &str| header.get(key).and_then(Value::as_str).unwrap_or_default().to_owned();
    Route {
        file: in_checkout(root, &string("file")),
        name: string("name"),
        before,
        route,
        opening_before,
        opening_route,
        unnoted: number(header, "unnoted"),
        files: sorted(walk.seen),
        unresolved: sorted(walk.unresolved),
        untaken,
        untaped: number(header, "untaped"),
        interleaved: number(header, "interleaved"),
        stopped: header.get("stopped").and_then(Value::as_bool),
        project: header.get("project").and_then(Value::as_str).map(str::to_owned),
        lost: header.get("lost").and_then(Value::as_bool),
        documents,
        extent,
    }
}

/// What walking a story's visits takes and keeps: each file seen, each region taken, each declaration placed.
pub(crate) struct Walk<'a> {
    bases: &'a [usize],
    pub shown: &'a [Rc<str>],
    regions: &'a [Option<Vec<Region>>],
    declarations: &'a [Option<Placed>],
    seen: FxHashSet<Rc<str>>,
    unresolved: FxHashSet<Rc<str>>,
    taken: Vec<bool>,
    placed: Vec<(Rc<Place>, usize)>,
    placed_at: FxHashSet<Rc<str>>,
}

impl Walk<'_> {
    /// The row a visit's index falls in.
    pub fn row_of(&self, index: usize) -> usize {
        self.bases.partition_point(|base| *base <= index) - 1
    }

    /// The place a visit stands on, or none while a file loads.
    pub fn visit(&mut self, index: usize, row: usize, evaluating: bool) -> Option<Rc<Place>> {
        self.taken[index] = true;
        let file = &self.shown[row];
        self.seen.insert(file.clone());
        if evaluating {
            return None;
        }
        let Some(placed) = &self.declarations[row] else {
            self.unresolved.insert(file.clone());
            return Some(Rc::new(Place { file: file.clone(), name: Rc::from(""), kind: Rc::from("module"), at: file.clone(), lines: None }));
        };
        let place = placed.places[index - self.bases[row]].clone();
        if self.placed_at.insert(place.at.clone()) {
            self.placed.push((place.clone(), row));
        }
        Some(place)
    }

    /// The stops of `visits`, a stop for each run of visits in one declaration, with the visit each opened with.
    fn stops(&mut self, visits: &[i32], notes: &[(u64, Rc<str>)], opening: &mut Vec<Rc<str>>) -> (Vec<Stop>, Vec<usize>) {
        let mut stops: Vec<Stop> = Vec::new();
        let mut firsts = Vec::new();
        // The key of the stop being added to; a stop once left is never reopened.
        let mut last: Option<Rc<str>> = None;
        let mut loading = false;
        let mut note = 0;
        let hear = |visited: u64, note: &mut usize, stops: &mut Vec<Stop>, opening: &mut Vec<Rc<str>>| {
            while *note < notes.len() && notes[*note].0 <= visited {
                match stops.last_mut() {
                    None => opening.push(notes[*note].1.clone()),
                    Some(stop) => stop.said_mut().get_or_insert_with(Vec::new).push(notes[*note].1.clone()),
                }
                *note += 1;
            }
        };
        for (visited, entry) in visits.iter().enumerate() {
            hear(visited as u64, &mut note, &mut stops, opening);
            let index = (entry & 0x7fff_ffff) as usize;
            let row = self.row_of(index);
            let Some(place) = self.visit(index, row, entry & EVALUATING != 0) else {
                let file = self.shown[row].clone();
                match stops.last_mut() {
                    Some(Stop::Loaded { loaded, .. }) if loading => {
                        if !loaded.contains(&file) {
                            loaded.push(file);
                        }
                    }
                    _ => {
                        firsts.push(visited);
                        stops.push(Stop::Loaded { loaded: vec![file], said: None, time: None, late: false });
                    }
                }
                last = None;
                loading = true;
                continue;
            };
            let ordinal = index - self.bases[row];
            let region = self.regions[row].as_ref().and_then(|own| own.get(ordinal));
            if loading || last.as_deref() != Some(&*place.at) {
                firsts.push(visited);
                last = Some(place.at.clone());
                stops.push(Stop::Place { place, entered: 0, arms: Vec::new(), said: None, time: None });
            }
            loading = false;
            let Some(Stop::Place { entered, arms, .. }) = stops.last_mut() else { unreachable!() };
            match region {
                Some(region) if !region.own() => match arms.iter_mut().find(|arm| arm.path == region.path) {
                    Some(arm) => arm.times += 1,
                    None => arms.push(Arm {
                        path: region.path.clone(),
                        at: self.declarations[row].as_ref().unwrap().at[ordinal].clone(),
                        lines: region.lines,
                        times: 1,
                    }),
                },
                _ => *entered += 1,
            }
        }
        hear(u64::MAX, &mut note, &mut stops, opening);
        (stops, firsts)
    }
}

/// `stops` with when each ran, `firsts` holding the visit each opened with.
fn time_stops(mut stops: Vec<Stop>, firsts: &[usize], story: &Story, end: Option<f64>) -> Vec<Stop> {
    let Some(stamps) = &story.stamps else { return stops };
    let crossed: Vec<usize> =
        story.header.get("crossed").and_then(Value::as_array).map_or_else(Vec::new, |all| all.iter().filter_map(Value::as_f64).map(|at| at as usize).collect());
    let end = if number(&story.header, "untaped") == 0 { end } else { None };
    let mut crossing = 0;
    for (index, stop) in stops.iter_mut().enumerate() {
        let first = firsts[index];
        let next = firsts.get(index + 1).copied().unwrap_or(stamps.len());
        let at = stamps[first];
        let until = if next < stamps.len() { Some(stamps[next]) } else { end };
        while crossing < crossed.len() && crossed[crossing] <= first {
            crossing += 1;
        }
        let through = crossing < crossed.len() && crossed[crossing] <= next;
        *stop.time_mut() = Some(Timing { at, leg: until.map(|until| until - at), crossed: until.is_some() && through });
    }
    stops
}

#[cfg(test)]
#[path = "story_route_tests.rs"]
mod tests;
