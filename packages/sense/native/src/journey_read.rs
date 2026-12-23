//! A journey file opened once, its columns checked against each other, and
//! every question about it answered off those columns.
//!
//! The projection and the selection read the same file the same way; this is
//! that one reading. Nothing is decompressed until a question reaches it
//! ([`journey_lazy`](crate::journey_lazy)), and nothing here expands a set until
//! a caller names the region it wants, because a stitched day holds its
//! crossings as interned sets and expanding all of them is exactly the cost the
//! addon exists to avoid. A module is found by its path with a binary search:
//! both encoders sort the string table by code unit and write module rows in
//! that order, so ascending module ids are ascending paths. A file whose ids do
//! not ascend — one written before rows were sorted, or holding a path twice —
//! is answered through a table of every path instead, built the first time it
//! is asked.

use std::cell::OnceCell;
use std::collections::HashMap;
use std::fs;

use crate::case_id;
use crate::case_said::{self, Heard};
use crate::journey_lazy::{Handle, Lazy};
use crate::crossing_sets::decode_set;
use crate::journey_format::{OVERWRITTEN, OWNER};
use crate::journey_record::NO_OWNER;
use crate::order;
use crate::record_layout::LAYOUT;


/// One region of a module, as the columns spell it.
#[derive(Clone, Copy)]
pub(crate) struct Region {
    /// The region's row in the file, which is its identity within this reading.
    pub at: usize,
    pub kind: u32,
    pub name: u32,
    pub path: u32,
    pub start: u32,
    pub end: u32,
    pub source: bool,
    pub loaded: bool,
    pub called: u32,
    /// The set of cases whose crossing of the region is not known: the record
    /// was cut to a text an edit wrote over the region they were measured at,
    /// so they ran another text there (`landedThrough` in `region-edit.ts`).
    /// None of them is in `called`. `None` in a file with no such case.
    pub overwritten: Option<u32>,
    /// The region holding this one, by its place among its module's regions,
    /// always before it. `None` on the module root, and on every region of a
    /// file written before regions named their owners.
    pub owner: Option<u32>,
}

impl Region {
    /// The last line the region holds: its first when it ends above its start.
    pub fn last(&self) -> u32 {
        self.start.max(self.end)
    }

    /// Whether the region, with source or without, holds one of `lines`. One
    /// written without an origin has `no_line` at both ends, so it holds none.
    pub fn holds_any(&self, lines: &Lines) -> bool {
        lines.meet(self.start, self.last())
    }
}

/// Inclusive line ranges in ascending order, none touching the next, so each
/// question about them is a bisection.
pub(crate) struct Lines(Vec<(u32, u32)>);

impl Lines {
    pub fn of(ranges: &[(u32, u32)]) -> Self {
        let mut sorted = ranges.to_vec();
        sorted.sort_unstable();
        let mut merged: Vec<(u32, u32)> = Vec::with_capacity(sorted.len());
        for (start, end) in sorted {
            match merged.last_mut() {
                Some((_, last)) if start <= last.saturating_add(1) => *last = end.max(*last),
                _ => merged.push((start, end)),
            }
        }
        Self(merged)
    }

    fn meet(&self, first: u32, last: u32) -> bool {
        let next = self.0.partition_point(|(_, end)| *end < first);
        self.0.get(next).is_some_and(|(start, _)| *start <= last)
    }
}

struct Columns {
    strings: Handle,
    string_offsets: Handle,
    test_ids: Handle,
    test_files: Handle,
    test_names: Handle,
    /// `tests.stopped`, absent in a file written before cases carried it.
    test_settled: Option<Handle>,
    /// `tests.said`, absent where no case was listened to.
    said: Option<Handle>,
    /// `tests.read`, absent where no case was listened to, as in a record from before breadcrumbs.
    read: Option<Handle>,
    /// `tests.misused`, absent where no case was listened to for reads.
    misused: Option<Handle>,
    module_files: Handle,
    module_blocks: Handle,
    kinds: Handle,
    names: Handle,
    paths: Handle,
    starts: Handle,
    ends: Handle,
    sources: Handle,
    called: Handle,
    /// `blocks.overwrittenSet`, absent where no region holds an overwritten case.
    overwritten: Option<Handle>,
    /// `blocks.owner`, absent in a file written before regions named their owners.
    owners: Option<Handle>,
    loaded: Handle,
    sets: Handle,
    set_offsets: Handle,
}

