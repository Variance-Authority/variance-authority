// compass: variance-authority.reach.story

use super::{amplifiers, families, marks_nothing, merged, Read};
use crate::story_amplifiers::Edge;
use crate::story_amplifiers_marks::RunEvidence;

const F: u32 = 0;
const G: u32 = 1;

/// `entries` activations sharing `calls` calls and `visits` visits as evenly as whole numbers allow; those left with no
/// call made none along the edge, so they hold no run.
fn even(entries: u64, calls: u64, visits: u64) -> Vec<Vec<u64>> {
    let entries = entries.max(1);
    let each = |total: u64, parts: u64, at: u64| total / parts + u64::from(at < total % parts);
    let mut call = 0;
    (0..entries)
        .map(|run| {
            (0..each(calls, entries, run))
                .map(|_| {
                    call += 1;
                    each(visits, calls, call - 1)
                })
                .collect::<Vec<u64>>()
        })
        .filter(|run| !run.is_empty())
        .collect()
}

fn run_evidence(runs: Vec<Vec<u64>>) -> RunEvidence {
    let mut evidence = RunEvidence::default();
    for costs in runs.into_iter().filter(|costs| !costs.is_empty()) {
        evidence.observe(costs.len() as u64, costs.iter().sum(), &costs);
    }
    evidence
}

#[test]
fn one_function_two_records_hold_is_one_function_in_a_row() {
    // The same caller and callee, by their path, text and entry, under another record's rows in each story.
    let edge = |caller, callee| Edge { caller: Some(caller), callee, calling: 1, calls: 3, visits: 9, evidence: run_evidence(even(1, 3, 9)), through: None };
    let reads = vec![
        Read { story: 0, family: 0, partial: false, edges: vec![edge((0, 5, 0), (0, 5, 2))] },
        Read { story: 1, family: 1, partial: false, edges: vec![edge((1, 7, 0), (1, 7, 2))] },
    ];
    let same = |(record, row, entry): (u32, u32, u32)| ("src/list.js", "v1:ab", entry, (record, row) == (0, 5) || (record, row) == (1, 7));
    let (reads, functions) = merged(reads, same);
    let rows = amplifiers(&reads);
    assert_eq!(rows.len(), 1, "{rows:?}");
    assert_eq!(rows[0].stories, 2);
    assert_eq!(functions[rows[0].callee as usize], (0, 5, 2), "named from the first record that held it");
}

#[test]
fn a_family_whose_calls_and_costs_rise_together_only_by_rank_is_not_quadratic() {
    // `findModules` → `pathAt` across the tests one helper writes at one line: 7.5, then 16.5, then 7.5 visits a call
    // as the calls each run rise, then 30 at the most. The ranks agree; a dearer call did not come with each step in calls.
    let point = |story, calling, calls, visits| Read {
        story,
        family: 0,
        partial: false,
        edges: vec![Edge { caller: Some(F), callee: G, calling, calls, visits, evidence: run_evidence(even(calling, calls, visits)), through: None }],
    };
    let rows = amplifiers(&[point(0, 25, 12, 90), point(1, 4, 2, 33), point(2, 7, 4, 30), point(3, 1, 2, 60), point(4, 1, 2, 60)]);
    assert!(!rows[0].quadratic, "{:?}", rows[0]);
}

#[test]
fn a_family_at_two_sizes_is_not_quadratic() {
    // `selectingFilter` → `flag` across one `it.each`: two spellings at five calls, one at four. Two sizes always line up.
    let point = |story, calls, visits| Read {
        story,
        family: 0,
        partial: false,
        edges: vec![Edge { caller: Some(F), callee: G, calling: 1, calls, visits, evidence: run_evidence(even(1, calls, visits)), through: None }],
    };
    let rows = amplifiers(&[point(0, 5, 35), point(1, 5, 34), point(2, 4, 16)]);
    assert!(!rows[0].quadratic, "{:?}", rows[0]);
}

