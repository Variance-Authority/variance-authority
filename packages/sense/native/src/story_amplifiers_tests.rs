// compass: variance-authority.reach.story

use super::{amplifiers, merged, walk, Edge, Place, Read, Shape};

const F: u32 = 0;
const G: u32 = 1;

/// Tape regions: `f`'s entry, its loop body and the code after its loop, then `g`'s entry and loop body; each body
/// region is owned by its function's entry.
fn places() -> Vec<Option<Place>> {
    let at = |function, owner: Option<u32>| Some(Place { function, entry: owner.is_none(), owner, resume: false });
    vec![at(F, None), at(F, Some(0)), at(F, Some(0)), at(G, None), at(G, Some(3))]
}

/// `f` calls `g` once per item, and `g` walks `walked(i)` items on the `i`th call.
fn story(n: u32, walked: impl Fn(u32) -> u32) -> Vec<i32> {
    let mut visits = vec![0];
    for item in 1..=n {
        visits.extend([1, 3]);
        visits.extend(std::iter::repeat_n(4, walked(item) as usize));
    }
    visits.push(2);
    visits
}

/// `count` functions, none written in a call or inside another.
fn plain(count: usize) -> Vec<Shape> {
    vec![Shape { callback: false, enclosing: None, compares: false }; count]
}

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

fn read(n: u32, walked: impl Fn(u32) -> u32) -> Read {
    Read { story: n as usize, family: 0, partial: false, edges: walk(&story(n, walked), &places(), &plain(2)).0 }
}

#[test]
fn a_call_per_item_that_walks_every_item_so_far_is_the_first_row_and_quadratic() {
    let reads = [4, 8, 16].map(|n| read(n, |item| item));
    let rows = amplifiers(&reads);
    let first = &rows[0];
    assert_eq!((first.caller, first.callee), (Some(F), G));
    assert!(first.quadratic, "f → g grows both ways: {first:?}");
    assert_eq!(first.stories, 3);
    assert_eq!(first.calls_per_entry, (4.0, 16.0));
    assert_eq!(first.worst.iter().map(|worst| worst.story).collect::<Vec<_>>(), vec![16, 8, 4]);
}

#[test]
fn a_call_per_item_that_walks_one_item_is_never_quadratic() {
    let reads = [4, 8, 16].map(|n| read(n, |_| 1));
    let rows = amplifiers(&reads);
    assert_eq!((rows[0].caller, rows[0].callee), (Some(F), G));
    assert!(rows.iter().all(|row| !row.quadratic), "{rows:?}");
}

#[test]
fn a_callback_entered_with_no_caller_on_the_stack_lands_on_a_root_edge() {
    // A runner calls `g` three times and nothing instrumented called it: no frame is below it.
    let visits = [3, 4, 4, 3, 4, 3, 4, 4, 4];
    let edges = walk(&visits, &places(), &[Shape { callback: false, enclosing: None, compares: false }, Shape { callback: true, enclosing: None, compares: false }]).0;
    let root = edges.iter().find(|edge| edge.caller.is_none() && edge.callee == G).expect("a root edge into g");
    assert_eq!((root.calling, root.calls, root.visits), (1, 3, 9));
    assert!(edges.iter().all(|edge| edge.caller != Some(G)), "a callback is not its own caller: {edges:?}");
}

#[test]
fn a_function_the_tape_shows_returned_is_no_caller_of_the_next_call() {
    // A runner calls `f`, which ends; then it calls `g`. `f`'s next visit is an entry, so `g` is a root call.
    let visits = [0, 1, 3, 4, 0, 1];
    let edges = walk(&visits, &places(), &plain(2)).0;
    assert!(edges.iter().any(|edge| edge.caller.is_none() && edge.callee == G), "{edges:?}");
    assert!(edges.iter().all(|edge| edge.caller != Some(F)), "{edges:?}");
}

#[test]
fn visits_made_while_a_module_evaluated_and_regions_no_record_holds_are_passed_over() {
    let mut places = places();
    places.push(None);
    let visits = [0, 5, 1, 3, 4 | i32::MIN, 4, 2];
    let edges = walk(&visits, &places, &plain(2)).0;
    let call = edges.iter().find(|edge| edge.caller == Some(F)).unwrap();
    assert_eq!((call.calls, call.visits), (1, 2));
}

