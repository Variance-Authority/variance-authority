//! Two columns of rows paired: the shortest edit between their runs of
//! identical rows, laid out as which before row each after row shows.

use crate::edits::{edits, Edit};
use crate::in_place::in_place;
use crate::straddle::straddled;
use crate::{alike, color_delta, smoothed, Image, WHITE};
use alloc::vec;
use alloc::vec::Vec;
use core::ops::Range;

/// An after row that has no partner.
pub const NONE: i32 = -1;

/// The same columns of two images, a fully transparent pixel in either one 0.
pub struct Images<'a> {
    pub was: Image<'a>,
    pub now: Image<'a>,
    /// The first column, and how many there are.
    pub from: usize,
    pub width: usize,
    /// The colour distance the policy forgives.
    pub forgiven: f64,
    /// Whether the policy marks anti-aliased pixels.
    pub counts_aa: bool,
}

impl<'a> Images<'a> {
    pub fn before(&self, y: usize) -> &'a [u32] {
        &self.was.row(y)[self.from..][..self.width]
    }

    pub fn after(&self, y: usize) -> &'a [u32] {
        &self.now.row(y)[self.from..][..self.width]
    }

    /// Some of its columns, read where they lie.
    pub fn columns(&self, columns: Range<usize>) -> Images<'a> {
        Images { from: self.from + columns.start, width: columns.len(), ..*self }
    }

    /// The pixels that differ between a before row and an after row.
    pub fn cost(&self, before: usize, after: usize) -> usize {
        let pairs = self.before(before).iter().zip(self.after(after));
        pairs.map(|(a, b)| usize::from(a != b)).sum()
    }

    /// The pixels that differ by more than the policy forgives.
    pub fn unforgiven(&self, before: usize, after: usize) -> usize {
        let mut count = 0;
        self.each_unforgiven(before, after, |_| count += 1);
        count
    }

    /// Calls `found` with the column of each pixel that differs by more than the policy forgives.
    pub fn each_unforgiven(&self, before: usize, after: usize, mut found: impl FnMut(usize)) {
        let (first, second) = (self.before(before), self.after(after));
        for (block, (a, b)) in first.chunks(16).zip(second.chunks(16)).enumerate() {
            if alike(a, b) {
                continue;
            }
            for (x, (&a, &b)) in a.iter().zip(b).enumerate() {
                let x = block * 16 + x;
                let at = after * self.now.width + self.from + x;
                if a != b && color_delta(a, b, at * 4) > self.forgiven {
                    found(x);
                }
            }
        }
    }

    /// Calls `found` with the column of each pixel the comparison marks when the two rows are paired.
    pub fn each_marked(&self, before: usize, after: usize, mut found: impl FnMut(usize)) {
        if self.counts_aa {
            return self.each_unforgiven(before, after, found);
        }
        let mut windows = None;
        self.each_unforgiven(before, after, |x| {
            let (own, other) = windows.get_or_insert_with(|| (self.was.around(before), self.now.around(after)));
            let column = self.from + x;
            let width = self.now.width;
            if !smoothed(own, other, column, (after * width + column) * 4, width) {
                found(x);
            }
        });
    }
}

/// Rows `from` up to `to`.
pub type Span = [i32; 2];

/// What `PairedRows` in `align.ts` holds, its spans each as the numbers it names, in order.
#[derive(Clone)]
pub struct Rows {
    pub source: Vec<i32>,
    pub inserted: Vec<Span>,
    /// `from`, `to` and `at`, as in `shrunk`.
    pub removed: Vec<[i32; 3]>,
    /// `from`, `to` and `by`.
    pub shifted: Vec<[i32; 3]>,
    pub grown: Vec<Span>,
    pub shrunk: Vec<[i32; 3]>,
    /// The before rows, then the after rows.
    pub rewritten: Vec<[i32; 4]>,
}