pub(crate) struct Journey {
    lazy: Lazy,
    columns: Columns,
    tests: usize,
    modules: usize,
    /// Whether module ids strictly ascend, so a path can be binary-searched.
    sorted: bool,
    by_path: OnceCell<HashMap<String, usize>>,
}

impl Journey {
    pub fn open(file: &str) -> Result<Journey, String> {
        let bytes = fs::read(file).map_err(|error| format!("cannot read {file}: {error}"))?;
        Journey::of(file, bytes)
    }

    /// The journey file `file` held as `bytes`, for a caller that has read them:
    /// a coverage record's case index, or a case index on its own.
    pub fn of(file: &str, bytes: Vec<u8>) -> Result<Journey, String> {
        let bytes = crate::journey_columns::recorded_cases(bytes);
        let lazy = Lazy::new(bytes, LAYOUT.cases.format)
            .map_err(|error| format!("cannot read journey file {file}: {error}"))?;
        let columns = Columns {
            strings: lazy.column("strings.blob", 1)?,
            string_offsets: lazy.column("strings.off", 4)?,
            test_ids: lazy.column("tests.id", 4)?,
            test_files: lazy.column("tests.file", 4)?,
            test_names: lazy.column("tests.name", 4)?,
            test_settled: if lazy.has("tests.stopped") { Some(lazy.column("tests.stopped", 1)?) } else { None },
            said: if lazy.has(case_said::SAID_SECTION) { Some(lazy.column(case_said::SAID_SECTION, 1)?) } else { None },
            read: if lazy.has(case_said::READ_SECTION) { Some(lazy.column(case_said::READ_SECTION, 1)?) } else { None },
            misused: if lazy.has(case_said::MISUSED_SECTION) { Some(lazy.column(case_said::MISUSED_SECTION, 1)?) } else { None },
            module_files: lazy.column("modules.file", 4)?,
            module_blocks: lazy.column("modules.blocks", 4)?,
            kinds: lazy.column("blocks.kind", 4)?,
            names: lazy.column("blocks.name", 4)?,
            paths: lazy.column("blocks.path", 4)?,
            starts: lazy.column("blocks.start", 4)?,
            ends: lazy.column("blocks.end", 4)?,
            sources: lazy.column("blocks.source", 1)?,
            called: lazy.column("blocks.calledSet", 4)?,
            overwritten: if lazy.has(OVERWRITTEN) { Some(lazy.column(OVERWRITTEN, 4)?) } else { None },
            owners: if lazy.has(OWNER) { Some(lazy.column(OWNER, 4)?) } else { None },
            loaded: lazy.column("blocks.loaded", 1)?,
            sets: lazy.column("sets.blob", 1)?,
            set_offsets: lazy.column("sets.off", 4)?,
        };
        let tests = lazy.rows(columns.test_ids);
        let modules = lazy.rows(columns.module_files);
        let mut journey = Journey { lazy, columns, tests, modules, sorted: false, by_path: OnceCell::new() };
        journey.check()?;
        journey.sorted = journey.ascending()?;
        Ok(journey)
    }

    /// Row counts agree, and every module's regions are a range inside the
    /// region columns. The counts come from the header; the bounds are the one
    /// column read whole here, one word per module.
    fn check(&self) -> Result<(), String> {
        let rows = |column| self.lazy.rows(column);
        let c = &self.columns;
        if rows(c.test_files) != self.tests
            || rows(c.test_names) != self.tests
            || c.test_settled.is_some_and(|column| rows(column) != self.tests)
        {
            return Err("test columns disagree".to_owned());
        }
        if rows(c.module_blocks) != self.modules + 1 {
            return Err("module columns disagree".to_owned());
        }
        let blocks = rows(c.kinds);
        let lengths = [rows(c.names), rows(c.paths), rows(c.starts), rows(c.ends), rows(c.sources), rows(c.called), rows(c.loaded)];
        if lengths.into_iter().chain(c.overwritten.map(rows)).chain(c.owners.map(rows)).any(|length| length != blocks) {
            return Err("block columns disagree".to_owned());
        }
        let mut previous = 0;
        for module in 0..=self.modules {
            let bound = self.lazy.word(c.module_blocks, module)? as usize;
            if bound < previous || bound > blocks {
                return Err("module block bounds are invalid".to_owned());
            }
            previous = bound;
        }
        Ok(())
    }

    fn ascending(&self) -> Result<bool, String> {
        let mut previous = None;
        for module in 0..self.modules {
            let id = self.lazy.word(self.columns.module_files, module)?;
            if previous.is_some_and(|before| before >= id) {
                return Ok(false);
            }
            previous = Some(id);
        }
        Ok(true)
    }

