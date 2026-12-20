// compass: variance-authority.reach.story

use std::collections::BTreeMap;

use serde_json::json;

use super::*;
use crate::story_route_fixtures::{cart, drawn, region, route_of, route_over, said, stamped, story, strings, with};

fn remove_item() -> Rc<Place> {
    Rc::new(Place {
        file: Rc::from("src/cart.ts"),
        name: Rc::from("removeItem"),
        kind: Rc::from("function"),
        at: Rc::from("src/cart.ts#removeItem/entry"),
        lines: Some((12, 30)),
    })
}

fn arm(path: &str, at: &str, lines: (u32, u32), times: u64) -> Arm {
    Arm { path: Rc::from(path), at: Rc::from(at), lines: Some(lines), times }
}

fn token(step: &Step<Stop>) -> &Stop {
    match step {
        Step::Token(stop) => stop,
        Step::Repeat(..) => panic!("a loop where a stop was expected"),
    }
}

fn place_of(stop: &Stop) -> &Rc<Place> {
    match stop {
        Stop::Place { place, .. } => place,
        Stop::Loaded { .. } => panic!("a loaded stop where a place was expected"),
    }
}

/// Each untaken declaration's coordinate, with each arm's path, coordinate and lines.
fn untaken_of(route: &Route) -> Vec<(String, Vec<(String, String, Option<(u32, u32)>)>)> {
    route.untaken.iter().map(|one| (one.place.at.to_string(), one.arms.iter().map(|arm| (arm.path.to_string(), arm.at.to_string(), arm.lines)).collect())).collect()
}

#[test]
fn a_route_goes_through_declarations_with_a_loop_drawn_once_and_each_passs_arms_added_to_its_stop() {
    let route = route_of(&story(&[1, 2, 3, 4, 2, 4, 2, 3, 4], &[]));
    assert_eq!(drawn(&route.route), "(removeItem price)");
    let Step::Repeat(body, times) = &route.route[0] else { panic!("a loop") };
    assert_eq!(*times, 3);
    assert_eq!(
        token(&body[0]),
        &Stop::Place {
            place: remove_item(),
            entered: 1,
            arms: vec![
                arm("for#0/body", "src/cart.ts#removeItem/for#0/body", (18, 20), 3),
                arm("for#0/body/if#0/then", "src/cart.ts#removeItem/for#0/body/if#0/then", (19, 19), 2),
            ],
            said: None,
            time: None,
        }
    );
    let Stop::Place { place, entered, arms, .. } = token(&body[1]) else { panic!("a place") };
    assert_eq!((&*place.name, *entered, arms.len()), ("price", 3, 0));
}

#[test]
fn a_declaration_entered_again_without_leaving_it_is_one_stop_entered_twice() {
    let route = route_of(&story(&[4, 4, 1], &[]));
    let entries: Vec<(String, u64)> = route.route.iter().map(|step| match token(step) {
        Stop::Place { place, entered, .. } => (place.name.to_string(), *entered),
        Stop::Loaded { .. } => panic!("a place"),
    }).collect();
    assert_eq!(entries, [("price".to_owned(), 2), ("removeItem".to_owned(), 1)]);
}

#[test]
fn modules_evaluated_one_inside_another_are_one_stop_naming_each_file_once() {
    let route = route_of(&story(&[EVALUATING, 5 | EVALUATING, EVALUATING, 1], &[]));
    assert_eq!(drawn(&route.route), "loaded[src/cart.ts,src/format.ts] removeItem");
}

#[test]
fn the_times_of_the_passes_of_a_loop_that_loaded_a_module_each_time_round_add_up() {
    let told = stamped(with(story(&[EVALUATING, 1, EVALUATING, 1], &[]), json!({ "end": 12 })), &[0.0, 1.0, 4.0, 10.0]);
    let route = route_of(&told);
    let Step::Repeat(body, times) = &route.route[0] else { panic!("a loop") };
    assert_eq!((route.route.len(), *times), (1, 2));
    let Stop::Loaded { loaded, time, .. } = token(&body[0]) else { panic!("a loaded stop") };
    assert_eq!((strings(loaded), *time), (vec!["src/cart.ts".to_owned()], Some(Timing { at: 0.0, leg: Some(7.0), crossed: false })));
    let Stop::Place { place, time, .. } = token(&body[1]) else { panic!("a place") };
    assert_eq!((&*place.name, *time), ("removeItem", Some(Timing { at: 1.0, leg: Some(5.0), crossed: false })));
}

