// compass: variance-authority.reach.story

use serde_json::json;

use super::*;
use crate::story_route_fixtures::{route_of, story, with};

fn rows(told: &StoryHanded) -> Vec<(String, Vec<String>)> {
    told.handed.iter().map(|at| (at.key.clone(), at.notes.clone())).collect()
}

#[test]
fn each_place_stopped_at_is_keyed_by_file_name_and_start_line_with_only_its_handed_and_returned_notes() {
    let told = with(story(&[1, 4], &[]), json!({ "notes": [[1, "handed item=1"], [1, "said aloud"], [2, "returned 3"], [2, "handed-ish"]] }));
    let handed = handed_of(&route_of(&told));
    assert_eq!(rows(&handed), [
        ("src/cart.ts\0removeItem\012".to_owned(), vec!["handed item=1".to_owned()]),
        ("src/cart.ts\0price\032".to_owned(), vec!["returned 3".to_owned()]),
    ]);
    assert!(handed.unordered.is_empty());
    assert!(!handed.partial && !handed.pages);
}

#[test]
fn a_place_with_no_lines_is_keyed_with_an_undefined_start() {
    let handed = handed_of(&route_of(&story(&[1, 6], &[])));
    assert_eq!(rows(&handed), [("src/cart.ts\0removeItem\012".to_owned(), vec![]), ("src/format.ts\0\0undefined".to_owned(), vec![])]);
}

#[test]
fn a_place_stopped_at_twice_inside_one_folded_loop_is_unordered() {
    // removeItem, price, removeItem, format's top, twice round: removeItem is at two steps of the loop, price at one.
    let told = with(story(&[1, 4, 1, 6, 1, 4, 1, 6], &[]), json!({ "notes": [[1, "handed a"], [3, "handed b"], [5, "handed c"], [7, "handed d"]] }));
    let route = route_of(&told);
    assert_eq!(crate::story_route_fixtures::drawn(&route.route), "(removeItem price removeItem src/format.ts:top)");
    let handed = handed_of(&route);
    assert_eq!(handed.unordered, ["src/cart.ts\0removeItem\012"]);
    // The fold gathers the notes step by step: the first step's from both passes, then the third step's.
    assert_eq!(handed.handed[0].notes, ["handed a", "handed c", "handed b", "handed d"]);
}

#[test]
fn a_story_is_partial_when_it_lost_visits_notes_or_a_page_and_paged_when_it_ran_in_two_documents() {
    let partial = |fields| handed_of(&route_of(&with(story(&[1], &[]), fields))).partial;
    assert!(partial(json!({ "untaped": 1 })));
    assert!(partial(json!({ "unnoted": 1 })));
    assert!(partial(json!({ "lost": true })));
    assert!(!partial(json!({ "lost": false })));
    let paged = with(story(&[1, 4], &[]), json!({ "parts": [[0, 0, 1, 1], [1, 0, 1, 2]] }));
    assert!(handed_of(&route_of(&paged)).pages);
}
