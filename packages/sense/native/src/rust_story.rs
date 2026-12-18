//! `rustStories`: a Rust test's story, read from the tape `rust/variance_tape.rs`
//! wrote while the test ran, in the format every story reader reads.
//!
//! The tape is SanitizerCoverage's: every basic block the test ran, in order, as
//! a guard number, and a table of each guard's address with a flag on a
//! function's entry. A guard is placed by the executable's line tables, and the
//! cut `rust_cut` gives the file names the regions a JavaScript story names: a
//! function's entry, written once per call, and a loop's body, written once per
//! round. Every other block is no visit, as no probe stands there in a module.
//!
//! An entry's line table names its line and no column, so the function entered is
//! the one the next block of its function is in, which names its column. Where
//! that block is in no function declared on the entry's line, or the entry is its
//! function's only block, it is the function declared on its line by the name the
//! debug information gives it, and a closure the one closure on its line. A block
//! of a function is charged to it wherever its column falls, as rustc puts a check
//! just past a closure's last character. The block that binds a `for`'s item runs
//! once a round, and holds the body's first statement: it is the body's.
//!
//! Each thread's hits are read apart, and its story follows the one before it.
//! Within a thread, the block before another of the same function is the one
//! that function ran last, whatever it called in between. A round of a loop is
//! each move into the body from the block the first round came from, whichever
//! side of a branch the round then takes; or a move from inside the body back to
//! the block the first round started on, as a `loop` goes round.
//!
//! A test's own function is the one its crate's name and its libtest path name
//! together: `grows::tests::at_8` for the test `tests::at_8` of `grows`.
//!
//! A test's family is the line its own function is entered at, as the line
//! tables name it: the tests one macro or one parameterised body writes share it,
//! as the cases of one `it.each` body do.

// compass: variance-authority.reach.story

use std::collections::HashMap;
use std::path::{Path, PathBuf};

use napi::bindgen_prelude::Int32Array;
use napi_derive::napi;
use serde_json::{json, Map, Value};
use variance_sense_instrument::native::Kind;

use crate::rust_coverage::File;

/// One test's tape: its libtest name and where its process wrote `<pid>.tape` and `<pid>.pcs`.
#[napi(object)]
pub struct RustTaped {
    pub name: String,
    pub directory: String,
    pub pid: u32,
    /// The crate its test executable was compiled from, as its symbols name it.
    pub crate_name: String,
}

/// A test's story as the JavaScript writers take it: its header's JSON and its visits.
#[napi(object)]
pub struct RustStory {
    pub header: String,
    pub visits: Int32Array,
}

/// Each test's story, or `None` where its process left no tape it can read.
///
/// `root` is the checkout: a block outside it is no region. `test_file` is the
/// file the stories are of, as the record's journals name the test file.
/// What the tests' processes started told their own tapes, which are not read.
// bound: the tests of one test file, which the caller names and runs.
#[napi(js_name = "rustStories", catch_unwind)]
pub fn rust_stories(root: String, test_file: String, tests: Vec<RustTaped>) -> Vec<Option<RustStory>> {
    let mut places = Places { root: PathBuf::from(root), files: Vec::new(), read: HashMap::new(), images: HashMap::new() };
    tests
        .iter()
        .map(|test| {
            let directory = Path::new(&test.directory);
            let table = std::fs::read(directory.join(format!("{}.pcs", test.pid))).ok()?;
            let bytes = std::fs::read(directory.join(format!("{}.tape", test.pid))).ok()?;
            let (guards, named) = places.guards(&parse(&table)?);
            let own = own_entry(&named, &test.crate_name, &test.name);
            let (tape, left) = ended(&bytes);
            let (mut header, visits) = places.told(&test_file, &test.name, &guards, &tape, own);
            // What the limit left off and the hits the table could not place, the hits whose thread it could not tell, or a
            // tape whose process did not exit to end it.
            match left {
                Some((left, mixed)) => {
                    let unplaced = header["untaped"].as_u64().unwrap_or(0);
                    header.insert("untaped".into(), json!(left + unplaced));
                    header.insert("interleaved".into(), json!(mixed))
                }
                None => header.insert("lost".into(), json!(true)),
            };
            Some(RustStory { header: Value::Object(header).to_string(), visits: Int32Array::new(visits) })
        })
        .collect()
}