/// One story crossing `caller` → `callee` once, in its own family unless `family` says otherwise.
fn crossing(story: usize, family: usize, (caller, callee): (Option<u32>, u32), calls: u64, visits_per_call: u64) -> Read {
    let edge = Edge { caller, callee, calling: 1, calls, visits: calls * visits_per_call, evidence: run_evidence(even(1, calls, calls * visits_per_call)), through: None };
    Read { story, family, partial: false, edges: vec![edge] }
}

#[test]
fn tests_that_each_cross_a_row_at_one_size_name_the_tests_to_scale_and_mark_nothing() {
    // `landCases` → `layCases`: twenty-one tests, each its own family, lay one shard or two, and two cost more a call
    // than one. Only one test at several sizes could show it is one input; the two that made the most calls are named.
    let reads = [(1, 31), (1, 37), (1, 33), (2, 55), (2, 60), (1, 30), (2, 50)];
    let reads: Vec<Read> = reads.iter().enumerate().map(|(story, (calls, visits))| crossing(story, story, (Some(F), G), *calls, *visits)).collect();
    let rows = amplifiers(&reads);
    assert_eq!((rows[0].quadratic, rows[0].growing), (false, 0), "{:?}", rows[0]);
    assert_eq!(rows[0].scale, vec![3, 4], "{:?}", rows[0]);
}

#[test]
fn two_tests_whose_three_sizes_rise_together_name_one_story_of_each_to_scale() {
    // `held` → `held/put`: the contract test puts 8 and 14 blocks, the harness test 20, and a put costs more the more
    // blocks there are; no one test reaches three sizes.
    let reads = [crossing(0, 0, (Some(F), G), 8, 29), crossing(1, 0, (Some(F), G), 14, 54), crossing(2, 1, (Some(F), G), 20, 75)];
    let rows = amplifiers(&reads);
    assert_eq!(rows[0].scale, vec![2, 1], "{:?}", rows[0]);
}

#[test]
fn a_row_one_test_already_reaches_at_three_sizes_names_nothing_to_scale() {
    // The family answered: at 2, 4 and 8 calls its cost per call stays flat, so the row is linear, not unproven.
    let mut reads: Vec<Read> = [(2, 10), (4, 10), (8, 10)].iter().enumerate().map(|(story, (calls, visits))| crossing(story, 0, (Some(F), G), *calls, *visits)).collect();
    reads.extend([crossing(3, 1, (Some(F), G), 16, 40), crossing(4, 2, (Some(F), G), 32, 90)]);
    let rows = amplifiers(&reads);
    assert!(!rows[0].quadratic && rows[0].scale.is_empty(), "{:?}", rows[0]);
}

#[test]
fn unproven_rows_rank_after_the_marked_and_each_names_its_tests() {
    // Seven rows rise together across tests, one unrelated row makes the most work, and one family marks a row quadratic.
    let mut reads = Vec::new();
    for callee in 2..9 {
        for (calls, visits) in [(1, 30), (2, 60), (3, 95)] {
            reads.push(crossing(reads.len(), reads.len(), (Some(F), callee), calls, visits + callee as u64));
        }
    }
    reads.push(crossing(reads.len(), reads.len(), (Some(F), 20), 50, 50));
    for (calls, visits) in [(4, 4), (8, 8), (16, 16)] {
        reads.push(crossing(reads.len(), 999, (Some(F), G), calls, visits));
    }
    let rows = amplifiers(&reads);
    assert_eq!((rows[0].callee, rows[0].quadratic), (G, true), "{:?}", rows[0]);
    let hinted: Vec<u32> = rows.iter().filter(|row| !row.scale.is_empty()).map(|row| row.callee).collect();
    assert_eq!(hinted.len(), 7, "{rows:?}");
    assert!(rows[1..8].iter().all(|row| !row.scale.is_empty()), "{rows:?}");
}

