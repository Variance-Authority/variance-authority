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
//!
//! This file is the wiring: it reads each test's table and tape, and hands them
//! to [`places`], which places the guards, and to [`told`], which tells the story.

// compass: variance-authority.reach.story

use std::collections::HashMap;
use std::path::{Path, PathBuf};

use napi::bindgen_prelude::Int32Array;
use napi_derive::napi;

#[path = "rust_story_places.rs"]
mod places;
#[path = "rust_story_told.rs"]
mod told;

use places::{parse, Places};
use told::{closed, ended, own_entry, told};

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
            let files: Vec<(&str, u32)> = places.files.iter().map(|file| (file.id(), file.blocks())).collect();
            let (header, visits) = told(&files, &test_file, &test.name, &guards, &tape, own);
            Some(RustStory { header: closed(header, left), visits: Int32Array::new(visits) })
        })
        .collect()
}

#[cfg(test)]
#[path = "rust_story_tests.rs"]
mod tests;
