//! What the cases of one test file entered, read off the cases alone: how many
//! modules, in which packages, and how many cases stayed in one module or
//! crossed into a second package.
//!
//! These are facts, not a kind of test. Which level a file tests at is the
//! reader's to say from them, or the suite's declaration (ADR 0076): a page or
//! another process is not in the record, so no fact here can name one.

// compass: variance-authority.reach.relations

use std::collections::{BTreeSet, HashMap};

use napi_derive::napi;

use crate::journey_masks::{JourneyMasks, Shape};
use crate::package_owners::{nearest, owners, shown};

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
    /// Modules no named manifest sits above.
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

pub(crate) fn entered(masks: &JourneyMasks, root: &str, file: &str) -> Result<TestFileEntered, String> {
    let wanted: Vec<bool> = masks.journey.test_file_names()?.into_iter().map(|test| test == file).collect();
    let cases = wanted.iter().filter(|&&own| own).count() as u32;
    if cases == 0 {
        return Ok(empty(Some(format!("the recording holds no case of {file}"))));
    }
    // Each case set is expanded once and dropped, keeping only the asked file's
    // cases in it: a stitched recording's sets are too many to hold whole.
    let mut kept: HashMap<u32, Vec<u32>> = HashMap::new();
    let mut by_case: HashMap<u32, BTreeSet<u32>> = HashMap::new();
    for bit in &masks.bits {
        if bit.shape == Shape::Module {
            continue;
        }
        if !kept.contains_key(&bit.called) {
            let own = masks.journey.members(bit.called)?.into_iter().filter(|&case| wanted.get(case as usize).copied().unwrap_or(false)).collect();
            kept.insert(bit.called, own);
        }
        for &case in &kept[&bit.called] {
            by_case.entry(case).or_default().insert(bit.module);
        }
    }
    let modules: BTreeSet<u32> = by_case.values().flatten().copied().collect();
    let paths: Vec<&str> = modules.iter().map(|&module| masks.journey.module_file(module as usize)).collect::<Result<_, _>>()?;
    let listing = crate::orient_map_read::beside(root, paths.iter().copied());
    let named = owners(root, &listing).packages;
    let directories: HashMap<&str, u32> = named.iter().enumerate().map(|(at, package)| (package.directory.as_str(), at as u32)).collect();
    let package: HashMap<u32, Option<u32>> = modules.iter().zip(&paths).map(|(&module, path)| (module, nearest(&directories, path))).collect();

    let mut crossing = 0;
    let mut one_module = 0;
    for entered in by_case.values() {
        one_module += u32::from(entered.len() == 1);
        let packages: BTreeSet<u32> = entered.iter().filter_map(|module| package[module]).collect();
        crossing += u32::from(packages.len() > 1);
    }
    let (_, shown) = shown(&named);
    let mut names: Vec<&str> = package.values().flatten().map(|&at| shown[at as usize].as_str()).collect();
    names.sort_by(|a, b| crate::order::code_unit(a, b));
    names.dedup();
    let more = names.len().saturating_sub(LISTED) as u32;
    Ok(TestFileEntered {
        not_recorded: None,
        cases,
        idle: cases - by_case.len() as u32,
        modules: modules.len() as u32,
        packages: names.into_iter().take(LISTED).map(str::to_owned).collect(),
        more,
        unpackaged: package.values().filter(|owner| owner.is_none()).count() as u32,
        one_module,
        crossing,
    })
}
