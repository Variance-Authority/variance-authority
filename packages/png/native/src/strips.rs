//! The page in vertical strips: content beside a column that moved by other
//! rows, such as a sidebar, paired on its own rather than with the full width
//! of every row.

use crate::pairing::{pair, Images, Rows, Weighed, NONE};
use alloc::vec;
use alloc::vec::Vec;
use core::ops::Range;

/// The most cuts looked for. Each can cost a pairing of its own.
const CUTS: usize = 8;

/// A quiet stretch narrower than this is a space inside a column, not one between two.
const GUTTER: usize = 12;

/// Columns `from` up to `to`, and how their rows pair.
pub struct Strip {
    pub from: usize,
    pub to: usize,
    pub rows: Rows,
    cost: usize,
}

/// The strips that leave the fewest pixels differing, left to right, tiling
/// the width: one where the page's rows moved whole, none where nothing leaves
/// fewer than comparing each row with the one at its own height.
pub fn align(images: &Images, before_height: usize, after_height: usize, limit: f64) -> Vec<Strip> {
    let width = images.width;
    let Weighed { rows, paired, positional } = pair(images, before_height, after_height, limit);
    // A tie goes to whichever moved nothing.
    let kept = paired < positional || paired == positional && rows.shifted.is_empty();
    let left = if kept { paired } else { positional };
    let cuts = if left > 0 { cuts(images, before_height, after_height) } else { Vec::new() };

    if !cuts.is_empty() {
        let ends = cuts.iter().copied().chain([width]);
        let bounds = [0].into_iter().chain(cuts.iter().copied()).zip(ends);
        let mut strips = paired_apart(images, before_height, after_height, limit, &rows, bounds);
        settle(images, &mut strips);
        if strips.iter().map(|strip| strip.cost).sum::<usize>() < left {
            return strips;
        }
    }
    let whole = Strip { from: 0, to: width, rows, cost: paired };
    if kept { vec![whole] } else { Vec::new() }
}

/// Where the page may come apart: the middle of each gutter and the inner edge
/// of each margin. Both are columns whose colour changes less often on the way
/// down than most do, in either image, so a header or a rule across them does
/// not hide them. The quietest stretches are taken first.
fn cuts(images: &Images, before_height: usize, after_height: usize) -> Vec<usize> {
    let width = images.width;
    let mut changes = changes(width, before_height, |y| images.before(y));
    let after = self::changes(width, after_height, |y| images.after(y));
    for (most, count) in changes.iter_mut().zip(after) {
        *most = count.max(*most);
    }
    let mut levels = changes.clone();
    levels.sort_unstable();
    levels.truncate(width / 2 + 1);
    levels.dedup();

    let mut cuts: Vec<usize> = Vec::new();
    for level in levels {
        let mut from = 0;
        for quiet in changes.chunk_by(|a, b| (*a <= level) == (*b <= level)) {
            let (start, end) = (from, from + quiet.len());
            from = end;
            let stretch = GUTTER..width;
            if quiet[0] > level || !stretch.contains(&quiet.len()) || cuts.iter().any(|cut| (start..=end).contains(cut)) {
                continue;
            }
            cuts.push(match (start, end) {
                (0, _) => end,
                (_, end) if end == width => start,
                _ => (start + end) / 2,
            });
            if cuts.len() == CUTS {
                cuts.sort_unstable();
                return cuts;
            }
        }
    }
    cuts.sort_unstable();
    cuts
}

/// How often each column differs from the pixel above it.
fn changes<'a>(width: usize, height: usize, row: impl Fn(usize) -> &'a [u32]) -> Vec<u32> {
    let mut counts = vec![0; width];
    for y in 1..height {
        for ((count, above), pixel) in counts.iter_mut().zip(row(y - 1)).zip(row(y)) {
            *count += u32::from(above != pixel);
        }
    }
    counts
}

