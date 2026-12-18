//! `variance story` told as text: a route drawn step by step, at the level that fits, and narrowed a part at a time.

// compass: variance-authority.reach.story

use super::*;
use crate::story_answer_fixtures::*;
use crate::story_route::Untaken;

/// 2026-09-27T12:00:00.000Z.
const WRITTEN: f64 = 1_790_510_400_000.0;

#[test]
fn names_the_files_it_drew_as_the_file_alone_and_what_it_lacks_for_them_with_nothing_to_run() {
    let mut route = cart();
    route.unresolved = strings(&["src/tax.ts"]);
    let text = told(&route, asked());
    assert!(text.contains("\n  1 file is drawn as the file alone: the recording holds no regions for it at this text\n"), "{text}");
    assert!(!text.contains("next run") && !text.contains("run of the suite"), "{text}");
}

#[test]
fn reads_a_short_route_step_by_step_with_the_arms_each_stop_went_into_and_how_many_times_a_loop_went_round() {
    assert_eq!(
        told(&cart(), asked()),
        joined(&[
            &HEAD,
            &KEY,
            &FILES,
            &[
                "  before the test",
                "  1  beforeEach.arg0  cart.test.ts:3-8",
                "  the test",
                "  2  loaded 4 files: cart.ts, price.ts, format.ts, and 1 more",
                "  3  Cart/removeItem  cart.ts:12-30",
                "       if 14  then ×1",
                "       for 18 ×40",
                "     steps 4-5 ran 40 times in all:",
                "  4    applyTier  price.ts:6-8 ×40",
                "  5    (top level)  format.ts:1",
                "",
            ],
        ])
    );
}

#[test]
fn draws_what_a_declaration_never_went_into_beside_the_arms_it_took_at_every_step_and_only_at_the_levels_that_draw_steps() {
    let mut steps = cart_steps();
    steps.push(remove_item_stop());
    let mut again = cart_with(steps);
    again.untaken = vec![remove_item_untaken()];
    let text = told(&again, asked());
    // The code after the loop is not drawn: going on past a construct is what it does.
    assert_eq!(from(&text, "  6  Cart/removeItem  cart.ts:12-30"), ["  6  Cart/removeItem  cart.ts:12-30", "       if 14  then ×1  else ✗", "       for 18 ×40", ""]);
    assert!(lines(&text).contains(&"       if 14  then ×1  else ✗"));

    let mut steps = vec![remove_item_stop()];
    steps.extend(parts("src/a.ts", 150, 0));
    steps.extend(parts("src/b.ts", 150, 150));
    let mut long = cart_with(steps);
    long.untaken = vec![remove_item_untaken()];
    assert!(!told(&long, asked()).contains('✗'));
}

#[test]
fn names_an_if_by_the_line_its_then_starts_on_at_a_step_that_draws_only_its_implicit_else() {
    // `checkout` awaits before its `if`, so step 1 goes no further than the await and step 3 comes back to take the
    // `then`; the `else` it never takes is the region an absent `else` is given, on the line the `if` ends.
    let checkout = place("src/checkout.ts", "checkout", 10, 16, "function");
    let then = arm(&checkout, "if#0/then", 13, 15, 1);
    let mut route = route(
        Vec::new(),
        vec![stop(checkout.clone(), 1, Vec::new(), None), at("src/save.ts", "save", 1, 3), stop(checkout.clone(), 0, vec![then], None)],
        &["src/checkout.ts", "src/save.ts"],
        0,
    );
    route.untaken = vec![Untaken { place: checkout.clone(), arms: vec![arm(&checkout, "if#0/else", 15, 15, 0)] }];
    assert_eq!(
        from(&told(&route, asked()), "  1  checkout  checkout.ts:10-16"),
        ["  1  checkout  checkout.ts:10-16", "       if 13  else ✗", "  2  save  save.ts:1-3", "  3  checkout  checkout.ts:10-16", "       if 13  then ×1  else ✗", ""]
    );
}

#[test]
fn draws_two_declarations_of_one_name_in_a_file_each_with_the_arms_it_never_went_into() {
    let first = placed_at("src/route.ts", "handle", "src/route.ts#handle/entry", 1, 5, "function");
    let second = placed_at("src/route.ts", "handle", "src/route.ts#handle~2/entry", 7, 11, "function");
    let mut route = route(Vec::new(), vec![stop(first.clone(), 1, Vec::new(), None), stop(second.clone(), 1, Vec::new(), None)], &["src/route.ts"], 0);
    route.untaken = vec![
        Untaken { place: first.clone(), arms: vec![arm(&first, "if#0/then", 2, 3, 0)] },
        Untaken { place: second.clone(), arms: vec![arm(&second, "if#0/then", 9, 10, 0)] },
    ];
    assert_eq!(
        from(&told(&route, asked()), "  1  handle  route.ts:1-5"),
        ["  1  handle  route.ts:1-5", "       if 2  then ✗", "  2  handle  route.ts:7-11", "       if 9  then ✗", ""]
    );
}

