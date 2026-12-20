use super::*;
use crate::story_route_fixtures::story;

/// A family's readings at `rounds`, each `visits` a round and `time(rounds)` milliseconds a round.
fn family(rounds: &[f64], visits: impl Fn(f64) -> f64, time: impl Fn(f64) -> f64) -> Vec<Rounds> {
    rounds
        .iter()
        .map(|&count| Rounds {
            first: 0,
            rounds: count,
            visits: visits(count),
            time: time(count),
            span: time(count) * (count - 1.0),
        })
        .collect()
}

const DOUBLING: [f64; 4] = [200.0, 400.0, 800.0, 1600.0];

#[test]
fn a_round_whose_time_rises_while_its_visits_stay_flat_is_hidden_cost() {
    // The spread reducer: three visits a round, each round copying what the rounds before it built.
    let slope = hidden(&family(&DOUBLING, |_| 3.0, |count| count * 0.0001)).expect("marked");
    assert!((slope - 1.0).abs() < 1e-9, "{slope}");
}

#[test]
fn a_round_whose_time_stays_flat_is_not() {
    assert_eq!(hidden(&family(&DOUBLING, |_| 3.0, |_| 0.01)), None);
}

#[test]
fn a_round_whose_visits_rise_with_its_time_is_growth_the_visits_show() {
    assert_eq!(
        hidden(&family(&DOUBLING, |count| count, |count| count * 0.0001)),
        None
    );
}

#[test]
fn a_rise_within_the_spread_of_repeated_runs_is_noise() {
    let mut readings = family(&DOUBLING, |_| 3.0, |count| count * 0.0001);
    // Run again at the fewest rounds, once as fast and once slower than every run at the most: the slope still rises, but the rise does not clear the repeats.
    readings.push(readings[0]);
    assert!(hidden(&readings).is_some());
    readings.push(Rounds {
        time: 0.17,
        ..readings[0]
    });
    assert_eq!(hidden(&readings), None);
}

#[test]
fn a_loop_too_short_to_time_or_spanning_too_few_rounds_is_not_read() {
    // Microseconds in all: under the span the clock can read.
    assert_eq!(
        hidden(&family(&DOUBLING, |_| 3.0, |count| count * 0.000_000_1)),
        None
    );
    // Twice the rounds, not four times.
    assert_eq!(
        hidden(&family(
            &[800.0, 1200.0, 1600.0],
            |_| 3.0,
            |count| count * 0.0001
        )),
        None
    );
}

#[test]
fn a_test_story_tells_time_between_its_ticks_and_a_live_one_by_its_stamps() {
    let mut told = story(&[0; 600], &[]);
    told.ticks = vec![(0, 10.0), (256, 20.0), (512, 40.0)];
    let time = clock(&told).expect("ticked");
    assert_eq!(
        (time.at(0), time.at(128), time.at(384), time.at(599)),
        (10.0, 15.0, 30.0, 40.0)
    );
    let reading = rounds(3, 0, 512, &time).expect("two ticks");
    assert_eq!(
        (reading.visits, reading.time, reading.span),
        (256.0, 15.0, 30.0)
    );
    assert!(clock(&story(&[0; 3], &[])).is_none());
    let stamped = crate::story_route_fixtures::stamped(story(&[0; 3], &[]), &[1.0, 2.0, 4.0]);
    assert_eq!(clock(&stamped).expect("stamped").at(2), 4.0);
    assert_eq!(rounds(3, 0, 2, &clock(&stamped).expect("stamped")).expect("stamped").time, 1.5);
}

#[test]
fn a_loop_that_ends_between_two_ticks_takes_none_of_what_ran_after_it() {
    // A cheap loop of 30 visits, then 1000 ms of work no region visits before the tape is read: the read's tick holds
    // that work, and the loop holds no tick of its own.
    let mut told = story(&[0; 40], &[]);
    told.ticks = vec![(0, 0.0), (40, 1000.0)];
    assert!(rounds(16, 5, 35, &clock(&told).expect("ticked")).is_none());
}

#[test]
fn of_a_loop_read_from_each_region_it_visits_once_a_round_only_its_head_is_named() {
    // A loop's body calls a cheap helper, then spreads in the body itself: the helper's rounds run from one call to the
    // next, so they hold the spread too, and both regions read as hidden cost. The body is entered first each round.
    let at = |first: usize| -> Vec<Rounds> { family(&DOUBLING, |_| 3.0, |count| count * 0.0001).into_iter().map(|one| Rounds { first, ..one }).collect() };
    let (body, helper) = (at(10), at(11));
    let stories: Vec<rustc_hash::FxHashMap<u32, Rounds>> = (0..DOUBLING.len()).map(|story| [(7, helper[story]), (3, body[story])].into_iter().collect()).collect();
    let marked = hidden_in(&stories);
    assert_eq!(marked.iter().map(|(region, _, _)| *region).collect::<Vec<_>>(), vec![3]);
}