/// An image the table names: where it was loaded and its file.
struct Image {
    base: u64,
    path: PathBuf,
    /// Each of its guards' address and whether it is a function's entry.
    guards: Vec<(u64, bool)>,
}

/// The table `__sanitizer_cov_pcs_init` wrote, an image after another in the order their guards were numbered.
fn parse(bytes: &[u8]) -> Option<Vec<Image>> {
    let word = |at: usize| Some(u64::from_le_bytes(bytes.get(at..at + 8)?.try_into().ok()?));
    let mut images = Vec::new();
    let mut at = 0;
    while at < bytes.len() {
        let (base, count, length) = (word(at)?, word(at + 8)? as usize, word(at + 16)? as usize);
        let path = PathBuf::from(String::from_utf8_lossy(bytes.get(at + 24..at + 24 + length)?).into_owned());
        at += 24 + length.next_multiple_of(8);
        let guards = (0..count).map(|index| Some((word(at + index * 16)?, word(at + index * 16 + 8)? & 1 == 1))).collect::<Option<_>>()?;
        at += count * 16;
        images.push(Image { base, path, guards });
    }
    Some(images)
}

/// The bit that marks a word of the tape as the number of the thread whose hits follow.
const THREAD: u32 = 1 << 31;

/// The guards a tape holds, its threads marked, and how many hits its limit left off and how many its threads could
/// not be told apart for, or `None` where nothing ended it: the process did not exit, and what it held last may be lost.
fn ended(bytes: &[u8]) -> (Vec<u32>, Option<(u64, u64)>) {
    let words: Vec<u32> = bytes.chunks_exact(4).map(|bytes| u32::from_le_bytes(bytes.try_into().unwrap())).collect();
    let wide = |at: usize| u64::from(words[at]) | (u64::from(words[at + 1]) << 32);
    match words.iter().position(|word| *word == 0) {
        Some(end) if words.len() == end + 5 => (words[..end].to_vec(), Some((wide(end + 1), wide(end + 3)))),
        Some(end) => (words[..end].to_vec(), None),
        None => (words, None),
    }
}

/// Where a guard is, in a file among [`Places::files`].
#[derive(Clone, Copy, Debug, PartialEq)]
enum Place {
    /// Nowhere a region is: outside the checkout, or code the cut does not hold.
    Nowhere,
    /// A guard of an image whose file could not be read: where it is is not known.
    Unread,
    /// A function's entry, by the ordinal of its region.
    Entry(usize, u32),
    /// A block of the function with the ordinal `function`, inside the loop body with the ordinal `body` where one holds it.
    Inside { file: usize, function: u32, body: Option<u32> },
}

struct Places {
    root: PathBuf,
    files: Vec<File>,
    read: HashMap<PathBuf, Option<usize>>,
    /// Each image's guards placed, and its functions' entries by symbol and line, by its path: where it was loaded
    /// moves from one process to the next, and a guard's address less that does not.
    images: HashMap<PathBuf, Placed>,
}

/// An image's guards placed, and each entry in the checkout by the guard's index, its symbol and its line.
#[derive(Default)]
struct Placed {
    places: Vec<Place>,
    named: Vec<(usize, String, usize)>,
}

impl Places {
    /// Every guard of the table placed, numbered as the tape numbers them less one, and each entry in the checkout
    /// by its number on the tape, its symbol and its line.
    fn guards(&mut self, images: &[Image]) -> (Vec<Place>, Vec<(u32, &str, usize)>) {
        for image in images {
            if !self.images.contains_key(&image.path) {
                let placed = self.image(image);
                self.images.insert(image.path.clone(), placed);
            }
        }
        let (mut places, mut named) = (Vec::new(), Vec::new());
        for image in images {
            let placed = &self.images[&image.path];
            named.extend(placed.named.iter().map(|(index, symbol, line)| ((places.len() + index + 1) as u32, symbol.as_str(), *line)));
            places.extend_from_slice(&placed.places);
        }
        (places, named)
    }

