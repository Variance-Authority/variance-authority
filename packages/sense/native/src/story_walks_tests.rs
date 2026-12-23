// compass: variance-authority.reach.story
use super::*;
use crate::story_amplifiers::{Place, Shape};
use crate::story_regions::{a_comparator, written_in_a_call, Tree};

const NONE: u32 = u32::MAX;

/// A tree from `(name, path, loop, owner)` rows.
fn tree(rows: &[(&'static str, &'static str, bool, u32)]) -> Tree<'static> {
    Tree {
        name: rows.iter().map(|row| row.0).collect(),
        path: rows.iter().map(|row| row.1).collect(),
        looped: rows.iter().map(|row| row.2).collect(),
        owner: rows.iter().map(|row| row.3).collect(),
    }
}

/// `cart.ts`: a function with a loop that calls `price`, and one that hands a callback to `map`.
fn cart() -> Tree<'static> {
    tree(&[
        ("", "module", false, NONE),
        ("total", "entry", false, 0),
        ("total", "for#0/body", true, 1),
        ("total", "for#0/body/if#0/then", false, 2),
        ("total", "for#0/after", false, 1),
        ("price", "entry", false, 0),
        ("round", "entry", false, 0),
        ("labels", "entry", false, 0),
        ("labels/map.arg0", "entry", false, 7),
    ])
}
const TOTAL: i32 = 1;
const BODY: i32 = 2;
const THEN: i32 = 3;
const AFTER: i32 = 4;
const PRICE: i32 = 5;
const ROUND: i32 = 6;
const LABELS: i32 = 7;
const LABEL: i32 = 8;

/// Each loop that repeated, by its body, with its rounds, what every round made, what was made again, the fewest and the most.
fn repeats(tree: &Tree, more: u32, visits: &[i32]) -> Vec<(u32, u32, u32, f64, u32, u32)> {
    let count = tree.name.len() as u32;
    let home: Vec<u32> = (0..count).map(|region| tree.around(region)).chain(count..count + more).collect();
    let loops = tree.loops();
    let read: Vec<Loop> = loops.iter().map(|(body, within, leaves)| Loop { body: *body, within: *within, leaves }).collect();
    repeated_rounds(visits, &home, &read)
        .into_iter()
        .zip(&loops)
        .filter_map(|(rounds, (body, _, _))| rounds.map(|rounds| (*body, rounds.rounds, rounds.same, rounds.again, rounds.fewest, rounds.most)))
        .collect()
}

#[test]
fn story_repeats_names_the_rounds_what_every_round_made_and_the_fewest_and_most_before_the_last() {
    let visits = [TOTAL, BODY, PRICE, ROUND, BODY, THEN, PRICE, ROUND, BODY, PRICE, ROUND, AFTER, ROUND];
    assert_eq!(repeats(&cart(), 0, &visits), [(2, 3, 3, 6.0, 3, 4)]);
}

#[test]
fn story_repeats_lists_no_loop_that_went_round_once_nor_one_whose_rounds_share_only_the_loop() {
    assert!(repeats(&cart(), 0, &[TOTAL, BODY, PRICE, AFTER]).is_empty());
    assert!(repeats(&cart(), 0, &[TOTAL, BODY, PRICE, BODY, ROUND, AFTER]).is_empty());
    assert!(repeats(&cart(), 0, &[TOTAL, BODY, BODY, BODY, AFTER]).is_empty());
}

#[test]
fn story_repeats_ends_the_last_round_where_its_function_goes_on_past_the_loop() {
    assert!(repeats(&cart(), 0, &[TOTAL, BODY, BODY, AFTER, PRICE]).is_empty());
    assert!(repeats(&cart(), 0, &[TOTAL, BODY, PRICE, BODY, AFTER, PRICE]).is_empty());
}

#[test]
fn story_repeats_counts_the_rounds_of_one_run_of_the_function() {
    assert!(repeats(&cart(), 0, &[TOTAL, BODY, PRICE, AFTER, TOTAL, BODY, PRICE, AFTER]).is_empty());
    let visits = [TOTAL, BODY, PRICE, BODY, PRICE, AFTER, TOTAL, BODY, PRICE, BODY, PRICE, BODY, PRICE, AFTER];
    assert_eq!(repeats(&cart(), 0, &visits), [(2, 3, 2, 4.0, 2, 2)]);
}

#[test]
fn story_repeats_reads_the_rounds_of_a_function_that_calls_itself_as_one_loop() {
    // Two rounds in each call: the outer one's second is read as the inner one's third.
    let visits = [TOTAL, BODY, PRICE, TOTAL, BODY, PRICE, BODY, PRICE, BODY, PRICE];
    let found = repeats(&cart(), 0, &visits);
    assert_eq!((found[0].1, found[0].2), (3, 2));
}

