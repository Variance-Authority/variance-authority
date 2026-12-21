// compass: variance-authority.reach.story

//! Frames read from the returns a story records.

use super::{walk, Place, Shape};

const F: u32 = 0;
const G: u32 = 1;

fn places() -> Vec<Option<Place>> {
    let at = |function, owner: Option<u32>| Some(Place { function, entry: owner.is_none(), owner, resume: false });
    vec![at(F, None), at(F, Some(0)), at(F, Some(0)), at(G, None), at(G, Some(3))]
}

fn plain(count: usize) -> Vec<Shape> {
    vec![Shape { callback: false, enclosing: None, compares: false }; count]
}

#[test]
fn a_recursion_whose_calls_return_is_nested_and_its_walk_belongs_to_the_call_that_made_it() {
    // `f` calls `f` calls `f`, and only the innermost calls `g` after nothing of its own: no body visit tells.
    let visits = [0, 0, 0, 3, 4];
    let returns = [(5, 3), (5, 0), (5, 0), (5, 0)];
    let edges = walk(&visits, &returns, &places(), &plain(2)).0;
    let edge = |caller, callee| edges.iter().find(|edge| (edge.caller, edge.callee) == (caller, callee)).map(|edge| edge.calls);
    assert_eq!((edge(None, F), edge(Some(F), F), edge(Some(F), G)), (Some(1), Some(2), Some(1)));
}

#[test]
fn a_call_after_a_return_is_not_charged_to_the_call_that_returned() {
    let visits = [0, 3, 0, 3];
    let returns = [(2, 3), (2, 0), (4, 3), (4, 0)];
    let edges = walk(&visits, &returns, &places(), &plain(2)).0;
    let roots: Vec<_> = edges.iter().filter(|edge| edge.caller.is_none()).map(|edge| (edge.callee, edge.calls)).collect();
    assert_eq!(roots, vec![(F, 2)]);
}

#[test]
fn a_call_that_made_no_return_is_inferred_as_one_that_threw() {
    // `f` threw out to the runner, which calls `g`: nothing keeps `f` on the stack.
    let visits = [0, 1, 3];
    let edges = walk(&visits, &[(3, 3)], &places(), &plain(2)).0;
    assert_eq!(edges.iter().map(|edge| (edge.caller, edge.callee)).collect::<Vec<_>>(), vec![(None, F), (None, G)]);
}

#[test]
fn a_call_that_threw_inside_a_recursion_does_not_take_the_outer_calls_return() {
    // `f` calls `g`, which calls `f`, which throws; `g` catches, calls `h` and returns, then `f` returns.
    let mut places = places();
    places.push(Some(Place { function: 2, entry: true, owner: None, resume: false }));
    let visits = [0, 3, 0, 5];
    let returns = [(4, 5), (4, 3), (4, 0)];
    let edges = walk(&visits, &returns, &places, &plain(3)).0;
    let mut pairs: Vec<_> = edges.iter().map(|edge| (edge.caller, edge.callee)).collect();
    pairs.sort();
    assert_eq!(pairs, vec![(None, F), (Some(F), G), (Some(G), F), (Some(G), 2)]);
}

#[test]
fn the_outer_calls_stay_together_when_an_inner_return_is_unrecorded() {
    // f calls g, then f, then g again. The inner f returns through a finally; only the outer f records its return.
    let visits = [0, 3, 1, 0, 2, 1, 3, 2];
    for visits in [&visits[..7], &visits[..]] {
        let returns = [(2, 3), (7, 3), (visits.len(), 0)];
        let edges = walk(visits, &returns, &places(), &plain(2)).0;
        let calls_of_f = edges.iter().find(|edge| (edge.caller, edge.callee) == (Some(F), G)).unwrap();
        assert_eq!((calls_of_f.calling, calls_of_f.evidence.sampled), (1, Some((2, 2))));
    }
}

#[test]
fn recorded_recursive_returns_still_win_over_a_backward_visit() {
    // The inner f calls g after a backward visit in its own body; both returns are recorded.
    let visits = [0, 3, 1, 0, 2, 1, 3, 2];
    let returns = [(2, 3), (7, 3), (7, 0), (8, 0)];
    let edges = walk(&visits, &returns, &places(), &plain(2)).0;
    let calls_of_f = edges.iter().find(|edge| (edge.caller, edge.callee) == (Some(F), G)).unwrap();
    assert_eq!((calls_of_f.calling, calls_of_f.evidence.sampled), (2, Some((1, 1))));
}

#[test]
fn a_body_visit_after_the_inner_return_preserves_the_inner_match() {
    // The outer f goes on after the recorded return of the inner f, then leaves unmarked.
    let visits = [0, 3, 1, 0, 2, 1, 3, 2];
    let returns = [(2, 3), (7, 3), (7, 0)];
    let edges = walk(&visits, &returns, &places(), &plain(2)).0;
    let calls_of_f = edges.iter().find(|edge| (edge.caller, edge.callee) == (Some(F), G)).unwrap();
    assert_eq!((calls_of_f.calling, calls_of_f.evidence.sampled), (2, Some((1, 1))));
}