#[test]
fn a_family_whose_calls_each_run_barely_differ_is_not_quadratic() {
    // `getImplicitAriaRoles` → `parseSelectors`: 57.7 calls each run in every test of the family, only the count of runs
    // differing. Calls that did not rise are no sizes, whatever the visits each call did.
    let point = |story, calling, calls, visits_per_call| Read {
        story,
        family: 0,
        partial: false,
        edges: vec![Edge { caller: Some(F), callee: G, calling, calls, visits: calls * visits_per_call, evidence: run_evidence(even(calling, calls, calls * visits_per_call)), through: None }],
    };
    let rows = amplifiers(&[point(0, 3, 173, 33), point(1, 10, 577, 90), point(2, 7, 404, 212)]);
    assert!(!rows[0].quadratic, "{:?}", rows[0]);
}

#[test]
fn the_runner_crossing_a_row_from_tests_at_one_size_each_names_nothing_to_scale() {
    // `landJob` from tests that each land their own few steps: the runner's calls are the tests' own loops.
    let reads = [(1, 91), (2, 400), (3, 2277)];
    let reads: Vec<Read> = reads.iter().enumerate().map(|(story, (calls, visits))| crossing(story, story, (None, G), *calls, *visits)).collect();
    let rows = amplifiers(&reads);
    assert!(!rows[0].driven && rows[0].scale.is_empty(), "{:?}", rows[0]);
}

/// `G` called from a test's own body, one point a size of one test, each `(calls, visits each call)`.
fn called_by_the_test(points: &[(u64, u64)]) -> Vec<Read> {
    points.iter().enumerate().map(|(story, (calls, visits))| crossing(story, 0, (None, G), *calls, *visits)).collect()
}

#[test]
fn a_test_whose_own_loop_calls_once_an_item_and_each_call_reads_every_item_is_driven_and_not_quadratic() {
    // A store updated n times by the test, each update calling n subscribers: the calls are the test's, the cost the code's.
    let rows = amplifiers(&called_by_the_test(&[(16, 49), (32, 97), (64, 193), (128, 385)]));
    assert_eq!((rows[0].driven, rows[0].quadratic), (true, false), "{:?}", rows[0]);
}

#[test]
fn a_test_whose_own_loop_makes_calls_of_one_cost_is_not_driven() {
    let rows = amplifiers(&called_by_the_test(&[(16, 49), (32, 49), (64, 49), (128, 49)]));
    assert!(!rows[0].driven, "{:?}", rows[0]);
}

#[test]
fn a_row_the_code_calls_is_quadratic_and_not_driven() {
    let reads: Vec<Read> = [(16, 49), (32, 97), (64, 193)].iter().enumerate().map(|(story, (calls, visits))| crossing(story, 0, (Some(F), G), *calls, *visits)).collect();
    let rows = amplifiers(&reads);
    assert_eq!((rows[0].driven, rows[0].quadratic), (false, true), "{:?}", rows[0]);
}

#[test]
fn a_driven_row_ranks_before_an_unmarked_one_that_makes_more_visits() {
    let mut reads = called_by_the_test(&[(4, 4), (8, 8), (16, 16)]);
    reads.push(crossing(3, 3, (Some(F), 20), 500, 50));
    let rows = amplifiers(&reads);
    assert_eq!((rows[0].callee, rows[0].driven), (G, true), "{rows:?}");
}

#[test]
fn a_story_that_ran_a_file_at_a_text_the_record_holds_no_functions_for_marks_nothing() {
    assert!(!marks_nothing(false, &[]));
    assert!(marks_nothing(true, &[]));
    assert!(marks_nothing(false, &["src/cart.ts".to_owned()]));
}

#[test]
fn stories_of_one_key_share_a_family_and_a_story_without_one_is_alone() {
    assert_eq!(families([Some(Some("a")), Some(None), Some(Some("b")), Some(Some("a")), None].into_iter()), vec![0, 6, 1, 0, 9]);
}

