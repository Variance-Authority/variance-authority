//! A route with its loops drawn once: every tandem repeat of a body of at most [`PERIOD`] steps, shortest first, folded
//! into one step that stands for every pass, restarting from one step whenever anything folded, so a loop inside a loop
//! folds from the inside out. A fold changes the route only at the step it leaves, so a restart reads again only the
//! windows around the steps left since a period last swept. The answer is one reading, not the shortest.

// compass: variance-authority.reach.story

use rustc_hash::FxHashMap;

/// The longest body a repeat can have, in steps.
pub(crate) const PERIOD: usize = 64;

/// One step of a route: a token, or steps that ran again and again.
#[derive(Clone, Debug, PartialEq)]
pub(crate) enum Step<T> {
    Token(T),
    Repeat(Vec<Step<T>>, u64),
}

/// `tokens` folded into steps, `shape` giving each the number its key has: two tokens of one shape fold together, and
/// `merge` says what they add up to.
pub(crate) fn fold_steps<T>(tokens: Vec<T>, shapes: Vec<u32>, merge: &dyn Fn(T, T) -> T) -> Vec<Step<T>> {
    fold_counted(tokens, shapes, merge).0
}

/// [`fold_steps`], with how many times it compared the shapes of two steps: bounded for each token however many loops
/// fold in turn.
pub(crate) fn fold_counted<T>(tokens: Vec<T>, shapes: Vec<u32>, merge: &dyn Fn(T, T) -> T) -> (Vec<Step<T>>, usize) {
    let mut compared = 0;
    let mut next = shapes.iter().max().map_or(0, |most| most + 1);
    let mut bodies: FxHashMap<Vec<u32>, u32> = FxHashMap::default();
    let mut steps: Vec<Step<T>> = tokens.into_iter().map(Step::Token).collect();
    let mut shapes = shapes;
    let mut unread: Vec<Option<Vec<usize>>> = vec![None; PERIOD + 1];
    let mut period = 1;
    while period <= PERIOD {
        let starts = repeats_at(&shapes, period, unread[period].as_deref(), &mut compared);
        unread[period] = Some(Vec::new());
        if starts.is_empty() {
            period += 1;
            continue;
        }
        let (moves, left) = fold_at(&mut steps, &mut shapes, period, &starts, merge, &mut compared, &mut |body: &[u32]| {
            *bodies.entry(body.to_vec()).or_insert_with(|| {
                next += 1;
                next - 1
            })
        });
        for other in unread.iter_mut().skip(1) {
            if let Some(still) = other {
                *still = joined(&still.iter().map(|at| moved(&moves, *at)).collect::<Vec<_>>(), &left);
            }
        }
        period = 1;
    }
    (steps, compared)
}

/// Where a repeat of `period` steps starts, left to right, reading again only the windows around an `unread` step.
fn repeats_at(shapes: &[u32], period: usize, unread: Option<&[usize]>, compared: &mut usize) -> Vec<usize> {
    let mut starts = Vec::new();
    if shapes.len() < 2 * period {
        return starts;
    }
    let last = shapes.len() - 2 * period;
    let sweep = |from: usize, to: usize, starts: &mut Vec<usize>, compared: &mut usize| {
        let mut run = 0;
        for at in from..to + period {
            *compared += 1;
            run = if shapes[at] == shapes[at + period] { run + 1 } else { 0 };
            if run >= period {
                starts.push(at + 1 - period);
            }
        }
    };
    let Some(unread) = unread else {
        sweep(0, last, &mut starts, compared);
        return starts;
    };
    let mut windows: Vec<(isize, isize)> = Vec::new();
    let (period_i, last_i) = (period as isize, last as isize);
    for &at in unread {
        *compared += 2;
        if at + period < shapes.len() && shapes[at] == shapes[at + period] {
            windows.push((at as isize - period_i + 1, at as isize));
        }
        if at >= period && shapes[at] == shapes[at - period] {
            windows.push((at as isize - 2 * period_i + 1, at as isize - period_i));
        }
    }
    windows.sort_by_key(|window| window.0);
    let (mut from, mut to): (isize, isize) = (-1, -2);
    for (low, high) in windows {
        let (start, end) = (low.max(0), high.min(last_i));
        if start <= to + 1 {
            to = to.max(end);
        } else {
            if from >= 0 && from <= to {
                sweep(from as usize, to as usize, &mut starts, compared);
            }
            from = start;
            to = end;
        }
    }
    if from >= 0 && from <= to {
        sweep(from as usize, to as usize, &mut starts, compared);
    }
    starts
}

