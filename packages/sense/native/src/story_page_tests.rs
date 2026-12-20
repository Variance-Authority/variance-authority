//! What a story says changed on the page, and `variance story --page` answering with it.

// compass: variance-authority.reach.story

use serde_json::{json, Value};

use super::*;
use crate::story_answer::StoryAsked;
use crate::story_answer_fixtures::*;
use crate::story_fold::Step;
use crate::story_route::Stop;

fn dialog_stop(name: &str, said: Option<&[&str]>) -> Step<Stop> {
    stop(place("src/app.test.tsx", name, 1, 9, "function"), 1, Vec::new(), said)
}

/// A case that opens a dialog and closes it, a line said before its first step.
fn dialog() -> Route {
    let mut route = route(
        Vec::new(),
        vec![
            dialog_stop("render", None),
            dialog_stop("Dialog", Some(&["test line 11", "dom + div role=\"dialog\" \"Confirm order\" in Dialog at commit 2", "dom + button \"Yes\" in Dialog at commit 2", "page +1 −0 nodes, 0 attributes, 0 text"])),
            dialog_stop("close", Some(&["test line 12", "dom @aria-busy main absent→\"true\"", "dom − div role=\"dialog\" \"Confirm order\" at commit 3", "page +0 −1 nodes, 1 attribute, 0 text"])),
        ],
        &["src/app.test.tsx"],
        0,
    );
    route.file = "src/app.test.tsx".into();
    route.name = "opens the dialog".into();
    route.opening_route = strings(&["test line 10", "dom + main \"Open\" in App at commit 1", "page +1 −0 nodes, 0 attributes, 0 text"]);
    route
}

fn found(route: &Route, pattern: &str) -> Value {
    page_json(route, pattern)["found"].clone()
}

#[test]
fn finds_each_change_a_pattern_matches_as_appeared_disappeared_or_changed_at_its_step_test_line_and_commit() {
    let answer = page_json(&dialog(), "role=\"dialog\"");
    assert_eq!(answer["searched"], 5);
    assert_eq!(
        answer["found"],
        json!([
            { "kind": "appeared", "step": 2, "line": 11, "commit": 2, "change": "+ div role=\"dialog\" \"Confirm order\" in Dialog" },
            { "kind": "disappeared", "step": 3, "line": 12, "commit": 3, "change": "− div role=\"dialog\" \"Confirm order\"" },
        ])
    );
    assert_eq!(found(&dialog(), "aria-busy"), json!([{ "kind": "changed", "step": 3, "line": 12, "change": "@aria-busy main absent→\"true\"" }]));
}

#[test]
fn places_what_changed_before_the_first_step_on_the_line_that_made_it_with_no_step() {
    assert_eq!(found(&dialog(), "+ main"), json!([{ "kind": "appeared", "line": 10, "commit": 1, "change": "+ main \"Open\" in App" }]));
}

#[test]
fn finds_what_a_case_changed_when_it_reached_no_step_at_all() {
    let mut route = dialog();
    route.route = Vec::new();
    let answer = page_json(&route, "main");
    assert_eq!(answer["searched"], 1);
    assert_eq!(answer["found"], json!([{ "kind": "appeared", "line": 10, "commit": 1, "change": "+ main \"Open\" in App" }]));
}

#[test]
fn finds_nothing_for_a_pattern_no_change_holds_and_still_counts_the_changes_it_searched() {
    let answer = page_json(&dialog(), "toast");
    assert_eq!((&answer["searched"], &answer["found"]), (&json!(5), &json!([])));
}

#[test]
fn matches_a_pattern_as_whole_words_so_a_row_is_not_found_by_a_longer_name_that_starts_like_it() {
    let mut big = dialog();
    big.opening_route = std::iter::once("test line 10".to_owned())
        .chain((0..2000).map(|at| format!("dom + li \"Item C{at}\" in List at commit 1")))
        .map(|line| std::rc::Rc::from(line.as_str()))
        .collect();
    big.route = vec![dialog_stop("remove", Some(&["test line 14", "dom − li \"Item C3\" in List at commit 2", "dom − li \"Item C30\" in List at commit 2"]))];
    assert_eq!(
        found(&big, "Item C3"),
        json!([
            { "kind": "appeared", "line": 10, "commit": 1, "change": "+ li \"Item C3\" in List" },
            { "kind": "disappeared", "step": 1, "line": 14, "commit": 2, "change": "− li \"Item C3\" in List" },
        ])
    );
    // An end of the pattern that is a mark is matched where it stands.
    assert_eq!(found(&dialog(), "role=\"dia"), json!([]));
    assert_eq!(found(&dialog(), "dialog\"").as_array().unwrap().len(), 2);
}

fn page(pattern: &str) -> StoryAsked {
    StoryAsked { page: Some(pattern.to_owned()), ..asked() }
}