fn long() -> Route {
    let mut steps = parts("src/a.ts", 150, 0);
    steps.extend(parts("src/b.ts", 150, 150));
    route(Vec::new(), steps, &CART_FILES, 0)
}

#[test]
fn draws_a_long_route_at_the_finest_level_that_fits_and_names_the_level_below_and_how_to_reach_it() {
    assert_eq!(
        told(&long(), asked()),
        [
            "story  src/cart.test.ts > cart > removes the last item",
            "  goes through 5 files in 300 steps",
            "  drawn by files: by declarations it would be 8189 characters, and a story is kept under 5000;",
            "  narrow it with --in <file>, --package <name> or --around <step>, or read every step with --whole",
            "",
            "  src/a.ts  steps 1-150",
            "  src/b.ts  steps 151-300",
            "",
        ]
        .join("\n")
    );
    assert_eq!(lines(&told(&long(), StoryAsked { whole: Some(true), ..asked() })).len(), 2 + KEY.len() + 3 + 300 + 1);
}

#[test]
fn passes_through_the_steps_in_another_package_of_the_workspace_as_one_line_and_a_step_back_in_the_tests_own_ends_it() {
    let text = told_with(&app(), &asked(), &app_packages(), None).unwrap();
    assert_eq!(
        text,
        joined(&[
            &[
                "story  src/cart.test.ts > cart > removes the last item",
                "  goes through 2 files in 302 steps",
                "  drawn by steps: by every step it would be 9541 characters, and a story is kept under 5000;",
                "  narrow it with --in <file>, --package <name> or --around <step>, or read every step with --whole",
                "  passed through @acme/ui, one line for each series of steps in a row there; open one with --package <name>",
            ],
            &KEY,
            &[
                "",
                "  in src: app.ts",
                "",
                "    1  render  app.ts:1-9",
                "    2  through @acme/ui, steps 2-301: part0, part1, part2, and 297 more",
                "  302  onClick  app.ts:10-12",
                "",
            ],
        ])
    );
}

#[test]
fn reads_the_steps_through_one_file_with_the_step_either_side_and_names_the_steps_it_leaves_out() {
    let within = |file: &str| told(&cart(), StoryAsked { in_file: Some(file.to_owned()), ..asked() });
    assert_eq!(
        within("src/cart.test.ts"),
        joined(&[
            &HEAD,
            &["  the steps through the file `src/cart.test.ts`, and the step either side of each run of them"],
            &KEY,
            &FILES,
            &[
                "  before the test",
                "  1  beforeEach.arg0  cart.test.ts:3-8",
                "  the test",
                "  2  loaded 4 files: cart.ts, price.ts, format.ts, and 1 more",
                "     … steps 3-5 left out",
                "",
            ],
        ])
    );
    // A file is its whole path: one whose path holds what was asked is another file.
    assert_eq!(within("cart.test"), joined(&[&HEAD, &["", "  the test does not go through the file `cart.test`", ""]]));
}

#[test]
fn reads_a_package_only_from_package_by_its_name() {
    let homes = app_packages();
    let within = told_with(&app(), &StoryAsked { in_file: Some("@acme/ui".into()), ..asked() }, &homes, None).unwrap();
    assert!(within.contains("  the test does not go through the file `@acme/ui`"), "{within}");
    let package = told_with(&app(), &StoryAsked { package: Some("@acme".into()), ..asked() }, &homes, None).unwrap();
    assert!(package.contains("  the test does not go through the package `@acme`"), "{package}");
}

#[test]
fn reads_the_steps_around_one_inside_the_loops_they_sit_in() {
    let around = |step: f64| told_with(&cart(), &StoryAsked { around: Some(step), ..asked() }, &FxHashMap::default(), None);
    assert_eq!(
        around(1.0).unwrap(),
        joined(&[
            &HEAD,
            &["  the 3 steps either side of step 1, and the loops they sit in"],
            &KEY,
            &FILES,
            &[
                "  before the test",
                "  1  beforeEach.arg0  cart.test.ts:3-8",
                "  the test",
                "  2  loaded 4 files: cart.ts, price.ts, format.ts, and 1 more",
                "  3  Cart/removeItem  cart.ts:12-30",
                "       if 14  then ×1",
                "       for 18 ×40",
                "     steps 4-5 ran 40 times in all:",
                "  4    applyTier  price.ts:6-8 ×40",
                "       … step 5 left out",
                "",
            ],
        ])
    );
    assert_eq!(around(6.0), Err("--around 6 is past the end: this route has 5 steps".to_owned()));
}

/// `removeItem` alone, with `said` said at it.
fn said_route(said: &[&str]) -> Route {
    route(Vec::new(), vec![stop(remove_item(), 1, Vec::new(), Some(said))], &["src/cart.ts"], 0)
}

