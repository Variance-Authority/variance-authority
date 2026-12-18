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
//! the one declared on that line by the name the executable gives it: a closure
//! is the function on its line that is not the one it was written in. A loop's
//! round is the block that comes first in its body, by line and column: it runs
//! once a round whichever way the round goes on.

// compass: variance-authority.reach.story

use std::collections::HashMap;
use std::path::{Path, PathBuf};

use napi::bindgen_prelude::Buffer;
use napi_derive::napi;
use serde_json::{json, Map, Value};
use variance_sense_instrument::native::Kind;

use crate::rust_coverage::File;
use crate::story_file;

/// One test's tape: its libtest name and where its process wrote `<pid>.tape` and `<pid>.pcs`.
#[napi(object)]
pub struct RustTaped {
    pub name: String,
    pub directory: String,
    pub pid: u32,
}

/// Each test's story, or `None` where its process left no tape it can read.
///
/// `root` is the checkout: a block outside it is no region. `test_file` is the
/// file the stories are of, as the record's journals name the test file.
/// What the tests' processes started told their own tapes, which are not read.
#[napi(js_name = "rustStories", catch_unwind)]
pub fn rust_stories(root: String, test_file: String, tests: Vec<RustTaped>) -> Vec<Option<Buffer>> {
    let mut places = Places { root: PathBuf::from(root), files: Vec::new(), read: HashMap::new(), images: HashMap::new() };
    tests
        .iter()
        .map(|test| {
            let directory = Path::new(&test.directory);
            let table = std::fs::read(directory.join(format!("{}.pcs", test.pid))).ok()?;
            let tape = std::fs::read(directory.join(format!("{}.tape", test.pid))).ok()?;
            let guards = places.guards(&parse(&table)?);
            let tape: Vec<u32> = tape.chunks_exact(4).map(|bytes| u32::from_le_bytes(bytes.try_into().unwrap())).collect();
            Some(Buffer::from(places.story(&test_file, &test.name, &guards, &tape)))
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

/// A guard's region: the file among [`Places::files`] and the region's ordinal.
type Place = Option<(usize, u32)>;

struct Places {
    root: PathBuf,
    files: Vec<File>,
    read: HashMap<PathBuf, Option<usize>>,
    /// Each image's guards placed, by its path and the address it was loaded at.
    images: HashMap<(PathBuf, u64), Vec<Place>>,
}

impl Places {
    /// Every guard of the table placed, numbered as the tape numbers them less one.
    fn guards(&mut self, images: &[Image]) -> Vec<Place> {
        let mut placed = Vec::new();
        for image in images {
            if !self.images.contains_key(&(image.path.clone(), image.base)) {
                let places = self.image(image);
                self.images.insert((image.path.clone(), image.base), places);
            }
            placed.extend_from_slice(&self.images[&(image.path.clone(), image.base)]);
        }
        placed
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

    /// Where each of an image's guards is, by its line tables: an entry at the function it enters, the first block
    /// of a loop's body at the body, and every other block nowhere.
    fn image(&mut self, image: &Image) -> Vec<Place> {
        let mut places = vec![None; image.guards.len()];
        let Some((loader, start)) = loader(&image.path) else { return places };
        // The block that comes first in each loop's body, by its line and column, and its guard.
        let mut first: HashMap<(usize, u32), ((usize, usize), usize)> = HashMap::new();
        for (index, (pc, entry)) in image.guards.iter().enumerate() {
            let Some(at) = pc.checked_sub(image.base) else { continue };
            let Ok(mut frames) = loader.find_frames(at + start) else { continue };
            let Ok(Some(frame)) = frames.next() else { continue };
            let Some(location) = frame.location else { continue };
            let (Some(path), Some(line)) = (location.file, location.line) else { continue };
            let Some(file) = self.file(Path::new(path)) else { continue };
            let line = line as usize;
            if *entry {
                let function = frame.function.as_ref().and_then(|name| name.demangle().ok()).map(|name| name.into_owned()).unwrap_or_default();
                places[index] = self.entered(file, line, &function).map(|ordinal| (file, ordinal));
                continue;
            }
            let column = location.column.unwrap_or(0) as usize;
            let Some(ordinal) = (column > 0).then(|| self.files[file].charged(line, column)).flatten() else { continue };
            if self.files[file].cut().is_some_and(|cut| cut.blocks[ordinal as usize].kind == Kind::Loop) {
                let seen = first.entry((file, ordinal)).or_insert(((line, column), index));
                if (line, column) < seen.0 {
                    *seen = ((line, column), index);
                }
            }
        }
        for ((file, ordinal), (_, index)) in first {
            places[index] = Some((file, ordinal));
        }
        places
    }

    /// The function declared on `line` that `function`, as the executable names it, is: by its own name, or for a
    /// closure the function on the line that is not the one the closure was written in.
    fn entered(&self, file: usize, line: usize, function: &str) -> Option<u32> {
        let file = &self.files[file];
        let cut = file.cut()?;
        let segments: Vec<&str> = trimmed(function).split("::").collect();
        let own = *segments.last()?;
        let closure = own.starts_with("{closure");
        let around = segments.iter().rev().find(|segment| !segment.starts_with('{')).copied().unwrap_or("");
        cut.blocks
            .iter()
            .enumerate()
            .filter(|(_, block)| block.kind == Kind::Function && file.line_of(block.start) == line)
            .find(|(_, block)| {
                let last = block.name.rsplit('/').next().unwrap_or(&block.name);
                if closure { last != around } else { last == own }
            })
            .map(|(ordinal, _)| ordinal as u32)
    }

    /// The story of one test: each placed guard a visit, its family the first function of the test's own file it
    /// entered below its own function.
    fn story(&self, test_file: &str, name: &str, guards: &[Place], tape: &[u32]) -> Vec<u8> {
        let mut bases: HashMap<usize, u32> = HashMap::new();
        let mut rows: Vec<(String, u32)> = Vec::new();
        let mut visits: Vec<i32> = Vec::new();
        let mut placed: Vec<(usize, u32)> = Vec::new();
        let mut total = 0u32;
        for number in tape {
            let Some(Some((file, ordinal))) = (*number as usize).checked_sub(1).and_then(|at| guards.get(at)) else { continue };
            let base = *bases.entry(*file).or_insert_with(|| {
                let count = self.files[*file].blocks();
                rows.push((self.files[*file].id().to_owned(), count));
                total += count;
                total - count
            });
            visits.push((base + ordinal) as i32);
            placed.push((*file, *ordinal));
        }
        let mut header = Map::new();
        header.insert("file".into(), json!(test_file));
        header.insert("name".into(), json!(name));
        header.insert("rows".into(), json!(rows));
        header.insert("before".into(), json!(0));
        header.insert("untaped".into(), json!(0));
        header.insert("interleaved".into(), json!(0));
        if let Some((at, line)) = self.family(name, &placed) {
            header.insert("lines".into(), Value::Array(vec![json!([at, line, 0])]));
        }
        story_file::encode(&header, &visits)
    }

    /// The position and line of the first function the test entered, below its own, in the file its own is in. Tests
    /// that run one function of their file at several sizes are one family, as one `it.each` body is.
    fn family(&self, name: &str, placed: &[(usize, u32)]) -> Option<(usize, usize)> {
        let test = name.replace("::", "/");
        let entry = |file: usize, ordinal: u32| {
            let block = &self.files[file].cut()?.blocks[ordinal as usize];
            (block.kind == Kind::Function).then_some(block)
        };
        let at = placed.iter().position(|(file, ordinal)| {
            entry(*file, *ordinal).is_some_and(|block| test == block.name || test.ends_with(&format!("/{}", block.name)))
        })?;
        let (own, function) = placed[at];
        placed.iter().enumerate().skip(at + 1).find_map(|(position, (file, ordinal))| {
            let block = entry(*file, *ordinal).filter(|_| *file == own && *ordinal != function)?;
            Some((position, self.files[*file].line_of(block.start)))
        })
    }
}

/// A demangled name without the hash a legacy symbol ends in.
fn trimmed(function: &str) -> &str {
    match function.rsplit_once("::h") {
        Some((name, hash)) if hash.len() == 16 && hash.bytes().all(|byte| byte.is_ascii_hexdigit()) => name,
        _ => function,
    }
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
