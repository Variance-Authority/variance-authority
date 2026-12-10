//! The tests of one file, or of a folder, grouped by the code they ran: the
//! cases that entered exactly the same regions are one group.
//!
//! In a file, the regions more than half of its tests entered are the shared
//! part, told once. A group is told by where it parts from that: the regions
//! it entered beyond the shared part, and those of the shared part it did not
//! enter. In a folder, each file is its tests, its groups and the largest one.
//!
//! The sets are compared whole and structure is not taken away: a group is the
//! same regions, not the same footprint. Neither order, inputs nor assertions
//! are read, so a group shares code and may check different things.
//!
//! A test two projects ran is one test. It is in two groups when they ran it
//! differently. Two tests of one file that share a title are two.

// compass: variance-authority.reach.relations

use std::collections::HashMap;

use napi_derive::napi;

use crate::journey_masks::{is_structural, JourneyMasks, Shape};
use crate::journey_paths::{block, JourneyBlock};
use crate::order;

/// Groups of a file, names of a group, and files of a folder that are listed.
const LISTED: usize = 12;

/// Places named where a group parts, and in the shared part.
const PLACES: usize = 5;

/// Regions of a part, told by the outermost of them: a function, or a region
/// of a function that is not itself in the part.
#[napi(object)]
pub struct JourneyPart {
    /// Regions in it.
    pub regions: u32,
    /// How many places they are told by.
    pub places: u32,
    /// The first of those places, the ones fewest tests entered first.
    pub named: Vec<JourneyBlock>,
}

/// Tests of one file that entered exactly the same regions.
#[napi(object)]
pub struct TestGroup {
    pub tests: u32,
    /// The first of their names, in code-unit order.
    pub names: Vec<String>,
    /// Regions each of them entered.
    pub regions: u32,
    /// What they entered that is not in the shared part.
    pub beyond: JourneyPart,
    /// What of the shared part they did not enter.
    pub without: JourneyPart,
}

/// One test file of a folder.
#[napi(object)]
pub struct TestFileGroups {
    pub file: String,
    pub tests: u32,
    /// Different sets of regions its tests entered.
    pub groups: u32,
    /// Tests in the largest group.
    pub largest: u32,
}

#[napi(object)]
pub struct TestGroups {
    /// Why the recording cannot answer; every other field is empty then.
    pub not_recorded: Option<String>,
    /// The file or folder, as the recording spells it.
    pub path: String,
    /// Cases the recording holds for the path: a test two projects ran is two.
    pub cases: u32,
    /// Tests it declares.
    pub tests: u32,
    /// Those of them that entered no recorded region, and so are in no group.
    pub idle: u32,
    /// Whether the path is a folder: `files` answers it, and `groups` is empty.
    pub folder: bool,
    /// What more than half of the file's tests entered.
    pub shared: Option<JourneyPart>,
    /// Groups in all, and the first of them, most tests first.
    pub grouped: u32,
    pub groups: Vec<TestGroup>,
    /// Test files in the folder, and the first of them, largest group first.
    pub declared: u32,
    pub files: Vec<TestFileGroups>,
}

fn empty(path: &str, not_recorded: Option<String>) -> TestGroups {
    TestGroups { not_recorded, path: path.to_owned(), cases: 0, tests: 0, idle: 0, folder: false, shared: None, grouped: 0, groups: Vec::new(), declared: 0, files: Vec::new() }
}

/// The tests declared in `path`, a test file or a folder, grouped by the code they ran.
///
/// bound: at most `LISTED` groups, each with `LISTED` names and `PLACES` places, or `LISTED` files.
#[napi(catch_unwind)]
pub fn test_groups(recording: String, path: String) -> TestGroups {
    JourneyMasks::open(&recording)
        .and_then(|mut masks| grouped(&mut masks, &path))
        .unwrap_or_else(|error| empty(&path, Some(format!("the recording did not read ({error})"))))
}