#[test]
fn story_repeats_reads_a_callback_that_ran_again_as_a_round() {
    let visits = [TOTAL, BODY, PRICE, BODY, PRICE, AFTER, LABELS, LABEL, PRICE, ROUND, LABEL, PRICE, ROUND];
    assert_eq!(repeats(&cart(), 0, &visits), [(2, 2, 2, 2.0, 2, 2), (8, 2, 3, 3.0, 3, 3)]);
}

#[test]
fn story_repeats_gives_a_loop_nothing_that_ran_after_it_was_left() {
    let inner = tree(&[
        ("", "module", false, NONE),
        ("each", "entry", false, 0),
        ("each", "for#0/body", true, 1),
        ("each", "for#0/body/for#0/body", true, 2),
        ("each", "for#0/body/for#0/after", false, 2),
        ("each/map.arg0", "entry", false, 4),
        ("heavy", "entry", false, 0),
        ("parse", "entry", false, 0),
    ]);
    let [each, outer, inner_body, left, cell, heavy, parse] = [1, 2, 3, 4, 5, 6, 7];
    let read = |visits: &[i32]| repeats(&inner, 0, visits).into_iter().map(|(body, rounds, same, _, _, most)| (body, rounds, same, most)).collect::<Vec<_>>();
    assert_eq!(read(&[each, outer, left, cell, parse, heavy, outer, left, cell, parse, heavy]), [(2, 2, 5, 5)]);
    let visits = [each, outer, inner_body, parse, inner_body, parse, left, heavy, heavy, outer, inner_body, parse, inner_body, parse, left, heavy];
    assert_eq!(read(&visits), [(2, 2, 7, 8), (3, 2, 2, 2)]);
}

#[test]
fn story_repeats_reads_a_loop_whose_condition_has_a_branch_as_one_loop() {
    let next = tree(&[
        ("", "module", false, NONE),
        ("next", "entry", false, 0),
        ("next", "and#0/right", false, 1),
        ("next", "while#0/body", true, 1),
        ("step", "entry", false, 0),
    ]);
    let found = repeats(&next, 0, &[1, 2, 3, 4, 2, 3, 4, 2]);
    assert_eq!(found.iter().map(|(_, rounds, same, _, _, most)| (*rounds, *same, *most)).collect::<Vec<_>>(), [(2, 3, 3)]);
}

#[test]
fn story_repeats_names_no_callback_whose_function_the_test_did_not_enter() {
    let kept = tree(&[("", "module", false, NONE), ("memo.arg0", "entry", false, 0), ("other", "entry", false, 0)]);
    assert!(repeats(&kept, 0, &[EVALUATING, 1, 2, 1, 2]).is_empty());
}

#[test]
fn story_repeats_leaves_out_what_ran_while_a_module_was_loading() {
    let visits = [TOTAL, BODY, PRICE, PRICE | EVALUATING, BODY, PRICE, AFTER];
    assert_eq!(repeats(&cart(), 0, &visits), [(2, 2, 2, 2.0, 2, 2)]);
}

#[test]
fn story_repeats_counts_visits_in_a_file_the_record_does_not_hold() {
    assert_eq!(repeats(&cart(), 1, &[1, 2, 9, 2, 9, 4]).iter().map(|found| (found.0, found.1, found.2)).collect::<Vec<_>>(), [(2, 2, 2)]);
}

/// `pairs.ts`: one loop inside another, a call that sorts, a function written inside another, a callback the module hands
/// over, and a function that goes on after calling one that hands a callback to `then`.
fn pairs() -> Tree<'static> {
    tree(&[
        ("", "module", false, NONE),
        ("pairs", "entry", false, 0),
        ("pairs", "for#0/body", true, 1),
        ("pairs", "for#0/body/for#0/body", true, 2),
        ("ordered", "entry", false, 0),
        ("ordered/sort.arg0", "entry", false, 4),
        ("ordered/map.arg0", "entry", false, 4),
        ("make", "entry", false, 0),
        ("make/each", "entry", false, 7),
        ("make/each", "for#0/body", true, 8),
        ("on.arg1", "entry", false, 0),
        ("on.arg1", "for#0/body", true, 10),
        ("checkout", "entry", false, 0),
        ("checkout", "if#0/then", false, 12),
        ("defer", "entry", false, 0),
        ("defer/then.arg0", "entry", false, 14),
    ])
}
const PAIR: i32 = 1;
const OUTER: i32 = 2;
const INNER: i32 = 3;
const ORDERED: i32 = 4;
const SORTED: i32 = 5;
const MAPPED: i32 = 6;
const MAKE: i32 = 7;
const EACH: i32 = 8;
const EACH_BODY: i32 = 9;
const ON: i32 = 10;
const ON_BODY: i32 = 11;
const CHECKOUT: i32 = 12;
const CHECKOUT_THEN: i32 = 13;
const DEFER: i32 = 14;
const DEFERRED: i32 = 15;