impl Rows {
    /// Every after row without a partner.
    pub fn unpaired(height: usize) -> Self {
        Rows {
            source: vec![NONE; height],
            inserted: Vec::new(),
            removed: Vec::new(),
            shifted: Vec::new(),
            grown: Vec::new(),
            shrunk: Vec::new(),
            rewritten: Vec::new(),
        }
    }
}

/// The pairing, and how many pixels each after row's leaves differing: an
/// unpaired row its width.
pub fn pair(images: &Images, limit: f64) -> (Rows, Vec<usize>) {
    let (before_height, after_height) = (images.was.height, images.now.height);
    let (head, tail) = shared(images, before_height, after_height);
    let (left, right, tokens) = runs(images, head..before_height - tail, head..after_height - tail);
    // A shared row is a run of its own.
    let all = left.token.len() + right.token.len() + 2 * (head + tail);
    let script = edits(&left.token, &right.token, tokens, limit, limit * all as f64);

    let mut layout = Layout::new(images, after_height, head);
    for edit in script {
        layout.edit(edit, &left, &right);
    }
    layout.settle();
    layout.pair(before_height - tail, after_height - tail, tail);
    let Layout { mut rows, mut costs, .. } = layout;

    straddled(&mut rows, &mut costs, images, before_height);
    in_place(&mut rows, &mut costs, images, before_height);
    (rows, costs)
}

/// Whether the pairing leaves fewer pixels differing than each row against the
/// one at its own height, white where an image has none. A tie goes to
/// whichever moved nothing.
///
/// The shortest edit counts runs, not pixels. Where a line changed in place, a
/// row beside it that matches one at another height is a shorter edit, and
/// pairing on it shifts everything around it. So the two are weighed.
pub fn explains(images: &Images, rows: &Rows, costs: &[usize]) -> bool {
    let (before_height, after_height) = (images.was.height, images.now.height);
    // Every pixel of an unpaired row counts, white or not: a removed white row
    // that cost nothing would let everything between it and a white row
    // inserted lower down shift for free.
    let removed: i32 = rows.removed.iter().map(|[from, to, _]| to - from).sum();
    let paired = costs.iter().sum::<usize>() + removed as usize * images.width;

    let mut positional = 0;
    for y in 0..before_height.max(after_height) {
        if positional > paired {
            break;
        }
        positional += if y >= before_height {
            inked(images.after(y))
        } else if y >= after_height {
            inked(images.before(y))
        } else if rows.source[y] == y as i32 {
            costs[y]
        } else {
            images.cost(y, y)
        };
    }
    paired < positional || paired == positional && rows.shifted.is_empty()
}

/// The pixels of a row that are not white.
fn inked(row: &[u32]) -> usize {
    row.iter().map(|&pixel| usize::from(pixel != WHITE)).sum()
}

/// The rows the two share at the top and at the bottom. Two captures of one
/// page are mostly that. A run of identical rows that either ends inside of is
/// handed back whole: a gap that grew is one run that got longer, and it has to
/// be seen as one.
fn shared(images: &Images, before_height: usize, after_height: usize) -> (usize, usize) {
    let shorter = before_height.min(after_height);
    let before = |y| images.before(y);
    let after = |y| images.after(y);
    let mut head = (0..shorter).take_while(|&y| alike(before(y), after(y))).count();
    let up = |up: &usize| alike(before(before_height - 1 - up), after(after_height - 1 - up));
    let mut tail = (0..shorter - head).take_while(up).count();

    while head > 0
        && (head < before_height && alike(before(head - 1), before(head))
            || head < after_height && alike(after(head - 1), after(head)))
    {
        head -= 1;
    }
    while tail > 0 {
        let (was, now) = (before_height - tail, after_height - tail);
        if !(was > head && alike(before(was - 1), before(was))
            || now > head && alike(after(now - 1), after(now)))
        {
            break;
        }
        tail -= 1;
    }
    (head, tail)
}

/// Runs of identical rows: a token each, where it starts and how many rows it has.
struct Runs {
    token: Vec<u32>,
    start: Vec<usize>,
    length: Vec<usize>,
}