pub(crate) fn grouped(masks: &mut JourneyMasks, path: &str) -> Result<TestGroups, String> {
    let files = masks.journey.test_file_names()?;
    let cases = |keep: &dyn Fn(&str) -> bool| -> Vec<u32> { (0..files.len() as u32).filter(|&case| keep(files[case as usize])).collect() };
    let own = cases(&|file| file == path);
    if !own.is_empty() {
        return of_file(masks, path, own);
    }
    let under = format!("{path}/");
    let inside = cases(&|file| path == "." || file.starts_with(&under));
    if inside.is_empty() {
        return Ok(empty(path, Some(format!("The recording holds no test declared in {path}."))));
    }
    of_folder(masks, path, inside)
}

/// The tests `cases` are of, each once, in code-unit order. A test is named as
/// its case's id names it after the project and the file: two tests of one file
/// may share a title, and the id numbers the second, `adds#1`.
fn names<'a>(masks: &'a JourneyMasks, cases: &[u32]) -> Result<Vec<&'a str>, String> {
    let mut names: Vec<&str> = cases.iter().map(|&case| name(masks, case)).collect::<Result<_, _>>()?;
    names.sort_by(|a, b| order::code_unit(a, b));
    names.dedup();
    Ok(names)
}

fn name(masks: &JourneyMasks, case: u32) -> Result<&str, String> {
    let (journey, case) = (&masks.journey, case as usize);
    let file = format!("{} > ", journey.test_file(case)?);
    Ok(match journey.test_id(case)?.split_once(file.as_str()) {
        Some((_, name)) => name,
        None => journey.test_name(case)?,
    })
}

fn of_file(masks: &mut JourneyMasks, path: &str, cases: Vec<u32>) -> Result<TestGroups, String> {
    let sizes = masks.sizes()?;
    let (ran, idle): (Vec<u32>, Vec<u32>) = cases.iter().partition(|&&case| sizes[case as usize] > 0);
    let mut answer = TestGroups { cases: cases.len() as u32, tests: names(masks, &cases)?.len() as u32, idle: names(masks, &idle)?.len() as u32, ..empty(path, None) };

    // How many of the file's tests entered each region: what most did is shared, and what fewest did tells a group best.
    const ELSEWHERE: u32 = u32::MAX;
    let mut test_of = vec![ELSEWHERE; masks.journey.tests()];
    let tests = names(masks, &ran)?;
    for &case in &ran {
        let own = name(masks, case)?;
        test_of[case as usize] = tests.partition_point(|held| order::code_unit(held, own).is_lt()) as u32;
    }
    let mut last = vec![ELSEWHERE; tests.len()];
    let mut entered = vec![0u32; masks.bits.len()];
    for at in 0..masks.bits.len() {
        if masks.bits[at].shape == Shape::Module {
            continue;
        }
        for &case in masks.entered(at as u32)?.iter() {
            let test = test_of.get(case as usize).copied().unwrap_or(ELSEWHERE);
            if test != ELSEWHERE && last[test as usize] != at as u32 {
                last[test as usize] = at as u32;
                entered[at] += 1;
            }
        }
    }
    let shared: Vec<u32> = (0..entered.len() as u32).filter(|&bit| is_structural(entered[bit as usize] as usize, last.len())).collect();
    answer.shared = Some(part(masks, &shared, &entered)?);

    let mut groups: Vec<(u32, Vec<u32>)> = Vec::new();
    for group in masks.alike(&ran, |_| 0)? {
        groups.push((names(masks, &group)?.len() as u32, group));
    }
    groups.sort_by(|a, b| b.0.cmp(&a.0).then(a.1.cmp(&b.1)));
    answer.grouped = groups.len() as u32;
    groups.truncate(LISTED);

    let mut told = vec![false; masks.journey.tests()];
    for (_, group) in &groups {
        told[group[0] as usize] = true;
    }
    let journeys = masks.masks(&told)?;
    for (tests, group) in groups {
        let journey = journeys.get(&group[0]).map(Vec::as_slice).unwrap_or_default();
        let beyond: Vec<u32> = journey.iter().copied().filter(|bit| shared.binary_search(bit).is_err()).collect();
        let without: Vec<u32> = shared.iter().copied().filter(|bit| journey.binary_search(bit).is_err()).collect();
        answer.groups.push(TestGroup {
            tests,
            names: names(masks, &group)?.into_iter().take(LISTED).map(str::to_owned).collect(),
            regions: journey.len() as u32,
            beyond: part(masks, &beyond, &entered)?,
            without: part(masks, &without, &entered)?,
        });
    }
    Ok(answer)
}