#[test]
fn a_module_the_recording_holds_no_regions_for_is_drawn_as_its_file_and_said_to_be() {
    let route = route_of(&story(&[1, 6, 1], &[]));
    assert_eq!(drawn(&route.route), "removeItem src/format.ts:top removeItem");
    assert_eq!(strings(&route.unresolved), ["src/format.ts"]);
    assert_eq!(strings(&route.files), ["src/cart.ts", "src/format.ts"]);
}

#[test]
fn what_ran_before_the_case_is_kept_apart_and_the_test_file_is_named_inside_the_checkout() {
    let route = route_of(&story(&[1], &[4]));
    assert_eq!((drawn(&route.before), drawn(&route.route), route.file.as_str()), ("price".to_owned(), "removeItem".to_owned(), "src/cart.test.ts"));
}

#[test]
fn a_case_that_reached_nothing_is_a_route_with_nowhere_on_it() {
    let route = route_of(&story(&[], &[]));
    assert!(route.route.is_empty());
    assert!(route.files.is_empty());
}

#[test]
fn the_arms_never_gone_into_are_named_leaving_out_one_inside_an_arm_listed() {
    let entry = "src/cart.ts#removeItem/entry".to_owned();
    assert_eq!(
        untaken_of(&route_of(&story(&[1, 4], &[]))),
        [(entry.clone(), vec![("for#0/body".to_owned(), "src/cart.ts#removeItem/for#0/body".to_owned(), Some((18, 20)))])]
    );
    assert_eq!(
        untaken_of(&route_of(&story(&[1, 2], &[]))),
        [(entry, vec![("for#0/body/if#0/then".to_owned(), "src/cart.ts#removeItem/for#0/body/if#0/then".to_owned(), Some((19, 19)))])]
    );
    assert_eq!(*route_of(&story(&[1, 4], &[])).untaken[0].place, *remove_item());
}

#[test]
fn what_was_said_goes_on_the_stop_the_case_was_at_and_what_came_before_any_stop_apart() {
    let told = with(story(&[1, 4, 1, 4], &[4]), json!({
        "beforeNotes": [[0, "eyes arrange"]],
        "notes": [[0, "eyes act"], [1, "price 1"], [3, "price 2"], [4, "done"]],
    }));
    let route = route_of(&told);
    assert_eq!((strings(&route.opening_before), strings(&route.opening_route)), (vec!["eyes arrange".to_owned()], vec!["eyes act".to_owned()]));
    // Two passes of removeItem, price fold into one, and the pass's lines are added in order.
    let Step::Repeat(body, 2) = &route.route[0] else { panic!("a loop round twice") };
    assert_eq!(route.route.len(), 1);
    assert_eq!((&*place_of(token(&body[0])).name, said(token(&body[0]))), ("removeItem", vec!["price 1".to_owned(), "price 2".to_owned()]));
    assert_eq!((&*place_of(token(&body[1])).name, said(token(&body[1]))), ("price", vec!["done".to_owned()]));
}

#[test]
fn each_test_line_is_said_where_the_case_was_in_order_with_what_was_said_and_a_hooks_as_a_hooks() {
    let lined = with(story(&[1, 4], &[4]), json!({
        "beforeLines": [[0, 2, 0, 1]],
        "notes": [[1, "price 1"], [1, "price 2"]],
        "lines": [[0, 5, 0], [1, 6, 0], [1, 7, 1]],
    }));
    let route = route_of(&lined);
    assert_eq!((strings(&route.opening_before), strings(&route.opening_route)), (vec!["hook line 2".to_owned()], vec!["test line 5".to_owned()]));
    assert_eq!(drawn(&route.route), "removeItem price");
    assert_eq!(said(token(&route.route[0])), ["test line 6", "price 1", "test line 7", "price 2"]);
}

#[test]
fn an_arm_taken_before_the_case_counts_as_taken_and_nothing_is_named_in_a_file_without_regions() {
    assert!(route_of(&story(&[1, 2, 6], &[3])).untaken.is_empty());
}