#[test]
fn a_callback_written_inside_its_caller_is_called_by_it_though_the_caller_visits_nothing_after() {
    // `match(left, right) { return left.filter((one) => right.some((other) => …)) }`: three functions of one region each.
    let at = |function| Some(Place { function, entry: true, owner: None, resume: false });
    let places = [at(0), at(1), at(2)];
    let shapes = [Shape { callback: false, enclosing: None, compares: false }, Shape { callback: true, enclosing: Some(0), compares: false }, Shape { callback: true, enclosing: Some(1), compares: false }];
    let mut visits = vec![0];
    for _ in 0..3 {
        visits.push(1);
        visits.extend([2, 2, 2]);
    }
    let edges = walk(&visits, &places, &shapes).0;
    let calls = |caller, callee| edges.iter().find(|edge| edge.caller == caller && edge.callee == callee).map(|edge| (edge.calling, edge.calls, edge.visits));
    assert_eq!(calls(Some(0), 1), Some((1, 3, 12)));
    assert_eq!(calls(Some(1), 2), Some((3, 9, 9)));
    assert_eq!(calls(None, 0), Some((1, 1, 13)));
    assert_eq!(edges.len(), 3, "{edges:?}");
}

#[test]
fn one_story_whose_ith_call_walks_i_items_marks_its_edge_growing() {
    let rows = amplifiers(&[read(32, |item| item)]);
    let row = rows.iter().find(|row| (row.caller, row.callee) == (Some(F), G)).unwrap();
    assert_eq!((row.growing, row.growing_in.clone()), (1, vec![32]), "{row:?}");
    assert!(!row.quadratic, "one story is no evidence across stories: {row:?}");
    assert_eq!((rows[0].caller, rows[0].callee), (Some(F), G), "a marked row ranks first: {rows:?}");
}

#[test]
fn one_story_whose_every_call_costs_the_same_marks_nothing_growing() {
    let rows = amplifiers(&[read(32, |_| 5)]);
    assert!(rows.iter().all(|row| row.growing == 0), "{rows:?}");
}

#[test]
fn one_story_whose_calls_cost_a_noisy_constant_marks_nothing_growing() {
    let rows = amplifiers(&[read(32, |item| 4 + item * 7 % 5)]);
    assert!(rows.iter().all(|row| row.growing == 0), "{rows:?}");
}

#[test]
fn a_story_with_too_few_calls_to_tell_marks_nothing_growing() {
    let rows = amplifiers(&[read(4, |item| item)]);
    assert!(rows.iter().all(|row| row.growing == 0), "{rows:?}");
}

#[test]
fn a_caller_the_story_only_resumed_counts_its_first_call_as_no_work_beyond() {
    // `f` never entered on the tape, only resumed, then calls `g` three times, each of two visits.
    let visits = [1, 3, 4, 1, 3, 4, 1, 3, 4, 2];
    let edges = walk(&visits, &places(), &plain(2)).0;
    let call = edges.iter().find(|edge| edge.caller == Some(F)).unwrap();
    assert_eq!((call.calling, call.calls, call.visits), (1, 3, 6));
    let rows = amplifiers(&[Read { story: 0, family: 0, partial: false, edges }]);
    let row = rows.iter().find(|row| row.caller == Some(F)).unwrap();
    assert_eq!(row.beyond, 4.0, "two calls beyond the one each run, of two visits each: {row:?}");
}

#[test]
fn a_caller_that_loops_in_one_of_its_runs_is_a_row_though_its_other_runs_call_nothing() {
    // The runner enters `f` six times; five return at once, the last calls `g` four times, each of two visits.
    let mut visits = [0, 2].repeat(5);
    visits.push(0);
    visits.extend([1, 3, 4].repeat(4));
    visits.push(2);
    let edges = walk(&visits, &places(), &plain(2)).0;
    let call = edges.iter().find(|edge| edge.caller == Some(F)).unwrap();
    assert_eq!((call.calling, call.calls, call.visits), (1, 4, 8));
    let rows = amplifiers(&[Read { story: 0, family: 0, partial: false, edges }]);
    let row = rows.iter().find(|row| row.caller == Some(F)).expect("f → g is a row");
    assert_eq!((row.beyond, row.calls_per_entry), (6.0, (4.0, 4.0)), "three calls past the one, of two visits each: {row:?}");
}

