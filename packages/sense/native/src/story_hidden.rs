//! Cost a story's visits cannot see: work where no probe is, such as a builtin that copies what a loop built so far, adds
//! time to each round of the loop and no visit. One test family's stories hold each round's visits and, from the clock,
//! its time; a round whose time rises with the rounds while its visits stay flat pays for something hidden, and the
//! more rounds the more it pays. Rounds are the axis, as calls are `--amplifiers'`: no size is named or read.

// compass: variance-authority.reach.story

use crate::story_amplifiers_marks::{median, quadratic, slope};
use crate::story_file::Story;

/// The most a round's visits may rise against the rounds, in the same terms: below it, what grew is not a visit.
const FLAT: f64 = 0.25;
/// The fewest milliseconds the most rounds must take, every story at that count: a loop of microseconds is read in the
/// clock's noise and a test tap's ticks, a few hundred visits apart.
const SPAN_MS: f64 = 2.0;
/// The fewest visits a stretch of a loop holds, the spacing of a test tap's ticks (`TICK` in `story-tap.cts`): a live
/// head stamps every visit, and a tap ticks at each change of activation too, so a stretch of one round there reads a
/// few microseconds, where the clock's own step is.
const STRETCH: f64 = 256.0;

/// One story's reading of one round region: where its first round began, how many rounds it ran, the visits and the
/// milliseconds from the start of one round to the start of the next, and those milliseconds in all.
#[derive(Clone, Copy, Debug)]
pub(crate) struct Rounds {
    pub first: usize,
    pub rounds: f64,
    pub visits: f64,
    pub time: f64,
    pub span: f64,
}

/// When the visits of a story were made, as the clock says: the stamp a live head kept of each, or the ticks a test's
/// tap kept, in place order.
pub(crate) struct Clock {
    ticks: Vec<(usize, f64)>,
}

/// The clock of `story`; `None` where the story holds none.
pub(crate) fn clock(story: &Story) -> Option<Clock> {
    let ticks: Vec<(usize, f64)> = match &story.stamps {
        Some(stamps) => stamps.iter().copied().enumerate().collect(),
        None => story.ticks.clone(),
    };
    (!ticks.is_empty()).then_some(Clock { ticks })
}

impl Clock {
    /// When visit `at` was made, read on the line between the two ticks around it; a visit outside them takes the
    /// nearest.
    pub(crate) fn at(&self, at: usize) -> f64 {
        let ticks = &self.ticks;
        let after = ticks.partition_point(|(tick, _)| *tick <= at);
        match (after.checked_sub(1).map(|before| ticks[before]), ticks.get(after)) {
            (Some((from, then)), Some((to, next))) => then + (next - then) * (at - from) as f64 / (to - from) as f64,
            (Some((_, then)), None) => then,
            (None, Some((_, next))) => *next,
            (None, None) => unreachable!("a clock has a tick"),
        }
    }

    /// The ticks from visit `first` to visit `last`, where they are two or more: what the clock read while a loop ran. A
    /// tick outside them may hold what ran before or after the loop, its visits none of the loop's.
    fn within(&self, first: usize, last: usize) -> Option<&[(usize, f64)]> {
        let from = self.ticks.partition_point(|(tick, _)| *tick < first);
        let to = self.ticks.partition_point(|(tick, _)| *tick <= last).checked_sub(1)?;
        (to > from).then(|| &self.ticks[from..=to])
    }
}

/// The median milliseconds a visit over `ticks`, cut into stretches of at least `wide` visits each, the rest shorter
/// than one joining the last: a stall, a preemption or a collection, lands in one stretch and moves the median by one
/// place at most, where it would raise a mean over all of them; cost each round pays raises every stretch. Each cut is
/// found by a search, so a region pays for its stretches, not for every visit its span holds.
fn pace(ticks: &[(usize, f64)], wide: f64) -> f64 {
    let (wide, end) = (wide.ceil() as usize, ticks.len() - 1);
    let mut cuts = vec![0];
    loop {
        let from = cuts[cuts.len() - 1];
        let reach = ticks[from].0 + wide;
        if from == end || reach > ticks[end].0 {
            break;
        }
        cuts.push(from + ticks[from..].partition_point(|(at, _)| *at < reach));
    }
    match cuts.len() {
        1 => cuts.push(end),
        count => cuts[count - 1] = end,
    }
    let mut paces: Vec<f64> = cuts.windows(2).map(|cut| (ticks[cut[1]].1 - ticks[cut[0]].1) / (ticks[cut[1]].0 - ticks[cut[0]].0) as f64).collect();
    paces.sort_by(f64::total_cmp);
    median(&paces)
}

