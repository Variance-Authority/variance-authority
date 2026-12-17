//! A folder's functions, or a test's, longest first, read where the record is.
//!
//! `variance grow` over a folder, a package or the project lists the functions
//! under it and counts what it has not read; over a test file, one of its cases
//! or a journey, the functions those cases entered. Every recorded function of the
//! area is walked here. Only the displayed rows, counts and the identities of
//! a test's off-page functions in files with judged breaks cross into JavaScript.
//!
//! The records are read nearest first. A file's functions are those of the
//! first record that holds it, as `framesOf` frames a file; a later record adds
//! the cases that ran a function of the same path, and nothing else.

use std::collections::{HashMap, HashSet};
use std::path::{Component, Path};

use napi_derive::napi;

use crate::journey_compose::{chosen, declared};
use crate::journey_grade::policy::{Policy, ScopePolicy};
use crate::journey_grade::{grade_scopes, keyed, Cell, rank_of, reach_rank, Inner, Levels, ScopeGrades};
use crate::journey_journal::STOPPED;
use crate::journey_read::Journey;
use crate::order::code_unit;
use crate::package_owners::packages_above;

#[path = "journey_scope_rows.rs"]
mod scope_rows;
use scope_rows::{rows_of, ScopeRow, ScopeStep};
#[path = "journey_scope_left_out.rs"]
mod left_out;
use left_out::{LeftOut, ScopeLeftOut};

/// What a folder is asked for.
#[napi(object)]
pub struct ScopeAsk {
    /// The records to read, nearest first.
    pub records: Vec<String>,
    /// The folders, as the checkout spells them; `.` is every file.
    pub scopes: Vec<String>,
    /// In place of `scopes`, the test file whose cases' functions are the area. Its cases alone are then the tests
    /// that ran a function or a file, so the test files the answer names to read or judge them are its own.
    pub test_file: Option<String>,
    /// One case of `test_file`, chosen as `testsRan` chooses it; absent, every case of the file.
    pub test_name: Option<String>,
    /// How many functions to return, longest first.
    pub rows: u32,
    /// How many test files and files each count names.
    pub limit: u32,
    /// The cases a story was kept for, as `<test file>\0<name>`.
    pub storied: Vec<String>,
    /// The files a kept `proves` verdict judged.
    pub judged: Vec<String>,
    /// The grade the scopes are asked against; absent, the asked scope and the level directly below it are listed.
    pub target: Option<String>,
    /// Folders to count by themselves, each whatever else is asked holds it, as `grades.counted` answers: of the files `scopes` holds, so ask them with `.` there.
    pub counted: Option<Vec<String>>,
    pub policy: Option<ScopePolicy>,
    /// What comments leave out of the recording.
    pub left_out: Option<Vec<ScopeLeftOut>>,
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
    /// Under a test, off-page functions in files with judged breaks, for the step counts.
    /// bound: functions entered by the asked cases in files the caller lists as judged
    pub judged_steps: Option<Vec<ScopeStep>>,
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
    /// Functions of the area's files a comment leaves out of the recording: none is graded or counted as unrun.
    pub left_out: u32,
    /// Files a case ran that no kept verdict judged, top-level code alone included.
    pub unjudged: u32,
    /// The first `limit` of them, by their longest function, each with a test file to judge it.
    /// bound: the `limit` the caller asked for
    pub judge: Vec<ScopeJudge>,
    /// Files no case ran.
    pub unrun_files: u32,
    /// Under a test: the cases of it the records hold; absent under a folder.
    pub cases: Option<u32>,
    /// Under a test: why its name chose no case, in a record that declares its file or, when none does, in all of them.
    pub unchosen: Option<String>,
    /// Under a test's case: the name of the case its name chose, which may hold the name asked rather than be it.
    pub chose: Option<String>,
    /// Under a test: those of its cases that stopped before they finished, the first `limit`, by the id the record gives each.
    /// bound: the `limit` the caller asked for
    pub stopped: Vec<String>,
    /// How many of its cases stopped.
    pub stopped_cases: u32,
    /// The grade of the scope asked and of the scopes under it.
    pub grades: ScopeGrades,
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
    /// Whether it is in the area: under a folder always, under a test when one of its cases entered it.
    asked: bool,
    /// The regions inside it that no function inside it holds, by the hash of the way the record names them.
    inner: HashMap<u64, Inner>,
}

