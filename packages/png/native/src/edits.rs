//! The edit script between two columns of tokens.

use alloc::vec;
use alloc::vec::Vec;
use core::ops::Range;

/// One step: a run kept on both sides, removed from the left, or added on the right.
#[derive(Clone, Copy)]
pub enum Edit {
    Keep(usize, usize),
    Remove(usize),
    Add(usize),
}

/// What is left to write, taken from the end: a stretch puts back what follows
/// it before what it holds.
enum Pending {
    Edit(Edit),
    Stretch(Range<usize>, Range<usize>),
}

/// Myers' search finds the shortest script, and is bounded: past `limit` rounds
/// it stops, since its trace grows as the square of the rounds. One rewritten
/// section and a few lines that changed further down add up past it on a long
/// page, and the edit is still local. The columns are then split where they
/// agree on a run that occurs once in each, as patience diff does, and each
/// stretch between two such runs is diffed alone. A stretch with no such run
/// and no shortest edit within `limit` is one band, every run of it removed and
/// added, which the pairing compares by position within the band.
///
/// The split spends at most `budget` steps: a diagonal Myers visits, a run it
/// compares, and a run the split counts. A stretch reached once that is spent
/// is one band, so no input costs more than twice the search alone, however
/// deep the stretches nest.
pub fn edits(left: &[u32], right: &[u32], tokens: usize, limit: f64, budget: f64) -> Vec<Edit> {
    let mut search = Search {
        left,
        right,
        limit,
        budget: f64::INFINITY,
        rounds: Vec::new(),
        seen: vec![Seen::default(); tokens],
        script: Vec::new(),
        pending: Vec::new(),
    };
    // The whole is free: it is the search the budget is measured by.
    search.stretch(0..left.len(), 0..right.len());
    search.budget = budget;
    while let Some(next) = search.pending.pop() {
        match next {
            Pending::Edit(edit) => search.script.push(edit),
            Pending::Stretch(left, right) => search.stretch(left, right),
        }
    }
    search.script
}

struct Search<'a> {
    left: &'a [u32],
    right: &'a [u32],
    limit: f64,
    budget: f64,
    /// The furthest column each round of Myers' search reached, a round after the other.
    rounds: Vec<u32>,
    /// Per token, and all zero between two calls of `anchors`.
    seen: Vec<Seen>,
    script: Vec<Edit>,
    pending: Vec<Pending>,
}

/// How often a token occurs in a stretch, and where on the right it was last seen.
#[derive(Clone, Copy, Default)]
struct Seen {
    left: u32,
    right: u32,
    to: usize,
}

