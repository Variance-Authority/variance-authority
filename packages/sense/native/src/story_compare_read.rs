//! One reading reduced to what a comparison asks of it: every region it went into, every line it said, and each
//! moment's first arrival, keyed so that readings of one case, and of several, meet. `compareReadings` in
//! `story/compare.ts` hands its readings here ([`crate::story_compare`]).

// compass: variance-authority.reach.story

use std::rc::Rc;

use rustc_hash::{FxHashMap, FxHashSet};

use crate::story_compare_said::{across_runs, from_frames};
use crate::story_places::{in_checkout, places_of, Place, Placed, Region};

/// The bit a visit made while its module evaluated carries: `EVALUATING` in `story-bytes.cts`.
const EVALUATING: i32 = i32::MIN;

/// What a comparison reads of one story: its case, rows, visits and notes, where its parts and test lines open, and how
/// it ended.
#[derive(Clone, Default)]
pub(crate) struct Told {
    pub file: String,
    pub name: String,
    pub rows: Vec<(String, u32)>,
    pub before: Vec<i32>,
    pub visits: Vec<i32>,
    pub notes: Vec<(f64, String)>,
    pub before_notes: Vec<(f64, String)>,
    /// Each test line of the case: `[at, line, said]`.
    pub lines: Vec<[f64; 3]>,
    /// Each part of a case that ran in pages: `[at, said, frame, document]`; `None` where it ran in one realm.
    pub parts: Option<Vec<[f64; 4]>>,
    pub stopped: Option<bool>,
    /// Whether it is missing part of its run: untaped, unnoted or lost, as a route's `partial` in `story_handed.rs`.
    pub lost_some: bool,
}

impl Told {
    /// A story's header and visits as a comparison reads them.
    pub(crate) fn of(story: crate::story_file::Story) -> Told {
        let header = &story.header;
        let number = |value: &serde_json::Value| value.as_f64().unwrap_or(f64::NAN);
        let notes = |key: &str| -> Vec<(f64, String)> {
            let Some(notes) = header.get(key).and_then(serde_json::Value::as_array) else { return Vec::new() };
            notes.iter().filter_map(|note| Some((number(note.get(0)?), note.get(1)?.as_str()?.to_owned()))).collect()
        };
        let cuts = |value: &serde_json::Value, width: usize| -> Vec<Vec<f64>> {
            value.as_array().map(|cuts| cuts.iter().map(|cut| (0..width).map(|at| cut.get(at).map_or(f64::NAN, number)).collect()).collect()).unwrap_or_default()
        };
        let text = |key: &str| header.get(key).and_then(serde_json::Value::as_str).unwrap_or_default().to_owned();
        let count = |key: &str| header.get(key).and_then(serde_json::Value::as_f64).unwrap_or(0.0);
        let flag = |key: &str| header.get(key).and_then(serde_json::Value::as_bool);
        Told {
            file: text("file"),
            name: text("name"),
            notes: notes("notes"),
            before_notes: notes("beforeNotes"),
            lines: header.get("lines").map(|lines| cuts(lines, 3).into_iter().map(|cut| [cut[0], cut[1], cut[2]]).collect()).unwrap_or_default(),
            parts: header.get("parts").filter(|parts| !parts.is_null()).map(|parts| cuts(parts, 4).into_iter().map(|cut| [cut[0], cut[1], cut[2], cut[3]]).collect()),
            stopped: flag("stopped"),
            lost_some: count("untaped") > 0.0 || count("unnoted") > 0.0 || flag("lost") == Some(true),
            rows: story.rows,
            before: story.before,
            visits: story.visits,
        }
    }
}

/// A reading: its story, each row's path, and each row's regions where the record beside it holds them.
#[derive(Clone)]
pub(crate) struct Reading {
    pub told: Told,
    pub files: Vec<String>,
    pub regions: Vec<Option<Rc<Vec<Region>>>>,
}

/// The path a story row's id names, or the whole id where it names no digest: `pathOf` in `module-id.cts`.
pub(crate) fn path_of(id: &str) -> &str {
    id_digest(id).map_or(id, |(path, _)| path)
}

/// The digest of the text a story row ran, or the whole id where it names none: `textOf` in `story-regions.ts`.
fn text_of(id: &str) -> &str {
    id_digest(id).map_or(id, |(_, digest)| digest)
}