    pub fn text(&self, id: u32) -> Result<&str, String> {
        let bytes = self.lazy.entry(self.columns.strings, self.columns.string_offsets, id as usize)?;
        std::str::from_utf8(bytes).map_err(|_| "journey string is not UTF-8".to_owned())
    }

    pub fn tests(&self) -> usize {
        self.tests
    }

    pub fn test_id(&self, test: usize) -> Result<&str, String> {
        self.text(self.lazy.word(self.columns.test_ids, test)?)
    }

    pub fn test_file(&self, test: usize) -> Result<&str, String> {
        self.text(self.lazy.word(self.columns.test_files, test)?)
    }

    pub fn test_name(&self, test: usize) -> Result<&str, String> {
        self.text(self.lazy.word(self.columns.test_names, test)?)
    }

    /// The case's name, numbered when its file repeats it: `adds#1`. The bare
    /// name where the case's id is not one a fold gave.
    pub fn test_numbered_name(&self, test: usize) -> Result<&str, String> {
        match case_id::numbered_name(self.test_id(test)?, self.test_file(test)?) {
            Some(name) => Ok(name),
            None => self.test_name(test),
        }
    }

    /// How the case settled, when the file says.
    pub fn test_settled(&self, test: usize) -> Result<Option<u8>, String> {
        self.columns.test_settled.map(|column| self.lazy.byte(column, test)).transpose()
    }

    pub(crate) fn test_words(&self, name: &str) -> Result<Option<Vec<u32>>, String> {
        if !self.lazy.has(name) { return Ok(None) }
        let column = self.lazy.column(name, 4)?;
        if self.lazy.rows(column) != self.tests { return Err("test columns disagree".into()) }
        (0..self.tests).map(|row| self.lazy.word(column, row)).collect::<Result<_, _>>().map(Some)
    }

    /// A timed case column (`duration`, `limit`) row by row: `None` where the
    /// record has no such column, or no runner timed the case.
    pub(crate) fn test_times(&self, name: &str) -> Result<Vec<Option<u32>>, String> {
        let words = self.test_words(name)?;
        Ok((0..self.tests)
            .map(|row| words.as_ref().map(|words| words[row]).filter(|&word| word != crate::record_layout::LAYOUT.coverage.no_duration))
            .collect())
    }

    /// What each case said it arranged and the code read, `None` for a case
    /// nobody listened to.
    pub fn heard(&self) -> Result<Vec<Option<Heard>>, String> {
        let bytes = |column: Option<Handle>| column.map(|column| self.lazy.all_bytes(column)).transpose();
        let (said, read, misused) = (bytes(self.columns.said)?, bytes(self.columns.read)?, bytes(self.columns.misused)?);
        case_said::read([said.as_deref(), read.as_deref(), misused.as_deref()], self.tests, |set| self.members(set))
    }

    /// Each test's file, by test index.
    pub fn test_file_names(&self) -> Result<Vec<&str>, String> {
        (0..self.tests).map(|test| self.test_file(test)).collect()
    }

    pub fn modules(&self) -> usize {
        self.modules
    }

    pub fn module_file(&self, module: usize) -> Result<&str, String> {
        self.text(self.lazy.word(self.columns.module_files, module)?)
    }

    /// Every file the journey holds a module row for, in row order.
    pub fn files(&self) -> Result<Vec<&str>, String> {
        (0..self.modules).map(|module| self.module_file(module)).collect()
    }

    /// The module row for `file`: a binary search of the module paths, or the
    /// table of every path when they are not in order.
    pub fn module_of(&self, file: &str) -> Result<Option<usize>, String> {
        if !self.sorted {
            if self.by_path.get().is_none() {
                let mut table = HashMap::with_capacity(self.modules);
                for module in 0..self.modules {
                    table.insert(self.module_file(module)?.to_owned(), module);
                }
                let _ = self.by_path.set(table);
            }
            return Ok(self.by_path.get().and_then(|table| table.get(file).copied()));
        }
        let (mut low, mut high) = (0, self.modules);
        while low < high {
            let middle = low + (high - low) / 2;
            match order::code_unit(self.module_file(middle)?, file) {
                std::cmp::Ordering::Less => low = middle + 1,
                std::cmp::Ordering::Greater => high = middle,
                std::cmp::Ordering::Equal => return Ok(Some(middle)),
            }
        }
        Ok(None)
    }

