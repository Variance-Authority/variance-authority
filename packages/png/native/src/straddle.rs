//! The rows content pushed down by a height that is not whole rows straddles.

use crate::pairing::{Images, Rows, Span};
use alloc::vec;
use alloc::vec::Vec;

/// A stretch of rows between two exactly paired ones.
struct Stretch {
    /// The exactly paired after rows it lies between, and their before rows.
    last: i32,
    y: i32,
    top: i32,
    from: i32,
    /// The whole rows of the move by `low` and a half that fits it, or -1.
    low: i32,
    bridged: bool,
}

/// A banner 23.5 rows tall moves text by 23 or 24 rows and draws an edge across
/// the two rows it half covers, which then match no row. Between two exactly
/// paired rows whose moves are `low` and `low + 1`, a stretch whose rows each
/// lie between their two counterparts is that move: each after row is paired
/// with the closer one. A stretch of copies, a gap a row taller, joins only
/// beside a blending stretch of the same `low`. `costs` is kept true for the
/// rows paired anew.
pub fn straddled(rows: &mut Rows, costs: &mut [usize], images: &Images, before_height: usize) {
    let mut stretches = stretches(&rows.source, costs, images);
    // A copy-only stretch joins the blended move next to it, up the page and down.
    for index in 1..stretches.len() {
        join(&mut stretches, index, index - 1);
    }
    for index in (1..stretches.len()).rev() {
        join(&mut stretches, index - 1, index);
    }

    // The after rows a stretch holds, each joined to the shift above it.
    let mut joined = vec![false; costs.len()];
    let mut held = vec![false; before_height];
    let mut changed = false;
    for stretch in stretches.iter().flatten().filter(|stretch| stretch.bridged) {
        for gap in stretch.last + 1..stretch.y {
            let upper = gap - stretch.low - 1;
            let high = images.cost(upper as usize, gap as usize);
            let under = images.cost(upper as usize + 1, gap as usize);
            rows.source[gap as usize] = if high <= under { upper } else { upper + 1 };
            costs[gap as usize] = high.min(under);
        }
        joined[stretch.last as usize + 1..=stretch.y as usize].fill(true);
        held[stretch.top as usize + 1..stretch.from as usize].fill(true);
        changed = true;
    }
    if changed {
        regroup(rows, &joined, &held);
    }
}

fn join(stretches: &mut [Option<Stretch>], index: usize, next: usize) {
    let bridged = stretches[next].as_ref().filter(|next| next.bridged).map(|next| next.low);
    if let Some(stretch) = &mut stretches[index] {
        stretch.bridged |= stretch.low >= 0 && bridged == Some(stretch.low);
    }
}

/// In page order; `None` where the move jumps by more than a row.
fn stretches(source: &[i32], costs: &[usize], images: &Images) -> Vec<Option<Stretch>> {
    let mut stretches = Vec::new();
    let mut previous: Option<i32> = None;
    for (y, (&from, &cost)) in source.iter().zip(costs).enumerate() {
        if from < 0 || cost != 0 {
            continue;
        }
        let y = y as i32;
        let Some(last) = previous.replace(y) else { continue };
        let top = source[last as usize];
        let (above, below) = (last - top, y - from);
        if (above - below).abs() > 1 {
            stretches.push(None);
        } else if y - last > 1 || from - top != 1 {
            let mut stretch = Stretch { last, y, top, from, low: -1, bridged: false };
            let lows = if above == below { above - 1..=above } else { above.min(below)..=above.min(below) };
            for low in lows {
                if let Some(blended) = fractional(&stretch, low, images) {
                    (stretch.low, stretch.bridged) = (low, blended);
                    break;
                }
            }
            stretches.push(Some(stretch));
        }
    }
    stretches
}

/// Whether a move by `low` and a fraction draws the stretch, and if it does,
/// whether a row of it blends its two; `None` where it does not.
fn fractional(stretch: &Stretch, low: i32, images: &Images) -> Option<bool> {
    let &Stretch { last, y, top, from, .. } = stretch;
    // After row `row` falls across before rows `row - low - 1` and the next.
    let after = Spread::of(last + 1..y, -low - 1, |y| images.after(y), |y| images.before(y));
    // Before row `row` falls across after rows `row + low` and the next.
    let before = Spread::of(top + 1..from, low, |y| images.before(y), |y| images.after(y));
    let from_after = after.whole && before.accounted(&after);
    let from_before = before.whole && after.accounted(&before);
    (from_after || from_before)
        .then_some(from_after && after.blended || from_before && before.blended)
}

/// Rows of one image read as the rows of the other drawn a fraction of a row
/// lower: each channel between its value in the row above and the row below,
/// within two either way. A row blends its two when it stands apart from each
/// across most of what tells them apart; one that only a pixel or two keeps
/// from being a copy of either is that copy with those pixels changed.
struct Spread {
    rows: core::ops::Range<i32>,
    /// Of each row that fits, up to the first that does not, which of its two
    /// it is closer to: the upper on a tie.
    picks: Vec<i32>,
    /// Whether every row fits.
    whole: bool,
    /// Whether a fitting row blends its two.
    blended: bool,
}

