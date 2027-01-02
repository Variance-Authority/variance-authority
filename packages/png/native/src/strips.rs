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

/// The strips that mark the fewest pixels, left to right, tiling the width: one
/// where the page's rows moved whole, none where nothing explains it better
/// than comparing each row with the one at its own height.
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
        let placed = by_position(before_height, after_height);
        let whole = if kept { &rows } else { &placed };
        let (mut strips, marks) = paired_apart(images, before_height, after_height, limit, whole, bounds);
        settle(images, &mut strips);
        // One strip is the whole width, which `pair` has settled.
        if strips.len() > 1 && strips.iter().map(|strip| strip.cost).sum::<usize>() < marks {
            return strips;
        }
    }
    let whole = Strip { from: 0, to: width, rows, cost: 0 };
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

/// Each stretch of columns under the rows that mark the fewest of its pixels:
/// those of the whole width, each row at its own height, or a pairing of its
/// own. It joins the strip before it when the rows of either serve both as
/// well. With them, how many pixels `whole` marks across every stretch.
fn paired_apart(
    images: &Images,
    before_height: usize,
    after_height: usize,
    limit: f64,
    whole: &Rows,
    bounds: impl Iterator<Item = (usize, usize)>,
) -> (Vec<Strip>, usize) {
    let placed = by_position(before_height, after_height);
    let mut strips: Vec<Strip> = Vec::new();
    let mut marks = 0;
    for (from, to) in bounds {
        let columns = images.columns(from..to);
        let (mut rows, mut cost) = (whole, marked(whole, &columns, usize::MAX));
        marks += cost;
        let own;
        if cost > 0 {
            own = pair(&columns, before_height, after_height, limit).rows;
            for other in [&placed, &own] {
                let under = marked(other, &columns, cost);
                if under < cost {
                    (rows, cost) = (other, under);
                }
            }
        }
        if let Some(last) = strips.last_mut() {
            let joined = marked(&last.rows, &columns, cost + 1);
            if joined <= cost {
                last.to = to;
                last.cost += joined;
                continue;
            }
            let back = marked(rows, &images.columns(last.from..last.to), last.cost + 1);
            if back <= last.cost {
                *last = Strip { from: last.from, to, rows: rows.clone(), cost: back + cost };
                continue;
            }
        }
        strips.push(Strip { from, to, rows: rows.clone(), cost });
    }
    (strips, marks)
}

/// Moves each boundary to the column between its two strips that marks the
/// fewest pixels: a gutter says only roughly where a column ends.
fn settle(images: &Images, strips: &mut [Strip]) {
    for index in 1..strips.len() {
        let [left, right] = &mut strips[index - 1..=index] else { continue };
        let columns = images.columns(left.from..right.to);
        // What each column gains by leaving the right strip for the left one.
        let mut gains = vec![0; columns.width];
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
            left.cost = marked(&left.rows, &images.columns(left.from..boundary), usize::MAX);
            right.cost = marked(&right.rows, &images.columns(boundary..right.to), usize::MAX);
        }
    }
}

/// Adds `by` to each column an after row is marked in when paired with its source.
fn charge(images: &Images, source: i32, y: usize, by: i32, totals: &mut [i32]) {
    if source == NONE {
        totals.iter_mut().for_each(|total| *total += by);
    } else {
        images.each_unforgiven(source as usize, y, |x| totals[x] += by);
    }
}

/// The pixels of the after image that `rows` marks: those the policy does not
/// forgive, and every pixel of an unpaired row. Rows it removes are left out:
/// the heights are fixed, so each pairing loses as many more as it inserts.
/// The count stops at the row that brings it to `enough`.
fn marked(rows: &Rows, images: &Images, enough: usize) -> usize {
    let mut marks = 0;
    for (y, &source) in rows.source.iter().enumerate() {
        marks += if source == NONE { images.width } else { images.unforgiven(source as usize, y) };
        if marks >= enough {
            break;
        }
    }
    marks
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
