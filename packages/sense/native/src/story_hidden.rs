//! Cost a story's visits cannot see: work where no probe is, such as a builtin that copies what a loop built so far, adds
//! time to each round of the loop and no visit. One test family's stories hold each round's visits and, from the clock,
//! its time; a round whose time rises with the rounds while its visits stay flat pays for something hidden, and the
//! more rounds the more it pays. Rounds are the axis, as calls are `--amplifiers'`: no size is named or read.

// compass: variance-authority.reach.story

use crate::story_amplifiers_marks::{pearson, ranked, sized, slope, RANKS};
use crate::story_file::Story;

/// The least log-log slope of a round's time against the rounds that marks it: the loop's whole time then grows at
/// 1.5 powers of the rounds or faster, the cut `--amplifiers` makes between linear and square.
const RISE: f64 = 0.5;
/// The most a round's visits may rise against the rounds, in the same terms: below it, what grew is not a visit.
const FLAT: f64 = 0.25;
/// The fewest milliseconds the most rounds must take, every story at that count: a loop of microseconds is read in the
/// clock's noise and a test tap's ticks, a few hundred visits apart.
const SPAN_MS: f64 = 2.0;

/// One story's reading of one round region: how many rounds it ran, the visits and the milliseconds from its first round
/// to its last, each a round, and those milliseconds in all.
#[derive(Clone, Copy, Debug)]
pub(crate) struct Rounds {
    pub rounds: f64,
    pub visits: f64,
    pub time: f64,
    pub span: f64,
}

/// When each visit of `story` was made, as the clock says: the stamp a live head kept of each, or between the ticks a
/// test's tap kept, read on the line between the two around it. A visit outside them takes the nearest; `None` where
/// the story holds no clock.
pub(crate) fn clock(story: &Story) -> Option<impl Fn(usize) -> f64 + '_> {
    let ticks: Vec<(usize, f64)> = match &story.stamps {
        Some(stamps) => stamps.iter().copied().enumerate().collect(),
        None => story.ticks.clone(),
    };
    (!ticks.is_empty()).then_some({
        move |at: usize| {
            let after = ticks.partition_point(|(tick, _)| *tick <= at);
            match (
                after.checked_sub(1).map(|before| ticks[before]),
                ticks.get(after),
            ) {
                (Some((from, then)), Some((to, next))) => {
                    then + (next - then) * (at - from) as f64 / (to - from) as f64
                }
                (Some((_, then)), None) => then,
                (None, Some((_, next))) => *next,
                (None, None) => unreachable!("ticks is not empty"),
            }
        }
    })
}

/// The reading of a region visited `rounds` times, first at visit `first` and last at `last`, on `time`.
pub(crate) fn rounds(
    rounds: u64,
    first: usize,
    last: usize,
    time: &impl Fn(usize) -> f64,
) -> Option<Rounds> {
    let gaps = rounds.checked_sub(1).filter(|gaps| *gaps > 0)? as f64;
    let span = time(last) - time(first);
    Some(Rounds {
        rounds: rounds as f64,
        visits: (last - first) as f64 / gaps,
        time: span / gaps,
        span,
    })
}

/// Whether one family's readings of a round, one a story, show hidden cost, and the log-log slope of its time against
/// the rounds where they do. The rounds reach three counts or more, the most at least four times the fewest, as
/// `--amplifiers` asks of calls; the most take [`SPAN_MS`] in every story; a round's time at the most rounds clears every
/// reading at the fewest, so repeats' spread is below the rise; the median time at each count ranks with the count; and
/// the time rises at [`RISE`] or steeper while the visits stay under [`FLAT`].
pub(crate) fn hidden(readings: &[Rounds]) -> Option<f64> {
    if !sized(
        &readings
            .iter()
            .map(|one| (one.rounds, one.time))
            .collect::<Vec<_>>(),
    ) || readings.iter().any(|one| one.time <= 0.0)
    {
        return None;
    }
    let (fewest, most) = readings
        .iter()
        .fold((f64::INFINITY, 0.0f64), |(low, high), one| {
            (low.min(one.rounds), high.max(one.rounds))
        });
    let at = |count: f64| readings.iter().filter(move |one| one.rounds == count);
    if at(most).any(|one| one.span < SPAN_MS)
        || at(most).map(|one| one.time).fold(f64::INFINITY, f64::min)
            <= at(fewest).map(|one| one.time).fold(0.0, f64::max)
    {
        return None;
    }
    let mut each: Vec<(f64, f64)> = readings.iter().map(|one| (one.rounds, one.time)).collect();
    each.sort_by(|one, other| one.0.total_cmp(&other.0).then(one.1.total_cmp(&other.1)));
    let (counts, medians): (Vec<f64>, Vec<f64>) = each
        .chunk_by(|one, other| one.0 == other.0)
        .map(|count| {
            (
                count[0].0,
                (count[(count.len() - 1) / 2].1 + count[count.len() / 2].1) / 2.0,
            )
        })
        .unzip();
    if pearson(&ranked(&counts), &ranked(&medians)).is_none_or(|ranks| ranks < RANKS) {
        return None;
    }
    let against = |value: fn(&Rounds) -> f64| {
        slope(
            &readings
                .iter()
                .map(|one| (one.rounds.ln(), value(one).ln()))
                .collect::<Vec<_>>(),
        )
    };
    let rise = against(|one| one.time)?;
    (rise >= RISE && against(|one| one.visits.max(1.0))? < FLAT).then_some(rise)
}

#[cfg(test)]
#[path = "story_hidden_tests.rs"]
mod tests;