    /// One module's regions, read out of the columns that hold them.
    pub fn regions(&self, module: usize) -> Result<Vec<Region>, String> {
        let c = &self.columns;
        let from = self.lazy.word(c.module_blocks, module)? as usize;
        let to = self.lazy.word(c.module_blocks, module + 1)? as usize;
        (from..to)
            .map(|at| {
                Ok(Region {
                    at,
                    kind: self.lazy.word(c.kinds, at)?,
                    name: self.lazy.word(c.names, at)?,
                    path: self.lazy.word(c.paths, at)?,
                    start: self.lazy.word(c.starts, at)?,
                    end: self.lazy.word(c.ends, at)?,
                    source: self.lazy.byte(c.sources, at)? == 1,
                    loaded: self.lazy.byte(c.loaded, at)? == 1,
                    called: self.lazy.word(c.called, at)?,
                    overwritten: c.overwritten.map(|column| self.lazy.word(column, at)).transpose()?,
                    owner: c.owners.map(|column| self.lazy.word(column, at)).transpose()?.filter(|owner| *owner != NO_OWNER),
                })
            })
            .collect()
    }

    /// The cases whose crossing of `region` is not known, none of them among
    /// the ones that entered it.
    pub fn overwritten(&self, region: &Region) -> Result<Vec<u32>, String> {
        region.overwritten.map_or_else(|| Ok(Vec::new()), |set| self.members(set))
    }

    /// The tests in set `set`: the ones that entered every region pointing at it.
    pub fn members(&self, set: u32) -> Result<Vec<u32>, String> {
        let bytes = self
            .lazy
            .entry(self.columns.sets, self.columns.set_offsets, set as usize)
            .map_err(|_| format!("journey set id {set} is out of bounds"))?;
        decode_set(bytes, self.tests)
    }
}

/// Add to `into` the regions among `candidates` an edit to `line` charges, by
/// the rule `chargeLine` in `blocks-around.ts` states, in their order among
/// `candidates`: the narrowest regions with source holding the line, the next
/// ones out while a charged region's text on the line sits beside theirs, any
/// region whose own text is on the line, and every region without source on
/// it. `kinds[at]` is the kind of `candidates[at]`. Nothing, as
/// `blocksChargedAt` answers, when no region with source holds the line.
pub(crate) fn charge_line(candidates: &[Region], kinds: &[&str], line: u32, into: &mut Vec<Region>) {
    let holds = charged_line(candidates, kinds, line, into);
    if !holds {
        into.clear();
    }
    into.sort_unstable_by_key(|region| region.at);
}

/// The same walk in charge order, retaining synthetic crossings on a line the
/// snapshot has no source for. The snapshot selector uses that order for reasons.
pub(crate) fn charged_line(candidates: &[Region], kinds: &[&str], line: u32, into: &mut Vec<Region>) -> bool {
    into.clear();
    if line < 1 {
        return false;
    }
    let mut found: Vec<usize> = Vec::new();
    let mut around: Vec<usize> = Vec::new();
    for (at, region) in candidates.iter().enumerate() {
        if region.start > line || region.last() < line {
            continue;
        }
        if region.source {
            around.push(at);
        } else {
            found.push(at);
        }
    }
    let held = !around.is_empty();
    let span = |at: usize| i64::from(candidates[at].end) - i64::from(candidates[at].start);
    around.sort_by_key(|at| span(*at));
    let mut index = 0;
    let mut outwards = true;
    while index < around.len() {
        let width = span(around[index]);
        let mut next = index;
        while next < around.len() && span(around[next]) == width {
            next += 1;
        }
        let group = &around[index..next];
        let beside_resume = group.iter().all(|at| kinds[*at] == "resume");
        let shares = group.iter().any(|at| shares_line(&candidates[*at], kinds[*at], line, beside_resume));
        if outwards || shares {
            found.extend_from_slice(group);
        }
        outwards = shares;
        index = next;
    }
    into.extend(found.into_iter().map(|at| candidates[at]));
    held
}

/// Whether the region's text on `line` sits beside a wider region's, by the
/// rule `sharesLine` in `blocks-around.ts` states.
fn shares_line(region: &Region, kind: &str, line: u32, unaccompanied: bool) -> bool {
    match kind {
        "module" | "continuation" => false,
        "resume" => unaccompanied,
        _ => region.start == line || (kind == "function" && region.end == line),
    }
}

/// `[start, end]` pairs out of the flat list the boundary carries.
pub(crate) fn pairs(ranges: &[u32]) -> Vec<(u32, u32)> {
    ranges.chunks_exact(2).map(|pair| (pair[0], pair[1])).collect()
}
