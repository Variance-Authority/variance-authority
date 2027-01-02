//! The page in vertical strips: content beside a column that moved by other
//! rows, such as a sidebar, paired on its own rather than with the full width
//! of every row.

use crate::pairing::{explains, pair, Images, Rows, NONE};
use crate::{Image, WHITE};
use alloc::borrow::Cow;
use alloc::vec;
use alloc::vec::Vec;
use core::ops::Range;

/// The most cuts looked for. Each can cost a pairing of its own.
const CUTS: usize = 8;

/// A quiet stretch narrower than this is a space inside a column, not one between two.
const GUTTER: usize = 8;

/// How many rows away telling anti-aliasing apart reads.
const REACH: usize = 2;

/// Columns `from` up to `to`, and how their rows pair.
pub struct Strip {
    pub from: usize,
    pub to: usize,
    pub rows: Rows,
}

/// The strips that mark the fewest pixels, left to right, tiling the width: one
/// where the page's rows moved whole, none where nothing explains it better
/// than comparing each row with the one at its own height. The page is cut only
/// where that marks fewer pixels than the comparison would of the page uncut.
pub fn align(images: &Images, limit: f64) -> Vec<Strip> {
    let width = images.width;
    let (rows, costs) = pair(images, limit);
    let kept = explains(images, &rows, &costs);
    let (before_height, after_height) = (images.was.height, images.now.height);
    let placed = by_position(before_height, after_height);
    let height = before_height.max(after_height);
    let (was, now);
    let uncut = if kept {
        Uncut { rows: rows.clone(), images: Images { ..*images }, shared: after_height }
    } else {
        // The comparison continues the shorter image with white.
        (was, now) = (continued(images.was, height), continued(images.now, height));
        let image = |pixels| Image { width: images.now.width, height, pixels };
        let images = Images { was: image(&was), now: image(&now), ..*images };
        let shared = before_height.min(after_height).saturating_sub(REACH);
        Uncut { rows: by_position(height, height), images, shared }
    };
    let cuts = if marked(&uncut.rows, &uncut.images, 1) > 0 { cuts(images) } else { Vec::new() };

    if !cuts.is_empty() {
        let ends = cuts.iter().copied().chain([width]);
        let bounds = [0].into_iter().chain(cuts.iter().copied()).zip(ends);
        let whole = if kept { [&rows, &placed] } else { [&placed, &rows] };
        // Telling anti-aliasing apart is most of a count's time. The strips are
        // chosen without it, and the page is cut by what the comparison marks.
        let strips = paired_apart(images, limit, whole, bounds);
        if strips.len() > 1 && uncut.marks_more(&strips, images) {
            return strips;
        }
    }
    let whole = Strip { from: 0, to: width, rows };
    if kept { vec![whole] } else { Vec::new() }
}

/// The page as the comparison reads it when nothing is cut.
struct Uncut<'a> {
    rows: Rows,
    images: Images<'a>,
    /// The after rows, from the top, of which a strip that pairs one the same way marks the same pixels.
    shared: usize,
}

impl Uncut<'_> {
    /// Whether the comparison marks fewer pixels with the page cut into
    /// `strips`. Only the rows a strip pairs another way are counted, and the
    /// uncut page's only until they are more.
    fn marks_more(&self, strips: &[Strip], images: &Images) -> bool {
        let moved = |strip: &Strip, y: usize| y >= self.shared || strip.rows.source[y] != self.rows.source[y];
        let mut left = 1;
        for strip in strips {
            let columns = images.columns(strip.from..strip.to);
            left += counted(&strip.rows, columns.width, usize::MAX, |before, y| columns.marked(before, y), |y| moved(strip, y));
        }
        for strip in strips {
            let columns = self.images.columns(strip.from..strip.to);
            let marks = counted(&self.rows, columns.width, left, |before, y| columns.marked(before, y), |y| moved(strip, y));
            left = left.saturating_sub(marks);
        }
        left == 0
    }
}

