//! `variance story --format json`: the reading, its level and what it was read from.

// compass: variance-authority.reach.story

use serde_json::{json, Value};

use super::tests::{shown_in_documents, unmatched, UNMATCHED};
use super::*;
use crate::story_answer_fixtures::*;

fn cart_json(asked: StoryAsked) -> Value {
    json(&cart(), asked, &FxHashMap::default())
}

/// `place` as the json names it.
fn place_of(file: &str, name: &str, at: &str, start: u32, end: u32, kind: &str) -> Value {
    json!({ "file": file, "name": name, "kind": kind, "at": at, "startLine": start, "endLine": end })
}

#[test]
fn gives_what_a_declaration_never_went_into_only_at_the_levels_that_draw_steps() {
    let mut steps = cart_steps();
    steps.push(remove_item_stop());
    let mut again = cart_with(steps);
    again.untaken = vec![remove_item_untaken()];
    let remove = place_of("src/cart.ts", "Cart/removeItem", "src/cart.ts#Cart/removeItem/entry", 12, 30, "function");
    assert_eq!(
        json(&again, asked(), &FxHashMap::default())["untaken"],
        json!([{
            "place": remove,
            "arms": [
                { "path": "if#0/else", "at": "src/cart.ts#Cart/removeItem/if#0/else", "startLine": 17, "endLine": 17 },
                { "path": "for#0/after", "at": "src/cart.ts#Cart/removeItem/for#0/after", "startLine": 24, "endLine": 29 },
            ],
        }])
    );

    let mut steps = vec![remove_item_stop()];
    steps.extend(parts("src/a.ts", 150, 0));
    steps.extend(parts("src/b.ts", 150, 150));
    let mut long = cart_with(steps);
    long.untaken = vec![remove_item_untaken()];
    assert!(json(&long, asked(), &FxHashMap::default()).get("untaken").is_none());
}

#[test]
fn opens_a_package_with_package_and_picks_the_level_again_inside_what_it_opened() {
    let opened = json(&app(), StoryAsked { package: Some("@acme/ui".into()), ..asked() }, &app_packages());
    assert_eq!(opened["package"], "app");
    assert_eq!(opened["reading"]["level"], "files");
    assert_eq!(opened["finer"]["level"], "declarations");
    let homes: Vec<&Value> = opened["reading"]["files"].as_array().unwrap().iter().map(|file| &file["package"]).collect();
    assert_eq!(homes, [&json!("app"), &json!("@acme/ui")]);

    // Back and forth into three hundred files of the design system fits no level finer than its packages.
    let steps = (0..300).flat_map(|at| [self::at("src/app.ts", "render", 1, 9), self::at(&format!("ui/src/part{at}.ts"), "part", 1, 1)]).collect();
    let mut wide = app();
    wide.route = steps;
    let mut homes = app_packages();
    for at in 0..300 {
        homes.insert(format!("ui/src/part{at}.ts").into(), "@acme/ui".into());
    }
    assert_eq!(
        json(&wide, asked(), &homes)["reading"],
        json!({
            "level": "packages",
            "packages": [
                { "package": "app", "own": true, "files": 1, "steps": (0..300).map(|at| 1 + 2 * at).collect::<Vec<u64>>() },
                { "package": "@acme/ui", "own": false, "files": 300, "steps": (0..300).map(|at| 2 + 2 * at).collect::<Vec<u64>>() },
            ],
        })
    );
}

#[test]
fn says_which_side_a_reading_drawn_alone_has_nothing_to_compare_with() {
    let answer = cart_json(StoryAsked { reading: Some(unmatched()), ..asked() });
    assert_eq!(answer["readings"], 2.0);
    assert_eq!(answer["unmatched"], UNMATCHED);
}

#[test]
fn names_the_project_a_page_gone_and_the_page_documents() {
    let answer = json(&shown_in_documents(), asked(), &FxHashMap::default());
    assert_eq!((&answer["project"], &answer["lost"], &answer["documents"]), (&json!("webkit"), &json!(true), &json!(2)));
}

#[test]
fn gives_the_reading_its_level_and_the_numbered_steps() {
    let remove = place_of("src/cart.ts", "Cart/removeItem", "src/cart.ts#Cart/removeItem/entry", 12, 30, "function");
    let arms = json!([
        { "path": "if#0/then", "at": "src/cart.ts#Cart/removeItem/if#0/then", "startLine": 14, "endLine": 16, "times": 1 },
        { "path": "for#0/body", "at": "src/cart.ts#Cart/removeItem/for#0/body", "startLine": 18, "endLine": 22, "times": 40 },
    ]);
    assert_eq!(
        cart_json(StoryAsked { around: Some(5.0), ..asked() }),
        json!({
            "file": "src/cart.test.ts",
            "name": "cart > removes the last item",
            "files": CART_FILES,
            "unresolved": [],
            "untaped": 0,
            "interleaved": 2,
            "steps": 5,
            "reading": {
                "level": "every step",
                "lines": [
                    { "gap": [1, 1], "depth": 0 },
                    { "step": 2, "depth": 0, "before": false, "loaded": ["src/cart.ts", "src/price.ts", "src/format.ts", "src/tax.ts"] },
                    { "step": 3, "depth": 0, "before": false, "place": remove, "entered": 1, "arms": arms },
                    { "repeats": 40, "steps": [4, 5], "depth": 0, "before": false },
                    { "step": 4, "depth": 1, "before": false, "place": place_of("src/price.ts", "applyTier", "src/price.ts#applyTier/entry", 6, 8, "function"), "entered": 40, "arms": [] },
                    { "step": 5, "depth": 1, "before": false, "place": place_of("src/format.ts", "", "src/format.ts#module", 1, 1, "module"), "entered": 1, "arms": [] },
                ],
            },
        })
    );
    // A hundred declarations visited three times over is three hundred steps, and a hundred places.
    let long = cart_with((0..3).flat_map(|_| parts("src/a.ts", 100, 0)).collect());
    let mut long = long;
    long.before = Vec::new();
    let answer = json(&long, asked(), &FxHashMap::default());
    assert_eq!(answer["reading"]["level"], "declarations");
    assert_eq!(answer["reading"]["visits"][0]["file"], "src/a.ts");
    assert_eq!(answer["finer"], json!({ "level": "every step", "characters": 7597 }));
}

#[test]
fn names_a_block_the_record_holds_no_end_line_for_as_ending_at_minus_one_as_the_record_column_reads() {
    // The record's `no_line` is 0, and the column the TypeScript read gave such an end as -1.
    let route = cart_with(vec![at("src/a.ts", "open", 5, 0)]);
    let whole = || StoryAsked { whole: Some(true), ..asked() };
    let read = json(&route, whole(), &FxHashMap::default());
    let step = read["reading"]["lines"].as_array().unwrap().iter().find(|line| line["place"]["name"] == "open").expect("the step").clone();
    assert_eq!(step["place"]["endLine"], json!(-1));
    assert!(told(&route, whole()).contains("a.ts:5--1"), "{}", told(&route, whole()));
}
