//! A folder's functions, longest first, read where the record is.
//!
//! `variance grow` over a folder, a package or the project lists the functions
//! under it and counts what it has not read. Every recorded function of the
//! area is walked here, and only the rows an answer shows, plus the counts,
//! cross into JavaScript: a list as long as the repository never does.
//!
//! The records are read nearest first. A file's functions are those of the
//! first record that holds it, as `framesOf` frames a file; a later record adds
//! the cases that ran a function of the same path, and nothing else.

use std::collections::{HashMap, HashSet};

use napi_derive::napi;

use crate::journey_read::Journey;
use crate::order::code_unit;

/// What a folder is asked for.
#[napi(object)]
pub struct ScopeAsk {
    /// The records to read, nearest first.
    pub records: Vec<String>,
    /// The folders, as the checkout spells them; `.` is every file.
    pub scopes: Vec<String>,
    /// How many functions to return, longest first.
    pub rows: u32,
    /// How many test files and files each count names.
    pub limit: u32,
    /// The cases a story was kept for, as `<test file>\0<name>`.
    pub storied: Vec<String>,
    /// The files a kept `proves` verdict judged.
    pub judged: Vec<String>,
}

#[napi(object)]
pub struct ScopeRow {
    pub file: String,
    pub name: String,
    /// The path the record reads the function by, as `regionKey` keys it.
    pub path: String,
    pub start_line: u32,
    pub end_line: u32,
}

#[napi(object)]
pub struct ScopeJudge {
    pub file: String,
    /// The test file whose cases ran the file most.
    pub test: String,
}

#[napi(object)]
pub struct ScopeRead {
    /// The first `rows` functions, longest first, then by file and line.
    /// bound: the `rows` the caller asked for
    pub rows: Vec<ScopeRow>,
    /// Every function of the area.
    pub total: u32,
    /// The folders asked that hold no recorded source file, as asked.
    /// bound: the folders the caller named
    pub empty: Vec<String>,
    /// Functions a case ran and no case with a story did.
    pub unstoried: u32,
    /// The test files that ran the most of those, the first `limit`.
    /// bound: the `limit` the caller asked for
    pub record: Vec<String>,
    /// How many test files ran one of them.
    pub record_files: u32,
    /// Functions no case ran.
    pub unrun: u32,
    /// Files a case ran that no kept verdict judged, top-level code alone included.
    pub unjudged: u32,
    /// The first `limit` of them, by their longest function, each with a test file to judge it.
    /// bound: the `limit` the caller asked for
    pub judge: Vec<ScopeJudge>,
    /// Files no case ran.
    pub unrun_files: u32,
}

struct Function {
    file: String,
    name: String,
    path: String,
    start: u32,
    end: u32,
    /// The test files whose cases ran it, interned.
    tests: HashSet<u32>,
    storied: bool,
}

#[derive(Default)]
struct File {
    longest: u32,
    /// Cases that ran a region of it, by interned test file.
    tests: HashMap<u32, u32>,
}

fn within(file: &str, scopes: &[String]) -> bool {
    scopes.iter().any(|scope| {
        let scope = scope.trim_end_matches('/');
        scope == "." || file == scope || (file.starts_with(scope) && file.as_bytes().get(scope.len()) == Some(&b'/'))
    })
}