fn paged() -> Route {
    cart_with(vec![
        said_at("src/cart.ts", "Cart/open", 1, 9, &["test line 11", "dom + div role=\"dialog\" \"Confirm\" in Dialog at commit 2", "page +1 −0 nodes, 0 attributes, 0 text"]),
        said_at("src/cart.ts", "Cart/close", 10, 19, &["test line 12", "dom − div role=\"dialog\" \"Confirm\"", "dom − li \"Item C3\"", "page +0 −2 nodes, 0 attributes, 0 text"]),
    ])
}

#[test]
fn answers_page_with_one_row_per_change_the_pattern_matches_at_its_step_test_line_and_commit_and_nothing_else() {
    assert_eq!(
        told(&paged(), page("role=\"dialog\"")),
        [
            "story  src/cart.test.ts > cart > removes the last item",
            "  goes through 5 files in 3 steps",
            "  another test's work ran in the middle of this one twice, and is left out",
            "  2 of 3 changes to the page hold `role=\"dialog\"`; open a step with --around <step>",
            "  appeared     step 2  line 11  commit 2  + div role=\"dialog\" \"Confirm\" in Dialog",
            "  disappeared  step 3  line 12            − div role=\"dialog\" \"Confirm\"",
            "",
        ]
        .join("\n")
    );
    let none = told(&paged(), page("toast"));
    assert!(none.contains("\n  no node holding `toast` was added, removed or changed: the story says 3 changes to the page\n"), "{none}");
    let answer = json(&paged(), page("Item C3"), &Default::default());
    assert_eq!(answer["page"]["pattern"], "Item C3");
    assert_eq!(answer["page"]["searched"], 3);
    assert_eq!(answer["page"]["found"], json!([{ "kind": "disappeared", "step": 3, "line": 12, "change": "− li \"Item C3\"" }]));
    // A line that changed the page keeps its count; the changes themselves are --page's to read.
    let read = told(&paged(), asked());
    assert!(read.contains("» page +0 −2 nodes"), "{read}");
    assert!(!read.contains("» dom "), "{read}");
}

fn appeared(text: &str) -> Vec<&str> {
    lines(text).into_iter().filter(|line| line.starts_with("  appeared")).collect()
}

#[test]
fn keeps_the_rows_page_prints_under_a_cap_however_many_changes_match_and_counts_the_rest() {
    let rows: Vec<String> = std::iter::once("test line 14".to_owned()).chain((0..2000).map(|at| format!("dom + li \"Item C{at}\" in List at commit 1"))).collect();
    let said: Vec<&str> = rows.iter().map(String::as_str).collect();
    let big = cart_with(vec![said_at("src/cart.ts", "Cart/fill", 1, 9, &said)]);
    let text = told(&big, page("Item"));
    assert_eq!(appeared(&text).len(), PAGE_ROWS);
    assert!(text.contains(&format!("  and {} more; narrow the pattern\n", 2000 - PAGE_ROWS)), "{text}");
    assert_eq!(appeared(&told(&big, page("Item C1999\""))), ["  appeared  step 2  line 14  commit 1  + li \"Item C1999\" in List"]);
}

#[test]
fn says_a_change_a_hook_made_stood_on_a_hook_line_and_names_no_line_for_one_made_before_any_line_opened() {
    let hooked = cart_with(vec![
        said_at("src/cart.ts", "Cart/mount", 1, 9, &["dom + main \"Cart\""]),
        said_at("src/cart.ts", "Cart/reset", 10, 19, &["hook line 4", "dom − main \"Cart\""]),
    ]);
    let text = told(&hooked, page("Cart"));
    let rows: Vec<&str> = lines(&text).into_iter().filter(|line| line.starts_with("  appeared") || line.starts_with("  disappeared")).collect();
    assert_eq!(rows, ["  appeared     step 2               + main \"Cart\"", "  disappeared  step 3  hook line 4  − main \"Cart\""]);
}

#[test]
fn says_a_search_found_nothing_among_what_was_kept_when_the_page_wrote_more_than_the_story_kept() {
    let said = ["test line 12", "dom − li \"Item C3\"", "dom + li \"Item C4\"", "dom − div", "page +1 −2 nodes, 0 attributes, 0 text"];
    let mut big = cart_with(vec![said_at("src/cart.ts", "Cart/close", 1, 9, &said)]);
    big.unnoted = 12;
    let text = told(&big, page("toast"));
    assert!(
        text.contains("  no node holding `toast` was added, removed or changed among the 3 changes the story kept; 12 later lines are not on this route, so it may be among them\n"),
        "{text}"
    );
    let answer = json(&big, page("toast"), &Default::default());
    assert_eq!((&answer["unnoted"], &answer["page"]["searched"], &answer["page"]["found"]), (&json!(12), &json!(3), &json!([])));
}
