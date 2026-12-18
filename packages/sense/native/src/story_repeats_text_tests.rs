//! The loops whose rounds did the same again, named through the record and told by `variance story --repeats`.

// compass: variance-authority.reach.story

use serde_json::json;

use super::*;
use crate::story_answer::StoryAsked;
use crate::story_answer_fixtures::*;

fn region(kind: &str, name: &str, path: &str, lines: Option<(u32, u32)>) -> Region {
    Region { kind: Rc::from(kind), name: Rc::from(name), path: Rc::from(path), lines }
}

/// `cart.ts`, by ordinal: a function with a loop, and one that hands a callback to `map`.
fn cart_regions() -> Vec<Region> {
    vec![
        region("module", "", "module", Some((1, 60))),
        region("function", "total", "entry", Some((10, 20))),
        region("loop", "total", "for#0/body", Some((12, 15))),
        region("function", "labels", "entry", None),
        region("function", "labels/map.arg0", "entry", None),
    ]
}

fn repeated(row: u32, ordinal: u32, again: u32) -> RepeatedLoop {
    RepeatedLoop { row, ordinal, rounds: 2, same: again, again: f64::from(again), fewest: again, most: again }
}

#[test]
fn names_each_by_its_coordinate_its_declaration_and_its_lines_the_most_made_again_first() {
    let told = told_of(vec![repeated(0, 2, 2), repeated(0, 4, 3)], &strings(&["src/cart.ts"]), &[Some(cart_regions())]);
    assert_eq!(
        repeats_json(&told)["found"],
        json!([
            { "at": "src/cart.ts#labels/map.arg0/entry", "file": "src/cart.ts", "name": "labels/map.arg0", "rounds": 2, "same": 3, "again": 3, "fewest": 3, "most": 3 },
            { "at": "src/cart.ts#total/for#0/body", "file": "src/cart.ts", "name": "total", "startLine": 12, "endLine": 15, "rounds": 2, "same": 2, "again": 2, "fewest": 2, "most": 2 },
        ])
    );
}

#[test]
fn puts_loops_made_again_as_much_in_the_order_of_their_coordinates() {
    let told = told_of(vec![repeated(1, 2, 2), repeated(0, 2, 2)], &strings(&["src/z.ts", "src/a.ts"]), &[Some(cart_regions()), Some(cart_regions())]);
    assert_eq!(told.iter().map(|row| &*row.at).collect::<Vec<_>>(), ["src/a.ts#total/for#0/body", "src/z.ts#total/for#0/body"]);
}

fn rounds(at: &str, name: &str, rounds: u32, same: u32, again: f64, fewest: u32, most: u32) -> RepeatedRounds {
    RepeatedRounds { at: Rc::from(at), file: Rc::from("src/cart.ts"), name: Rc::from(name), lines: Some((18, 22)), rounds, same, again, fewest, most }
}

fn three() -> Vec<RepeatedRounds> {
    vec![
        rounds("src/cart.ts#Cart/removeItem/for#0/body", "Cart/removeItem", 3, 2760, 5520.0, 3002, 3032),
        rounds("src/cart.ts#Cart/labels/map.arg0/entry", "Cart/labels/map.arg0", 2, 4, 4.0, 4, 4),
        rounds("src/cart.ts#next/while#0/body", "next", 2, 2, 2.0, 2, 2),
    ]
}

fn repeats(asked: StoryAsked, repeats: &[RepeatedRounds]) -> String {
    told_with(&cart(), &StoryAsked { repeats: Some(true), ..asked }, &Default::default(), Some(repeats)).expect("answered")
}

#[test]
fn answers_repeats_with_one_row_per_loop_the_visits_made_again_first_and_says_the_same_visits_are_not_the_same_input() {
    let limit = format!("  {ROUND_LIMIT}");
    assert_eq!(
        repeats(asked(), &three()),
        joined(&[
            &HEAD,
            &[
                "  3 loops and callbacks made some of the same visits in every round, the most made again first;",
                "  the same visits are not the same input, so read one before you change it",
                &limit,
                "  again 5520  3 rounds, 2760 visits the same in each, of 3002-3032  src/cart.ts:18-22  Cart/removeItem, for",
                "  again    4  2 rounds,    4 visits the same in each, of 4          src/cart.ts:18-22  Cart/labels/map.arg0",
                "  again    2  2 rounds,    2 visits the same in each, of 2          src/cart.ts:18-22  next, while",
                "",
            ],
        ])
    );
    let answer: serde_json::Value = serde_json::from_str(&repeats(StoryAsked { json: true, ..asked() }, &three())).unwrap();
    assert_eq!(answer["steps"], 5);
    assert_eq!(answer["repeats"]["loops"], 3);
    assert_eq!(answer["repeats"]["limit"], ROUND_LIMIT);
    let at = |row: usize| answer["repeats"]["found"][row].clone();
    assert_eq!(
        at(0),
        json!({ "at": "src/cart.ts#Cart/removeItem/for#0/body", "file": "src/cart.ts", "name": "Cart/removeItem", "startLine": 18, "endLine": 22, "rounds": 3, "same": 2760, "again": 5520, "fewest": 3002, "most": 3032 })
    );
    assert_eq!((at(1)["name"].clone(), at(2)["name"].clone()), (json!("Cart/labels/map.arg0"), json!("next")));

    let none = repeats(asked(), &[]);
    assert!(none.contains("\n  no loop, and no function written in a call, made the same visits again in every round\n"), "{none}");
    let many: Vec<RepeatedRounds> =
        (0..70).map(|at| rounds(&format!("src/cart.ts#f{at}/for#0/body"), &format!("f{at}"), 3, 2760, 5520.0, 3002, 3032)).collect();
    let text = repeats(asked(), &many);
    assert!(text.encode_utf16().count() < 5000, "{text}");
    assert!(text.contains("\n  and 50 more, each made again no more often\n"), "{text}");
}

#[test]
fn draws_a_loop_the_record_holds_no_end_line_for_as_ending_at_minus_one_in_text_as_in_json() {
    let open = RepeatedRounds { lines: Some((18, 0)), ..rounds("src/cart.ts#next/while#0/body", "next", 2, 2, 2.0, 2, 2) };
    assert!(repeats(asked(), std::slice::from_ref(&open)).contains("src/cart.ts:18--1"), "{}", repeats(asked(), std::slice::from_ref(&open)));
    assert_eq!(repeats_json(&[open])["found"][0]["endLine"], json!(-1));
}