/// The reading of a region visited `rounds` times, first at visit `first` and last at `last`, on `clock`. Its time is
/// read between the ticks the loop holds, a round's visits at their [`pace`] over stretches of a round and [`STRETCH`]
/// or more, and its time in all is that round's over every gap between rounds, so a stall carries neither past what
/// the clock reads; none where it holds fewer than two ticks.
pub(crate) fn rounds(rounds: u64, first: usize, last: usize, clock: &Clock) -> Option<Rounds> {
    let gaps = rounds.checked_sub(1).filter(|gaps| *gaps > 0)? as f64;
    let visits = (last - first) as f64 / gaps;
    let time = pace(clock.within(first, last)?, visits.max(STRETCH)) * visits;
    Some(Rounds { first, rounds: rounds as f64, visits, time, span: time * gaps })
}

/// Whether one family's readings of a round, one a story, show hidden cost, and the log-log slope of its time against
/// the rounds where they do. The most rounds take [`SPAN_MS`] in every story; a round's time at the most rounds clears
/// every reading at the fewest, so repeats' spread is below the rise; the round's time in all against the rounds is
/// `--amplifiers`' square, as its visits in all against calls are; and its visits a round stay under [`FLAT`].
pub(crate) fn hidden(readings: &[Rounds]) -> Option<f64> {
    if readings.is_empty() || readings.iter().any(|one| one.time <= 0.0) {
        return None;
    }
    let (fewest, most) = readings.iter().fold((f64::INFINITY, 0.0f64), |(low, high), one| (low.min(one.rounds), high.max(one.rounds)));
    let at = |count: f64| readings.iter().filter(move |one| one.rounds == count);
    if at(most).any(|one| one.span < SPAN_MS) || at(most).map(|one| one.time).fold(f64::INFINITY, f64::min) <= at(fewest).map(|one| one.time).fold(0.0, f64::max) {
        return None;
    }
    // In microseconds: the square's slope reads a total under one as one.
    if !quadratic(&readings.iter().map(|one| (one.rounds, one.time * 1000.0 * one.rounds)).collect::<Vec<_>>()) {
        return None;
    }
    let against = |value: fn(&Rounds) -> f64| slope(&readings.iter().map(|one| (one.rounds.ln(), value(one).ln())).collect::<Vec<_>>());
    if against(|one| one.visits.max(1.0))? >= FLAT {
        return None;
    }
    against(|one| one.time)
}

/// The rounds of one family, a map a story, whose time grew while their visits did not, with the slope and each
/// story's reading, the steepest first. A round run in some stories only is not read. Where marked rounds ran as many
/// times as each other in every story, they are one loop seen from each region it visits once a round: a round's time
/// runs from its start to the next's, so each holds the same time, and the region the loop enters first, its head, is
/// kept.
pub(crate) fn hidden_in(stories: &[rustc_hash::FxHashMap<u32, Rounds>]) -> Vec<(u32, f64, Vec<Rounds>)> {
    let Some(first) = stories.first() else { return Vec::new() };
    let marked: Vec<(u32, f64, Vec<Rounds>)> = first
        .keys()
        .filter_map(|region| {
            let readings: Vec<Rounds> = stories.iter().map(|story| story.get(region).copied()).collect::<Option<_>>()?;
            Some((*region, hidden(&readings)?, readings))
        })
        .collect();
    let counts = |readings: &[Rounds]| readings.iter().map(|one| one.rounds as u64).collect::<Vec<_>>();
    let mut heads: rustc_hash::FxHashMap<Vec<u64>, usize> = rustc_hash::FxHashMap::default();
    for (at, (_, _, readings)) in marked.iter().enumerate() {
        let head = heads.entry(counts(readings)).or_insert(at);
        if readings[0].first < marked[*head].2[0].first {
            *head = at;
        }
    }
    let kept: rustc_hash::FxHashSet<usize> = heads.into_values().collect();
    let mut marked: Vec<(u32, f64, Vec<Rounds>)> = marked.into_iter().enumerate().filter(|(at, _)| kept.contains(at)).map(|(_, one)| one).collect();
    marked.sort_by(|one, other| other.1.total_cmp(&one.1).then(one.0.cmp(&other.0)));
    marked
}

/// Of readings of one family, by the process each ran in and its place among that process's readings, those that ran
/// its code first in their process: the first run of a function is read before the engine has compiled it, so its
/// rounds hold the compile and run slower than every later one, and in a family whose sizes run smallest first that
/// slowness lands on the fewest rounds and hides a rise. A reading whose process is unknown is never cold.
pub(crate) fn cold(ran: &[Option<(&str, u32)>]) -> Vec<bool> {
    ran.iter()
        .map(|one| one.is_some_and(|(process, at)| ran.iter().flatten().filter(|(other, _)| *other == process).all(|(_, other)| *other >= at)))
        .collect()
}

#[cfg(test)]
#[path = "story_hidden_tests.rs"]
mod tests;
