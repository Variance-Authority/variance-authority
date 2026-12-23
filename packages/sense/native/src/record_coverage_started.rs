//! The Node programs each test file started, as a record's columns hold them:
//! one state a test, and one row a start, the module that called and the
//! program it named.
//!
//! *Nobody watched* and *watched, and none* are different facts: a test skipped
//! over a changed module is skipped on the second and never on the first. A
//! runner whose process the watch cannot sit in is a third, so its tests are
//! told apart from a record made before anybody looked.
//!
//! A run cut to some cases of a file saw some of its starts, so it adds to what
//! a whole run held and never takes a start away; it cannot make up for a run
//! nobody watched ([`Started::joined`]).

use crate::journey_columns::{Column, Decoded};
use crate::record_layout::LAYOUT;

/// What is known of the programs one test file started, its strings as ids.
#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) enum Started {
    /// No recorder looked: an older record, or a file whose run ended before it said.
    Unwatched,
    /// The starts seen, `(caller, program)`, none held twice. The program is
    /// `coverage.no_program` where no repository or package file names it.
    Watched(Vec<(u32, u32)>),
    /// The runner's process cannot be watched.
    Unwatchable,
}

impl Started {
    /// The same starts with strings numbered by `rank`, in order of those numbers.
    pub fn ranked(self, mut rank: impl FnMut(u32) -> u32) -> Self {
        let Started::Watched(mut starts) = self else { return self };
        for (caller, program) in &mut starts {
            *caller = rank(*caller);
            *program = if *program == LAYOUT.coverage.no_program { *program } else { rank(*program) };
        }
        starts.sort_unstable();
        starts.dedup();
        Started::Watched(starts)
    }

    /// What is known after a run of some cases saw `seen`, both numbered by one rank.
    pub fn joined(self, seen: Self) -> Self {
        let state = joined_watch(self.state(), seen.state());
        Started::held(state, || [self, seen].into_iter().flat_map(Started::starts).collect()).ranked(|id| id)
    }

    /// What a row of state `state` holds, its starts read only where it was watched.
    fn held(state: u8, starts: impl FnOnce() -> Vec<(u32, u32)>) -> Self {
        match LAYOUT.coverage.watches[usize::from(state)].as_str() {
            "watched" => Started::Watched(starts()),
            "unwatchable" => Started::Unwatchable,
            _ => Started::Unwatched,
        }
    }

    fn state(&self) -> u8 {
        code(match self {
            Started::Unwatched => "unwatched",
            Started::Watched(_) => "watched",
            Started::Unwatchable => "unwatchable",
        })
    }

    fn starts(self) -> Vec<(u32, u32)> {
        if let Started::Watched(starts) = self { starts } else { Vec::new() }
    }

    /// Every string id the starts name.
    pub fn strings(&self) -> impl Iterator<Item = u32> + '_ {
        let starts = if let Started::Watched(starts) = self { starts.as_slice() } else { &[] };
        starts.iter().flat_map(|(caller, program)| [*caller, *program]).filter(|id| *id != LAYOUT.coverage.no_program)
    }
}

/// The started programs of every test, in the order the tests are written.
pub(crate) struct StartedColumns {
    watch: Vec<u8>,
    offsets: Vec<u32>,
    caller: Vec<u32>,
    program: Vec<u32>,
}

impl StartedColumns {
    pub fn sized(tests: usize) -> Self {
        let mut offsets = Vec::with_capacity(tests + 1);
        offsets.push(0);
        StartedColumns { watch: Vec::with_capacity(tests), offsets, caller: Vec::new(), program: Vec::new() }
    }

    /// The columns as a caller or a record holds them, checked against `tests` and `strings`.
    pub fn checked(watch: Vec<u8>, offsets: Vec<u32>, caller: Vec<u32>, program: Vec<u32>, tests: usize, strings: usize) -> Result<Self, String> {
        let layout = &LAYOUT.coverage;
        if watch.len() != tests || offsets.len() != tests + 1 || program.len() != caller.len() {
            return Err(format!("record section {} does not hold one row a test", layout.started.watch));
        }
        crate::record_coverage::bounds(&layout.started.offsets, &offsets, caller.len())?;
        if watch.iter().any(|state| usize::from(*state) >= layout.watches.len()) {
            return Err(format!("record section {} names a state this build does not know", layout.started.watch));
        }
        // A start on a test nobody watched would be read by nothing: the row is damage, not a fact.
        if offsets.windows(2).zip(&watch).any(|(bounds, state)| bounds[0] != bounds[1] && *state != watched()) {
            return Err(format!("record section {} holds starts of a test nobody watched", layout.started.offsets));
        }
        let named = |id: &u32| (*id as usize) < strings;
        if !caller.iter().all(named) || !program.iter().all(|id| *id == layout.no_program || named(id)) {
            return Err(format!("record section {} names a string past the dictionary", layout.started.program));
        }
        Ok(StartedColumns { watch, offsets, caller, program })
    }

    /// The columns of an open record of `tests` tests and `strings` strings.
    pub fn read(decoded: &mut Decoded, tests: usize, strings: usize) -> Result<Self, String> {
        let names = &LAYOUT.coverage.started;
        Self::checked(
            decoded.take_bytes(&names.watch)?,
            decoded.take_words(&names.offsets)?,
            decoded.take_words(&names.caller)?,
            decoded.take_words(&names.program)?,
            tests,
            strings,
        )
    }

    pub fn push(&mut self, started: Started) {
        self.watch.push(started.state());
        for (caller, program) in started.starts() {
            self.caller.push(caller);
            self.program.push(program);
        }
        self.offsets.push(self.caller.len() as u32);
    }

    pub fn of(&self, test: usize) -> Started {
        Started::held(self.watch[test], || {
            let range = self.offsets[test] as usize..self.offsets[test + 1] as usize;
            range.map(|start| (self.caller[start], self.program[start])).collect()
        })
    }

    /// Every string id written, a start with no program naming one string.
    pub fn strings_mut(&mut self) -> impl Iterator<Item = &mut u32> {
        self.caller.iter_mut().chain(self.program.iter_mut().filter(|id| **id != LAYOUT.coverage.no_program))
    }

    pub fn strings(&self) -> impl Iterator<Item = &u32> {
        self.caller.iter().chain(self.program.iter().filter(|id| **id != LAYOUT.coverage.no_program))
    }

    pub fn encoded(self) -> [Column; 4] {
        let names = &LAYOUT.coverage.started;
        [
            Column::Bytes(&names.watch, self.watch),
            Column::Words(&names.offsets, self.offsets),
            Column::Words(&names.caller, self.caller),
            Column::Words(&names.program, self.program),
        ]
    }
}

/// What two recorders of one test file's runs know together, each a place in
/// `coverage.watches`. One that did not watch may have missed a start, so
/// nothing the other saw makes the list whole.
fn joined_watch(one: u8, other: u8) -> u8 {
    let either = |state: &str| [one, other].contains(&code(state));
    code(["unwatched", "unwatchable"].into_iter().find(|state| either(state)).unwrap_or("watched"))
}

fn code(state: &str) -> u8 {
    LAYOUT.coverage.watches.iter().position(|name| name == state).expect("record-layout.json names every watch state") as u8
}

fn watched() -> u8 {
    code("watched")
}

#[cfg(test)]
#[path = "record_coverage_started_tests.rs"]
mod tests;
