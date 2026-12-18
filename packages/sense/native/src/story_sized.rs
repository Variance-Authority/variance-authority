//! The size of each story of one test family, read from its tape where its calls were handed no list to measure: the
//! loops that walk the input move together from story to story, so the growth most regions share is the size, up to a
//! constant. A region is grown when its visits against that size make the square, as [`quadratic`] judges a family's
//! stories. No test name and no value is read.
//!
//! Each region that ran in every story has a shape: its log visits, less their mean. Work that is a power of the input
//! has a shape along one direction, steeper for a higher power. The size is read from the moving regions no moving
//! region is around, since one inside a loop is multiplied by that loop's rounds: of those, the shape the most share is
//! the input's. Candidates come from a grid of the shapes, so finding them is linear in the regions.

// compass: variance-authority.reach.story

use std::hash::Hash;

use rustc_hash::{FxHashMap, FxHashSet};

use crate::story_amplifiers_marks::{quadratic, sized as spread, slope, SIZES};

/// How far apart, in log visits, two shapes may be and still be one growth: about a tenth of the work, story to story.
const SHARED: f64 = 0.1;
/// How far a region's shape must be from flat before it is evidence of a size: the length of its log visits, less their
/// mean, past that of a region that doubles between two stories.
const MOVES: f64 = std::f64::consts::LN_2;
/// How far from the line a story may sit and a shape still rise along another: one and a half times the work the line
/// says.
const NEAR: f64 = 1.5;
/// How many of the grid's fullest cells give a candidate axis.
const CANDIDATES: usize = 16;

/// A family's sizes and the regions that grew faster than them.
#[derive(Debug)]
pub(crate) struct Sized<K> {
    /// Each story's size, the smallest one.
    pub sizes: Vec<f64>,
    /// How many regions moved along the axis: the walks the sizes were read from.
    pub along: usize,
    /// The regions grown, steepest first.
    pub grown: Vec<Grown<K>>,
}

#[derive(Debug)]
pub(crate) struct Grown<K> {
    pub region: K,
    /// The log-log slope of its visits against the sizes.
    pub slope: f64,
    /// Its visits, story by story.
    pub visits: Vec<u64>,
}

/// Why a family has no size.
#[derive(Debug, PartialEq)]
pub(crate) enum Unsized {
    /// Fewer stories than [`SIZES`].
    Few,
    /// No growth is shared by more of the outer moving regions than another is.
    Unshared,
    /// The sizes are fewer than [`SIZES`] apart, or span less than [`SPAN`](crate::story_amplifiers_marks::SPAN) times.
    Narrow,
    /// Its stories could not place the same files: a file at another text in one story takes its regions from it alone.
    Unplaced,
}