/// The runs of both middles, and how many tokens name them. Two runs share a
/// token when their rows are equal, which is read from the pixels: the hash
/// only says where to look.
fn runs(images: &Images, before: Range<usize>, after: Range<usize>) -> (Runs, Runs, usize) {
    let mut tokens = Tokens {
        slots: vec![0; (2 * (before.len() + after.len())).next_power_of_two()],
        known: Vec::new(),
    };
    let left = tokens.runs(before.start, before.map(|y| images.before(y)));
    let right = tokens.runs(after.start, after.map(|y| images.after(y)));
    (left, right, tokens.known.len())
}

struct Tokens<'a> {
    /// A token and one, or 0 where there is none: open addressing, at most half full.
    slots: Vec<u32>,
    known: Vec<(u32, &'a [u32])>,
}

impl<'a> Tokens<'a> {
    fn runs(&mut self, first: usize, rows: impl Iterator<Item = &'a [u32]>) -> Runs {
        let mut runs = Runs { token: Vec::new(), start: Vec::new(), length: Vec::new() };
        let mut last: Option<&[u32]> = None;
        for (y, row) in rows.enumerate() {
            if last.is_some_and(|last| alike(last, row)) {
                *runs.length.last_mut().unwrap() += 1;
                continue;
            }
            last = Some(row);
            runs.token.push(self.token(row));
            runs.start.push(first + y);
            runs.length.push(1);
        }
        runs
    }

    fn token(&mut self, row: &'a [u32]) -> u32 {
        let hash = hash(row);
        let mut at = hash as usize;
        loop {
            at &= self.slots.len() - 1;
            let Some(token) = self.slots[at].checked_sub(1) else {
                self.known.push((hash, row));
                self.slots[at] = self.known.len() as u32;
                return self.known.len() as u32 - 1;
            };
            let (other, held) = self.known[token as usize];
            if other == hash && alike(held, row) {
                return token;
            }
            at += 1;
        }
    }
}

/// Eight hashes side by side, each of every eighth pixel, which the compiler
/// turns into vector instructions, folded into one.
fn hash(row: &[u32]) -> u32 {
    let step = |hash: u32, word: u32| (hash.rotate_left(5) ^ word).wrapping_mul(0x9e37_79b9);
    let mut lanes = [0u32; 8];
    let blocks = row.chunks_exact(8);
    let rest = blocks.remainder();
    for block in blocks {
        for (lane, &word) in lanes.iter_mut().zip(block) {
            *lane = step(*lane, word);
        }
    }
    let hash = lanes.iter().chain(rest).fold(0, |hash, &word| step(hash, word));
    hash ^ hash >> 15
}

/// The script, as rows: a kept run pairs row for row and what it grew or lost
/// is inserted or removed; a rewritten band between kept runs pairs by
/// position, from its top or its bottom, whichever leaves fewer pixels
/// differing, and what it cannot pair is removed or inserted.
struct Layout<'a> {
    images: &'a Images<'a>,
    rows: Rows,
    /// What each after row's pairing leaves differing, an unpaired row its width.
    costs: Vec<usize>,
    /// The first rows the script has not reached.
    before_at: usize,
    after_at: usize,
    band: Option<Band>,
}

/// The band being gathered: before rows and after rows, each contiguous, and
/// the rows a run it opened with grew or lost, if it did.
struct Band {
    before: Range<usize>,
    after: Range<usize>,
    grown: usize,
    shrunk: usize,
}

impl<'a> Layout<'a> {
    fn new(images: &'a Images<'a>, height: usize, head: usize) -> Self {
        let rows = Rows::unpaired(height);
        let costs = vec![images.width; height];
        let mut layout = Layout { images, rows, costs, before_at: head, after_at: head, band: None };
        layout.pair(0, 0, head);
        layout
    }