impl Spread {
    fn of<'a>(
        rows: core::ops::Range<i32>,
        by: i32,
        own: impl Fn(usize) -> &'a [u32],
        other: impl Fn(usize) -> &'a [u32],
    ) -> Self {
        let mut spread = Spread { rows: rows.clone(), picks: Vec::new(), whole: true, blended: false };
        for row in rows {
            let upper = (row + by) as usize;
            let Some((closer, blends)) = between(own(row as usize), other(upper), other(upper + 1)) else {
                spread.whole = false;
                break;
            };
            spread.picks.push(row + by + closer);
            spread.blended |= blends;
        }
        spread
    }

    /// Whether every row spreads, or is one the other image's rows chose.
    fn accounted(&self, chosen: &Spread) -> bool {
        // Picks never go back up the page, since each is its row's or the next.
        let fitted = self.rows.start + self.picks.len() as i32;
        (fitted..self.rows.end).all(|row| chosen.picks.binary_search(&row).is_ok())
    }
}

/// Whether `row` lies between `high` and `low`: 0 or 1 for the one it is closer
/// to, and whether it blends them.
fn between(row: &[u32], high: &[u32], low: &[u32]) -> Option<(i32, bool)> {
    let (mut apart, mut from_high, mut from_low) = (0, 0, 0);
    for ((&value, &high), &low) in row.iter().zip(high).zip(low) {
        apart += usize::from(high != low);
        from_high += usize::from(value != high);
        from_low += usize::from(value != low);
        if value == high || value == low {
            continue;
        }
        let channels = value.to_le_bytes().into_iter().zip(high.to_le_bytes()).zip(low.to_le_bytes());
        for ((channel, one), two) in channels {
            if channel < one.min(two).saturating_sub(2) || channel > one.max(two).saturating_add(2) {
                return None;
            }
        }
    }
    Some((i32::from(from_high > from_low), from_high.min(from_low) * 2 > apart))
}

/// A shift being gathered: its rows, the move of the last of them, and how many
/// of them make each move, in the order the moves were first seen.
struct Shift {
    from: usize,
    to: usize,
    last: i32,
    moved: Vec<(i32, usize)>,
}

/// The spans of `rows` once a pass has paired some of its rows anew in
/// `rows.source`: a shift runs while its rows move alike or are `joined` to the
/// row above, and moves by what most of its rows move by, so content a fraction
/// of a row lower stays one shift. The inserted and grown rows left are those
/// still unpaired, and the removed and shrunk ones those not `held`. A
/// rewritten band stays only while none of its rows was paired anew.
pub fn regroup(rows: &mut Rows, joined: &[bool], held: &[bool]) {
    let source = &rows.source;
    let unpaired = |spans: &[Span]| -> Vec<Span> {
        spans.iter().flat_map(|&[from, to]| parts(from, to, |y| source[y] < 0)).collect()
    };
    let free = |spans: &[[i32; 3]]| -> Vec<[i32; 3]> {
        let free = |&[from, to, at]: &[i32; 3]| {
            parts(from, to, |row| !held[row]).into_iter().map(move |[from, to]| [from, to, at])
        };
        spans.iter().flat_map(free).collect()
    };
    let inserted = unpaired(&rows.inserted);
    let grown = unpaired(&rows.grown);
    let removed = free(&rows.removed);
    let shrunk = free(&rows.shrunk);

    let mut shifts: Vec<Shift> = Vec::new();
    for (y, &from) in source.iter().enumerate() {
        let by = y as i32 - from;
        if from < 0 || by == 0 {
            continue;
        }
        match shifts.last_mut() {
            Some(open) if open.to == y && (open.last == by || joined[y]) => {
                open.to = y + 1;
                open.last = by;
                match open.moved.iter_mut().find(|(move_by, _)| *move_by == by) {
                    Some((_, count)) => *count += 1,
                    None => open.moved.push((by, 1)),
                }
            }
            _ => shifts.push(Shift { from: y, to: y + 1, last: by, moved: vec![(by, 1)] }),
        }
    }
    let shifted = shifts.iter().map(|Shift { from, to, moved, .. }| {
        let most = moved.iter().copied().reduce(|best, next| if next.1 > best.1 { next } else { best });
        [*from as i32, *to as i32, most.map_or(0, |(by, _)| by)]
    });
    let shifted = shifted.collect();
    let mut rewritten = core::mem::take(&mut rows.rewritten);
    rewritten.retain(|band| standing(band, source, held));
    (rows.inserted, rows.removed, rows.shifted) = (inserted, removed, shifted);
    (rows.grown, rows.shrunk, rows.rewritten) = (grown, shrunk, rewritten);
}

/// Whether every row of a band still pairs as pairing it from its bottom set it.
fn standing(&[before, before_to, after, after_to]: &[i32; 4], source: &[i32], held: &[bool]) -> bool {
    let foot = |y: i32| y - (after_to - before_to);
    (after..after_to).all(|y| source[y as usize] == if foot(y) >= before { foot(y) } else { -1 })
        && (before..foot(after)).all(|row| !held[row as usize])
}

/// The parts of `from..to` whose rows `keep` holds.
fn parts(from: i32, to: i32, keep: impl Fn(usize) -> bool) -> Vec<Span> {
    let mut parts: Vec<Span> = Vec::new();
    for row in (from..to).filter(|&row| keep(row as usize)) {
        match parts.last_mut() {
            Some(open) if open[1] == row => open[1] = row + 1,
            _ => parts.push([row, row + 1]),
        }
    }
    parts
}
