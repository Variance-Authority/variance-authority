//! The tests behind `--amplifiers`' marks and its unproven rows: whether one test family's sizes make dearer calls,
//! whether one run of a caller makes dearer calls the later they come, and whether stories of different tests merely
//! rise together.

// compass: variance-authority.reach.story

/// How many sizes a quadratic mark needs, each a count of calls per entry some story of the family made: two always line up.
pub(crate) const QUADRATIC_SIZES: usize = 3;
/// How many times the size below it a count of calls per entry must be to be a size of its own: half again, so that
/// runs of one test that differ only in how often the caller ran are one size, and `it.each([n, 2 * n, 4 * n])` is three.
const SIZE_STEP: f64 = 1.5;
/// The least slope of log visits per call against log calls per entry: 1 is quadratic, 0 is linear, and this is half way in the exponent.
const QUADRATIC_SLOPE: f64 = 0.5;
/// How many calls along one edge in one story a growing mark needs: below eight, a rank correlation of 0.8 over the call order comes by chance about one time in a hundred or more.
const GROWING_CALLS: usize = 8;
/// The rank correlation a call's ordinal and its visits need, within one story, for a growing mark: the costs rise in nearly the order the calls were made.
const GROWING_RANKS: f64 = 0.8;
/// The least slope of log visits against log ordinal: 1 is call `i` walking `i` items, 0 is a constant cost, and this is half way in the exponent.
const GROWING_SLOPE: f64 = 0.5;
/// The rank correlation calls per entry and visits per call need, across the stories of different tests, for a row to be
/// unproven rather than unmarked.
const POOLED_RANKS: f64 = 0.8;

/// Whether visits per call grow with calls per entry across `points`, one family's stories: each size of the family, a
/// count of calls per entry, costs more per call than every smaller one, and the growth is steep. One input driving
/// both rises at every step; ranks that agree on the whole leave room for stories whose costs came from elsewhere.
pub(crate) fn quadratic(points: &[(f64, f64)]) -> bool {
    let means = sizes(points);
    if means.len() < QUADRATIC_SIZES || means.windows(2).any(|pair| pair[1].1 <= pair[0].1) {
        return false;
    }
    let logs: Vec<(f64, f64)> = points.iter().map(|(calls, visits)| (calls.max(f64::MIN_POSITIVE).ln(), visits.max(f64::MIN_POSITIVE).ln())).collect();
    slope(&logs).is_some_and(|slope| slope >= QUADRATIC_SLOPE)
}

/// The sizes `points` reach, smallest first: each a count of calls per entry at least `SIZE_STEP` times the size below
/// it, with the mean visits per call of the points from it up to the next. Counts closer than that are one size.
pub(crate) fn sizes(points: &[(f64, f64)]) -> Vec<(f64, f64)> {
    let mut sorted = points.to_vec();
    sorted.sort_by(|one, other| one.0.total_cmp(&other.0));
    let mut sizes: Vec<(f64, f64, usize)> = Vec::new();
    for (calls, visits) in sorted {
        match sizes.last_mut() {
            Some(size) if calls < size.0 * SIZE_STEP => {
                size.1 += visits;
                size.2 += 1;
            }
            _ => sizes.push((calls, visits, 1)),
        }
    }
    sizes.into_iter().map(|(calls, visits, count)| (calls, visits / count as f64)).collect()
}

/// Whether calls per entry and visits per call rise together across `points`, stories of any tests: ranked the same way
/// and steep. Different tests bring different inputs, so this is a lead to a test at several sizes, never a mark.
pub(crate) fn pooled(points: &[(f64, f64)]) -> bool {
    if points.len() < QUADRATIC_SIZES || sizes(points).len() < 2 {
        return false;
    }
    let (calls, visits): (Vec<f64>, Vec<f64>) = points.iter().copied().unzip();
    let logs: Vec<(f64, f64)> = points.iter().map(|(calls, visits)| (calls.max(f64::MIN_POSITIVE).ln(), visits.max(f64::MIN_POSITIVE).ln())).collect();
    pearson(&ranked(&calls), &ranked(&visits)).is_some_and(|ranks| ranks >= POOLED_RANKS) && slope(&logs).is_some_and(|slope| slope >= QUADRATIC_SLOPE)
}

/// Whether the calls whose inclusive visits are `costs`, in call order, cost more the later they come: their ranks follow the order and the growth is steep.
pub(crate) fn growing(costs: &[u64]) -> bool {
    if costs.len() < GROWING_CALLS {
        return false;
    }
    let order: Vec<f64> = (1..=costs.len()).map(|ordinal| ordinal as f64).collect();
    let visits: Vec<f64> = costs.iter().map(|cost| *cost as f64).collect();
    let logs: Vec<(f64, f64)> = order.iter().zip(&visits).map(|(ordinal, visits)| (ordinal.ln(), visits.max(1.0).ln())).collect();
    pearson(&order, &ranked(&visits)).is_some_and(|ranks| ranks >= GROWING_RANKS) && slope(&logs).is_some_and(|slope| slope >= GROWING_SLOPE)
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

/// The least-squares slope of `y` on `x`; `None` where `x` does not vary.
fn slope(points: &[(f64, f64)]) -> Option<f64> {
    let count = points.len() as f64;
    let mean_x = points.iter().map(|point| point.0).sum::<f64>() / count;
    let mean_y = points.iter().map(|point| point.1).sum::<f64>() / count;
    let spread: f64 = points.iter().map(|point| (point.0 - mean_x).powi(2)).sum();
    (spread > 0.0).then(|| points.iter().map(|point| (point.0 - mean_x) * (point.1 - mean_y)).sum::<f64>() / spread)
}