    fn edit(&mut self, edit: Edit, left: &Runs, right: &Runs) {
        let (i, j) = match edit {
            Edit::Keep(i, j) => (i, j),
            Edit::Remove(i) => {
                let end = left.start[i] + left.length[i];
                self.open().before.end = end;
                self.before_at = end;
                return;
            }
            Edit::Add(j) => {
                let end = right.start[j] + right.length[j];
                self.open().after.end = end;
                self.after_at = end;
                return;
            }
        };
        self.settle();
        let (was, now) = (left.length[i], right.length[j]);
        let kept = was.min(now);
        self.pair(left.start[i], right.start[j], kept);
        self.before_at = left.start[i] + was;
        self.after_at = right.start[j] + now;
        if was != now {
            self.band = Some(Band {
                before: left.start[i] + kept..self.before_at,
                after: right.start[j] + kept..self.after_at,
                grown: now - kept,
                shrunk: was - kept,
            });
        }
    }

    /// The open band, or a new one that starts where the script had come to.
    fn open(&mut self) -> &mut Band {
        let Layout { before_at, after_at, band, .. } = self;
        band.get_or_insert_with(|| Band {
            before: *before_at..*before_at,
            after: *after_at..*after_at,
            grown: 0,
            shrunk: 0,
        })
    }

    fn settle(&mut self) {
        let Some(Band { before, mut after, grown, shrunk }) = self.band.take() else { return };
        if grown > 0 {
            let to = after.start + grown;
            self.insert(after.start, to);
            self.rows.grown.push([after.start as i32, to as i32]);
            after.start = to;
        }
        // A run that only got shorter, with nothing else in the band: the rows it lost.
        if shrunk > 0 && after.is_empty() && before.len() == shrunk {
            self.rows.shrunk.push(lost(before.start, before.end, after.end));
        }
        let count = before.len().min(after.len());
        let read = |from: usize, to: usize| -> Vec<usize> {
            (0..count).map(|row| self.images.cost(from + row, to + row)).collect()
        };
        let top = read(before.start, after.start);
        let foot = (before.end - count, after.end - count);
        if count > 0 && before.len() != after.len() {
            let bottom = read(foot.0, foot.1);
            if bottom.iter().sum::<usize>() < top.iter().sum() {
                self.pair(foot.0, foot.1, count);
                self.costs[foot.1..after.end].copy_from_slice(&bottom);
                self.insert(after.start, foot.1);
                if before.start < foot.0 {
                    self.rows.removed.push(lost(before.start, foot.0, after.start));
                }
                let band = [before.start, before.end, after.start, after.end];
                self.rows.rewritten.push(band.map(|row| row as i32));
                return;
            }
        }
        self.pair(before.start, after.start, count);
        self.costs[after.start..after.start + count].copy_from_slice(&top);
        self.insert(after.start + count, after.end);
        if before.start + count < before.end {
            self.rows.removed.push(lost(before.start + count, before.end, after.end));
        }
    }

    /// Pairs `count` equal rows: the caller sets the costs of rows that are not.
    fn pair(&mut self, before: usize, after: usize, count: usize) {
        if count == 0 {
            return;
        }
        for row in 0..count {
            self.rows.source[after + row] = (before + row) as i32;
        }
        self.costs[after..after + count].fill(0);
        let (from, to, by) = (after as i32, (after + count) as i32, after as i32 - before as i32);
        if by == 0 {
            return;
        }
        match self.rows.shifted.last_mut() {
            Some(last) if last[1] == from && last[2] == by => last[1] = to,
            _ => self.rows.shifted.push([from, to, by]),
        }
    }

    fn insert(&mut self, from: usize, to: usize) {
        if from == to {
            return;
        }
        match self.rows.inserted.last_mut() {
            Some(last) if last[1] == from as i32 => last[1] = to as i32,
            _ => self.rows.inserted.push([from as i32, to as i32]),
        }
    }
}

/// Before rows that are gone, and the after row they stood above.
fn lost(from: usize, to: usize, at: usize) -> [i32; 3] {
    [from as i32, to as i32, at as i32]
}
