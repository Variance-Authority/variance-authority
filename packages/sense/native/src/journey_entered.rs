//! What cases entered, one test file's or a whole recording's, read off the cases alone: how many
//! modules, in which packages, and how many cases stayed in one module or
//! crossed into a second package.
//!
//! These are facts, not a kind of test. Which level a file tests at is the
//! reader's to say from them, or the suite's declaration (ADR 0076): a page or
//! another process is not in the record, so no fact here can name one.

// compass: variance-authority.reach.relations

use std::collections::HashMap;

use napi::bindgen_prelude::Uint32Array;
use napi_derive::napi;

use crate::journey_masks::{JourneyMasks, Shape};
use crate::package_owners::{by_directory, nearest, owners, shown};

/// Package names listed; the rest are counted.
const LISTED: usize = 10;

#[napi(object)]
pub struct TestFileEntered {
    /// Why the recording cannot answer; every other field is empty then.
    pub not_recorded: Option<String>,
    /// Cases the recording holds for the file.
    pub cases: u32,
    /// Of those, the ones that entered no function or inner region.
    pub idle: u32,
    /// Modules its cases entered a function or inner region of.
    pub modules: u32,
    /// The packages those modules sit in, in code-unit order, the first
    /// `LISTED` of them.
    pub packages: Vec<String>,
    /// Packages past those listed.
    pub more: u32,
    /// Modules no package holds.
    pub unpackaged: u32,
    /// Cases that entered exactly one module.
    pub one_module: u32,
    /// Cases that entered modules of more than one package.
    pub crossing: u32,
}

fn empty(not_recorded: Option<String>) -> TestFileEntered {
    TestFileEntered { not_recorded, cases: 0, idle: 0, modules: 0, packages: Vec::new(), more: 0, unpackaged: 0, one_module: 0, crossing: 0 }
}

/// What the cases of the test file `file` entered in `recording`, each module
/// placed in its package by the manifests above it in the checkout at `root`.
///
/// bound: `LISTED` package names.
#[napi(catch_unwind)]
pub fn test_file_entered(recording: String, root: String, file: String) -> TestFileEntered {
    JourneyMasks::open(&recording)
        .and_then(|masks| entered(&masks, &root, &file))
        .unwrap_or_else(|error| empty(Some(unread(&error))))
}

/// Why the recording did not read, said without its path: a case index in the
/// row spelling holds no case masks, which is the common reason.
fn unread(error: &str) -> String {
    if error.contains("unsupported journey artifact version") {
        "its case index is not in the spelling these facts are read from".to_owned()
    } else {
        format!("the recording did not read ({error})")
    }
}

/// How much code each case entered, by its row in the recording.
#[napi(object)]
pub struct CasesReached {
    /// Modules the case entered a function or inner region of.
    pub modules: Uint32Array,
    /// Packages those modules sit in; a module no package holds adds none.
    pub packages: Uint32Array,
}

/// How many modules each case of `recording` entered, and in how many of the
/// packages at `directories`. The root is `''` or `.`.
/// bound: two numbers for each case of the one recording named
#[napi(catch_unwind)]
pub fn cases_reached(recording: String, directories: Vec<String>) -> napi::Result<CasesReached> {
    let counts = JourneyMasks::open(&recording).and_then(|masks| reached(&masks, &directories)).map_err(napi::Error::from_reason)?;
    Ok(CasesReached { modules: Uint32Array::new(counts.modules), packages: Uint32Array::new(counts.packages) })
}

fn reached(masks: &JourneyMasks, directories: &[String]) -> Result<Counts, String> {
    let at = by_directory(directories.iter().map(String::as_str));
    let entered = modules_entered(masks, |_| true)?;
    let package: HashMap<u32, Option<u32>> =
        entered.iter().map(|&(module, _)| Ok((module, nearest(&at, masks.journey.module_file(module as usize)?)))).collect::<Result<_, String>>()?;
    Ok(per_case(&entered, masks.journey.tests(), |module| package[&module]))
}