/// Where the page may come apart: the middle of each gutter and the inner edge
/// of each margin. Both are columns whose colour changes less often on the way
/// down than most do, in either image, so a header or a rule across them does
/// not hide them. The quietest stretches are taken first.
fn cuts(images: &Images) -> Vec<usize> {
    let width = images.width;
    let mut changes = changes(width, images.was.height, |y| images.before(y));
    let after = self::changes(width, images.now.height, |y| images.after(y));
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
/// either of `whole`, the first on a tie, or a pairing of its own. A cut says
/// only roughly where a column ends, so each boundary then moves to where its
/// two strips mark the fewest, and a strip left with no column is dropped.
fn paired_apart(
    images: &Images,
    limit: f64,
    whole: [&Rows; 2],
    bounds: impl Iterator<Item = (usize, usize)>,
) -> Vec<Strip> {
    let mut strips: Vec<Strip> = Vec::new();
    for (from, to) in bounds {
        let columns = images.columns(from..to);
        let (mut rows, mut cost) = (whole[0], redrawn(whole[0], &columns, usize::MAX));
        let own;
        if cost > 0 {
            (own, _) = pair(&columns, limit);
            for other in [whole[1], &own] {
                let under = redrawn(other, &columns, cost);
                if under < cost {
                    (rows, cost) = (other, under);
                }
            }
        }
        let mut next = Strip { from, to, rows: rows.clone() };
        while let Some(mut last) = strips.pop() {
            let boundary = boundary(images, &last, &next);
            if boundary == last.from {
                next.from = boundary;
                continue;
            }
            last.to = boundary;
            if boundary == to {
                next = last;
            } else {
                next.from = boundary;
                strips.push(last);
            }
            break;
        }
        strips.push(next);
    }
    strips
}

/// The column between two neighbouring strips that marks the fewest pixels
/// when one ends and the other starts there. On a tie one strip takes both, and
/// failing that the boundary stays.
fn boundary(images: &Images, left: &Strip, right: &Strip) -> usize {
    let columns = images.columns(left.from..right.to);
    // What each column adds by going from the right strip to the left one.
    let mut added = vec![0; columns.width];
    for (y, (&first, &second)) in left.rows.source.iter().zip(&right.rows.source).enumerate() {
        if first != second {
            charge(&columns, first, y, 1, &mut added);
            charge(&columns, second, y, -1, &mut added);
        }
    }
    let mut total = 0;
    let totals: Vec<i32> = [0].into_iter().chain(added.into_iter().map(|by| { total += by; total })).collect();
    let here = right.from - left.from;
    let places = [columns.width, 0, here].into_iter().chain(1..columns.width);
    left.from + places.min_by_key(|&place| totals[place]).unwrap_or(here)
}

/// Adds `by` to each column an after row is marked in when paired with its source.
fn charge(images: &Images, source: i32, y: usize, by: i32, totals: &mut [i32]) {
    if source == NONE {
        totals.iter_mut().for_each(|total| *total += by);
    } else {
        images.each_unforgiven(source as usize, y, |x| totals[x] += by);
    }
}

/// The pixels of the after image that the comparison marks under `rows`, as
/// [`counted`] counts them.
fn marked(rows: &Rows, images: &Images, enough: usize) -> usize {
    counted(rows, images.width, enough, |before, after| images.marked(before, after), |_| true)
}

/// [`marked`] and the anti-aliased pixels with it, a cheaper count.
fn redrawn(rows: &Rows, images: &Images, enough: usize) -> usize {
    counted(rows, images.width, enough, |before, after| images.unforgiven(before, after), |_| true)
}

/// What `count` finds in each pair of rows `asked` about, and every pixel of an
/// unpaired row. Rows `rows` removes are left out: the heights are fixed, so
/// each pairing loses as many more as it inserts. The count stops at the row
/// that brings it to `enough`.
fn counted(
    rows: &Rows,
    width: usize,
    enough: usize,
    count: impl Fn(usize, usize) -> usize,
    asked: impl Fn(usize) -> bool,
) -> usize {
    let mut marks = 0;
    for (y, &source) in rows.source.iter().enumerate() {
        if marks >= enough {
            break;
        }
        if asked(y) {
            marks += if source == NONE { width } else { count(source as usize, y) };
        }
    }
    marks
}

/// An image's pixels, with white rows down to `height`.
fn continued(image: Image, height: usize) -> Cow<[u32]> {
    let mut pixels = Cow::Borrowed(image.pixels);
    if image.height < height {
        pixels.to_mut().resize(height * image.width, WHITE);
    }
    pixels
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
    /// Of each rewritten band, how many paired pixels differ by more than the policy forgives, and how many there are.
    pub fn redrawn<'a>(&'a self, images: &'a Images) -> impl Iterator<Item = [usize; 2]> + 'a {
        let columns = images.columns(self.from..self.to);
        self.rows.rewritten.iter().map(move |&[before_from, before_to, after_from, after_to]| {
            let paired = (before_to - before_from).min(after_to - after_from);
            let foot = (after_to - paired) as usize..after_to as usize;
            let redrawn = foot.map(|y| columns.unforgiven(self.rows.source[y] as usize, y));
            [redrawn.sum(), paired as usize * columns.width]
        })
    }
}
