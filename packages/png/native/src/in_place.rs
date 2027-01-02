//! Rows the shortest edit moved that belong where they are.

use crate::pairing::{Images, Rows, NONE};
use crate::straddle::regroup;
use alloc::vec;
use alloc::vec::Vec;

/// The after rows `first` to `last` that move alike, an unpaired row breaking none.
struct Run {
    first: i32,
    last: i32,
    by: i32,
    /// What it leaves differing, once read.
    weight: Option<usize>,
}

/// A band repainted by a level, which the edit pairs one row off beside a real
/// insertion, is paired at the move of the rows around it when that leaves less
/// differing under the policy whose verdict the pairing serves. `costs` is kept
/// true for the rows paired anew.
pub fn in_place(rows: &mut Rows, costs: &mut [usize], images: &Images, before_height: usize) {
    let mut runs: Vec<Run> = Vec::new();
    for (y, &from) in rows.source.iter().enumerate() {
        if from < 0 {
            continue;
        }
        let (y, by) = (y as i32, y as i32 - from);
        match runs.last_mut() {
            Some(run) if run.by == by => run.last = y,
            _ => runs.push(Run { first: y, last: y, by, weight: None }),
        }
    }
    if runs.len() < 3 {
        return;
    }

    let mut unpaired = Unpaired::of(&rows.source);
    let mut reclaimed = vec![false; before_height];
    // The pairing as it was, in case every placement comes to nothing moved.
    let saved = (rows.source.clone(), costs.to_vec());
    // Runs read so far, a detour placed folding into the run above it, so the
    // one around it is weighed when the run below it arrives. The three under a
    // fold were weighed when its top arrived: they span the same rows and lost.
    let mut stack: Vec<Run> = Vec::new();
    let mut changed = false;
    for next in runs {
        stack.push(next);
        let [.., above, run, below] = &mut stack[..] else { continue };
        if above.by != below.by {
            continue;
        }
        let Some(kept) = placeable([above, run, below], &rows.source, costs, &unpaired, images) else {
            continue;
        };
        let move_by = above.by;
        for row in above.last + 1..below.first {
            let y = row as usize;
            if rows.source[y] < 0 {
                unpaired.add(y, -1);
            }
            rows.source[y] = row - move_by;
            costs[y] = images.cost((row - move_by) as usize, y);
            reclaimed[(row - move_by) as usize] = true;
        }
        let weight = weigh(above, &rows.source, costs, images) + kept + weigh(below, &rows.source, costs, images);
        let folded = Run { first: above.first, last: below.last, by: move_by, weight: Some(weight) };
        stack.truncate(stack.len() - 3);
        stack.push(folded);
        changed = true;
    }
    if !changed {
        return;
    }

    // A shift reported before placing stays one, its rows read at the move most of them make now.
    let mut joined = vec![false; costs.len()];
    for &[from, to, _] in &rows.shifted {
        joined[from as usize + 1..to as usize].fill(true);
    }
    let mut regrouped = rows.clone();
    regroup(&mut regrouped, &joined, &reclaimed);
    // Rows all back in place leave nothing for a pairing to explain: position reads them.
    if regrouped.shifted.is_empty() && regrouped.inserted.is_empty() && regrouped.removed.is_empty() {
        rows.source = saved.0;
        costs.copy_from_slice(&saved.1);
    } else {
        *rows = regrouped;
    }
}

/// What the run between two of one move leaves differing when paired at their
/// move, when that is less than the detour leaves: the run, the unpaired rows
/// beside it and each before row it leaves unused counting their width. The
/// rows between runs are unpaired.
fn placeable(
    [above, run, below]: [&mut Run; 3],
    source: &[i32],
    costs: &[usize],
    unpaired: &Unpaired,
    images: &Images,
) -> Option<usize> {
    let (first, bottom) = (above.last + 1, below.first);
    // The run's paired rows whose before row the move around it would use.
    let from = run.first.max(first - above.by + run.by);
    let to = (run.last + 1).min(bottom - above.by + run.by);
    let used = if from < to { to - from - unpaired.within(from as usize, to as usize) } else { 0 };
    let beside = run.first - first + (bottom - run.last - 1);
    let detour = weigh(run, source, costs, images) + (beside + bottom - first - used) as usize * images.width;
    let mut kept = 0;
    for row in first..bottom {
        if kept >= detour {
            break;
        }
        kept += images.unforgiven((row - above.by) as usize, row as usize);
    }
    (kept < detour).then_some(kept)
}

/// What a run leaves differing as it is paired, an unpaired row in it counting
/// its width: read once, and a fold adds up its parts, so no row is read again.
fn weigh(run: &mut Run, source: &[i32], costs: &[usize], images: &Images) -> usize {
    *run.weight.get_or_insert_with(|| {
        let weight = |y: usize| match (source[y], costs[y]) {
            (NONE, _) => images.width,
            (_, 0) => 0,
            (from, _) => images.unforgiven(from as usize, y),
        };
        (run.first as usize..run.last as usize + 1).map(weight).sum()
    })
}

/// The unpaired after rows, counted over any span in logarithmic steps as
/// placing pairs them: a Fenwick tree.
struct Unpaired(Vec<i32>);

impl Unpaired {
    fn of(source: &[i32]) -> Self {
        let mut counts = Unpaired(vec![0; source.len() + 1]);
        for (y, _) in source.iter().enumerate().filter(|(_, &from)| from < 0) {
            counts.add(y, 1);
        }
        counts
    }

    fn add(&mut self, row: usize, by: i32) {
        let mut index = row + 1;
        while index < self.0.len() {
            self.0[index] += by;
            index += index & index.wrapping_neg();
        }
    }

    fn within(&self, from: usize, to: usize) -> i32 {
        self.before(to) - self.before(from)
    }

    fn before(&self, row: usize) -> i32 {
        let (mut count, mut index) = (0, row);
        while index > 0 {
            count += self.0[index];
            index -= index & index.wrapping_neg();
        }
        count
    }
}