/// `tree`'s regions placed as the reader places a story's: each in its function, by the entry's ordinal.
fn placed(tree: &Tree) -> (Vec<Option<Place>>, Vec<Shape>) {
    let count = tree.name.len() as u32;
    let around: Vec<u32> = (0..count).map(|region| tree.around(region)).collect();
    let mut entries: Vec<u32> = around.clone();
    entries.sort_unstable();
    entries.dedup();
    let function = |entry: u32| entries.binary_search(&entry).unwrap() as u32;
    let places = (0..count)
        .map(|region| {
            let owner = tree.owner[region as usize];
            Some(Place { function: function(around[region as usize]), entry: around[region as usize] == region, owner: (owner != NONE).then_some(owner), resume: false })
        })
        .collect();
    let shapes = entries
        .iter()
        .map(|entry| {
            let (owner, name) = (tree.owner[*entry as usize], tree.name[*entry as usize]);
            Shape { callback: written_in_a_call(name), enclosing: (owner != NONE).then(|| function(around[owner as usize])), compares: a_comparator(name) }
        })
        .collect();
    (places, shapes)
}

/// The calls `opens` starts in `visits` over `tree`, read as `--growth` reads them.
fn grown(tree: &Tree, visits: &[i32], opens: &[u32], whole: bool, more: u32) -> Calls {
    let (mut places, shapes) = placed(tree);
    places.extend(std::iter::repeat_n(None, more as usize));
    growth_calls(visits, &[], &places, &shapes, opens, whole)
}

/// Each call as its open, its entry, and the regions it went into with their visits.
fn calls(visits: &[i32], opens: &[u32], whole: bool) -> Vec<(u32, u32, Vec<(u32, u32)>)> {
    let calls = grown(&pairs(), visits, opens, whole, 0);
    let mut from = 0;
    (0..calls.open.len())
        .map(|call| {
            let end = calls.ends[call] as usize;
            let made = (from..end).map(|at| (calls.regions[at], calls.visits[at])).collect();
            from = end;
            (calls.open[call], calls.entry[call], made)
        })
        .collect()
}

#[test]
fn story_growth_counts_each_region_a_call_handed_a_list_went_into() {
    let visits = [PAIR, OUTER, INNER, INNER, OUTER, INNER, INNER];
    assert_eq!(calls(&visits, &[0], true), [(0, 1, vec![(2, 2), (3, 4)])]);
}

#[test]
fn story_growth_charges_a_comparator_to_none_and_a_callback_to_the_function_it_is_written_in() {
    let visits = [ORDERED, SORTED, SORTED, SORTED, SORTED, MAPPED, MAPPED];
    assert_eq!(calls(&visits, &[0], true), [(0, 4, vec![(6, 2)])]);
}

#[test]
fn story_growth_charges_a_callback_to_the_call_it_is_written_in_after_that_call_called_another_function() {
    // `ordered` calls `pairs`, which returns, then hands its callback to `map`: the callback's visits say `ordered` still runs.
    let visits = [ORDERED, PAIR, MAPPED, MAPPED];
    assert_eq!(calls(&visits, &[0], true), [(0, 4, vec![(6, 2)])]);
}

#[test]
fn story_growth_charges_no_callback_to_a_call_its_caller_went_on_past_or_that_its_function_began_again() {
    // `defer` hands its callback to `then` and returns; `checkout` calls `pairs` and goes on before the callback runs.
    let visits = [CHECKOUT, DEFER, PAIR, CHECKOUT_THEN, DEFERRED];
    assert_eq!(calls(&visits, &[1], true), [(0, 14, vec![])]);
    // `ordered` calls `defer` and goes on only through its own `map` callback before `defer`'s callback runs.
    let visits = [ORDERED, DEFER, MAPPED, MAPPED, DEFERRED];
    assert_eq!(calls(&visits, &[1], true), [(0, 14, vec![])]);
    // `defer` is called again before the callback runs: the callback is the newer call's.
    let visits = [DEFER, PAIR, DEFER, DEFERRED];
    assert_eq!(calls(&visits, &[0, 2], true), [(0, 14, vec![]), (1, 14, vec![(15, 1)])]);
}