/// `ID` in `module-id.cts`: `^(.+)@(~?)([0-9a-f]+)$`.
fn id_digest(id: &str) -> Option<(&str, &str)> {
    let (path, digest) = id.rsplit_once('@')?;
    let digest = digest.strip_prefix('~').unwrap_or(digest);
    let line = |text: &str| text.contains(['\n', '\r', '\u{2028}', '\u{2029}']);
    (!path.is_empty() && !line(path) && !digest.is_empty() && digest.bytes().all(|byte| matches!(byte, b'0'..=b'9' | b'a'..=b'f'))).then_some((path, digest))
}

/// Where each row starts among a story's visit indexes.
fn row_starts(rows: &[(String, u32)]) -> Vec<u64> {
    let mut total = 0u64;
    rows.iter()
        .map(|(_, count)| {
            let start = total;
            total += u64::from(*count);
            start
        })
        .collect()
}

/// The row a visit's index falls in: the last whose start is at or before it.
fn row_at(starts: &[u64], index: u64) -> usize {
    starts.partition_point(|start| *start <= index).saturating_sub(1)
}

/// Every file the visits compared (what ran before a case only for one case) ran at more than one text of, where the
/// record cannot name the regions of one of the texts: its regions and moments are all left out, since a region named on
/// another text alone would be listed for want of a counterpart, and its moments are reached at another grain there.
pub(crate) fn left_out_files(root: &str, readings: &[&Reading], before: bool) -> FxHashSet<String> {
    let mut texts: FxHashMap<String, FxHashSet<&str>> = FxHashMap::default();
    let mut unnamed: FxHashSet<String> = FxHashSet::default();
    for reading in readings {
        let told = &reading.told;
        if told.rows.is_empty() {
            continue;
        }
        let starts = row_starts(&told.rows);
        let mut ran = vec![false; told.rows.len()];
        for visit in told.before.iter().filter(|_| before).chain(&told.visits) {
            ran[row_at(&starts, u64::from((*visit & i32::MAX) as u32))] = true;
        }
        for row in (0..ran.len()).filter(|row| ran[*row]) {
            let file = in_checkout(root, &reading.files[row]);
            texts.entry(file.clone()).or_default().insert(text_of(&told.rows[row].0));
            if reading.regions[row].is_none() {
                unnamed.insert(file);
            }
        }
    }
    texts.into_iter().filter(|(file, ran)| ran.len() > 1 && unnamed.contains(file)).map(|(file, _)| file).collect()
}

/// Strings numbered in the order first met.
#[derive(Default)]
pub(crate) struct Interned {
    ids: FxHashMap<Rc<str>, u32>,
}

impl Interned {
    pub fn id(&mut self, key: &str) -> u32 {
        if let Some(id) = self.ids.get(key) {
            return *id;
        }
        let id = self.ids.len() as u32;
        self.ids.insert(Rc::from(key), id);
        id
    }
}

/// A set that keeps the order its members came in.
#[derive(Default)]
pub(crate) struct Ordered {
    pub order: Vec<u32>,
    pub set: FxHashSet<u32>,
}

impl Ordered {
    fn add(&mut self, key: u32) {
        if self.set.insert(key) {
            self.order.push(key);
        }
    }
}

/// Something a comparison orders: a declaration's first arrival, a module loading, or a line said.
pub(crate) enum Moment {
    Place(Rc<Place>),
    Loaded(Rc<str>),
    Said(String),
}

/// A region some sides went into every time and the rest never did, as its first reading named it.
pub(crate) struct PlaceDifference {
    pub place: Rc<Place>,
    pub path: String,
    pub at: Option<Rc<str>>,
    pub lines: Option<(u32, u32)>,
    pub construct_line: Option<u32>,
}

/// What every reading of a comparison names alike: its regions and their differences, its moments, its lines said.
#[derive(Default)]
pub(crate) struct Names {
    pub regions: Interned,
    pub places: FxHashMap<u32, PlaceDifference>,
    pub moments: Interned,
    pub moment: Vec<Moment>,
    pub said: Interned,
    pub said_text: Vec<String>,
    /// Each module's regions placed, by its shown path and the regions it was read with.
    placed: FxHashMap<(String, *const Vec<Region>), Rc<Placed>>,
}

