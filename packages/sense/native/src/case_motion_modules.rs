//! The modules whose cases can have moved between two case indexes, named
//! without expanding either.
//!
//! `caseMotion` in `case-motion.ts` compares two records region by region. A
//! module yields nothing there when the diff did not touch it, its regions are
//! the same regions in the same order at both ends, and each region's callers
//! are the same cases at both ends: the regions then pair by their place, and
//! no case is lost, gained, thinned or left unmeasured. Most modules of a
//! record are that module, and expanding their sets into JavaScript objects is
//! the cost that exhausted the heap. So the comparison is asked here, set
//! against set, each pair of sets once, and the caller projects both records on
//! the modules named and runs `caseMotion` over them unchanged. A module only
//! the base holds is named apart, as `caseMotion` says it is unread.
//!
//! A side keeps the cases its caller compares: those of some test files, or
//! some ids. A case the other side does not hold makes every region it calls
//! into differ. The answer may name a module `caseMotion` finds unmoved, as
//! when the cases a caller retains at both ends make two sets equal; it never
//! leaves one out that moved.

use std::collections::{HashMap, HashSet};
use std::fs;

use napi_derive::napi;

use crate::journey_columns::{recorded_cases, recorded_part, version_of};
use crate::journey_read::{Journey, Region};
use crate::record_layout::LAYOUT;

/// One side of a comparison: a record, the part of it that holds the cases,
/// and the cases kept.
#[napi(object)]
pub struct MotionSide {
    pub file: String,
    /// `before` for the layer the last run retired; absent for the record's case index.
    pub section: Option<String>,
    /// Only these case ids are compared; absent keeps every case.
    pub cases: Option<Vec<String>>,
    /// Only the cases of these test files are compared; absent keeps every case.
    pub files: Option<Vec<String>>,
}

/// The base's modules, each in the base's order.
#[napi(object)]
pub struct MotionModules {
    /// Modules both sides hold whose regions or callers differ.
    pub moved: Vec<String>,
    /// Modules the base holds and the other side has no row for.
    pub unread: Vec<String>,
    /// Modules a region of which a kept base case crossed, overwritten or not.
    pub cased: Vec<String>,
}

/// The modules `caseMotion` could find moved between `base` and `now`; nothing
/// when either side's cases are not in the set spelling this reader opens,
/// which the caller reads its own way.
///
/// bound: the modules one run recorded
#[napi(catch_unwind)]
pub fn motion_modules(base: MotionSide, now: MotionSide) -> napi::Result<Option<MotionModules>> {
    compare(&base, &now).map_err(napi::Error::from_reason)
}

fn compare(base: &MotionSide, now: &MotionSide) -> Result<Option<MotionModules>, String> {
    let (Some(held), Some(current)) = (opened(base)?, opened(now)?) else { return Ok(None) };
    let base_kept = kept(&held, base)?;
    let now_kept = kept(&current, now)?;
    modules(&held, &base_kept, &current, &now_kept).map(Some)
}

/// The cases a side keeps in `file`'s part `section`: the record's case index
/// when no part is named. Nothing when they are not in the set spelling.
pub(crate) fn side_bytes(file: &str, section: Option<&str>) -> Result<Option<Vec<u8>>, String> {
    let bytes = fs::read(file).map_err(|error| format!("cannot read {file}: {error}"))?;
    let cases = match section {
        None => recorded_cases(bytes),
        Some(part) => {
            let named = LAYOUT.coverage.part(part);
            match recorded_part(&bytes, named) {
                Some(stored) => bytes[stored].to_vec(),
                None => return Err(format!("{file} holds no {part} part")),
            }
        }
    };
    Ok((version_of(&cases) == Some(LAYOUT.cases.format)).then_some(cases))
}

fn opened(side: &MotionSide) -> Result<Option<Journey>, String> {
    side_bytes(&side.file, side.section.as_deref())?.map(|bytes| Journey::of(&side.file, bytes)).transpose()
}

fn kept(journey: &Journey, side: &MotionSide) -> Result<Vec<bool>, String> {
    let cases: Option<HashSet<&str>> = side.cases.as_ref().map(|ids| ids.iter().map(String::as_str).collect());
    let files: Option<HashSet<&str>> = side.files.as_ref().map(|files| files.iter().map(String::as_str).collect());
    (0..journey.tests())
        .map(|test| {
            let id = cases.as_ref().map(|ids| journey.test_id(test).map(|id| ids.contains(id))).transpose()?;
            let file = files.as_ref().map(|files| journey.test_file(test).map(|file| files.contains(file))).transpose()?;
            Ok(id.unwrap_or(true) && file.unwrap_or(true))
        })
        .collect()
}