#[test]
fn one_function_two_records_hold_is_one_function_in_a_row() {
    // The same caller and callee, by their path, text and entry, under another record's rows in each story.
    let edge = |caller, callee| Edge { caller: Some(caller), callee, calling: 1, calls: 3, visits: 9, runs: even(1, 3, 9), through: None };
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

/// `f` calls a named `g` once per item, nothing visited between the calls, and `g` walks `walked(i)` items on the `i`th.
fn back_to_back(n: u32, walked: impl Fn(u32) -> u32) -> Vec<i32> {
    let mut visits = vec![0];
    for item in 1..=n {
        visits.push(3);
        visits.extend(std::iter::repeat_n(4, walked(item) as usize));
    }
    visits.push(2);
    visits
}

#[test]
fn a_named_function_called_back_to_back_is_called_once_per_item_not_by_itself() {
    let reads = [4, 8, 16].map(|n| Read { story: n as usize, family: 0, partial: false, edges: walk(&back_to_back(n, |item| item), &places(), &plain(2)).0 });
    for read in &reads {
        let call = read.edges.iter().find(|edge| (edge.caller, edge.callee) == (Some(F), G)).unwrap();
        assert_eq!(call.calls, read.story as u64, "{:?}", read.edges);
        assert!(read.edges.iter().all(|edge| edge.caller != Some(G)), "g is not its own caller: {:?}", read.edges);
    }
    let rows = amplifiers(&reads);
    assert_eq!((rows[0].caller, rows[0].callee), (Some(F), G));
    assert!(rows[0].quadratic, "{:?}", rows[0]);
    assert_eq!(rows[0].growing_in, vec![16, 8], "{:?}", rows[0]);
}

#[test]
fn a_named_function_the_runner_calls_back_to_back_is_called_each_time() {
    let mut visits = Vec::new();
    for item in 1..=16 {
        visits.push(3);
        visits.extend(std::iter::repeat_n(4, item));
    }
    let edges = walk(&visits, &places(), &plain(2)).0;
    let root = edges.iter().find(|edge| edge.caller.is_none() && edge.callee == G).unwrap();
    assert_eq!(root.calls, 16, "{edges:?}");
}

#[test]
fn a_function_entered_again_before_it_goes_on_in_its_own_body_is_a_recursion() {
    // `g`: its entry, then two regions it owns, `a` before `b`. The outer `g` visits `a`, calls `g`, whose call ends in
    // `b`, then goes on in `a`: a region before `b` that does not hold it, so the outer call resumed.
    let at = |owner: Option<u32>| Some(Place { function: 0, entry: owner.is_none(), owner, resume: false });
    let places = [at(None), at(Some(0)), at(Some(0))];
    let edges = walk(&[0, 1, 0, 2, 1], &places, &plain(1)).0;
    let calls = |caller| edges.iter().find(|edge| edge.caller == caller && edge.callee == 0).map(|edge| (edge.calls, edge.visits));
    assert_eq!(calls(Some(0)), Some((1, 2)), "{edges:?}");
    assert_eq!(calls(None), Some((1, 5)), "{edges:?}");
}

/// A region no record holds: a file the run did not instrument.
const UNRESOLVED: i32 = 5;

#[test]
fn a_call_made_through_a_function_no_record_holds_is_charged_to_the_caller_and_marks() {
    // `f` calls something not instrumented, which calls `g`: `f`'s activation still holds every call of `g`, so the
    // square is `f`'s, whichever function between them made the call.
    let mut places = places();
    places.push(None);
    let tape = |n: u32| {
        let mut visits = vec![0];
        for item in 1..=n {
            visits.extend([1, UNRESOLVED, 3]);
            visits.extend(std::iter::repeat_n(4, item as usize));
        }
        visits.push(2);
        visits
    };
    let reads = [4, 8, 16].map(|n| Read { story: n as usize, family: 0, partial: false, edges: walk(&tape(n), &places, &plain(2)).0 });
    let rows = amplifiers(&reads);
    let row = rows.iter().find(|row| (row.caller, row.callee) == (Some(F), G)).unwrap();
    assert_eq!((row.stories, row.quadratic, row.growing), (3, true, 2), "{row:?}");
}

#[test]
fn a_call_the_runner_makes_after_a_visit_no_record_holds_still_marks() {
    // The runner is whatever no instrumented function called, a test file the run did not instrument among it.
    let mut places = places();
    places.push(None);
    let mut visits = Vec::new();
    for item in 1..=16 {
        visits.extend([UNRESOLVED, 3]);
        visits.extend(std::iter::repeat_n(4, item));
    }
    let rows = amplifiers(&[Read { story: 0, family: 0, partial: false, edges: walk(&visits, &places, &plain(2)).0 }]);
    assert_eq!((rows[0].caller, rows[0].callee, rows[0].growing), (None, G, 1), "{:?}", rows[0]);
}

#[test]
fn calls_that_grow_only_across_the_callers_activations_mark_nothing_growing() {
    // `setColumns` names four columns a call, each later activation's larger: no one activation's calls grow.
    let mut visits = Vec::new();
    let mut walked = 0;
    for _ in 0..4 {
        visits.push(0);
        for _ in 0..4 {
            walked += 1;
            visits.extend([1, 3]);
            visits.extend(std::iter::repeat_n(4, walked));
        }
        visits.push(2);
    }
    let rows = amplifiers(&[Read { story: 0, family: 0, partial: false, edges: walk(&visits, &places(), &plain(2)).0 }]);
    let row = rows.iter().find(|row| (row.caller, row.callee) == (Some(F), G)).unwrap();
    assert_eq!((row.growing, row.quadratic), (0, false), "{row:?}");
}

#[test]
fn calls_whose_cost_steps_up_once_mark_nothing_growing() {
    // `guardText`, `[2, 2, 2, 2, 2, 9, 9, 9]`: an arm that starts to run. `CaseLinesBuilder/add`, `[2, 2, 2, 6, 6, 6, 6,
    // 6]`: a buffer that starts to flush. `encodeJournal` → `gaps`: a gap the journal reached. Each rises once, not each call.
    let at = |function, owner: Option<u32>| Some(Place { function, entry: owner.is_none(), owner, resume: false });
    let places = vec![at(F, None), at(F, Some(0)), at(F, Some(0)), at(G, None), at(G, Some(3))];
    for costs in [vec![2, 2, 2, 2, 2, 9, 9, 9], vec![2, 2, 2, 6, 6, 6, 6, 6], vec![1, 1, 1, 1, 1, 1, 6, 1, 1, 6, 6, 11, 11, 6]] {
        let mut visits = vec![0];
        for cost in &costs {
            visits.extend([1, 3]);
            visits.extend(std::iter::repeat_n(4, cost - 1));
        }
        visits.push(2);
        let rows = amplifiers(&[Read { story: 0, family: 0, partial: false, edges: walk(&visits, &places, &plain(2)).0 }]);
        let row = rows.iter().find(|row| (row.caller, row.callee) == (Some(F), G)).unwrap();
        assert_eq!(row.growing, 0, "{costs:?}: {row:?}");
    }
}

#[test]
fn stories_of_different_tests_whose_calls_and_costs_rise_together_are_not_quadratic() {
    // `extents` → `openWords/at`: each test brings its own input, so more calls beside dearer calls is two inputs, not one.
    let reads = [4, 8, 16].map(|n| Read { family: n as usize, ..read(n, |item| item) });
    let rows = amplifiers(&reads);
    let row = rows.iter().find(|row| (row.caller, row.callee) == (Some(F), G)).unwrap();
    assert!(!row.quadratic, "{row:?}");
}

#[test]
fn the_runner_calling_a_test_family_more_each_size_is_growing_and_never_quadratic() {
    // jsdom's `appends n and reads getElementsByTagName.length`: one test at n = 4, 8, 16, the runner calling `g` n
    // times and each call walking every item so far. The test chose the count, so the sizes say nothing; that each call
    // costs more than the one before is the callee's state, and the runs of eight calls or more show it.
    let tape = |n: u32| {
        let mut visits = Vec::new();
        for item in 1..=n {
            visits.push(3);
            visits.extend(std::iter::repeat_n(4, item as usize));
        }
        visits
    };
    let reads = [4, 8, 16].map(|n| Read { story: n as usize, family: 7, partial: false, edges: walk(&tape(n), &places(), &plain(2)).0 });
    let rows = amplifiers(&reads);
    let row = rows.iter().find(|row| (row.caller, row.callee) == (None, G)).unwrap();
    assert_eq!((row.quadratic, row.growing_in.clone()), (false, vec![16, 8]), "{row:?}");
}

#[test]
fn a_family_whose_calls_and_costs_rise_together_only_by_rank_is_not_quadratic() {
    // `findModules` → `pathAt` across the tests one helper writes at one line: 7.5, then 16.5, then 7.5 visits a call
    // as the calls each run rise, then 30 at the most. The ranks agree; a dearer call did not come with each step in calls.
    let point = |story, calling, calls, visits| Read {
        story,
        family: 0,
        partial: false,
        edges: vec![Edge { caller: Some(F), callee: G, calling, calls, visits, runs: even(calling, calls, visits), through: None }],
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
        edges: vec![Edge { caller: Some(F), callee: G, calling: 1, calls, visits, runs: even(1, calls, visits), through: None }],
    };
    let rows = amplifiers(&[point(0, 5, 35), point(1, 5, 34), point(2, 4, 16)]);
    assert!(!rows[0].quadratic, "{:?}", rows[0]);
}

/// One story crossing `caller` → `callee` once, in its own family unless `family` says otherwise.
fn crossing(story: usize, family: usize, (caller, callee): (Option<u32>, u32), calls: u64, visits_per_call: u64) -> Read {
    let edge = Edge { caller, callee, calling: 1, calls, visits: calls * visits_per_call, runs: even(1, calls, calls * visits_per_call), through: None };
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
        edges: vec![Edge { caller: Some(F), callee: G, calling, calls, visits: calls * visits_per_call, runs: even(calling, calls, calls * visits_per_call), through: None }],
    };
    let rows = amplifiers(&[point(0, 3, 173, 33), point(1, 10, 577, 90), point(2, 7, 404, 212)]);
    assert!(!rows[0].quadratic, "{:?}", rows[0]);
}

