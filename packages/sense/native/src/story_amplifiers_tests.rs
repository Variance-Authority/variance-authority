use super::{amplifiers, walk, Place, Read, Shape};

const F: u32 = 0;
const G: u32 = 1;

/// Tape regions: `f`'s entry, its loop body and the code after its loop, then `g`'s entry and loop body.
fn places() -> Vec<Option<Place>> {
    let at = |function, entry| Some(Place { function, entry });
    vec![at(F, true), at(F, false), at(F, false), at(G, true), at(G, false)]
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
    vec![Shape { callback: false, enclosing: None }; count]
}

fn read(n: u32, walked: impl Fn(u32) -> u32) -> Read {
    Read { story: n as usize, partial: false, edges: walk(&story(n, walked), &places(), &plain(2)) }
}

#[test]
fn a_call_per_item_that_walks_every_item_so_far_is_the_first_row_and_quadratic() {
    let reads = [4, 8, 16].map(|n| read(n, |item| item));
    let rows = amplifiers(&reads, 10);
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
    let rows = amplifiers(&reads, 10);
    assert_eq!((rows[0].caller, rows[0].callee), (Some(F), G));
    assert!(rows.iter().all(|row| !row.quadratic), "{rows:?}");
}

#[test]
fn a_callback_entered_with_no_caller_on_the_stack_lands_on_a_root_edge() {
    // A runner calls `g` three times and nothing instrumented called it: no frame is below it.
    let visits = [3, 4, 4, 3, 4, 3, 4, 4, 4];
    let edges = walk(&visits, &places(), &[Shape { callback: false, enclosing: None }, Shape { callback: true, enclosing: None }]);
    let root = edges.iter().find(|edge| edge.caller.is_none() && edge.callee == G).expect("a root edge into g");
    assert_eq!((root.caller_entries, root.calls, root.visits), (1, 3, 9));
    assert!(edges.iter().all(|edge| edge.caller != Some(G)), "a callback is not its own caller: {edges:?}");
}

#[test]
fn a_function_the_tape_shows_returned_is_no_caller_of_the_next_call() {
    // A runner calls `f`, which ends; then it calls `g`. `f`'s next visit is an entry, so `g` is a root call.
    let visits = [0, 1, 3, 4, 0, 1];
    let edges = walk(&visits, &places(), &plain(2));
    assert!(edges.iter().any(|edge| edge.caller.is_none() && edge.callee == G), "{edges:?}");
    assert!(edges.iter().all(|edge| edge.caller != Some(F)), "{edges:?}");
}

#[test]
fn visits_made_while_a_module_evaluated_and_regions_no_record_holds_are_passed_over() {
    let mut places = places();
    places.push(None);
    let visits = [0, 5, 1, 3, 4 | i32::MIN, 4, 2];
    let edges = walk(&visits, &places, &plain(2));
    let call = edges.iter().find(|edge| edge.caller == Some(F)).unwrap();
    assert_eq!((call.calls, call.visits), (1, 2));
}

#[test]
fn a_callback_written_inside_its_caller_is_called_by_it_though_the_caller_visits_nothing_after() {
    // `match(left, right) { return left.filter((one) => right.some((other) => …)) }`: three functions of one region each.
    let at = |function| Some(Place { function, entry: true });
    let places = [at(0), at(1), at(2)];
    let shapes = [Shape { callback: false, enclosing: None }, Shape { callback: true, enclosing: Some(0) }, Shape { callback: true, enclosing: Some(1) }];
    let mut visits = vec![0];
    for _ in 0..3 {
        visits.push(1);
        visits.extend([2, 2, 2]);
    }
    let edges = walk(&visits, &places, &shapes);
    let calls = |caller, callee| edges.iter().find(|edge| edge.caller == caller && edge.callee == callee).map(|edge| (edge.caller_entries, edge.calls, edge.visits));
    assert_eq!(calls(Some(0), 1), Some((1, 3, 12)));
    assert_eq!(calls(Some(1), 2), Some((3, 9, 9)));
    assert_eq!(calls(None, 0), Some((1, 1, 13)));
    assert_eq!(edges.len(), 3, "{edges:?}");
}

#[test]
fn one_story_whose_ith_call_walks_i_items_marks_its_edge_growing() {
    let rows = amplifiers(&[read(32, |item| item)], 10);
    let row = rows.iter().find(|row| (row.caller, row.callee) == (Some(F), G)).unwrap();
    assert_eq!((row.growing, row.growing_in.clone()), (1, vec![32]), "{row:?}");
    assert!(!row.quadratic, "one story is no evidence across stories: {row:?}");
    assert_eq!((rows[0].caller, rows[0].callee), (Some(F), G), "a marked row ranks first: {rows:?}");
}

#[test]
fn one_story_whose_every_call_costs_the_same_marks_nothing_growing() {
    let rows = amplifiers(&[read(32, |_| 5)], 10);
    assert!(rows.iter().all(|row| row.growing == 0), "{rows:?}");
}

#[test]
fn one_story_whose_calls_cost_a_noisy_constant_marks_nothing_growing() {
    let rows = amplifiers(&[read(32, |item| 4 + item * 7 % 5)], 10);
    assert!(rows.iter().all(|row| row.growing == 0), "{rows:?}");
}

#[test]
fn a_story_with_too_few_calls_to_tell_marks_nothing_growing() {
    let rows = amplifiers(&[read(4, |item| item)], 10);
    assert!(rows.iter().all(|row| row.growing == 0), "{rows:?}");
}