/// Each stretch of columns under the rows that leave it the fewest pixels
/// differing: by position, as the whole width pairs, or paired on its own. It
/// joins the strip before it when the rows of either serve both as well.
fn paired_apart(
    images: &Images,
    before_height: usize,
    after_height: usize,
    limit: f64,
    whole: &Rows,
    bounds: impl Iterator<Item = (usize, usize)>,
) -> Vec<Strip> {
    let placed = by_position(before_height, after_height);
    let mut strips: Vec<Strip> = Vec::new();
    for (from, to) in bounds {
        let columns = images.columns(from..to);
        let mut cost = left_by(&placed, &columns);
        let mut rows = &placed;
        let under_whole = left_by(whole, &columns);
        if under_whole < cost {
            (rows, cost) = (whole, under_whole);
        }
        let own;
        if cost > 0 {
            own = pair(&columns, before_height, after_height, limit);
            if own.paired < cost {
                (rows, cost) = (&own.rows, own.paired);
            }
        }
        if let Some(last) = strips.last_mut() {
            let joined = left_by(&last.rows, &columns);
            if joined <= cost {
                last.to = to;
                last.cost += joined;
                continue;
            }
            let back = left_by(rows, &images.columns(last.from..last.to));
            if back <= last.cost {
                *last = Strip { from: last.from, to, rows: rows.clone(), cost: back + cost };
                continue;
            }
        }
        strips.push(Strip { from, to, rows: rows.clone(), cost });
    }
    strips
}

/// Moves each boundary to the column between its two strips that leaves the
/// fewest pixels differing: a gutter says only roughly where a column ends.
fn settle(images: &Images, strips: &mut [Strip]) {
    for index in 1..strips.len() {
        let [left, right] = &mut strips[index - 1..=index] else { continue };
        let columns = images.columns(left.from..right.to);
        // What each column gains by leaving the right strip for the left one.
        let mut gains = vec![lost(&left.rows) as i32 - lost(&right.rows) as i32; columns.width];
        for (y, (&first, &second)) in left.rows.source.iter().zip(&right.rows.source).enumerate() {
            if first != second {
                charge(&columns, first, y, 1, &mut gains);
                charge(&columns, second, y, -1, &mut gains);
            }
        }
        let here = right.from - left.from;
        let mut total = 0;
        let (mut least, mut place) = (i32::MAX, here);
        let mut now = 0;
        for (x, gain) in gains.iter().enumerate() {
            if x == here {
                now = total;
            }
            if x > 0 && total < least {
                (least, place) = (total, x);
            }
            total += gain;
        }
        if least < now {
            let boundary = left.from + place;
            (left.to, right.from) = (boundary, boundary);
            left.cost = left_by(&left.rows, &images.columns(left.from..boundary));
            right.cost = left_by(&right.rows, &images.columns(boundary..right.to));
        }
    }
}

/// Adds `by` to each column that differs between an after row and its source.
fn charge(images: &Images, source: i32, y: usize, by: i32, totals: &mut [i32]) {
    if source == NONE {
        totals.iter_mut().for_each(|total| *total += by);
        return;
    }
    for ((total, a), b) in totals.iter_mut().zip(images.before(source as usize)).zip(images.after(y)) {
        *total += if a == b { 0 } else { by };
    }
}

/// The pixels `rows` leaves differing, an unpaired row counting its width.
fn left_by(rows: &Rows, images: &Images) -> usize {
    let left = rows.source.iter().enumerate().map(|(y, &source)| match source {
        NONE => images.width,
        source => images.cost(source as usize, y),
    });
    left.sum::<usize>() + lost(rows) * images.width
}

fn lost(rows: &Rows) -> usize {
    rows.removed.iter().map(|[from, to, _]| (to - from) as usize).sum()
}

/// Every row against the one at its own height, and the rows one image has past the other's foot.
fn by_position(before_height: usize, after_height: usize) -> Rows {
    let shorter = before_height.min(after_height);
    let mut rows = Rows::unpaired(after_height);
    for (y, source) in rows.source[..shorter].iter_mut().enumerate() {
        *source = y as i32;
    }
    let past = |rows: Range<usize>| [rows.start as i32, rows.end as i32];
    if after_height > shorter {
        rows.inserted.push(past(shorter..after_height));
    }
    if before_height > shorter {
        let [from, to] = past(shorter..before_height);
        rows.removed.push([from, to, from]);
    }
    rows
}

impl Strip {
    /// Of each rewritten band's paired pixels, how many differ by more than the policy forgives.
    pub fn redrawn<'a>(&'a self, images: &'a Images) -> impl Iterator<Item = u32> + 'a {
        let columns = images.columns(self.from..self.to);
        self.rows.rewritten.iter().map(move |&[before_from, before_to, after_from, after_to]| {
            let paired = (before_to - before_from).min(after_to - after_from);
            let foot = (after_to - paired) as usize..after_to as usize;
            foot.map(|y| columns.unforgiven(self.rows.source[y] as usize, y) as u32).sum()
        })
    }
}
