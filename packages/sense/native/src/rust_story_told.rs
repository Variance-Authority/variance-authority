//! What a Rust test's tape tells, once its guards are placed: the story's visits,
//! its family and its header. Values in, values out: no file or byte is read here.

// compass: variance-authority.reach.story

use std::collections::{HashMap, HashSet};

use serde_json::{json, Map, Value};

use super::places::Place;

/// The bit that marks a word of the tape as the number of the thread whose hits follow.
pub(super) const THREAD: u32 = 1 << 31;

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
/// its family the line of `test`, the guard that enters the test's own function, where the tape first holds it, and the
/// file that line is of.
/// The tape ended with nothing left off.
pub(super) fn told(files: &[(&str, u32)], test_file: &str, name: &str, guards: &[Place], tape: &[u32], test: Option<(u32, usize)>) -> (Map<String, Value>, Vec<i32>) {
    let mut bases: HashMap<usize, u32> = HashMap::new();
    let mut rows: Vec<(String, u32)> = Vec::new();
    let mut visits: Vec<i32> = Vec::new();
    let mut total = 0u32;
    let mut family = None;
    let mut unplaced = 0u64;
    for runs in threads(tape) {
        // The calls the thread is in, innermost last.
        let mut frames: Vec<Frame> = Vec::new();
        // The guard each body was first gone into by, and the guard of its function before it: a round goes into
        // the body from where the first went in from, or back to where the first went in, as a `loop` does. Kept per
        // copy of the function, by the guard that entered it: each copy of a generic function has guards of its own,
        // and a recursive call, whose return the tape does not show, is the same copy.
        let mut heads: HashMap<(u32, usize, u32), (u32, u32)> = HashMap::new();
        // The bodies each call has gone into, by the call's number: a call's first round goes into its body's first
        // block from wherever the call came, as a `loop`, which has no block before each round, is first gone into.
        let mut entered: HashSet<(usize, usize, u32)> = HashSet::new();
        let mut calls = 0usize;
        for number in runs.into_iter().flat_map(|run| &tape[run]) {
            let place = (*number as usize).checked_sub(1).and_then(|at| guards.get(at)).copied().unwrap_or(Place::Unread);
            if family.is_none() {
                let body = match place {
                    Place::Entry(file, _) => Some(file),
                    _ => None,
                };
                family = test.filter(|(entry, _)| entry == number).map(|(_, line)| (visits.len(), line, body));
            }
            let (file, ordinal) = match place {
                Place::Nowhere => continue,
                Place::Unread => {
                    unplaced += 1;
                    continue;
                }
                Place::Entry(file, function) => {
                    calls += 1;
                    frames.push(Frame { function: (file, function), entry: *number, call: calls, last: *number });
                    (file, function)
                }
                Place::Inside { file, function, body } => {
                    // A block of a function the thread is in returns to it; of one it is not in, enters it unseen.
                    match frames.iter().rposition(|frame| frame.function == (file, function)) {
                        Some(at) => frames.truncate(at + 1),
                        None => {
                            calls += 1;
                            frames.push(Frame { function: (file, function), entry: 0, call: calls, last: 0 });
                        }
                    }
                    let frame = frames.last_mut().unwrap();
                    let from = std::mem::replace(&mut frame.last, *number);
                    let Some(body) = body else { continue };
                    let (head, gate) = *heads.entry((frame.entry, file, body)).or_insert((*number, from));
                    let back = *number == head && guards.get((from as usize).wrapping_sub(1)) == Some(&place);
                    let first = *number == head && entered.insert((frame.call, file, body));
                    if from != gate && !back && !first {
                        continue;
                    }
                    (file, body)
                }
            };
            let base = *bases.entry(file).or_insert_with(|| {
                let (id, count) = files[file];
                rows.push((id.to_owned(), count));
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
    if let Some((at, line, body)) = family {
        header.insert("lines".into(), Value::Array(vec![json!([at, line, 0])]));
        // A crate's tests all tell of one test file, its root, and each is written in a file of its own: the line it is
        // entered at names its body only with that file.
        if let Some(body) = body {
            header.insert("body".into(), json!(crate::story_regions::path_of(files[body].0)));
        }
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

/// One call a thread is in.
struct Frame {
    /// The file and function it calls.
    function: (usize, u32),
    /// The guard that entered it, which names its copy; none when the thread came into it unseen.
    entry: u32,
    /// Its number among the calls the thread went into, seen or unseen.
    call: usize,
    /// The guard of it the thread ran last.
    last: u32,
}

/// The guard that enters the test `name` of the crate `crate_name`, and its line, among the entries `named` holds.
pub(super) fn own_entry(named: &[(u32, &str, usize)], crate_name: &str, name: &str) -> Option<(u32, usize)> {
    let own = format!("{crate_name}::{name}");
    named.iter().find(|(_, symbol, _)| *symbol == own).map(|(number, _, line)| (*number, *line))
}