#[test]
fn a_recursion_whose_one_run_makes_every_call_is_not_hidden_by_the_runs_that_make_one() {
    // A tree walk over `n` siblings: one run calls once a sibling, each later call walking less, and every sibling's own
    // run calls once more. The mean run makes two calls at every size.
    let read = |n: u64| {
        let mut runs = vec![(1..=n).rev().map(|walked| walked + 1).collect::<Vec<u64>>()];
        runs.extend((0..n).map(|_| vec![1]));
        let (calls, visits) = runs.iter().fold((0, 0), |(calls, visits), run| (calls + run.len() as u64, visits + run.iter().sum::<u64>()));
        let edge = Edge { caller: Some(F), callee: G, calling: n + 1, calls, visits, evidence: run_evidence(runs), through: None };
        Read { story: n as usize, family: 0, partial: false, edges: vec![edge] }
    };
    let rows = amplifiers(&[read(8), read(32), read(128)]);
    assert!(rows[0].quadratic, "{:?}", rows[0]);
    // The row prints the calls each run that the mark reads.
    assert_eq!(rows[0].calls_per_entry, Some((8.0, 128.0)), "{:?}", rows[0]);
}

/// One story of the edge whose caller's runs made the calls of `runs`, each the visits its call made.
fn story_of(story: usize, calling: u64, runs: Vec<Vec<u64>>, calls: u64, visits: u64) -> Read<Edge<u32>> {
    let edge = Edge { caller: Some(F), callee: G, calling, calls, visits, evidence: run_evidence(runs), through: None };
    Read { story, family: 0, partial: false, edges: vec![edge] }
}

#[test]
fn dear_calls_in_one_run_among_cheap_runs_that_call_once_are_linear() {
    // A hundred runs call once, each call cheap, and one run calls `n` times, each call as dear as the last: the work is
    // linear in `n`, and no run's calls and costs rise together.
    let read = |n: u64| {
        let mut runs = vec![vec![1]; 100];
        runs.push(vec![1000; n as usize]);
        story_of(n as usize, 101, runs, 100 + n, 100 + 1000 * n)
    };
    let rows = amplifiers(&[read(4), read(16), read(64)]);
    assert!(!rows[0].quadratic, "{:?}", rows[0]);
    assert_eq!((rows[0].calls_per_entry, rows[0].visits_per_call), (Some((4.0, 64.0)), Some((1000.0, 1000.0))), "{:?}", rows[0]);
}

#[test]
fn the_figures_of_a_row_come_from_a_run_it_kept() {
    // One run of two calls is kept; a run of eight that took another activation's work is left out of the evidence.
    let rows = amplifiers(&[story_of(0, 2, vec![vec![3, 3]], 10, 30)]);
    assert_eq!((rows[0].calls_per_entry, rows[0].visits_per_call), (Some((2.0, 2.0)), Some((3.0, 3.0))), "{:?}", rows[0]);
}

#[test]
fn a_dear_single_call_does_not_hide_the_work_of_repeated_calls() {
    let read = |n: u64| story_of(n as usize, 2, vec![vec![82], vec![n; n as usize]], n + 1, n * n + 82);
    let reads = [read(8), read(9), read(64)];
    let rows = amplifiers(&reads);
    assert!(rows[0].quadratic, "{:?}", rows[0]);
    assert_eq!(rows[0].calls_per_entry, Some((8.0, 64.0)));
}

#[test]
fn a_row_with_no_clean_run_keeps_its_edge_without_per_run_figures() {
    let rows = amplifiers(&[story_of(0, 1, vec![], 3, 12)]);
    assert_eq!(rows[0].beyond, 8.0);
    assert_eq!((rows[0].calls_per_entry, rows[0].visits_per_call), (None, None));
    assert!(rows[0].worst.is_empty());
}