#[test]
fn story_growth_charges_a_function_written_inside_another_to_its_own_call() {
    let visits = [MAKE, EACH, EACH_BODY, EACH_BODY, EACH_BODY];
    assert_eq!(calls(&visits, &[0, 1], true), [(0, 7, vec![]), (1, 8, vec![(9, 3)])]);
}

#[test]
fn story_growth_reads_a_callback_the_module_hands_over_as_a_function_of_its_own() {
    assert_eq!(calls(&[ON, ON_BODY, ON_BODY], &[0], true), [(0, 10, vec![(11, 2)])]);
}

#[test]
fn story_growth_ends_a_call_where_its_function_is_called_again_back_to_back_whether_or_not_that_one_was_handed_a_list() {
    let visits = [PAIR, OUTER, PAIR, OUTER, OUTER, PAIR, OUTER];
    assert_eq!(calls(&visits, &[0, 5], true), [(0, 1, vec![(2, 1)]), (1, 1, vec![(2, 1)])]);
}

#[test]
fn story_growth_leaves_out_what_ran_while_a_module_was_loading() {
    assert_eq!(calls(&[PAIR, OUTER, OUTER | EVALUATING, OUTER | EVALUATING], &[0], true), [(0, 1, vec![(2, 1)])]);
}

#[test]
fn story_growth_leaves_a_call_the_tape_was_cut_in_open_and_reads_one_the_tape_shows_returned() {
    // `pairs` is never visited again once `ordered` runs, so it returned; `ordered` is still open where the tape ends.
    let visits = [PAIR, OUTER, ORDERED, MAPPED];
    assert_eq!(calls(&visits, &[0, 2], false), [(0, 1, vec![(2, 1)])]);
    assert_eq!(calls(&visits, &[0, 2], true), [(0, 1, vec![(2, 1)]), (1, 4, vec![(6, 1)])]);
}

#[test]
fn story_growth_charges_nothing_to_a_row_the_record_does_not_hold() {
    let calls = grown(&pairs(), &[PAIR, 12, OUTER], &[0], true, 1);
    assert_eq!((calls.regions, calls.visits), (vec![2], vec![1]));
}

/// `walk.ts`: a function that recurses from its first branch and goes on after.
fn walker() -> Tree<'static> {
    tree(&[("", "module", false, NONE), ("walk", "entry", false, 0), ("walk", "if#0/then", false, 1), ("walk", "if#0/after", false, 1)])
}

#[test]
fn story_growth_counts_a_call_a_function_makes_of_itself_in_the_outer_call_too() {
    // walk -> then -> walk -> then -> after, and the outer walk goes back to `then`: the inner call has returned.
    let (walk, then, after) = (1, 2, 3);
    let visits = [walk, then, walk, then, after, then, after];
    let calls = grown(&walker(), &visits, &[0, 2], true, 0);
    assert_eq!(calls.open, [0, 1]);
    assert_eq!(calls.ends, [3, 5]);
    // The outer call: its own three `then` and two `after` with the inner call's, and the inner call's entry.
    assert_eq!((&calls.regions[..3], &calls.visits[..3]), (&[2, 1, 3][..], &[3, 1, 2][..]));
    assert_eq!((&calls.regions[3..], &calls.visits[3..]), (&[2, 3][..], &[1, 1][..]));
}

#[test]
fn story_growth_counts_a_call_a_function_makes_of_itself_two_deep_in_the_outer_call() {
    // walk -> then -> walk -> then -> walk -> after, then the middle and the outer walk each go back to `then`.
    let (walk, then, after) = (1, 2, 3);
    let visits = [walk, then, walk, then, walk, after, then, after, then, after];
    let calls = grown(&walker(), &visits, &[0], true, 0);
    assert_eq!(calls.open, [0]);
    // Every visit after the outer call's entry is its work: two inner entries, four `then` and three `after`.
    assert_eq!(calls.visits.iter().sum::<u32>(), 9, "{:?} {:?}", calls.regions, calls.visits);
}

#[test]
fn a_rust_slice_sort_compares_as_a_javascript_sort_does() {
    for name in ["body_of/anon#0/flat_map.arg0/sort_by.arg0", "start/par_sort_unstable_by.arg0", "rows/sort_by_key.arg0", "list/toSorted.arg0"] {
        assert!(a_comparator(name), "{name}");
    }
    // A cached key runs once an item, and a search is no sort.
    for name in ["rows/sort_by_cached_key.arg0", "rows/binary_search_by.arg0", "rows/sort_by"] {
        assert!(!a_comparator(name), "{name}");
    }
}