/// A fold of the steps from `from` up to `to` into the one step at `at`.
struct Move {
    from: usize,
    to: usize,
    at: usize,
}

/// Where step `at` stands after `moves`, which run left to right.
fn moved(moves: &[Move], at: usize) -> usize {
    let low = moves.partition_point(|one| one.from <= at);
    if low == 0 {
        return at;
    }
    let one = &moves[low - 1];
    if at < one.to { one.at } else { one.at + 1 + at - one.to }
}

/// Two ascending lists as one, each step once.
fn joined(left: &[usize], right: &[usize]) -> Vec<usize> {
    let mut out: Vec<usize> = Vec::with_capacity(left.len() + right.len());
    let (mut l, mut r) = (0, 0);
    while l < left.len() || r < right.len() {
        let next = if r >= right.len() || (l < left.len() && left[l] <= right[r]) {
            l += 1;
            left[l - 1]
        } else {
            r += 1;
            right[r - 1]
        };
        if out.last() != Some(&next) {
            out.push(next);
        }
    }
    out
}

/// Every repeat of exactly `period` steps from `starts`, each drawn as its passes added together: the folds, and the
/// steps they left.
fn fold_at<T>(
    steps: &mut Vec<Step<T>>,
    shapes: &mut Vec<u32>,
    period: usize,
    starts: &[usize],
    merge: &dyn Fn(T, T) -> T,
    compared: &mut usize,
    body_of: &mut dyn FnMut(&[u32]) -> u32,
) -> (Vec<Move>, Vec<usize>) {
    let mut moves = Vec::new();
    let mut left = Vec::new();
    let old_shapes = std::mem::take(shapes);
    let mut old: Vec<Option<Step<T>>> = std::mem::take(steps).into_iter().map(Some).collect();
    let length = old.len();
    let mut at = starts[0];
    for index in 0..at {
        steps.push(old[index].take().unwrap());
        shapes.push(old_shapes[index]);
    }
    for &start in starts {
        if start < at {
            continue;
        }
        while at < start {
            steps.push(old[at].take().unwrap());
            shapes.push(old_shapes[at]);
            at += 1;
        }
        let mut times = 2;
        while at + (times + 1) * period <= length && (0..period).all(|offset| {
            *compared += 1;
            old_shapes[at + offset] == old_shapes[at + times * period + offset]
        }) {
            times += 1;
        }
        let mut body: Vec<Step<T>> = (at..at + period).map(|index| old[index].take().unwrap()).collect();
        for pass in 1..times {
            let begin = at + pass * period;
            body = body.into_iter().enumerate().map(|(offset, step)| added(step, old[begin + offset].take().unwrap(), merge)).collect();
        }
        moves.push(Move { from: at, to: at + times * period, at: steps.len() });
        left.push(steps.len());
        shapes.push(if period == 1 { old_shapes[at] } else { body_of(&old_shapes[at..at + period]) });
        steps.push(if body.len() == 1 && matches!(body[0], Step::Repeat(..)) { body.pop().unwrap() } else { Step::Repeat(body, times as u64) });
        at += times * period;
    }
    for index in at..length {
        steps.push(old[index].take().unwrap());
        shapes.push(old_shapes[index]);
    }
    (moves, left)
}

/// Two steps of one shape added together. A loop of one step has the shape of that step, so a pass can meet a loop of
/// it: the pass is one more time round.
fn added<T>(kept: Step<T>, folded: Step<T>, merge: &dyn Fn(T, T) -> T) -> Step<T> {
    match (kept, folded) {
        (Step::Token(kept), Step::Token(folded)) => Step::Token(merge(kept, folded)),
        (Step::Repeat(kept, many), Step::Repeat(folded, more)) if kept.len() == folded.len() => {
            Step::Repeat(kept.into_iter().zip(folded).map(|(one, two)| added(one, two, merge)).collect(), many + more)
        }
        (Step::Repeat(kept, many), folded) => Step::Repeat(vec![added(kept.into_iter().next().unwrap(), folded, merge)], many + 1),
        (kept, Step::Repeat(folded, more)) => Step::Repeat(vec![added(kept, folded.into_iter().next().unwrap(), merge)], more + 1),
    }
}

#[cfg(test)]
#[path = "story_fold_tests.rs"]
mod tests;