/// The sizes of a family's whole stories, each its visits by region, and the regions grown against them.
///
/// `around` gives the regions a region is written inside, nearest first, its function's and those it is written in.
pub(crate) fn sized<K: Copy + Eq + Hash + Ord>(stories: &[FxHashMap<K, u64>], around: impl Fn(K) -> Vec<K>) -> Result<Sized<K>, Unsized> {
    if stories.len() < SIZES {
        return Err(Unsized::Few);
    }
    let mut regions: Vec<(K, Vec<u64>)> =
        stories[0].iter().filter_map(|(region, _)| stories.iter().map(|story| story.get(region).copied().filter(|visits| *visits > 0)).collect::<Option<Vec<u64>>>().map(|visits| (*region, visits))).collect();
    regions.sort_unstable_by_key(|(region, _)| *region);
    let shapes: Vec<Vec<f64>> = regions.iter().map(|(_, visits)| shape(visits)).collect();
    let moves: Vec<bool> = shapes.iter().map(|shape| norm(shape.iter().copied()) > MOVES).collect();
    // Nothing doubled from story to story: whatever the input was, it did not span enough to read a size from.
    if !moves.contains(&true) {
        return Err(Unsized::Narrow);
    }
    // A region inside another that moves is multiplied by that one's rounds, not by the input alone: the size is read
    // from the moving regions nothing moving is around.
    let moving: FxHashSet<K> = regions.iter().zip(&moves).filter(|(_, moves)| **moves).map(|((region, _), _)| *region).collect();
    let outer: Vec<&Vec<f64>> = regions.iter().zip(&shapes).filter(|((region, _), _)| moving.contains(region) && !around(*region).iter().any(|up| moving.contains(up))).map(|(_, shape)| shape).collect();
    let mut cells: FxHashMap<Vec<i64>, (usize, usize)> = FxHashMap::default();
    for (at, shape) in outer.iter().enumerate() {
        cells.entry(shape.iter().map(|value| (value / SHARED).round() as i64).collect()).or_insert((0, at)).0 += 1;
    }
    let mut fullest: Vec<(usize, usize)> = cells.into_values().collect();
    fullest.sort_unstable_by(|one, other| other.0.cmp(&one.0).then(one.1.cmp(&other.1)));
    let near = |one: &[f64], other: &[f64]| norm(one.iter().zip(other).map(|(one, other)| one - other)) < SHARED;
    // The growth most of those regions share is the input's: what walks it once is most of a program's work.
    let mut held: Vec<(usize, &Vec<f64>)> = fullest.iter().take(CANDIDATES).map(|(_, at)| (outer.iter().filter(|shape| near(shape, outer[*at])).count(), outer[*at])).collect();
    // Two growths shared alike, one a power of the other: the slower is the walk, whatever order the regions came in.
    held.sort_by(|one, other| other.0.cmp(&one.0).then(norm(one.1.iter().copied()).total_cmp(&norm(other.1.iter().copied()))));
    let Some(&(count, candidate)) = held.first() else { return Err(Unsized::Unshared) };
    // A rival as shared that is no power of it: two inputs moved apart, and neither is the size.
    if count < 2 || held.iter().skip(1).any(|(other, shape)| *other == count && !along(shape, candidate)) {
        return Err(Unsized::Unshared);
    }
    let members: Vec<&&Vec<f64>> = outer.iter().filter(|shape| near(shape, candidate)).collect();
    let axis: Vec<f64> = (0..stories.len()).map(|story| members.iter().map(|shape| shape[story]).sum::<f64>() / members.len() as f64).collect();
    let low = axis.iter().copied().fold(f64::INFINITY, f64::min);
    let sizes: Vec<f64> = axis.iter().map(|at| (at - low).exp()).collect();
    if !spread(&sizes.iter().map(|size| (*size, 0.0)).collect::<Vec<_>>()) {
        return Err(Unsized::Narrow);
    }
    let mut grown: Vec<Grown<K>> = regions
        .into_iter()
        .zip(&shapes)
        .filter_map(|((region, visits), shape)| {
            let points: Vec<(f64, f64)> = sizes.iter().zip(&visits).map(|(size, visits)| (*size, *visits as f64)).collect();
            quadratic(&points).then(|| Some(Grown { region, slope: slope(&axis.iter().copied().zip(shape.iter().copied()).collect::<Vec<_>>())?, visits })).flatten()
        })
        .collect();
    grown.sort_by(|one, other| other.slope.total_cmp(&one.slope).then(one.region.cmp(&other.region)));
    Ok(Sized { sizes, along: members.len(), grown })
}

/// Whether `shape` rises along `axis`: a positive power of it, every story within [`NEAR`] of the line.
fn along(shape: &[f64], axis: &[f64]) -> bool {
    let rise = shape.iter().zip(axis).map(|(one, other)| one * other).sum::<f64>() / axis.iter().map(|value| value * value).sum::<f64>();
    rise > 0.0 && shape.iter().zip(axis).all(|(value, at)| (value - rise * at).abs() <= NEAR.ln())
}

/// Log visits, less their mean.
fn shape(visits: &[u64]) -> Vec<f64> {
    let logs: Vec<f64> = visits.iter().map(|visits| (*visits as f64).ln()).collect();
    let mean = logs.iter().sum::<f64>() / logs.len() as f64;
    logs.into_iter().map(|log| log - mean).collect()
}

fn norm(values: impl Iterator<Item = f64>) -> f64 {
    values.map(|value| value * value).sum::<f64>().sqrt()
}

#[cfg(test)]
#[path = "story_sized_tests.rs"]
mod tests;