#[test]
fn the_runner_calling_once_per_item_of_a_list_the_test_built_at_that_size_is_not_quadratic() {
    // `pageChanges` under a test that loops over its own n patterns, each over n rows: the test made both the count and
    // the cost, and no call cost more for the calls before it, so the code under test carried nothing between them.
    let tape = |n: u32| {
        let mut visits = Vec::new();
        for _ in 0..n {
            visits.push(3);
            visits.extend(std::iter::repeat_n(4, n as usize));
        }
        visits
    };
    let reads = [4, 8, 16].map(|n| Read { story: n as usize, family: 7, partial: false, edges: walk(&tape(n), &places(), &plain(2)).0 });
    let rows = amplifiers(&reads);
    let row = rows.iter().find(|row| (row.caller, row.callee) == (None, G)).unwrap();
    assert!(!row.quadratic && row.scale.is_empty(), "{row:?}");
}

#[test]
fn the_runner_crossing_a_row_from_tests_at_one_size_each_names_nothing_to_scale() {
    // `landJob` from tests that each land their own few steps: the runner's calls are the tests' own loops.
    let reads = [(1, 91), (2, 400), (3, 2277)];
    let reads: Vec<Read> = reads.iter().enumerate().map(|(story, (calls, visits))| crossing(story, story, (None, G), *calls, *visits)).collect();
    let rows = amplifiers(&reads);
    assert!(rows[0].scale.is_empty(), "{:?}", rows[0]);
}