#[derive(Default)]
struct File {
    longest: u32,
    /// Cases that ran a region of it, by interned test file.
    tests: HashMap<u32, u32>,
    /// Whether it is in the area, as a function is.
    asked: bool,
    /// Whether a case entered the module's own code; absent when the record holds no region of it.
    top: Option<bool>,
    /// The regions of the module's own code, as a function holds its own.
    top_inner: HashMap<u64, Inner>,
}

/// Gives each region the function around it, the innermost, and the module's own code the rest.
fn nest(cells: &mut [Cell], frames: bool, functions: &mut [Function], state: &mut File) {
    let mut order: Vec<usize> = (0..cells.len()).collect();
    // A function opens before any region that shares its lines, so the region falls inside it.
    order.sort_unstable_by(|&a, &b| cells[a].start.cmp(&cells[b].start).then(cells[b].end.cmp(&cells[a].end)).then(cells[b].function.is_some().cmp(&cells[a].function.is_some())).then(a.cmp(&b)));
    let mut stack: Vec<usize> = Vec::new();
    for at in order {
        let cell = &cells[at];
        if cell.module {
            state.top = Some(state.top.unwrap_or(false) | cell.entered);
            continue;
        }
        while stack.last().is_some_and(|&top| cells[top].end < cell.end || cells[top].start > cell.start) {
            stack.pop();
        }
        if cell.function.is_some() {
            stack.push(at);
            continue;
        }
        let into = match stack.last() {
            Some(&top) => match cells[top].function {
                Some(Some(function)) => Some(&mut functions[function].inner),
                _ => None,
            },
            None => Some(&mut state.top_inner),
        };
        if let Some(into) = into {
            let region = Inner { start: cell.start, end: cell.end, entered: cell.entered };
            if frames {
                into.entry(cell.key).and_modify(|one| one.entered |= region.entered).or_insert(region);
            } else if let Some(one) = into.get_mut(&cell.key) {
                one.entered |= region.entered;
            }
        }
    }
}

/// Whether what `ran` ran is in the area: under a folder always, a function or file no case ran included; under a
/// test, `own` its cases in this record, when one of them did.
fn in_area(own: &Option<Vec<bool>>, mut ran: impl Iterator<Item = u32>) -> bool {
    own.as_ref().is_none_or(|own| ran.any(|case| own[case as usize]))
}

