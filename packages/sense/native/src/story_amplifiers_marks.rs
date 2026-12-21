//! The evidence behind `--amplifiers`' marks, each read on the size the record lets it control, since the record holds
//! counts, not sizes. `growing` reads a call's ordinal within one activation of a caller: later calls cost more, ranked,
//! with the last quarter at least twice the first, climbing as a ramp rather than one step. `quadratic` reads one test
//! family's call counts: a call's cost ranks with them, and visits grow faster than calls, a log-log slope near 2 for
//! the square and near 1 for linear work, with 1.5 the cut between them. Calls of different tests rising the same way
//! only name a test to scale (unproven).

// compass: variance-authority.reach.story

/// The cut between linear and square in the exponent of visits against calls.
const SQUARE: f64 = 1.5;
/// How many calls a growing activation needs: the fewest that hold four quarters, and a rank correlation of 0.8 over
/// eight comes by chance about once in a hundred.
const GROWING_CALLS: usize = 8;
/// The rank correlation a call's ordinal and its visits need, and a call count and a call's median cost across stories:
/// accumulated state grows steadily, data-driven cost jumps.
const RANKS: f64 = 0.8;
/// How many times the first quarter's mean visits the last quarter's must reach: for `a + b·i`, the growing term is then
/// at least half a late call's cost, so the square dominates the total.
const GROWING_TAIL: f64 = 2.0;
/// How many times the fewest calls a run the most must reach before costs across tests can lead anywhere: a slope read
/// over a narrower range is the noise of what each test happened to hold.
const LEAD: f64 = 2.0;
/// How many call counts a quadratic mark needs, and how far apart its fewest and most must be; also the fewest stories
/// an unproven row pools.
pub(crate) const SIZES: usize = 3;
pub(crate) const SPAN: f64 = 4.0;

/// What the reader needs from an edge's clean caller activations. The point
/// comes from one activation, while any activation can witness growing work.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(crate) struct RunEvidence {
    pub sampled: Option<(u64, u64)>,
    pub growing: bool,
}

pub(crate) fn sample(single: Option<u64>, repeated: Option<(u64, u64)>) -> Option<(u64, u64)> {
    repeated.or_else(|| single.map(|visits| (1, visits)))
}

impl FromIterator<Vec<u64>> for RunEvidence {
    fn from_iter<T: IntoIterator<Item = Vec<u64>>>(runs: T) -> Self {
        let mut evidence = Self::default();
        let (mut single, mut repeated) = (None, None);
        for costs in runs {
            let calls = costs.len() as u64;
            let visits: u64 = costs.iter().sum();
            if calls == 1 {
                single = Some(visits.max(single.unwrap_or(0)));
            } else if calls > 1 {
                let best = repeated.get_or_insert((calls, visits));
                if (visits, calls) > (best.1, best.0) {
                    *best = (calls, visits);
                }
            }
            evidence.growing = evidence.growing || growing(&costs);
        }
        evidence.sampled = sample(single, repeated);
        evidence
    }
}

/// Whether the calls of one activation, their inclusive visits `costs` in call order, cost more the later they come.
pub(crate) fn growing(costs: &[u64]) -> bool {
    if costs.len() < GROWING_CALLS {
        return false;
    }
    let order: Vec<f64> = (0..costs.len()).map(|ordinal| ordinal as f64).collect();
    let visits: Vec<f64> = costs.iter().map(|cost| *cost as f64).collect();
    let quarter = costs.len() / 4;
    let mean = |part: &[f64]| part.iter().sum::<f64>() / part.len() as f64;
    let (head, tail) = (mean(&visits[..quarter]), mean(&visits[costs.len() - quarter..]));
    pearson(&order, &ranked(&visits)).is_some_and(|ranks| ranks >= RANKS) && tail >= GROWING_TAIL * head.max(1.0) && ramp(&visits)
}

/// Whether costs in call order rise as a ramp rather than as one step: a line through them leaves less unexplained than
/// the best split into two flat levels. State a caller keeps growing raises every call a little; an arm that starts to
/// run, or a buffer that starts to flush, raises them once. The step has a parameter more, so a ramp that wins is no fit
/// to noise.
fn ramp(visits: &[f64]) -> bool {
    let count = visits.len();
    let mean = visits.iter().sum::<f64>() / count as f64;
    let spread: f64 = visits.iter().map(|visit| (visit - mean).powi(2)).sum();
    let order: Vec<f64> = (0..count).map(|ordinal| ordinal as f64).collect();
    let line = slope(&order.iter().copied().zip(visits.iter().copied()).collect::<Vec<_>>()).unwrap_or(0.0);
    let centre = (count - 1) as f64 / 2.0;
    let explained: f64 = order.iter().map(|ordinal| (line * (ordinal - centre)).powi(2)).sum();
    // Splitting at `at` explains `left · right / count · (mean right − mean left)²` of the spread.
    let (mut before, total) = (0.0, mean * count as f64);
    let mut step: f64 = 0.0;
    for (at, visit) in visits.iter().enumerate().take(count - 1) {
        before += visit;
        let (left, right) = ((at + 1) as f64, (count - at - 1) as f64);
        step = step.max(left * right / count as f64 * ((total - before) / right - before / left).powi(2));
    }
    spread - explained < spread - step
}