    fn file(&mut self, path: &Path) -> Option<usize> {
        let (files, root) = (&mut self.files, &self.root);
        *self.read.entry(path.to_owned()).or_insert_with(|| {
            File::read(path, root).map(|file| {
                files.push(file);
                files.len() - 1
            })
        })
    }

    /// Where each of an image's guards is, by its line tables: an entry at the function it enters, any other block
    /// in the function and the innermost loop body around it.
    fn image(&mut self, image: &Image) -> Placed {
        let mut placed = Placed { places: vec![Place::Nowhere; image.guards.len()], named: Vec::new() };
        let Some((loader, start)) = loader(&image.path) else {
            placed.places.fill(Place::Unread);
            return placed;
        };
        // Every other block first, since an entry is placed by the block after it.
        let mut entries = Vec::new();
        // The blocks rustc wrote no other function into, which are code of the function whose entry they follow.
        let mut own = vec![false; image.guards.len()];
        for (index, (pc, entry)) in image.guards.iter().enumerate() {
            let Some(probe) = pc.checked_sub(image.base).map(|at| at + start) else { continue };
            let Ok(mut frames) = loader.find_frames(probe) else { continue };
            let Ok(Some(frame)) = frames.next() else { continue };
            own[index] = !matches!(frames.next(), Ok(Some(_)));
            let Some(location) = frame.location else { continue };
            let (Some(path), Some(line)) = (location.file, location.line) else { continue };
            let Some(file) = self.file(Path::new(path)) else { continue };
            let line = line as usize;
            if *entry {
                let function = frame.function.as_ref().and_then(|name| name.raw_name().ok()).map(|name| demangled(&name)).unwrap_or_default();
                let symbol = loader.find_symbol(probe).map(demangled).unwrap_or_default();
                entries.push((index, file, line, function, symbol));
            } else {
                let column = location.column.unwrap_or(0) as usize;
                placed.places[index] = (column > 0).then(|| self.inside(file, line, column)).flatten().unwrap_or(Place::Nowhere);
            }
        }
        for (index, file, line, function, symbol) in entries {
            // A function's guards follow its entry's in the table, up to the next entry.
            let next = image.guards[index + 1..].iter().zip(&placed.places[index + 1..]).take_while(|((_, entry), _)| !entry).map(|(_, place)| *place).find(|place| *place != Place::Nowhere);
            placed.places[index] = self.entered(file, line, &function, &symbol, next).map_or(Place::Nowhere, |ordinal| Place::Entry(file, ordinal));
            if !function.starts_with('{') && !function.contains("::{") {
                placed.named.push((index, symbol.clone(), line));
            }
        }
        let entry: Vec<bool> = image.guards.iter().map(|(_, entry)| *entry).collect();
        owned(&mut placed.places, &entry, &own);
        placed
    }

    /// The function a block at a 1-based line and byte column is code of, and the innermost loop body of that
    /// function around it.
    fn inside(&self, file: usize, line: usize, column: usize) -> Option<Place> {
        let blocks = &self.files[file].cut()?.blocks;
        let innermost = self.files[file].charged(line, column)? as usize;
        let around = |outer: usize| blocks[outer].start <= blocks[innermost].start && blocks[innermost].end <= blocks[outer].end;
        let function = (0..=innermost).rev().find(|at| blocks[*at].kind == Kind::Function && around(*at))?;
        let body = (function..=innermost).rev().find(|at| blocks[*at].kind == Kind::Loop && around(*at));
        Some(Place::Inside { file, function: function as u32, body: body.map(|at| at as u32) })
    }

