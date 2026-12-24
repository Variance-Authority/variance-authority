//! A file the sides ran at two texts of.

use serde_json::json;

use super::fixtures::*;
use crate::story_places::Region;

#[test]
fn one_region_meets_across_two_texts_of_its_file_as_a_reading_from_before_an_edit_meets_one_after_it() {
    // The edit added a helper above `removeItem`: every ordinal after it moved, and the module holds a region more, but
    // the arm each side took is the same arm.
    let mut edited: Vec<Region> = vec![cart()[0].clone(), region("function", "round", "entry", 2, 4)];
    edited.extend(cart()[1..].iter().map(|each| Region { lines: each.lines.map(|(start, end)| (start + 4, end + 4)), ..each.clone() }));
    let after = |visits: &[i32]| over(&[("src/cart.ts@1f", 6), ("src/format.ts", 2)], &["src/cart.ts", "src/format.ts"], vec![Some(edited.clone()), None], visits, &[], true);
    let comparison = compared(vec![
        passed(vec![reading(&[1, 2, 3, 4], &[], false), reading(&[1, 2, 3, 4], &[], false)]),
        threw(vec![after(&[2, 3, 4, 5]), after(&[2, 3, 4, 5])]),
    ]);
    assert_eq!((&comparison["only"], &comparison["orders"], &comparison["leftOut"]), (&json!([]), &json!([]), &json!([])));
}

#[test]
fn no_region_is_listed_of_a_file_whose_text_before_an_edit_the_record_cannot_name_and_the_file_is_named() {
    // The record holds `cart.ts` at the text after the edit only: the readings before it ran a text whose regions nobody
    // can name, so nothing says which of them is `removeItem`, and none of them is a difference.
    let before = |visits: &[i32]| over(&[("src/cart.ts@0a", 5), ("src/format.ts", 2)], &["src/cart.ts", "src/format.ts"], vec![None, None], visits, &[], false);
    let comparison = compared(vec![
        passed(vec![before(&[1, 2, 3, 4, 5]), before(&[1, 2, 3, 4, 5])]),
        threw(vec![reading(&[1, 2, 3, 4, 6], &[], true), reading(&[1, 2, 3, 4, 6], &[], true)]),
    ]);
    let only = comparison["only"].as_array().unwrap();
    assert_eq!(only.len(), 2);
    for (only, (sides, path)) in only.iter().zip([("passed", "region 0"), ("threw", "region 1")]) {
        assert_eq!((&only["sides"], &only["said"], only["places"].as_array().unwrap().len()), (&json!([sides]), &json!([]), 1));
        assert_eq!((&only["places"][0]["place"]["file"], &only["places"][0]["path"]), (&json!("src/format.ts"), &json!(path)));
    }
    assert_eq!(comparison["orders"], json!([]));
    assert_eq!(comparison["leftOut"], json!(["src/cart.ts"]));
}

#[test]
fn no_region_is_listed_of_a_file_every_reading_ran_at_two_texts_of_one_the_record_cannot_name() {
    // Both sides loaded `cart.ts` before the edit and after it: one entered a function in the text before, the other
    // its counterpart in the text after.
    let both = |visits: &[i32], stopped: bool| over(&[("src/cart.ts@0a", 5), ("src/cart.ts@1f", 5)], &["src/cart.ts", "src/cart.ts"], vec![None, Some(cart())], visits, &[], stopped);
    let comparison = compared(vec![passed(vec![both(&[0, 1, 5], false), both(&[0, 1, 5], false)]), threw(vec![both(&[0, 5, 6], true), both(&[0, 5, 6], true)])]);
    assert_eq!(comparison["only"], json!([]));
    assert_eq!(comparison["leftOut"], json!(["src/cart.ts"]));
}

