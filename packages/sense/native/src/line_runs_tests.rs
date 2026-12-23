use super::LineRuns;

/// What the runs say of every range up to `LINES`, against the lines taken one at a time.
#[test]
fn answers_as_the_lines_taken_one_at_a_time() {
    const LINES: u32 = 9;
    let mut asked = 0;
    let ranges: Vec<(u32, u32)> = (1..=LINES).flat_map(|start| (start..=LINES).map(move |end| (start, end))).collect();
    for one in &ranges {
        for other in &ranges {
            let runs = LineRuns::of(&[*one, *other]);
            let held = |line: u32| [one, other].iter().any(|(start, end)| (*start..=*end).contains(&line));
            assert!(runs.runs().windows(2).all(|pair| pair[0].1 + 1 < pair[1].0), "{one:?} {other:?}");
            for (first, last) in &ranges {
                let outside: Vec<u32> = runs.outside(*first, *last).into_iter().flat_map(|(from, to)| from..=to).collect();
                assert_eq!(outside, (*first..=*last).filter(|line| !held(*line)).collect::<Vec<_>>());
                assert_eq!(runs.meet(*first, *last), (*first..=*last).any(held));
                asked += 1;
            }
        }
    }
    assert_eq!(asked, 45 * 45 * 45);
}

#[test]
fn makes_one_run_of_ranges_that_overlap_or_touch() {
    assert_eq!(LineRuns::of(&[(8, 9), (4, 4), (1, 3), (2, 2)]).runs(), [(1, 4), (8, 9)]);
}

#[test]
fn a_range_that_ends_above_its_start_holds_its_first_line() {
    assert_eq!(LineRuns::of(&[(5, 4)]).runs(), [(5, 5)]);
}

#[test]
fn a_run_to_the_last_line_there_is_leaves_nothing_after_it() {
    let runs = LineRuns::of(&[(3, u32::MAX), (4, 5)]);
    assert_eq!(runs.outside(1, u32::MAX), [(1, 2)]);
}

#[test]
fn no_ranges_hold_no_line() {
    let none = LineRuns::of(&[]);
    assert!(!none.meet(1, 9));
    assert_eq!(none.outside(1, 9), [(1, 9)]);
}