fn read(ask: &ScopeAsk) -> Result<ScopeRead, String> {
    let storied: HashSet<&str> = ask.storied.iter().map(String::as_str).collect();
    let mut names: Vec<String> = Vec::new();
    let mut interned: HashMap<String, u32> = HashMap::new();
    let mut functions: Vec<Function> = Vec::new();
    // A function by its file, name and path, as `regionKey` keys it, and which of the regions so named it is.
    let mut by_path: HashMap<(String, String, String, u32), usize> = HashMap::new();
    // Callbacks of one name on the same lines are one function, as `areaOf` folds a part into a region of the same lines.
    let mut by_lines: HashMap<(String, String, u32, u32), usize> = HashMap::new();
    let mut files: HashMap<String, File> = HashMap::new();
    let mut framed: HashSet<String> = HashSet::new();
    for record in &ask.records {
        let journey = Journey::open(record)?;
        let declaring = journey.test_file_names()?;
        let test_files: HashSet<&str> = declaring.iter().copied().collect();
        let mut test_of = Vec::with_capacity(declaring.len());
        let mut told = Vec::with_capacity(declaring.len());
        for (at, file) in declaring.iter().enumerate() {
            let next = names.len() as u32;
            let id = *interned.entry((*file).to_owned()).or_insert_with(|| {
                names.push((*file).to_owned());
                next
            });
            test_of.push(id);
            told.push(storied.contains(format!("{file}\0{}", journey.test_name(at)?).as_str()));
        }
        let mut first = Vec::new();
        for module in 0..journey.modules() {
            let file = journey.module_file(module)?;
            // A test file's cases are its row; it is not code a test guards.
            if !within(file, &ask.scopes) || test_files.contains(file) {
                continue;
            }
            let frames = !framed.contains(file);
            if frames {
                first.push(file.to_owned());
            }
            let state = files.entry(file.to_owned()).or_default();
            let mut ran: HashSet<u32> = HashSet::new();
            let mut sets: HashMap<u32, Vec<u32>> = HashMap::new();
            // A callback shares its name and path with its siblings: the nth of them is the nth in every record.
            let mut seen: HashMap<(u32, u32), u32> = HashMap::new();
            for region in journey.regions(module)? {
                if !sets.contains_key(&region.called) {
                    sets.insert(region.called, journey.members(region.called)?);
                }
                let cases = &sets[&region.called];
                ran.extend(cases.iter().copied());
                // Counted over every region, as `regionAddresses` numbers an address.
                let nth = seen.entry((region.name, region.path)).or_default();
                *nth += 1;
                if !region.source || journey.text(region.kind)? != "function" {
                    continue;
                }
                let name = journey.text(region.name)?;
                let path = journey.text(region.path)?;
                let key = (file.to_owned(), name.to_owned(), path.to_owned(), *nth);
                let at = match by_path.get(&key) {
                    Some(&at) => at,
                    None if frames => {
                        let lines = (file.to_owned(), name.to_owned(), region.start, region.end);
                        let at = *by_lines.entry(lines).or_insert_with(|| {
                            functions.push(Function {
                                file: file.to_owned(),
                                name: name.to_owned(),
                                path: path.to_owned(),
                                start: region.start,
                                end: region.end,
                                tests: HashSet::new(),
                                storied: false,
                            });
                            functions.len() - 1
                        });
                        state.longest = state.longest.max(region.end.saturating_sub(region.start) + 1);
                        by_path.insert(key, at);
                        at
                    }
                    None => continue,
                };
                let function = &mut functions[at];
                for &case in cases {
                    function.tests.insert(test_of[case as usize]);
                    function.storied |= told[case as usize];
                }
            }
            let mut per_test: HashMap<u32, u32> = HashMap::new();
            for case in ran {
                *per_test.entry(test_of[case as usize]).or_default() += 1;
            }
            for (test, cases) in per_test {
                *state.tests.entry(test).or_default() += cases;
            }
        }
        framed.extend(first);
    }

    let total = functions.len() as u32;
    let mut unrun = 0;
    let mut unstoried = 0;
    let mut recording: HashMap<u32, u32> = HashMap::new();
    for function in &functions {
        if function.tests.is_empty() {
            unrun += 1;
        } else if !function.storied {
            unstoried += 1;
            for &test in &function.tests {
                *recording.entry(test).or_default() += 1;
            }
        }
    }
    let mut record: Vec<(u32, u32)> = recording.into_iter().collect();
    record.sort_unstable_by(|a, b| b.1.cmp(&a.1).then_with(|| code_unit(&names[a.0 as usize], &names[b.0 as usize])));
    let record_files = record.len() as u32;

    let empty = ask
        .scopes
        .iter()
        .filter(|scope| !files.keys().any(|file| within(file, std::slice::from_ref(scope))))
        .cloned()
        .collect();
    let judged: HashSet<&str> = ask.judged.iter().map(String::as_str).collect();
    let mut unjudged: Vec<(&String, &File)> = Vec::new();
    let mut unrun_files = 0;
    for (file, state) in &files {
        if state.tests.is_empty() {
            unrun_files += 1;
        } else if !judged.contains(file.as_str()) {
            unjudged.push((file, state));
        }
    }
    unjudged.sort_unstable_by(|a, b| b.1.longest.cmp(&a.1.longest).then_with(|| code_unit(a.0, b.0)));
    let judge = unjudged
        .iter()
        .take(ask.limit as usize)
        .map(|(file, state)| {
            let test = state
                .tests
                .iter()
                .max_by(|a, b| a.1.cmp(b.1).then_with(|| code_unit(&names[*b.0 as usize], &names[*a.0 as usize])))
                .map(|(test, _)| names[*test as usize].clone())
                .unwrap_or_default();
            ScopeJudge { file: (*file).clone(), test }
        })
        .collect();

    functions.sort_unstable_by(|a, b| {
        let length = |one: &Function| one.end.saturating_sub(one.start);
        length(b)
            .cmp(&length(a))
            .then_with(|| code_unit(&a.file, &b.file))
            .then(a.start.cmp(&b.start))
            .then_with(|| code_unit(&a.name, &b.name))
            .then_with(|| code_unit(&a.path, &b.path))
    });
    let rows = functions
        .into_iter()
        .take(ask.rows as usize)
        .map(|function| ScopeRow { file: function.file, name: function.name, path: function.path, start_line: function.start, end_line: function.end })
        .collect();
    Ok(ScopeRead {
        rows,
        total,
        empty,
        unstoried,
        record: record.into_iter().take(ask.limit as usize).map(|(test, _)| names[test as usize].clone()).collect(),
        record_files,
        unrun,
        unjudged: unjudged.len() as u32,
        judge,
        unrun_files,
    })
}

/// The functions under `ask.scopes` in the records `ask.records`, longest first, and what was not read of them.
/// bound: takes the suites' records, the stories and the kept `proves` files; returns the `rows` and `limit` asked
#[napi(catch_unwind)]
pub fn scope_functions(ask: ScopeAsk) -> napi::Result<ScopeRead> {
    read(&ask).map_err(napi::Error::from_reason)
}

#[cfg(test)]
#[path = "journey_scope_tests.rs"]
mod tests;