/// A base case the comparison leaves out.
const SKIPPED: u32 = u32::MAX;
/// A kept base case the other side does not keep.
const ABSENT: u32 = u32::MAX - 1;

pub(crate) fn modules(base: &Journey, base_kept: &[bool], now: &Journey, now_kept: &[bool]) -> Result<MotionModules, String> {
    let mut by_id: HashMap<&str, u32> = HashMap::new();
    for test in 0..now.tests() {
        if now_kept[test] {
            by_id.insert(now.test_id(test)?, test as u32);
        }
    }
    let placed: Vec<u32> = (0..base.tests())
        .map(|test| {
            if !base_kept[test] {
                return Ok(SKIPPED);
            }
            Ok(by_id.get(base.test_id(test)?).copied().unwrap_or(ABSENT))
        })
        .collect::<Result<_, String>>()?;
    let mut sets = Sets { base, now, placed: &placed, now_kept, alike: HashMap::new(), crossed: HashMap::new() };
    let mut answer = MotionModules { moved: Vec::new(), unread: Vec::new(), cased: Vec::new() };
    for module in 0..base.modules() {
        let file = base.module_file(module)?;
        let rows = base.regions(module)?;
        if sets.any_crossed(&rows)? {
            answer.cased.push(file.to_owned());
        }
        match now.module_of(file)? {
            None => answer.unread.push(file.to_owned()),
            Some(at) => {
                let regions = now.regions(at)?;
                if !sets.unmoved(&rows, &regions)? {
                    answer.moved.push(file.to_owned());
                }
            }
        }
    }
    Ok(answer)
}

/// The two records' sets, each pair compared once.
struct Sets<'a> {
    base: &'a Journey,
    now: &'a Journey,
    /// Each base case's place among the other side's, or why it has none.
    placed: &'a [u32],
    now_kept: &'a [bool],
    /// Whether a base set and a current one hold the same kept cases.
    alike: HashMap<(u32, u32), bool>,
    /// Whether a base set holds a kept case.
    crossed: HashMap<u32, bool>,
}

impl Sets<'_> {
    fn any_crossed(&mut self, rows: &[Region]) -> Result<bool, String> {
        for row in rows {
            for set in std::iter::once(row.called).chain(row.overwritten) {
                if self.crossed(set)? {
                    return Ok(true);
                }
            }
        }
        Ok(false)
    }

    fn crossed(&mut self, set: u32) -> Result<bool, String> {
        if let Some(&held) = self.crossed.get(&set) {
            return Ok(held);
        }
        let held = self.base.members(set)?.iter().any(|test| self.placed[*test as usize] != SKIPPED);
        self.crossed.insert(set, held);
        Ok(held)
    }

    /// Whether the regions are the same regions in the same order, each called
    /// into by the same kept cases.
    fn unmoved(&mut self, rows: &[Region], regions: &[Region]) -> Result<bool, String> {
        if rows.len() != regions.len() {
            return Ok(false);
        }
        for (row, region) in rows.iter().zip(regions) {
            if !self.same_shape(row, region)? || !self.alike(row.called, region.called)? {
                return Ok(false);
            }
        }
        Ok(true)
    }

    fn same_shape(&self, row: &Region, region: &Region) -> Result<bool, String> {
        Ok(row.start == region.start
            && row.end == region.end
            && row.source == region.source
            && row.loaded == region.loaded
            && self.base.text(row.kind)? == self.now.text(region.kind)?
            && self.base.text(row.name)? == self.now.text(region.name)?
            && self.base.text(row.path)? == self.now.text(region.path)?)
    }

    fn alike(&mut self, held: u32, current: u32) -> Result<bool, String> {
        if let Some(&alike) = self.alike.get(&(held, current)) {
            return Ok(alike);
        }
        let mut was = Vec::new();
        let mut alike = true;
        for test in self.base.members(held)? {
            match self.placed[test as usize] {
                SKIPPED => {}
                ABSENT => {
                    alike = false;
                    break;
                }
                at => was.push(at),
            }
        }
        if alike {
            was.sort_unstable();
            let is: Vec<u32> = self.now.members(current)?.into_iter().filter(|test| self.now_kept[*test as usize]).collect();
            alike = was == is;
        }
        self.alike.insert((held, current), alike);
        Ok(alike)
    }
}

#[cfg(test)]
#[path = "case_motion_modules_tests.rs"]
mod tests;