#[test]
fn two_declarations_of_one_name_are_two_stops_each_with_its_own_arms() {
    // Two `handle`s, as two methods of one name in two object literals are.
    let twins = vec![
        region("module", "", "module", 1, 20),
        region("function", "handle", "entry", 2, 6),
        region("branch", "handle", "if#0/then", 3, 3),
        region("function", "handle", "entry", 10, 14),
        region("branch", "handle", "if#0/then", 11, 11),
    ];
    let route = route_over(&story(&[1, 2, 3], &[]), twins, Drawing::Whole);
    let stops: Vec<(String, Option<(u32, u32)>, Vec<String>)> = route.route.iter().map(|step| match token(step) {
        Stop::Place { place, arms, .. } => (place.at.to_string(), place.lines, arms.iter().map(|arm| arm.at.to_string()).collect()),
        Stop::Loaded { .. } => panic!("a place"),
    }).collect();
    assert_eq!(stops, [
        ("src/cart.ts#handle/entry".to_owned(), Some((2, 6)), vec!["src/cart.ts#handle/if#0/then".to_owned()]),
        ("src/cart.ts#handle~2/entry".to_owned(), Some((10, 14)), vec![]),
    ]);
    assert_eq!(untaken_of(&route), [("src/cart.ts#handle~2/entry".to_owned(), vec![("if#0/then".to_owned(), "src/cart.ts#handle~2/if#0/then".to_owned(), Some((11, 11)))])]);
}

#[test]
fn where_the_case_moved_into_another_document_or_the_runner_is_said_and_the_documents_counted() {
    let paged = with(story(&[1, 4, 1], &[]), json!({
        "notes": [[2, "clicked"]],
        "lines": [[0, 5, 0]],
        "parts": [[0, 0, 1, 1], [1, 0, 1, 2], [2, 0, 0, 0], [2, 1, 1, 2]],
    }));
    let route = route_of(&paged);
    assert_eq!(strings(&route.opening_route), ["test line 5", "in document 1"]);
    assert!(route.opening_before.is_empty());
    assert_eq!(drawn(&route.route), "removeItem price removeItem");
    let heard: Vec<Vec<String>> = route.route.iter().map(|step| said(token(step))).collect();
    assert_eq!(heard, [vec!["in document 2"], vec!["in the runner", "clicked", "in document 2"], vec![]]);
    assert_eq!(route.documents, Some(2));
}

/// What each place said, as a reader of notes gathers it.
fn by_place(steps: &[Step<Stop>], out: &mut BTreeMap<String, Vec<String>>) {
    for step in steps {
        match step {
            Step::Repeat(body, _) => by_place(body, out),
            Step::Token(stop @ Stop::Place { place, .. }) => out.entry(place.at.to_string()).or_default().extend(said(stop)),
            Step::Token(Stop::Loaded { .. }) => {}
        }
    }
}

#[test]
fn drawn_for_what_was_said_it_is_each_places_notes_unfolded_in_order_then_each_other_place_visited() {
    // The module's top, then `removeItem` and `price` three times round, saying something at five of the stops.
    let told = with(story(&[0, 1, 4, 1, 4, 1, 4], &[]), json!({
        "notes": [[0, "opened"], [2, "handed a"], [3, "handed p1"], [4, "handed b"], [6, "handed c"], [7, "handed p3"]],
    }));
    let said_route = route_over(&told, cart(), Drawing::Said);
    assert_eq!(drawn(&said_route.route), "removeItem price removeItem removeItem price src/cart.ts:top");
    let full = route_of(&told);
    let (mut from_said, mut from_full) = (BTreeMap::new(), BTreeMap::new());
    by_place(&said_route.route, &mut from_said);
    by_place(&full.route, &mut from_full);
    assert_eq!(from_said, from_full);
    assert_eq!(strings(&said_route.opening_route), ["opened"]);
    let late = route_over(&with(story(&[], &[]), json!({ "notes": [[1, "late"]] })), cart(), Drawing::Said);
    assert_eq!(strings(&late.opening_route), ["late"]);
    assert_eq!((strings(&said_route.files), strings(&said_route.unresolved), untaken_of(&said_route)), (strings(&full.files), strings(&full.unresolved), untaken_of(&full)));
    // What was said while a module loaded stays on the file that loaded, and the module still counts as entered.
    let loading = with(story(&[5 | EVALUATING, 1], &[]), json!({ "notes": [[1, "loading"]] }));
    let loaded = route_over(&loading, cart(), Drawing::Said);
    assert_eq!(drawn(&loaded.route), "loaded[src/format.ts] removeItem");
    assert_eq!(said(token(&loaded.route[0])), ["loading"]);
    assert_eq!(strings(&loaded.files), strings(&route_of(&loading).files));
}

#[test]
fn the_project_the_case_ran_under_is_named_and_a_lost_page_said() {
    let route = route_of(&with(story(&[1], &[]), json!({ "project": "firefox", "lost": true })));
    assert_eq!((route.project.as_deref(), route.lost, route.documents), (Some("firefox"), Some(true), None));
}