impl Names {
    fn moment(&mut self, key: &str, moment: impl FnOnce() -> Moment) -> u32 {
        let id = self.moments.id(key);
        if id as usize == self.moment.len() {
            self.moment.push(moment());
        }
        id
    }
}

/// One reading's regions, lines and first arrivals, and for a case that ran in pages the frame each moment first
/// arrived in and the test line it arrived under.
pub(crate) struct Read {
    pub regions: Ordered,
    pub said: Ordered,
    pub first: FxHashMap<u32, i64>,
    pub realms: Option<FxHashMap<u32, (f64, i64)>>,
}

/// What one visit of a row's region names: its region's key, and the moment it arrives at, `None` for a file left out.
#[derive(Clone, Copy)]
struct Slot {
    region: u32,
    moment: u32,
}

/// A row of the reading as its visits name it.
struct Row {
    file: Rc<str>,
    left: bool,
    loaded: Option<u32>,
    slots: Vec<Option<Slot>>,
}

/// One reading read. A region is keyed by its coordinate, so one region of two texts of a file is one region; a region
/// of a module the record does not hold is keyed by its row's id and ordinal, so two texts of one file never meet; every
/// region and moment of a file in `unmatched` is left out.
pub(crate) fn read_reading(root: &str, reading: &Reading, names: &mut Names, before: bool, unmatched: &FxHashSet<String>) -> Read {
    let told = &reading.told;
    let starts = row_starts(&told.rows);
    let mut rows: Vec<Row> = reading
        .files
        .iter()
        .zip(&told.rows)
        .map(|(file, (_, count))| {
            let file: Rc<str> = Rc::from(in_checkout(root, file));
            Row { left: unmatched.contains(&*file), file, loaded: None, slots: vec![None; *count as usize] }
        })
        .collect();
    let declarations: Vec<Option<Rc<Placed>>> = reading
        .regions
        .iter()
        .zip(&rows)
        .map(|(own, row)| {
            let own = own.as_ref()?;
            let key = (row.file.to_string(), Rc::as_ptr(own));
            Some(names.placed.entry(key).or_insert_with(|| Rc::new(places_of(&row.file, own))).clone())
        })
        .collect();
    let mut read = Read { regions: Ordered::default(), said: Ordered::default(), first: FxHashMap::default(), realms: None };
    let mut clock: i64 = 0;
    let mut walk = |visits: &[i32], notes: &[(f64, String)], read: &mut Read, names: &mut Names, clock: &mut i64| {
        let mut note = 0;
        // The file of the visit the walk last read: the step a note stands on.
        let mut step: Option<usize> = None;
        for at in 0..=visits.len() {
            while note < notes.len() && notes[note].0 <= at as f64 {
                hear(&notes[note].1, step.is_some_and(|row| rows[row].left), read, names, clock);
                note += 1;
            }
            let Some(visit) = visits.get(at) else { break };
            if starts.is_empty() {
                continue;
            }
            let index = u64::from((*visit & i32::MAX) as u32);
            let row = row_at(&starts, index);
            let ordinal = (index - starts[row]) as usize;
            step = Some(row);
            if rows[row].left {
                // A left-out visit still holds its tick: the lines and parts are cut by the tape's count.
                *clock += 1;
                continue;
            }
            let slot = match rows[row].slots.get(ordinal).copied().flatten() {
                Some(slot) => slot,
                None => {
                    let slot = name(names, &told.rows[row].0, &rows[row].file, reading.regions[row].as_deref(), declarations[row].as_deref(), ordinal);
                    if let Some(cached) = rows[row].slots.get_mut(ordinal) {
                        *cached = Some(slot);
                    }
                    slot
                }
            };
            read.regions.add(slot.region);
            let moment = if *visit & EVALUATING != 0 {
                let file = rows[row].file.clone();
                *rows[row].loaded.get_or_insert_with(|| names.moment(&format!("loaded\0{file}"), || Moment::Loaded(file.clone())))
            } else {
                slot.moment
            };
            read.first.entry(moment).or_insert(*clock);
            *clock += 1;
        }
    };
    if before {
        walk(&told.before, &told.before_notes, &mut read, names, &mut clock);
    }
    let start = clock;
    walk(&told.visits, &told.notes, &mut read, names, &mut clock);
    if let Some(parts) = &told.parts {
        // A part or a line placed after `at` visits and `said` notes opens at tick `at + said`.
        let opens: Vec<f64> = parts.iter().map(|part| part[0] + part[1]).collect();
        let lines: Vec<f64> = told.lines.iter().map(|line| line[0] + line[2]).collect();
        let last = |ticks: &[f64], tick: i64| -> i64 {
            let mut at: i64 = -1;
            while ((at + 1) as usize) < ticks.len() && ticks[(at + 1) as usize] <= tick as f64 {
                at += 1;
            }
            at
        };
        let realms = read
            .first
            .iter()
            .map(|(key, tick)| {
                let own = tick - start;
                // What ran before the case is one realm and one line of its own; what the runner said before any page
                // drained is the runner's.
                let part = last(&opens, own);
                (*key, if own < 0 { (-1.0, -2) } else { (if part == -1 { 0.0 } else { parts[part as usize][2] }, last(&lines, own)) })
            })
            .collect();
        read.realms = Some(realms);
    }
    read
}