/// `f` calls `h` per item, and `h` calls `g` as its last act: once `g` starts, the tape never shows `h` again.
fn through_h(enclosing: Option<u32>) -> Vec<Edge> {
    const H: u32 = 2;
    let at = |function, owner: Option<u32>| Some(Place { function, entry: owner.is_none(), owner, resume: false });
    let places = [at(F, None), at(F, Some(0)), at(F, Some(0)), at(G, None), at(G, Some(3)), at(H, None), at(H, Some(5))];
    let shapes = [plain(1)[0], Shape { callback: false, enclosing, compares: false }, plain(1)[0]];
    let mut visits = vec![0];
    for _ in 0..3 {
        visits.extend([1, 5, 6, 3, 4]);
    }
    visits.push(2);
    walk(&visits, &places, &shapes).0
}

#[test]
fn a_call_made_as_a_function_s_last_act_is_charged_below_it_and_names_the_function_it_came_through() {
    let edges = through_h(None);
    let edge = edges.iter().find(|edge| edge.callee == G).expect("an edge into g");
    assert_eq!((edge.caller, edge.calls, edge.through), (Some(F), 3, Some((2, 3))));
}

#[test]
fn a_call_made_down_a_chain_of_last_acts_names_the_function_that_ran_last() {
    // `f` calls `h`, `h` calls `k` as its last act, and `k` calls `g` as its own: `h` is gone once `k` starts.
    const H: u32 = 2;
    const K: u32 = 3;
    let at = |function, owner: Option<u32>| Some(Place { function, entry: owner.is_none(), owner, resume: false });
    let places = [at(F, None), at(F, Some(0)), at(F, Some(0)), at(G, None), at(G, Some(3)), at(H, None), at(H, Some(5)), at(K, None), at(K, Some(7))];
    let mut visits = vec![0];
    for _ in 0..3 {
        visits.extend([1, 5, 6, 7, 8, 3, 4]);
    }
    visits.push(2);
    let edges = walk(&visits, &places, &plain(4)).0;
    let edge = edges.iter().find(|edge| edge.callee == G).expect("an edge into g");
    assert_eq!((edge.caller, edge.through), (Some(F), Some((K, 3))), "{edges:?}");
}