/// Whether one test family's stories, each `(calls, visits)` a run, make the square: the family is [`sized`], and its
/// calls and costs [`rise`] together.
pub(crate) fn quadratic(points: &[(f64, f64)]) -> bool {
    sized(points) && rise(points, SPAN)
}

/// Whether stories, each `(calls, visits)` a run, reach three call counts or more, the most at least four times the
/// fewest: enough sizes to answer whether the calls make the square, either way.
pub(crate) fn sized(points: &[(f64, f64)]) -> bool {
    let mut counts: Vec<f64> = points.iter().map(|point| point.0).collect();
    counts.sort_by(f64::total_cmp);
    counts.dedup();
    counts.len() >= SIZES && *counts.last().unwrap() >= SPAN * counts[0]
}

/// Whether stories of different tests, each `(calls, visits)` a run, three or more, rise together as a square would. A
/// lead to a test at several sizes, never a mark.
pub(crate) fn unproven(points: &[(f64, f64)]) -> bool {
    points.len() >= SIZES && rise(points, LEAD)
}

/// Whether stories, each `(calls, visits)` a run, rise as the square: their call counts span `wide` times, the median
/// cost of a call at each count ranks with the count, and visits against calls are steeper than 1.5. A cost one input
/// sets jumps with that input, while cost a caller's calls build up climbs with their count: a family whose rows are
/// different inputs, not one input scaled, rarely ranks.
fn rise(points: &[(f64, f64)], wide: f64) -> bool {
    let mut each: Vec<(f64, f64)> = points.iter().map(|(calls, visits)| (*calls, visits / calls)).collect();
    each.sort_by(|one, other| one.0.total_cmp(&other.0).then(one.1.total_cmp(&other.1)));
    let (counts, medians): (Vec<f64>, Vec<f64>) =
        each.chunk_by(|one, other| one.0 == other.0).map(|count| (count[0].0, median(&count.iter().map(|one| one.1).collect::<Vec<_>>()))).unzip();
    counts.len() >= 2 && counts[counts.len() - 1] >= wide * counts[0] && pearson(&ranked(&counts), &ranked(&medians)).is_some_and(|ranks| ranks >= RANKS) && steep(points)
}

pub(crate) fn steep(points: &[(f64, f64)]) -> bool {
    let logs: Vec<(f64, f64)> = points.iter().map(|(calls, visits)| (calls.ln(), visits.max(1.0).ln())).collect();
    slope(&logs).is_some_and(|slope| slope >= SQUARE)
}

/// Each value's rank, ties sharing the mean of theirs.
fn ranked(values: &[f64]) -> Vec<f64> {
    let mut order: Vec<usize> = (0..values.len()).collect();
    order.sort_by(|one, other| values[*one].total_cmp(&values[*other]));
    let mut ranks = vec![0.0; values.len()];
    let mut from = 0;
    while from < order.len() {
        let mut to = from;
        while to + 1 < order.len() && values[order[to + 1]] == values[order[from]] {
            to += 1;
        }
        for at in &order[from..=to] {
            ranks[*at] = (from + to) as f64 / 2.0;
        }
        from = to + 1;
    }
    ranks
}

/// The correlation of two series; `None` where either does not vary.
fn pearson(one: &[f64], other: &[f64]) -> Option<f64> {
    let count = one.len() as f64;
    let (mean_one, mean_other) = (one.iter().sum::<f64>() / count, other.iter().sum::<f64>() / count);
    let (mut both, mut alone, mut beside) = (0.0, 0.0, 0.0);
    for (x, y) in one.iter().zip(other) {
        both += (x - mean_one) * (y - mean_other);
        alone += (x - mean_one).powi(2);
        beside += (y - mean_other).powi(2);
    }
    (alone > 0.0 && beside > 0.0).then(|| both / (alone * beside).sqrt())
}

/// The middle of `sorted`, values in ascending order and one or more; of an even count, the mean of the middle two.
pub(crate) fn median(sorted: &[f64]) -> f64 {
    (sorted[(sorted.len() - 1) / 2] + sorted[sorted.len() / 2]) / 2.0
}

/// The least-squares slope of `y` on `x`; `None` where `x` does not vary.
pub(crate) fn slope(points: &[(f64, f64)]) -> Option<f64> {
    let count = points.len() as f64;
    let mean_x = points.iter().map(|point| point.0).sum::<f64>() / count;
    let mean_y = points.iter().map(|point| point.1).sum::<f64>() / count;
    let spread: f64 = points.iter().map(|point| (point.0 - mean_x).powi(2)).sum();
    (spread > 0.0).then(|| points.iter().map(|point| (point.0 - mean_x) * (point.1 - mean_y)).sum::<f64>() / spread)
}

#[cfg(test)]
#[path = "story_amplifiers_marks_tests.rs"]
mod tests;