/// `bits`, ascending, as the outermost places among them. Of two places as many
/// of the file's tests entered, the one fewer of the whole suite did is first:
/// the code the file is about comes before the code every test runs.
fn part(masks: &mut JourneyMasks, bits: &[u32], entered: &[u32]) -> Result<JourneyPart, String> {
    let mut places: Vec<(u32, u32, u32)> = Vec::new();
    for &bit in bits {
        let held = masks.bits[bit as usize];
        let inside = held.shape == Shape::Inner && held.function.is_some_and(|function| bits.binary_search(&function).is_ok());
        if !inside {
            places.push((entered[bit as usize], masks.entered(bit)?.len() as u32, bit));
        }
    }
    places.sort_unstable();
    Ok(JourneyPart {
        regions: bits.len() as u32,
        places: places.len() as u32,
        named: places.iter().take(PLACES).map(|&(_, _, bit)| block(masks, bit)).collect::<Result<_, _>>()?,
    })
}

fn of_folder(masks: &mut JourneyMasks, path: &str, cases: Vec<u32>) -> Result<TestGroups, String> {
    let mut numbers: HashMap<String, u32> = HashMap::new();
    let mut by_file: Vec<Vec<u32>> = Vec::new();
    let mut file_of = vec![0u32; masks.journey.tests()];
    for &case in &cases {
        let file = masks.journey.test_file(case as usize)?;
        let at = match numbers.get(file) {
            Some(&at) => at,
            None => {
                let at = by_file.len() as u32;
                numbers.insert(file.to_owned(), at);
                by_file.push(Vec::new());
                at
            }
        };
        by_file[at as usize].push(case);
        file_of[case as usize] = at;
    }
    let sizes = masks.sizes()?;
    let (ran, idle): (Vec<u32>, Vec<u32>) = cases.iter().partition(|&&case| sizes[case as usize] > 0);
    let mut files = Vec::with_capacity(by_file.len());
    for own in &by_file {
        files.push(TestFileGroups {
            file: masks.journey.test_file(own[0] as usize)?.to_owned(),
            tests: names(masks, own)?.len() as u32,
            groups: 0,
            largest: 0,
        });
    }
    for group in masks.alike(&ran, |case| file_of[case as usize])? {
        let tests = names(masks, &group)?.len() as u32;
        let file = &mut files[file_of[group[0] as usize] as usize];
        file.groups += 1;
        file.largest = file.largest.max(tests);
    }
    let mut unran = vec![Vec::new(); files.len()];
    for case in idle {
        unran[file_of[case as usize] as usize].push(case);
    }
    let mut answer = TestGroups {
        cases: cases.len() as u32,
        tests: files.iter().map(|file| file.tests).sum(),
        folder: true,
        declared: files.len() as u32,
        ..empty(path, None)
    };
    for own in &unran {
        answer.idle += names(masks, own)?.len() as u32;
    }
    files.sort_by(|a, b| b.largest.cmp(&a.largest).then(b.tests.cmp(&a.tests)).then(order::code_unit(&a.file, &b.file)));
    files.truncate(LISTED);
    answer.files = files;
    Ok(answer)
}

#[cfg(test)]
#[path = "journey_groups_tests.rs"]
mod tests;
