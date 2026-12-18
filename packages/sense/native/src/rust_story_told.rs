//! What a Rust test's tape tells, once its guards are placed: the story's visits,
//! its family and its header. Values in, values out: no file is read here.

// compass: variance-authority.reach.story

use std::collections::HashMap;

use serde_json::{json, Map, Value};

use super::places::Place;
use crate::rust_coverage::File;

/// The bit that marks a word of the tape as the number of the thread whose hits follow.
pub(super) const THREAD: u32 = 1 << 31;

/// The guards a tape holds, its threads marked, and how many hits its limit left off and how many its threads could
/// not be told apart for, or `None` where nothing ended it: the process did not exit, and what it held last may be lost.
pub(super) fn ended(bytes: &[u8]) -> (Vec<u32>, Option<(u64, u64)>) {
    let words: Vec<u32> = bytes.chunks_exact(4).map(|bytes| u32::from_le_bytes(bytes.try_into().unwrap())).collect();
    let wide = |at: usize| u64::from(words[at]) | (u64::from(words[at + 1]) << 32);
    match words.iter().position(|word| *word == 0) {
        Some(end) if words.len() == end + 5 => (words[..end].to_vec(), Some((wide(end + 1), wide(end + 3)))),
        Some(end) => (words[..end].to_vec(), None),
        None => (words, None),
    }
}

/// Each thread's runs of the tape, in the order the threads first wrote: a word with [`THREAD`] set numbers the
/// thread whose hits follow it.
fn threads(tape: &[u32]) -> Vec<Vec<std::ops::Range<usize>>> {
    let mut threads: Vec<(u32, Vec<std::ops::Range<usize>>)> = Vec::new();
    let mut at = 0;
    for (index, word) in tape.iter().enumerate() {
        if word & THREAD != 0 || index == 0 {
            let number = if word & THREAD != 0 { word & !THREAD } else { 0 };
            at = threads.iter().position(|(each, _)| *each == number).unwrap_or_else(|| {
                threads.push((number, Vec::new()));
                threads.len() - 1
            });
            let from = if word & THREAD != 0 { index + 1 } else { index };
            threads[at].1.push(from..from);
        }
        if word & THREAD == 0 {
            threads[at].1.last_mut().unwrap().end = index + 1;
        }
    }
    threads.into_iter().map(|(_, runs)| runs).collect()
}

/// The story of one test, its header and its visits: an entry a visit, and a round of a loop a visit of its body;
/// its family the line of `test`, the guard that enters the test's own function, where the tape first holds it.
/// The tape ended with nothing left off.
pub(super) fn told(files: &[File], test_file: &str, name: &str, guards: &[Place], tape: &[u32], test: Option<(u32, usize)>) -> (Map<String, Value>, Vec<i32>) {
    let mut bases: HashMap<usize, u32> = HashMap::new();
    let mut rows: Vec<(String, u32)> = Vec::new();
    let mut visits: Vec<i32> = Vec::new();
    let mut total = 0u32;
    let mut family = None;
    let mut unplaced = 0u64;
    for runs in threads(tape) {
        // The functions the thread is in, innermost last, each with the guard of it the thread ran last.
        let mut frames: Vec<((usize, u32), u32)> = Vec::new();
        // The guard each body was first gone into by, and the guard of its function before it: a round goes into
        // the body from where the first went in from, or back to where the first went in, as a `loop` does.
        let mut heads: HashMap<(usize, u32), (u32, u32)> = HashMap::new();
        for number in runs.into_iter().flat_map(|run| &tape[run]) {
            if family.is_none() {
                family = test.filter(|(entry, _)| entry == number).map(|(_, line)| (visits.len(), line));
            }
            let place = (*number as usize).checked_sub(1).and_then(|at| guards.get(at)).copied().unwrap_or(Place::Unread);
            let (file, ordinal) = match place {
                Place::Nowhere => continue,
                Place::Unread => {
                    unplaced += 1;
                    continue;
                }
                Place::Entry(file, function) => {
                    frames.push(((file, function), *number));
                    (file, function)
                }
                Place::Inside { file, function, body } => {
                    // A block of a function the thread is in returns to it; of one it is not in, enters it unseen.
                    match frames.iter().rposition(|(each, _)| *each == (file, function)) {
                        Some(at) => frames.truncate(at + 1),
                        None => frames.push(((file, function), 0)),
                    }
                    let from = std::mem::replace(&mut frames.last_mut().unwrap().1, *number);
                    let Some(body) = body else { continue };
                    let (head, gate) = *heads.entry((file, body)).or_insert((*number, from));
                    let back = *number == head && guards.get((from as usize).wrapping_sub(1)) == Some(&place);
                    if from != gate && !back {
                        continue;
                    }
                    (file, body)
                }
            };
            let base = *bases.entry(file).or_insert_with(|| {
                let count = files[file].blocks();
                rows.push((files[file].id().to_owned(), count));
                total += count;
                total - count
            });
            visits.push((base + ordinal) as i32);
        }
    }
    let mut header = Map::new();
    header.insert("file".into(), json!(test_file));
    header.insert("name".into(), json!(name));
    header.insert("rows".into(), json!(rows));
    header.insert("before".into(), json!(0));
    header.insert("untaped".into(), json!(unplaced));
    header.insert("interleaved".into(), json!(0));
    if let Some((at, line)) = family {
        header.insert("lines".into(), Value::Array(vec![json!([at, line, 0])]));
    }
    (header, visits)
}

/// A story's header closed by how its tape ended: what the limit left off is added to the hits the table could not
/// place, with the hits whose thread it could not tell; a tape whose process did not exit to end it is lost.
pub(super) fn closed(mut header: Map<String, Value>, left: Option<(u64, u64)>) -> String {
    match left {
        Some((left, mixed)) => {
            let unplaced = header["untaped"].as_u64().unwrap_or(0);
            header.insert("untaped".into(), json!(left + unplaced));
            header.insert("interleaved".into(), json!(mixed))
        }
        None => header.insert("lost".into(), json!(true)),
    };
    Value::Object(header).to_string()
}

/// Each block of `places` rustc wrote no other function into, as `own` says, charged to the function whose entry it
/// follows in the table where its line and column put it in another: a function's guards follow its entry's.
pub(super) fn owned(places: &mut [Place], entry: &[bool], own: &[bool]) {
    let mut entered = None;
    for index in 0..places.len() {
        match places[index] {
            Place::Entry(file, function) => entered = Some((file, function)),
            _ if entry[index] => entered = None,
            Place::Inside { file, function, .. } if own[index] && entered.is_some_and(|its| its != (file, function)) => {
                let (file, function) = entered.unwrap();
                places[index] = Place::Inside { file, function, body: None };
            }
            _ => {}
        }
    }
}

/// The guard that enters the test `name` of the crate `crate_name`, and its line, among the entries `named` holds.
pub(super) fn own_entry(named: &[(u32, &str, usize)], crate_name: &str, name: &str) -> Option<(u32, usize)> {
    let own = format!("{crate_name}::{name}");
    named.iter().find(|(_, symbol, _)| *symbol == own).map(|(number, _, line)| (*number, *line))
}