/// What a test names in one record that declares its file: each case it chose, or why it chose none. A record that
/// declares none of the file's cases names nothing and says nothing.
fn cases_of(journey: &Journey, file: &str, name: Option<&str>) -> Result<Result<Vec<u32>, String>, String> {
    let declared = declared(journey, file)?;
    Ok(match name {
        _ if declared.is_empty() => Ok(Vec::new()),
        Some(name) => chosen(journey, file, Some(name))?.map(|case| vec![case]),
        None => Ok(declared.into_iter().map(|(case, _)| case).collect()),
    })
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
    // Each file with the record that frames it, the first that holds it.
    let mut framed: HashMap<String, usize> = HashMap::new();
    // The test's cases read by the id the record gives each, so a case several records hold is read once.
    let mut read_cases: HashSet<String> = HashSet::new();
    // A case any record holds a stopped run of, though another finished it.
    let mut stopped: HashSet<String> = HashSet::new();
    // Why the name chose no case in a record that declares its file, the first: one such refusal refuses the ask, as a
    // name one suite finds ambiguous would otherwise read the other suites alone.
    let mut unchosen: Option<String> = None;
    let mut chose: Option<String> = None;
    for (at_record, record) in ask.records.iter().enumerate() {
        let journey = Journey::open(record)?;
        // Under a test, which of this record's cases are its own; under a folder, every case counts.
        let mut asked: Option<Vec<bool>> = None;
        if let Some(file) = &ask.test_file {
            let mut own = vec![false; journey.tests()];
            match cases_of(&journey, file, ask.test_name.as_deref())? {
                Ok(cases) => {
                    for case in cases {
                        own[case as usize] = true;
                        if ask.test_name.is_some() && chose.is_none() {
                            chose = Some(journey.test_numbered_name(case as usize)?.to_owned());
                        }
                        let id = journey.test_id(case as usize)?;
                        read_cases.insert(id.to_owned());
                        if journey.test_settled(case as usize)? == Some(STOPPED) {
                            // An id the record numbered says its project and number; an id of another shape says neither.
                            stopped.insert(match crate::case_id::numbered_name(id, file) {
                                Some(_) => id.to_owned(),
                                None => format!("{}{}", crate::case_id::prefix(file, None), journey.test_name(case as usize)?),
                            });
                        }
                    }
                }
                Err(reason) => {
                    unchosen.get_or_insert(reason);
                }
            }
            asked = Some(own);
        }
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
            if (asked.is_none() && !within(file, &ask.scopes)) || test_files.contains(file) {
                continue;
            }
            let frames = !framed.contains_key(file);
            if frames {
                first.push(file.to_owned());
            }
            let state = files.entry(file.to_owned()).or_default();
            let mut ran: HashSet<u32> = HashSet::new();
            let mut sets: HashMap<u32, Vec<u32>> = HashMap::new();
            // A callback shares its name and path with its siblings: the nth of them is the nth in every record.
            let mut seen: HashMap<(u32, u32), u32> = HashMap::new();
            let mut cells: Vec<Cell> = Vec::new();
            for region in journey.regions(module)? {
                if !sets.contains_key(&region.called) {
                    sets.insert(region.called, journey.members(region.called)?);
                }
                let cases = &sets[&region.called];
                ran.extend(cases.iter().copied());
                // Counted over every region, as `regionAddresses` numbers an address.
                let nth = seen.entry((region.name, region.path)).or_default();
                *nth += 1;
                let nth = *nth;
                let kind = journey.text(region.kind)?;
                if region.source {
                    cells.push(Cell {
                        start: region.start,
                        end: region.end,
                        key: keyed(kind, journey.text(region.name)?, journey.text(region.path)?, nth),
                        entered: in_area(&asked, cases.iter().copied()) && !cases.is_empty(),
                        function: None,
                        module: kind == "module",
                    });
                }
                if !region.source || kind != "function" {
                    continue;
                }
                let framed_here = cells.len() - 1;
                let name = journey.text(region.name)?;
                let path = journey.text(region.path)?;
                let key = (file.to_owned(), name.to_owned(), path.to_owned(), nth);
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
                                asked: false,
                                inner: HashMap::new(),
                            });
                            functions.len() - 1
                        });
                        state.longest = state.longest.max(region.end.saturating_sub(region.start) + 1);
                        by_path.insert(key, at);
                        at
                    }
                    None => {
                        cells[framed_here].function = Some(None);
                        continue;
                    }
                };
                cells[framed_here].function = Some(Some(at));
                let function = &mut functions[at];
                function.asked |= in_area(&asked, cases.iter().copied());
                for &case in cases {
                    // Under a test, its own cases are the ones a story or a verdict is asked of: a story of any case still reads it.
                    if in_area(&asked, std::iter::once(case)) {
                        function.tests.insert(test_of[case as usize]);
                    }
                    function.storied |= told[case as usize];
                }
            }
            nest(&mut cells, frames, &mut functions, state);
            state.asked |= in_area(&asked, ran.iter().copied());
            let mut per_test: HashMap<u32, u32> = HashMap::new();
            for case in ran.into_iter().filter(|&case| in_area(&asked, std::iter::once(case))) {
                *per_test.entry(test_of[case as usize]).or_default() += 1;
            }
            for (test, cases) in per_test {
                *state.tests.entry(test).or_default() += cases;
            }
        }
        framed.extend(first.into_iter().map(|file| (file, at_record)));
    }
    // Under a test, the area is what its cases entered: a function or file they did not is not in it.
    functions.retain(|function| function.asked);
    files.retain(|_, state| state.asked);

    let map = ask.policy.as_ref().and_then(|one| crate::orient_map_state::kept(&one.index))
        .and_then(|(current, state)| current.then_some(state));
    let root = ask.policy.as_ref().and_then(|one| one.root.as_deref()).filter(|root| Path::new(root).is_absolute());
    // A path outside the checkout is neither a package's nor git's to answer for.
    let inside = || files.keys().map(String::as_str)
        .filter(|path| Path::new(path).components().all(|component| matches!(component, Component::Normal(_))));
    let manifests = root.filter(|_| map.is_none()).map(|root| packages_above(root, inside())).unwrap_or_default();
    // Git is asked only about files the map does not hold: a source file newer than it is told from one git ignores.
    let ignored = root.map_or_else(|| (HashSet::new(), true), |root| {
        let unmapped: Vec<&[u8]> = inside()
            .filter(|file| !interned.contains_key(*file) && map.as_ref().is_none_or(|map| map.graph.file_index(file).is_none()))
            .map(str::as_bytes).collect();
        let (found, whole) = crate::git::worktree_moved::ignored(Path::new(root), &unmapped);
        (found.into_iter().filter_map(|path| String::from_utf8(path).ok()).collect(), whole)
    });
    let policy = Policy::of(ask.policy.as_ref(), map, manifests, ignored)?;
    let rules: HashMap<_, _> = files.keys().map(|file| (file.as_str(), policy.file(file, interned.contains_key(file)))).collect();
    // Role eligibility applies to grading, independently of the recorded scope.
    let mut ranked: HashMap<String, Vec<usize>> = HashMap::new();
    let left = LeftOut::of(ask.left_out.as_deref(), &framed);
    for function in functions.iter().filter(|one| rules[one.file.as_str()].eligible && !left.function(&one.file, one.start, one.end)) {
        ranked.entry(function.file.clone()).or_default().push(reach_rank(!function.tests.is_empty(), &function.inner));
    }
    for (file, state) in files.iter().filter(|(file, _)| rules[file.as_str()].eligible) {
        if let Some(top) = state.top.filter(|&top| top || !left.file(file)) {
            ranked.entry(file.clone()).or_default().push(reach_rank(top, &state.top_inner));
        }
    }

    let total = functions.len() as u32;
    let mut unrun = 0;
    let mut unstoried = 0;
    let mut recording: HashMap<u32, u32> = HashMap::new();
    for function in functions.iter().filter(|one| !left.function(&one.file, one.start, one.end)) {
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
    for (file, state) in files.iter().filter(|(file, _)| {
        let rule = &rules[file.as_str()];
        rule.eligible && !rule.flexible
    }) {
        if state.tests.is_empty() {
            unrun_files += u32::from(!left.file(file));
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

    let (rows, judged_steps) = rows_of(ask, functions, &judged, &rules, &left);
    let target = ask.target.as_deref().map(rank_of).transpose()?;
    let everything = [".".to_owned()];
    let grades = grade_scopes(&ranked, if ask.scopes.is_empty() { &everything } else { &ask.scopes }, &Levels { target, limit: ask.limit as usize, counted: ask.counted.as_deref() }, &policy, &rules);
    Ok(ScopeRead {
        rows,
        judged_steps,
        total,
        empty,
        unstoried,
        record: record.into_iter().take(ask.limit as usize).map(|(test, _)| names[test as usize].clone()).collect(),
        record_files,
        unrun,
        left_out: left.count(files.keys()),
        unjudged: unjudged.len() as u32,
        judge,
        unrun_files,
        cases: ask.test_file.as_ref().map(|_| read_cases.len() as u32),
        unchosen: match &ask.test_file {
            Some(file) if read_cases.is_empty() => Some(unchosen.unwrap_or_else(|| format!("No record holds a test declared in {file}."))),
            _ => unchosen,
        },
        chose,
        grades,
        stopped_cases: stopped.len() as u32,
        stopped: {
            let mut stopped: Vec<String> = stopped.into_iter().collect();
            stopped.sort_unstable_by(|a, b| code_unit(a, b));
            stopped.into_iter().take(ask.limit as usize).collect()
        },
    })
}

/// The functions under `ask.scopes` in the records `ask.records`, longest first, and what was not read of them.
/// bound: takes the suites' records, the stories and kept `proves` files; returns the requested rows and details, and a test's functions in judged files
#[napi(catch_unwind)]
pub fn scope_functions(ask: ScopeAsk) -> napi::Result<ScopeRead> {
    read(&ask).map_err(napi::Error::from_reason)
}

#[cfg(test)]
#[path = "journey_scope_tests.rs"]
mod tests;