/// A line said, heard. What the browser reports of its frames is placed and spelled by its timing, so it is not
/// compared, and a guard's value is named by its line and column in its file's text, so on the step of a file left out
/// it has no counterpart; each keeps its tick, which the lines and parts cut after it count.
fn hear(said: &str, on_left: bool, read: &mut Read, names: &mut Names, clock: &mut i64) {
    if from_frames(said) || (said.starts_with("returned ") && on_left) {
        *clock += 1;
        return;
    }
    let text = across_runs(said);
    let id = names.said.id(&text);
    if id as usize == names.said_text.len() {
        names.said_text.push(text.clone());
    }
    read.said.add(id);
    let moment = names.moment(&format!("said\0{text}"), || Moment::Said(text));
    read.first.entry(moment).or_insert(*clock);
    *clock += 1;
}

/// The region and the moment a visit to `ordinal` of a row names, the region's difference named the first time it is met.
fn name(names: &mut Names, id: &str, file: &Rc<str>, regions: Option<&Vec<Region>>, placed: Option<&Placed>, ordinal: usize) -> Slot {
    let own = regions.and_then(|regions| regions.get(ordinal));
    let coordinate = placed.and_then(|placed| placed.at.get(ordinal)).cloned();
    let key = coordinate.as_deref().map_or_else(|| format!("{id}\0{ordinal}"), str::to_owned);
    let place: Rc<Place> = match (own, placed) {
        (Some(_), Some(placed)) => placed.places[ordinal].clone(),
        _ => Rc::new(Place { file: file.clone(), name: Rc::from(""), kind: Rc::from("module"), at: file.clone(), lines: None }),
    };
    let region = names.regions.id(&key);
    names.places.entry(region).or_insert_with(|| {
        let construct = match (own, &coordinate, regions, placed) {
            (Some(_), Some(coordinate), Some(regions), Some(placed)) => if_line(coordinate, regions, &placed.at),
            _ => None,
        };
        PlaceDifference {
            place: place.clone(),
            path: own.map_or_else(|| format!("region {ordinal}"), |own| own.path.to_string()),
            at: coordinate.clone(),
            lines: own.and_then(|own| own.lines),
            construct_line: construct,
        }
    });
    let at = place.at.clone();
    let moment = names.moment(&at, || Moment::Place(place));
    Slot { region, moment }
}

/// Where the `then` of the `if` an arm belongs to starts, from the module's regions; nothing for any other region.
fn if_line(arm: &str, regions: &[Region], at: &[Rc<str>]) -> Option<u32> {
    let rest = arm.strip_suffix("/then").or_else(|| arm.strip_suffix("/else"))?;
    let digits = rest.bytes().rev().take_while(u8::is_ascii_digit).count();
    let lead = rest[..rest.len() - digits].strip_suffix("if#").filter(|_| digits > 0)?;
    if !(lead.ends_with('#') || lead.ends_with('/')) {
        return None;
    }
    let then = format!("{}then", &arm[..arm.len() - 4]);
    let index = at.iter().position(|each| **each == *then)?;
    regions.get(index)?.lines.map(|(start, _)| start)
}