#[test]
fn a_call_into_a_function_written_inside_its_caller_stays_with_that_caller_and_came_through_nothing() {
    let edges = through_h(Some(2));
    let edge = edges.iter().find(|edge| edge.callee == G).expect("an edge into g");
    assert_eq!((edge.caller, edge.through), (Some(2), None));
}

/// `f` calls `g` `n` times without waiting, and each earlier `g` returns from its await after the next one began, as
/// calls under `pLimit` do: the `i`th call's frame takes `i - 1` returns that are the others'. `resume` says whether
/// the region they return to is where an await returns.
fn overlapping(n: u32, resume: bool) -> Vec<Edge> {
    let at = |function, owner: Option<u32>, resume| Some(Place { function, entry: owner.is_none(), owner, resume });
    let places = vec![at(F, None, false), at(F, Some(0), false), at(F, Some(0), false), at(G, None, false), at(G, Some(3), resume)];
    let mut visits = vec![0];
    for call in 1..=n {
        visits.push(3);
        visits.extend(std::iter::repeat_n(4, call as usize - 1));
        visits.push(1);
    }
    visits.push(2);
    walk(&visits, &places, &plain(2)).0
}

#[test]
fn calls_whose_awaits_return_into_one_another_prove_no_cost_and_mark_nothing_growing() {
    // The Berry trial's setupWorkspaces -> Workspace.setup under pLimit(4): the work of concurrent calls lands in
    // whichever call the walk holds open, so the later calls look dearer.
    let read = |edges| Read { story: 0, family: 0, partial: false, edges };
    let edge = |edges: &[Edge]| edges.iter().find(|edge| edge.caller == Some(F) && edge.callee == G).cloned().expect("f -> g");
    let awaited = overlapping(8, true);
    assert_eq!(edge(&awaited).calls, 8);
    assert!(edge(&awaited).runs.is_empty(), "{:?}", edge(&awaited));
    assert!(amplifiers(&[read(awaited)]).iter().all(|row| row.growing == 0));
    // The same visits in a body that awaits nothing are one call's own work, and grow.
    let plain_body = overlapping(8, false);
    assert_eq!(edge(&plain_body).runs, vec![(1..=8).collect::<Vec<u64>>()]);
    assert!(amplifiers(&[read(plain_body)]).iter().any(|row| row.growing == 1));
}

#[test]
fn calls_awaited_one_after_another_keep_their_cost_and_can_grow() {
    // `for (const item of items) await g(item)`: each await `f` returns from settled the call before it, so an await
    // returning inside the next call of `g` is that call's own.
    let at = |function, owner: Option<u32>, resume| Some(Place { function, entry: owner.is_none(), owner, resume });
    let places = vec![at(F, None, false), at(F, Some(0), false), at(F, Some(0), true), at(G, None, false), at(G, Some(3), true)];
    let mut visits = vec![0];
    for call in 1..=8 {
        visits.push(3);
        visits.extend(std::iter::repeat_n(4, call));
        visits.push(2);
    }
    let edges = walk(&visits, &places, &plain(2)).0;
    let edge = edges.iter().find(|edge| edge.caller == Some(F) && edge.callee == G).expect("f -> g");
    assert_eq!(edge.runs, vec![(2..=9).collect::<Vec<u64>>()]);
    assert!(amplifiers(&[Read { story: 0, family: 0, partial: false, edges }]).iter().any(|row| row.growing == 1));
}
