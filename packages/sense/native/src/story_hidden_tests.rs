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