    /// The function declared on `line` that an entry enters: a closure by its number and depth; else the one its `next` block, in the same function, is in;
    /// without one, the function of that name as the debug information gives it as `own`, or for a closure the one
    /// closure on the line that is not the function its `symbol` says it was written in.
    fn entered(&self, at: usize, line: usize, own: &str, symbol: &str, next: Option<Place>) -> Option<u32> {
        let file = &self.files[at];
        let cut = file.cut()?;
        let declared = |ordinal: u32| cut.blocks.get(ordinal as usize).is_some_and(|block| block.kind == Kind::Function && file.line_of(block.start) == line);
        // A closure's debug name is its number among the closures of the function it is written in, and its symbol
        // says how many closures deep it is: the closure on the line with both is the one.
        let number = own.rsplit("::").next().and_then(|it| it.strip_prefix("{closure#")).and_then(|it| it.strip_suffix('}')).and_then(|it| it.parse().ok());
        if let Some(number) = number {
            let depth = symbol.split("::").filter(|segment| segment.starts_with('{') && segment.contains("closure")).count();
            let mut found = (0..cut.blocks.len() as u32).filter(|ordinal| declared(*ordinal) && file.numbered(*ordinal) == Some((number, depth)));
            if let (Some(ordinal), None) = (found.next(), found.next()) {
                return Some(ordinal);
            }
        }
        if let Some(Place::Inside { file: inside, function, .. }) = next {
            if inside == at && declared(function) {
                return Some(function);
            }
        }
        let own = own.rsplit("::").next()?;
        let closure = own.starts_with('{');
        let around = symbol.split("::").filter(|segment| !segment.starts_with('{')).last().unwrap_or("");
        let mut found = cut.blocks.iter().enumerate().filter(|(_, block)| block.kind == Kind::Function && file.line_of(block.start) == line).filter(|(_, block)| {
            let last = block.name.rsplit('/').next().unwrap_or(&block.name);
            if closure { last != around } else { last == own }
        });
        let (ordinal, _) = found.next()?;
        // Two closures on the line are two it could be.
        (!closure || found.next().is_none()).then_some(ordinal as u32)
    }

    /// The story of one test, its header and its visits: an entry a visit, and a round of a loop a visit of its body;
    /// its family the line of `test`, the guard that enters the test's own function, where the tape first holds it.
    /// The tape ended with nothing left off.
    fn told(&self, test_file: &str, name: &str, guards: &[Place], tape: &[u32], test: Option<(u32, usize)>) -> (Map<String, Value>, Vec<i32>) {
        let mut bases: HashMap<usize, u32> = HashMap::new();
        let mut rows: Vec<(String, u32)> = Vec::new();
        let mut visits: Vec<i32> = Vec::new();
        let mut total = 0u32;
        let mut family = None;
        let mut unplaced = 0u64;
        // Each thread's runs of the tape, in the order the threads first wrote.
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
        for (_, runs) in &threads {
            // The functions the thread is in, innermost last, each with the guard of it the thread ran last.
            let mut frames: Vec<((usize, u32), u32)> = Vec::new();
            // The guard each body was first gone into by, and the guard of its function before it: a round goes into
            // the body from where the first went in from, or back to where the first went in, as a `loop` does.
            let mut heads: HashMap<(usize, u32), (u32, u32)> = HashMap::new();
            for number in runs.iter().flat_map(|run| &tape[run.clone()]) {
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
                    let count = self.files[file].blocks();
                    rows.push((self.files[file].id().to_owned(), count));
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
}

/// Each block of `places` rustc wrote no other function into, as `own` says, charged to the function whose entry it
/// follows in the table where its line and column put it in another: a function's guards follow its entry's.
fn owned(places: &mut [Place], entry: &[bool], own: &[bool]) {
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
fn own_entry(named: &[(u32, &str, usize)], crate_name: &str, name: &str) -> Option<(u32, usize)> {
    let own = format!("{crate_name}::{name}");
    named.iter().find(|(_, symbol, _)| *symbol == own).map(|(number, _, line)| (*number, *line))
}

/// A symbol as Rust spells it, without the hash a legacy symbol ends in; any other name as it is.
fn demangled(name: &str) -> String {
    format!("{:#}", rustc_demangle::demangle(name))
}

/// The line tables of an executable, and the address its first loaded segment asks to be loaded at: what an
/// address minus where the image was loaded is added to.
fn loader(path: &Path) -> Option<(addr2line::Loader, u64)> {
    use object::{Object, ObjectSegment};
    let bytes = std::fs::read(path).ok()?;
    let start = object::File::parse(&*bytes).ok()?.segments().filter(|segment| segment.file_range().1 > 0).map(|segment| segment.address()).min()?;
    Some((addr2line::Loader::new(path).ok()?, start))
}

#[cfg(test)]
#[path = "rust_story_tests.rs"]
mod tests;