#[test]
fn no_guards_value_is_listed_named_by_its_place_in_a_left_out_file_and_still_one_in_a_file_it_keeps() {
    // Only the text after the edit has a guard in `cart.ts`: its value is named by a line and column the text before has
    // no counterpart for.
    let both = |said: &[(u32, &str)], stopped: bool| {
        over(&[("src/cart.ts@0a", 5), ("src/cart.ts@1f", 5), ("src/format.ts", 2)], &["src/cart.ts", "src/cart.ts", "src/format.ts"], vec![None, Some(cart()), None], &[0, 6, 10], said, stopped)
    };
    let after = || both(&[(2, "returned base@4:9=1"), (3, "returned size@2:3=2")], true);
    let comparison = compared(vec![passed(vec![both(&[], false), both(&[], false)]), threw(vec![after(), after()])]);
    assert_eq!(comparison["only"], json!([{ "sides": ["threw"], "places": [], "said": ["returned size@2:3=2"] }]));
    assert_eq!(comparison["leftOut"], json!(["src/cart.ts"]));
}

#[test]
fn no_moment_of_a_left_out_file_is_ordered_its_loading_included() {
    // Each side loaded `cart.ts` at its own text, one the record cannot name, and said the same line before it on one
    // side and after it on the other.
    let at = |text: &str, said: &[(u32, &str)], stopped: bool| {
        let regions = vec![(text != "0a").then(cart), None];
        over(&[(&format!("src/cart.ts@{text}"), 5), ("src/format.ts", 2)], &["src/cart.ts", "src/format.ts"], regions, &[EVALUATING | 1], said, stopped)
    };
    let comparison = compared(vec![
        passed(vec![at("0a", &[(1, "ready")], false), at("0a", &[(1, "ready")], false)]),
        threw(vec![at("1f", &[(0, "ready")], true), at("1f", &[(0, "ready")], true)]),
    ]);
    assert_eq!(comparison["leftOut"], json!(["src/cart.ts"]));
    assert_eq!(comparison["orders"], json!([]));
}

#[test]
fn no_file_is_left_out_when_every_reading_ran_one_text_of_it() {
    assert_eq!(compared(vec![passed(vec![reading(&[1, 4], &[], false)]), threw(vec![reading(&[4, 1], &[], true)])])["leftOut"], json!([]));
}

#[test]
fn no_file_is_left_out_when_one_reading_probed_a_text_another_only_marked_as_loaded_or_ran_it_at_two_texts_the_record_names() {
    let read = |ids: &[&str], stopped: bool| {
        let rows: Vec<(&str, u32)> = ids.iter().map(|id| (*id, 5)).collect();
        let visits: Vec<i32> = (0..ids.len() as i32).map(|row| row * 5 + 1).collect();
        over(&rows, &vec!["src/cart.ts"; ids.len()], ids.iter().map(|_| Some(cart())).collect(), &visits, &[], stopped)
    };
    let marked = compared(vec![
        passed(vec![read(&["src/cart.ts@0a"], false), read(&["src/cart.ts@0a"], false)]),
        threw(vec![read(&["src/cart.ts@~0a"], true), read(&["src/cart.ts@~0a"], true)]),
    ]);
    assert_eq!(marked["leftOut"], json!([]));
    let named = compared(vec![
        passed(vec![read(&["src/cart.ts@0a", "src/cart.ts@1f"], false), read(&["src/cart.ts@1f", "src/cart.ts@0a"], false)]),
        threw(vec![read(&["src/cart.ts@0a", "src/cart.ts@1f"], true), read(&["src/cart.ts@0a", "src/cart.ts@1f"], true)]),
    ]);
    assert_eq!(named["leftOut"], json!([]));
}

#[test]
fn no_file_is_left_out_when_one_reading_loaded_the_text_another_ran_as_a_string() {
    // A string has no regions of the file for the record to name.
    let shown = |stopped: bool| over(&[("src/cart.ts@=0a", 1)], &["src/cart.ts"], vec![None], &[1], &[], stopped);
    let ran = |stopped: bool| over(&[("src/cart.ts@0a", 5)], &["src/cart.ts"], vec![Some(cart())], &[1], &[], stopped);
    let comparison = compared(vec![passed(vec![ran(false), ran(false)]), threw(vec![shown(true), shown(true)])]);
    assert_eq!(comparison["leftOut"], json!([]));
}