/// Each module a case `wanted` takes entered a function or inner region of,
/// with those cases, each once.
fn modules_entered(masks: &JourneyMasks, wanted: impl Fn(u32) -> bool) -> Result<Vec<(u32, Vec<u32>)>, String> {
    // Each case set is expanded once, keeping only the wanted cases in it.
    let mut kept: HashMap<u32, Vec<u32>> = HashMap::new();
    let mut entered: Vec<(u32, Vec<u32>)> = Vec::new();
    for module in masks.bits.chunk_by(|a, b| a.module == b.module) {
        let mut cases: Vec<u32> = Vec::new();
        let mut called: Vec<u32> = module.iter().filter(|bit| bit.shape != Shape::Module).map(|bit| bit.called).collect();
        called.sort_unstable();
        called.dedup();
        for set in called {
            if !kept.contains_key(&set) {
                kept.insert(set, masks.journey.members(set)?.into_iter().filter(|&case| wanted(case)).collect());
            }
            cases.extend(&kept[&set]);
        }
        cases.sort_unstable();
        cases.dedup();
        if !cases.is_empty() {
            entered.push((module[0].module, cases));
        }
    }
    Ok(entered)
}

/// By case: the modules it entered, and the packages `package` places them in.
struct Counts {
    modules: Vec<u32>,
    packages: Vec<u32>,
}

fn per_case(entered: &[(u32, Vec<u32>)], cases: usize, package: impl Fn(u32) -> Option<u32>) -> Counts {
    let mut counts = Counts { modules: vec![0; cases], packages: vec![0; cases] };
    let mut placed: Vec<(u32, &[u32])> = Vec::new();
    for (module, by) in entered {
        for &case in by {
            counts.modules[case as usize] += 1;
        }
        placed.extend(package(*module).map(|at| (at, by.as_slice())));
    }
    // A package's modules stand together, so a case is counted once for each.
    placed.sort_unstable_by_key(|&(at, _)| at);
    let mut last = vec![None; cases];
    for (at, by) in placed {
        for &case in by {
            if last[case as usize].replace(at) != Some(at) {
                counts.packages[case as usize] += 1;
            }
        }
    }
    counts
}

pub(crate) fn entered(masks: &JourneyMasks, root: &str, file: &str) -> Result<TestFileEntered, String> {
    let wanted: Vec<bool> = masks.journey.test_file_names()?.into_iter().map(|test| test == file).collect();
    let cases = wanted.iter().filter(|&&own| own).count() as u32;
    if cases == 0 {
        return Ok(empty(Some(format!("the recording holds no case of {file}"))));
    }
    let entered = modules_entered(masks, |case| wanted.get(case as usize).copied().unwrap_or(false))?;
    let modules: Vec<u32> = entered.iter().map(|&(module, _)| module).collect();
    let paths: Vec<&str> = modules.iter().map(|&module| masks.journey.module_file(module as usize)).collect::<Result<_, _>>()?;
    let listing = crate::orient_map_read::beside(root, paths.iter().copied());
    let named = owners(root, &listing).packages;
    let directories = by_directory(named.iter().map(|package| package.directory.as_str()));
    let package: HashMap<u32, Option<u32>> = modules.iter().zip(&paths).map(|(&module, path)| (module, nearest(&directories, path))).collect();

    let counts = per_case(&entered, wanted.len(), |module| package[&module]);
    let (_, shown) = shown(&named);
    let mut names: Vec<&str> = package.values().flatten().map(|&at| shown[at as usize].as_str()).collect();
    names.sort_by(|a, b| crate::order::code_unit(a, b));
    names.dedup();
    let more = names.len().saturating_sub(LISTED) as u32;
    Ok(TestFileEntered {
        not_recorded: None,
        cases,
        idle: cases - counts.modules.iter().filter(|&&count| count > 0).count() as u32,
        modules: modules.len() as u32,
        packages: names.into_iter().take(LISTED).map(str::to_owned).collect(),
        more,
        unpackaged: package.values().filter(|owner| owner.is_none()).count() as u32,
        one_module: counts.modules.iter().filter(|&&count| count == 1).count() as u32,
        crossing: counts.packages.iter().filter(|&&count| count > 1).count() as u32,
    })
}