#[test]
fn the_reading_that_ran_a_family_first_in_its_process_is_cold() {
    let ran = [Some(("1653~1650-a", 2)), Some(("1653~1650-a", 1)), Some(("1653~1650-a", 4)), Some(("1570~1560-b", 3)), Some(("1570~1560-b", 5)), Some(("1653~1651-c", 1))];
    assert_eq!(cold(&ran), vec![false, true, false, true, false, true]);
    // A reading with no process, written before readings were kept, is never cold.
    assert_eq!(cold(&[None, Some(("1653~1650-a", 2))]), vec![false, true]);
}

#[test]
fn a_linear_loop_whose_largest_run_stalls_in_one_stretch_is_not_hidden_cost() {
    // Two visits a round and a tick each 256 visits, as a test's tap keeps them; a visit takes a microsecond, a little
    // more the larger the run, and the largest run is stalled 10 ms in one stretch, as a loaded runner preempts it.
    let read = |count: u64, stall: f64| {
        let visits = 2 * count as usize;
        let each = 0.001 * (1.0 + 0.01 * count.ilog2() as f64);
        let mut told = story(&vec![0; visits], &[]);
        told.ticks = (0..visits).step_by(256).map(|at| (at, at as f64 * each + if at >= 1280 { stall } else { 0.0 })).collect();
        rounds(count, 0, visits - 2, &clock(&told).expect("ticked")).expect("two ticks")
    };
    let readings = vec![read(200, 0.0), read(400, 0.0), read(800, 0.0), read(1600, 10.0)];
    assert_eq!(hidden(&readings), None);
}

#[test]
fn a_round_that_pays_in_every_stretch_is_hidden_cost_read_from_its_ticks() {
    // Round `r` takes `r` µs: what the spread reducer pays copying what the rounds before it built.
    let read = |count: u64| {
        let visits = 2 * count as usize;
        let mut told = story(&vec![0; visits], &[]);
        told.ticks = (0..visits).step_by(256).map(|at| (at, 0.001 * ((at / 2) as f64).powi(2) / 2.0)).collect();
        rounds(count, 0, visits - 2, &clock(&told).expect("ticked")).expect("two ticks")
    };
    assert!(hidden(&[read(400), read(800), read(1600), read(3200)]).is_some());
}

#[test]
fn a_loop_too_short_to_time_is_not_read_because_a_stall_lengthened_its_largest_run() {
    // Round `r` takes `r` tenths of a nanosecond, so the largest run holds half a millisecond of rounds; a 3 ms stall
    // in one of its stretches would carry it past the least time the clock reads.
    let read = |count: u64, stall: f64| {
        let visits = 2 * count as usize;
        let mut told = story(&vec![0; visits], &[]);
        told.ticks = (0..visits).step_by(256).map(|at| (at, 1e-7 * ((at / 2) as f64).powi(2) / 2.0 + if at >= 1280 { stall } else { 0.0 })).collect();
        rounds(count, 0, visits - 2, &clock(&told).expect("ticked")).expect("two ticks")
    };
    assert_eq!(hidden(&[read(400, 0.0), read(800, 0.0), read(1600, 0.0), read(3200, 3.0)]), None);
}

#[test]
fn a_tail_shorter_than_a_stretch_joins_the_one_before_it() {
    // Stretches of 256 visits: the last 44 visits join the second stretch, which then holds 356 ms over 300 visits.
    let ticks = [(0, 0.0), (256, 256.0), (512, 512.0), (556, 556.0 + 56.0)];
    assert_eq!(pace(&ticks, 256.0), (1.0 + 356.0 / 300.0) / 2.0);
    // Ticks fewer visits apart than a stretch are one stretch.
    assert_eq!(pace(&ticks, 1000.0), 612.0 / 556.0);
}

#[test]
fn a_live_heads_stamp_on_every_visit_is_read_over_stretches_of_a_tick_not_of_a_round() {
    // A visit takes a microsecond, and the clock steps a tenth of a millisecond: a stretch of one round, two visits,
    // reads none of most steps and a whole step of a few.
    let stamps: Vec<f64> = (0..1200).map(|at| (at as f64 * 0.001 / 0.1).floor() * 0.1).collect();
    let stamped = crate::story_route_fixtures::stamped(story(&[0; 1200], &[]), &stamps);
    let reading = rounds(600, 0, 1198, &clock(&stamped).expect("stamped")).expect("stamped");
    assert!((reading.time - 0.002).abs() < 0.0005, "{}", reading.time);
}