#[test]
fn prints_what_was_said_beside_the_step_it_was_said_at_and_what_was_said_before_the_first_step() {
    let rows: Vec<String> = (0..6).map(|row| format!("eyes commit Row{row}")).collect();
    let said: Vec<&str> = std::iter::once("console.log removing A1").chain(rows.iter().map(String::as_str)).collect();
    let mut route = said_route(&said);
    route.opening_route = strings(&["eyes arrange"]);
    let reading = StoryReading { of: 3.0, label: Some("slow".into()), written: Some(WRITTEN), unmatched: None };
    let text = told(&route, StoryAsked { reading: Some(reading), ..asked() });
    let all = lines(&text);
    assert_eq!(
        all[..5],
        [
            "story  src/cart.test.ts > cart > removes the last item",
            "  goes through 1 file in 1 step",
            "  the newest of 3 readings, labelled slow, written 2026-09-27T12:00:00.000Z; set them against each other with --compare",
            "  said as the test began, before its first step:",
            "    » eyes arrange",
        ]
    );
    assert_eq!(
        all[all.len() - 8..],
        [
            "  1  Cart/removeItem  cart.ts:12-30",
            "       » console.log removing A1",
            "       » eyes commit Row0",
            "       » eyes commit Row1",
            "       » eyes commit Row2",
            "       » eyes commit Row3",
            "       » and 2 more lines",
            "",
        ]
    );
}

#[test]
fn keeps_what_the_code_printed_at_a_step_when_a_loop_handed_the_function_more_than_a_step_shows_what_a_call_returned_counted_as_handed() {
    let handed: Vec<String> = (0..5).map(|row| format!("handed row={row}")).collect();
    let said: Vec<&str> = handed.iter().map(String::as_str).chain(["returned parts=ref1 Array(2)", "console.log removing A1"]).collect();
    let reading = StoryReading { of: 1.0, label: None, written: Some(WRITTEN), unmatched: None };
    let text = told(&said_route(&said), StoryAsked { reading: Some(reading), ..asked() });
    let all = lines(&text);
    assert_eq!(
        all[all.len() - 9..],
        [
            "  1  Cart/removeItem  cart.ts:12-30",
            "       » handed row=0",
            "       » handed row=1",
            "       » handed row=2",
            "       » handed row=3",
            "       » handed row=4",
            "       » console.log removing A1",
            "       » and 1 more line",
            "",
        ]
    );
}

pub(super) const UNMATCHED: &str = "nothing to compare it with: every one of the 2 readings kept passed, and none threw";

pub(super) fn unmatched() -> StoryReading {
    StoryReading { of: 2.0, label: None, written: None, unmatched: Some(UNMATCHED.into()) }
}

#[test]
fn says_in_place_of_the_compare_hint_which_side_a_reading_drawn_alone_has_nothing_to_compare_with() {
    let text = told(&cart(), StoryAsked { reading: Some(unmatched()), ..asked() });
    assert_eq!(lines(&text)[..4], [HEAD[0], HEAD[1], "  the newest of 2 readings", &format!("  {UNMATCHED}")]);
}

pub(super) fn shown_in_documents() -> Route {
    let mut route = cart();
    route.project = Some("webkit".into());
    route.lost = Some(true);
    route.documents = Some(2);
    route
}

#[test]
fn names_the_project_the_case_ran_under_a_page_gone_before_it_was_read_and_the_page_documents_it_ran_in() {
    let text = told(&shown_in_documents(), asked());
    assert_eq!(
        lines(&text)[..6],
        [
            HEAD[0],
            "  under the project webkit",
            HEAD[1],
            "  a page the test ran in was gone before what it ran there was read, so the route is missing that",
            HEAD[2],
            "  ran in 2 page documents, each said where the route moves into it; a ref is its own document's, and what two of them did within one test line is in the order it reached the runner, not the order it ran",
        ]
    );
}

#[test]
fn names_a_route_files_package_by_its_manifest_by_its_folder_when_the_manifest_gives_no_name_and_none_outside_every_package() {
    let checkout = tempfile::tempdir().unwrap();
    let write = |path: &str, text: &str| {
        let path = checkout.path().join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    };
    write("packages/cart/package.json", r#"{"name": "@shop/cart"}"#);
    write("apps/web/package.json", r#"{"scripts": {"dev": "vite"}}"#);
    let mut route = route(Vec::new(), Vec::new(), &["packages/cart/src/cart.ts", "apps/web/src/page.ts", "tools/seed.ts"], 0);
    route.file = "packages/cart/src/cart.test.ts".to_owned();
    let homes = homes(checkout.path().to_str().unwrap(), &route);
    let named = |file: &str| homes.get(file).map(|name| name.to_string());
    assert_eq!(named("packages/cart/src/cart.test.ts").as_deref(), Some("@shop/cart"));
    assert_eq!(named("packages/cart/src/cart.ts").as_deref(), Some("@shop/cart"));
    assert_eq!(named("apps/web/src/page.ts").as_deref(), Some("./apps/web"));
    assert_eq!(named("tools/seed.ts"), None);
}