impl Search<'_> {
    fn stretch(&mut self, left: Range<usize>, right: Range<usize>) {
        let (a, b) = (&self.left[left.clone()], &self.right[right.clone()]);
        let head = a.iter().zip(b).take_while(|(a, b)| a == b).count();
        let ends = a[head..].iter().rev().zip(b[head..].iter().rev());
        let tail = ends.take_while(|(a, b)| a == b).count();
        let kept = (0..head).map(|at| Edit::Keep(left.start + at, right.start + at));
        self.script.extend(kept);
        let kept = (1..=tail).map(|at| Edit::Keep(left.end - at, right.end - at));
        self.pending.extend(kept.map(Pending::Edit));
        let left = left.start + head..left.end - tail;
        let right = right.start + head..right.end - tail;

        if self.shortest(left.clone(), right.clone()) {
            return;
        }
        let chain = if self.budget > 0.0 {
            self.anchors(left.clone(), right.clone())
        } else {
            Vec::new()
        };
        let Some(&(i, j)) = chain.last() else {
            self.script.extend(left.map(Edit::Remove));
            self.script.extend(right.map(Edit::Add));
            return;
        };
        self.pending.push(Pending::Stretch(i + 1..left.end, j + 1..right.end));
        for (index, &(i, j)) in chain.iter().enumerate().rev() {
            self.pending.push(Pending::Edit(Edit::Keep(i, j)));
            let (x, y) = match index {
                0 => (left.start, right.start),
                _ => (chain[index - 1].0 + 1, chain[index - 1].1 + 1),
            };
            self.pending.push(Pending::Stretch(x..i, y..j));
        }
    }

    /// The runs that occur once in each range, longest chain that keeps their
    /// order on both sides: patience sorting over the right index.
    fn anchors(&mut self, left: Range<usize>, right: Range<usize>) -> Vec<(usize, usize)> {
        self.budget -= (left.len() + right.len()) as f64;
        for &token in &self.left[left.clone()] {
            self.seen[token as usize].left += 1;
        }
        for j in right.clone() {
            let seen = &mut self.seen[self.right[j] as usize];
            seen.right += 1;
            seen.to = j;
        }
        let mut once: Vec<(usize, usize)> = Vec::new();
        for i in left.clone() {
            let seen = self.seen[self.left[i] as usize];
            if seen.left == 1 && seen.right == 1 {
                once.push((i, seen.to));
            }
        }
        for &token in self.left[left].iter().chain(&self.right[right]) {
            self.seen[token as usize] = Seen::default();
        }

        // `ends[k]` is the index in `once` of the smallest right end of a chain k + 1 long.
        let mut ends: Vec<usize> = Vec::new();
        let mut previous: Vec<Option<usize>> = Vec::with_capacity(once.len());
        for (index, &(_, to)) in once.iter().enumerate() {
            let low = ends.partition_point(|&end| once[end].1 < to);
            previous.push(low.checked_sub(1).map(|at| ends[at]));
            if low == ends.len() {
                ends.push(index);
            } else {
                ends[low] = index;
            }
        }
        let last = ends.last().copied();
        let mut chain: Vec<_> = core::iter::successors(last, |&at| previous[at]).map(|at| once[at]).collect();
        chain.reverse();
        chain
    }

    /// Myers' shortest script between two ranges, or `false` and nothing
    /// written past `limit` rounds or once the budget is spent. Round `d`
    /// reaches the `d + 1` diagonals `-d, 2 - d .. d`, kept from
    /// `d * (d + 1) / 2` on. The caller has taken the common head off both
    /// ranges, so the walk back ends at (0, 0) with no equal run before it.
    fn shortest(&mut self, left: Range<usize>, right: Range<usize>) -> bool {
        let (a, b) = (&self.left[left.clone()], &self.right[right.clone()]);
        let (n, m) = (a.len(), b.len());
        self.rounds.clear();
        let mut d = 0;
        'found: loop {
            if d as f64 > self.limit {
                return false;
            }
            let before = self.rounds.len() - d;
            for i in 0..=d {
                let start = match d {
                    0 => 0,
                    _ => step(&self.rounds[before..before + d], i).1,
                };
                // The diagonal is `2i - d`, and the row is the column less it.
                let row = start + d - 2 * i;
                let ahead = a.get(start..).unwrap_or(&[]).iter().zip(b.get(row..).unwrap_or(&[]));
                let equal = ahead.take_while(|(a, b)| a == b).count();
                self.budget -= (1 + equal) as f64;
                if self.budget < 0.0 {
                    return false;
                }
                self.rounds.push((start + equal) as u32);
                if start + equal >= n && row + equal >= m {
                    break 'found;
                }
            }
            d += 1;
        }

        let written = self.script.len();
        let (mut x, mut y) = (n, m);
        while d > 0 {
            let before = d * (d - 1) / 2;
            let round = &self.rounds[before..before + d];
            let (from, _) = step(round, (x + d - y) / 2);
            let px = round[from] as usize;
            let py = px + d - 1 - 2 * from;
            while x > px && y > py {
                (x, y) = (x - 1, y - 1);
                self.script.push(Edit::Keep(left.start + x, right.start + y));
            }
            self.script.push(if x == px {
                Edit::Add(right.start + py)
            } else {
                Edit::Remove(left.start + px)
            });
            (x, y) = (px, py);
            d -= 1;
        }
        self.script[written..].reverse();
        true
    }
}

/// Where the `i`th diagonal of a round comes from: the diagonal of the round
/// before, `round`, that reached further, and the column it starts at.
fn step(round: &[u32], i: usize) -> (usize, usize) {
    if i == 0 || (i != round.len() && round[i - 1] < round[i]) {
        (i, round[i] as usize)
    } else {
        (i - 1, round[i - 1] as usize + 1)
    }
}
