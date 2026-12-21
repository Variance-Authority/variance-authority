use serde_json::{json, Value};

use super::fixtures::*;
use crate::story_compare_read::Reading;
use crate::story_places::Region;

fn names_paired(comparison: &Value) -> Vec<(Value, Value)> {
    paired(comparison).iter().map(|pair| (pair[0]["place"]["name"].clone(), pair[1]["place"]["name"].clone())).collect()
}

#[test]
fn two_sides_are_the_same_case_when_they_differ_only_in_when_each_step_ran() {
    // A story's stamps are not read by a comparison at all: two readings of one walk are the same reading.
    let comparison = compared(vec![passed(vec![reading(&[1, 2, 3, 4], &[], false)]), threw(vec![reading(&[1, 2, 3, 4], &[], false)])]);
    assert_eq!((&comparison["only"], &comparison["orders"]), (&json!([]), &json!([])));
}

#[test]
fn two_sides_are_told_apart_by_an_arm_one_side_took_on_every_reading_and_the_other_on_none() {
    let comparison = compared(vec![
        passed(vec![reading(&[1, 2, 3, 4], &[], false), reading(&[1, 2, 3, 2, 4], &[], false)]),
        threw(vec![reading(&[1, 2, 4], &[], true), reading(&[1, 2, 2, 4], &[], true)]),
    ]);
    assert_eq!(comparison["file"], "src/cart.test.ts");
    assert_eq!(comparison["name"], "cart > removes the last item");
    assert_eq!(comparison["sides"], json!([{ "name": "passed", "readings": 2, "stopped": 0 }, { "name": "threw", "readings": 2, "stopped": 2 }]));
    assert_eq!(comparison["single"], false);
    assert_eq!(
        serde_json::to_string(&comparison["only"]).unwrap(),
        serde_json::to_string(&json!([{
            "sides": ["passed"],
            "places": [{
                "place": { "file": "src/cart.ts", "name": "removeItem", "kind": "function", "at": "src/cart.ts#removeItem/entry", "startLine": 12, "endLine": 30 },
                "path": "for#0/body/if#0/then",
                "at": "src/cart.ts#removeItem/for#0/body/if#0/then",
                "startLine": 19,
                "endLine": 19,
                "constructLine": 19,
            }],
            "said": [],
        }]))
        .unwrap(),
    );
}

#[test]
fn two_sides_keep_an_order_both_hold_every_time_reversed_between_them_and_count_the_order_that_moves_within_a_side() {
    // `format.ts` finishes at another point on every run, so every order it is in moves within a side; removeItem before
    // price is the only order each side holds, and they hold it the opposite way.
    let comparison = compared(vec![
        passed(vec![reading(&[5, 1, 4], &[], false), reading(&[1, 5, 4], &[], false)]),
        threw(vec![reading(&[4, 1, 5], &[], true), reading(&[5, 4, 1], &[], true)]),
    ]);
    assert_eq!(names_paired(&comparison), [(json!("removeItem"), json!("price"))]);
    assert_eq!((&comparison["orders"][0]["before"], &comparison["orders"][0]["after"]), (&json!(["passed"]), &json!(["threw"])));
    assert_eq!(comparison["unsteady"]["order"], 2);
    assert_eq!(comparison["only"], json!([]));
}

#[test]
fn two_sides_are_told_apart_by_a_line_one_side_said_every_time_and_not_by_one_whose_text_changes_every_run() {
    let comparison = compared(vec![
        passed(vec![reading(&[1, 4], &[(1, "console.log stock 1"), (2, "console.log at 1001")], false), reading(&[1, 4], &[(1, "console.log stock 1"), (2, "console.log at 1002")], false)]),
        threw(vec![reading(&[1, 4], &[(1, "console.log stock 0"), (2, "console.log at 1003")], true), reading(&[1, 4], &[(1, "console.log stock 0")], true)]),
    ]);
    assert_eq!(only(&comparison, "said"), [(json!(["passed"]), json!(["console.log stock 1"])), (json!(["threw"]), json!(["console.log stock 0"]))]);
    assert_eq!(comparison["unsteady"]["said"], 3);
}

#[test]
fn two_sides_are_told_apart_by_what_a_line_did_to_the_page_counts_and_all() {
    let comparison = compared(vec![
        passed(vec![reading(&[1, 4], &[(1, "page +2 −0 nodes, 1 attribute, 0 text")], false), reading(&[1, 4], &[(1, "page +2 −0 nodes, 1 attribute, 0 text")], false)]),
        threw(vec![reading(&[1, 4], &[(1, "page +1 −0 nodes, 0 attributes, 0 text")], true), reading(&[1, 4], &[], true)]),
    ]);
    assert_eq!(only(&comparison, "said"), [(json!(["passed"]), json!(["page +2 −0 nodes, 1 attribute, 0 text"]))]);
    assert_eq!(comparison["unsteady"]["said"], 1);
}

#[test]
fn two_sides_are_told_apart_by_a_change_to_the_page_that_lands_a_commit_later_and_not_by_one_every_run_shares() {
    let main = "dom + main in App at commit 1";
    let toast = |commit: u32| format!("dom + div role=\"status\" \"Saved\" in Toast at commit {commit}");
    let (two, three) = (toast(2), toast(3));
    let comparison = compared(vec![
        passed(vec![reading(&[1, 4], &[(1, main), (1, &two)], false), reading(&[1, 4], &[(1, main), (1, &two)], false)]),
        threw(vec![reading(&[1, 4], &[(1, main), (1, &three)], true), reading(&[1, 4], &[(1, main), (1, &three)], true)]),
    ]);
    assert_eq!(only(&comparison, "said"), [(json!(["passed"]), json!([two])), (json!(["threw"]), json!([three]))]);
}

#[test]
fn two_sides_are_not_told_apart_by_what_the_browser_painted_held_or_moved_nor_by_where_it_said_so() {
    let comparison = compared(vec![
        passed(vec![reading(&[1, 4], &[(0, "first paint"), (1, "largest paint: img.hero")], false), reading(&[1, 4], &[(2, "first paint"), (2, "held a frame (61 ms)")], false)]),
        threw(vec![reading(&[1, 4], &[(1, "layout moved 0.12")], true), reading(&[1, 4], &[(1, "largest paint: h1"), (2, "layout moved <0.01")], true)]),
    ]);
    assert_eq!((&comparison["only"], &comparison["orders"]), (&json!([]), &json!([])));
    assert_eq!((&comparison["unsteady"]["said"], &comparison["unsteady"]["order"]), (&json!(0), &json!(0)));
}

#[test]
fn two_sides_list_the_lines_one_side_said_every_time_in_the_order_it_said_them_not_by_their_text() {
    let lines = [(1, "console.log zeta"), (1, "console.log beta"), (2, "console.log alpha")];
    let comparison = compared(vec![
        passed(vec![reading(&[1, 4], &[], false), reading(&[1, 4], &[], false)]),
        threw(vec![reading(&[1, 4], &lines, true), reading(&[1, 4], &lines, true)]),
    ]);
    assert_eq!(only(&comparison, "said"), [(json!(["threw"]), json!(["console.log zeta", "console.log beta", "console.log alpha"]))]);
}

#[test]
fn two_sides_are_told_apart_by_what_a_function_was_handed_and_not_by_the_number_its_run_gave_an_object() {
    let comparison = compared(vec![
        passed(vec![reading(&[1, 4], &[(1, "handed cart=ref2 Object, tax=0")], false), reading(&[1, 4], &[(1, "handed cart=ref3 Object, tax=0")], false)]),
        threw(vec![reading(&[1, 4], &[(1, "handed cart=ref2 Object, tax=2")], true), reading(&[1, 4], &[(1, "handed cart=ref5 Object, tax=2")], true)]),
    ]);
    assert_eq!(only(&comparison, "said"), [(json!(["passed"]), json!(["handed cart=ref Object, tax=0"])), (json!(["threw"]), json!(["handed cart=ref Object, tax=2"]))]);
    assert_eq!(comparison["unsteady"]["said"], 0);
}

#[test]
fn two_sides_leave_out_the_number_of_a_ref_a_handed_line_was_cut_at_one_held_under_a_name_past_ascii_or_one_a_call_returned() {
    let comparison = compared(vec![
        passed(vec![reading(&[1, 4], &[(1, "handed cart=ref12…")], false), reading(&[1, 4], &[(1, "handed cart=ref3…")], false)]),
        threw(vec![
            reading(&[1, 4], &[(1, "holds é=ref1 Object"), (1, "returned parts=ref2 Array(2)")], true),
            reading(&[1, 4], &[(1, "holds é=ref4 Object"), (1, "returned parts=ref6 Array(2)")], true),
        ]),
    ]);
    let said: Vec<Value> = only(&comparison, "said").into_iter().map(|(_, said)| said).collect();
    assert_eq!(said, [json!(["handed cart=ref…"]), json!(["holds é=ref Object", "returned parts=ref Array(2)"])]);
    assert_eq!(comparison["unsteady"]["said"], 0);
}

#[test]
fn two_sides_leave_out_the_number_of_a_ref_a_guard_site_read_named_by_its_line_and_column() {
    let comparison = compared(vec![
        passed(vec![reading(&[1, 4], &[(1, "returned again@8:10=ref5 Object")], false), reading(&[1, 4], &[(1, "returned again@8:10=ref4 Object")], false)]),
        threw(vec![reading(&[1, 4], &[(1, "returned parts.x@4:7=ref2 Array(2)")], true), reading(&[1, 4], &[(1, "returned parts.x@4:7=ref9 Array(2)")], true)]),
    ]);
    let said: Vec<Value> = only(&comparison, "said").into_iter().map(|(_, said)| said).collect();
    assert_eq!(said, [json!(["returned again@8:10=ref Object"]), json!(["returned parts.x@4:7=ref Array(2)"])]);
    assert_eq!(comparison["unsteady"]["said"], 0);
}

#[test]
fn two_sides_leave_out_which_instance_and_render_a_component_was_handed_its_values_in() {
    let comparison = compared(vec![
        passed(vec![reading(&[1, 4], &[(1, "handed #2.1 cart=ref2 Object")], false), reading(&[1, 4], &[(1, "handed #7.3 cart=ref3 Object")], false)]),
        threw(vec![reading(&[1, 4], &[], true), reading(&[1, 4], &[], true)]),
    ]);
    assert_eq!(only(&comparison, "said"), [(json!(["passed"]), json!(["handed cart=ref Object"]))]);
    assert_eq!(comparison["unsteady"]["said"], 0);
}

#[test]
fn two_sides_put_a_line_said_in_order_with_the_places_around_it() {
    let save = "eyes click on button \"Save\"";
    let comparison = compared(vec![
        passed(vec![reading(&[1, 4], &[(1, save)], false), reading(&[1, 4], &[(1, save)], false)]),
        threw(vec![reading(&[1, 4], &[(2, save)], false), reading(&[1, 4], &[(2, save)], false)]),
    ]);
    let pairs = paired(&comparison);
    assert_eq!(pairs.len(), 1);
    assert_eq!((&pairs[0][0], &pairs[0][1]["place"]["name"]), (&json!({ "said": save }), &json!("price")));
}

/// A comparison of one module `file` by its regions, the passing side taking `then` visits and the throwing `other`.
fn arms(file: &str, regions: Vec<Region>, then: &[i32], other: &[i32]) -> Value {
    let count = regions.len() as u32;
    let one = |visits: &[i32], stopped: bool| over(&[(file, count)], &[file], vec![Some(regions.clone())], visits, &[], stopped);
    compared(vec![passed(vec![one(then, false), one(then, false)]), threw(vec![one(other, true), one(other, true)])])
}

#[test]
fn two_sides_name_an_arm_of_an_if_by_the_line_its_then_starts_on_the_else_an_absent_one_is_given_as_well() {
    // The walk gives an `if` with no `else` one anyway, on the line the `if` ends.
    let regions = vec![region("function", "checkout", "entry", 10, 16), region("branch", "checkout", "if#0/then", 13, 15), region("branch", "checkout", "if#0/else", 15, 15)];
    let comparison = arms("src/checkout.ts", regions, &[0, 2], &[0, 1]);
    let place = json!({ "file": "src/checkout.ts", "name": "checkout", "kind": "function", "at": "src/checkout.ts#checkout/entry", "startLine": 10, "endLine": 16 });
    let places: Vec<Value> = only(&comparison, "places").into_iter().map(|(_, places)| places).collect();
    assert_eq!(places, [
        json!([{ "place": place, "path": "if#0/else", "at": "src/checkout.ts#checkout/if#0/else", "startLine": 15, "endLine": 15, "constructLine": 13 }]),
        json!([{ "place": place, "path": "if#0/then", "at": "src/checkout.ts#checkout/if#0/then", "startLine": 13, "endLine": 15, "constructLine": 13 }]),
    ]);
}

#[test]
fn two_sides_name_the_arm_of_a_second_declaration_of_one_name_by_the_line_its_own_then_starts_on() {
    let regions = vec![
        region("function", "handle", "entry", 1, 5),
        region("branch", "handle", "if#0/then", 2, 3),
        region("function", "handle", "entry", 7, 11),
        region("branch", "handle", "if#0/then", 9, 9),
        region("branch", "handle", "if#0/else", 10, 10),
    ];
    let comparison = arms("src/route.ts", regions, &[2, 3], &[2, 4]);
    assert_eq!(listed(&comparison, "at"), [json!("src/route.ts#handle~2/if#0/then"), json!("src/route.ts#handle~2/if#0/else")]);
    assert_eq!(listed(&comparison, "constructLine"), [json!(9), json!(9)]);
}

#[test]
fn two_sides_name_an_arm_of_an_if_at_the_top_level_by_the_line_its_then_starts_on() {
    let regions = vec![region("module", "", "module", 1, 9), region("branch", "", "if#0/then", 3, 4), region("branch", "", "if#0/else", 5, 6)];
    let comparison = arms("src/boot.ts", regions, &[0, 1], &[0, 2]);
    assert_eq!(listed(&comparison, "at"), [json!("src/boot.ts#if#0/then"), json!("src/boot.ts#if#0/else")]);
    assert_eq!(listed(&comparison, "constructLine"), [json!(3), json!(3)]);
}

#[test]
fn two_sides_say_so_when_a_side_has_one_reading_since_one_run_cannot_be_told_apart_from_a_run_that_went_another_way() {
    let comparison = compared(vec![passed(vec![reading(&[1, 4], &[], false)]), threw(vec![reading(&[4, 1], &[], true)])]);
    assert_eq!(comparison["single"], true);
    assert_eq!(paired(&comparison).len(), 1);
}

#[test]
fn three_sides_group_what_separates_them_by_the_sides_that_hold_it_on_every_reading_and_count_what_one_side_holds_only_sometimes() {
    let comparison = compared(vec![
        side("flag on", vec![reading(&[1, 2, 3, 4], &[], false), reading(&[1, 2, 3, 2, 4], &[], false)]),
        side("flag off", vec![reading(&[1, 2, 4], &[(1, "console.log retry")], false), reading(&[1, 2, 4], &[], false)]),
        side("as mike", vec![reading(&[4, 1, 2, 3], &[(0, "console.log mike")], false), reading(&[4, 1, 2, 3], &[(0, "console.log mike")], false)]),
    ]);
    let names: Vec<&Value> = comparison["sides"].as_array().unwrap().iter().map(|side| &side["name"]).collect();
    assert_eq!(names, [&json!("flag on"), &json!("flag off"), &json!("as mike")]);
    let only = comparison["only"].as_array().unwrap();
    assert_eq!(only.len(), 2);
    assert_eq!((&only[0]["sides"], &only[0]["places"][0]["path"], only[0]["places"].as_array().unwrap().len(), &only[0]["said"]), (&json!(["flag on", "as mike"]), &json!("for#0/body/if#0/then"), 1, &json!([])));
    assert_eq!(only[1], json!({ "sides": ["as mike"], "places": [], "said": ["console.log mike"] }));
    assert_eq!(names_paired(&comparison), [(json!("removeItem"), json!("price"))]);
    assert_eq!((&comparison["orders"][0]["before"], &comparison["orders"][0]["after"]), (&json!(["flag on", "flag off"]), &json!(["as mike"])));
    assert_eq!(comparison["unsteady"]["said"], 1);
}

fn case(name: &str, before: &[i32], own: bool) -> crate::story_compare::Side {
    let named_as = if own { "cart > removes the last item" } else { name };
    side(name, vec![named(&[1, 2], &[], false, before, named_as), named(&[1, 2], &[], false, before, named_as)])
}

#[test]
fn sides_that_are_different_cases_leave_out_what_ran_before_each_case_which_follows_where_the_case_sits_in_its_file() {
    assert_eq!(compared(vec![case("first", &[], false), case("second", &[4], false)])["only"], json!([]));
}

#[test]
fn sides_of_one_case_keep_what_ran_before_it_where_it_is_what_the_run_changed() {
    let comparison = compared(vec![case("alone", &[], true), case("file", &[4], true)]);
    let only = comparison["only"].as_array().unwrap();
    assert_eq!(only.len(), 1);
    assert_eq!((&only[0]["sides"], &only[0]["said"]), (&json!(["file"]), &json!([])));
    assert_eq!((&only[0]["places"][0]["path"], &only[0]["places"][0]["place"]["name"], only[0]["places"].as_array().unwrap().len()), (&json!("entry"), &json!("price"), 1));
}

/// Two sides of two readings each of one paged walk.
fn pages(passing: Reading, throwing: Reading) -> Value {
    compared(vec![passed(vec![passing.clone(), passing]), threw(vec![throwing.clone(), throwing])])
}

#[test]
fn page_cases_order_no_two_frames_work_under_one_test_line_where_only_the_order_their_drains_arrived_in_is_known() {
    // removeItem ran in the main frame and price in a child frame, both under line 5.
    let comparison = pages(paged(&[1, 4], &[[0, 5, 0]], &[[0, 0, 1, 1], [1, 0, 2, 2]], &[]), paged(&[4, 1], &[[0, 5, 0]], &[[0, 0, 2, 2], [1, 0, 1, 1]], &[]));
    assert_eq!(comparison["orders"], json!([]));
    assert_eq!(comparison["unsteady"]["order"], 0);
}

#[test]
fn page_cases_order_two_frames_work_under_two_test_lines_and_one_frames_work_under_one() {
    let across = pages(paged(&[1, 4], &[[0, 5, 0], [1, 6, 0]], &[[0, 0, 1, 1], [1, 0, 2, 2]], &[]), paged(&[4, 1], &[[0, 5, 0], [1, 6, 0]], &[[0, 0, 2, 2], [1, 0, 1, 1]], &[]));
    assert_eq!(paired(&across).len(), 1);
    let within = pages(paged(&[1, 4], &[[0, 5, 0]], &[[0, 0, 1, 1], [2, 0, 2, 2]], &[]), paged(&[4, 1], &[[0, 5, 0]], &[[0, 0, 1, 1], [2, 0, 2, 2]], &[]));
    assert_eq!(paired(&within).len(), 1);
}

#[test]
fn page_cases_place_a_frames_work_by_every_visit_the_tape_counts_those_to_a_file_left_out_of_the_comparison_too() {
    // `format.ts` ran at two texts the record cannot name, so it is left out; its visit still opens the tape, and the
    // frames are cut after it.
    let left = |text: &str, visits: &[i32], parts: &[[u32; 4]]| {
        let mut read = paged(visits, &[[0, 5, 0]], parts, &[]);
        read.told.rows[1].0 = format!("src/format.ts@{text}");
        read
    };
    let comparison = pages(left("0a", &[5, 1, 4], &[[0, 0, 1, 1], [2, 0, 2, 2]]), left("1f", &[5, 4, 1], &[[0, 0, 2, 2], [2, 0, 1, 1]]));
    assert_eq!(comparison["leftOut"], json!(["src/format.ts"]));
    assert_eq!(comparison["orders"], json!([]));
}

#[test]
fn cases_judge_a_file_left_out_only_by_what_the_readings_compared_ran_not_by_what_ran_before_a_case_of_another() {
    // The second case's tape holds `cart.ts` at a text nothing names, reached only before the case began, which a
    // comparison of two cases leaves out.
    let second = || {
        let mut read = named(&[1, 3], &[], false, &[7], "second");
        read.told.rows = vec![("src/cart.ts@0a".into(), 5), ("src/format.ts".into(), 2), ("src/cart.ts@1f".into(), 5)];
        read.files = vec!["src/cart.ts".into(), "src/format.ts".into(), "src/cart.ts".into()];
        read.regions = vec![read.regions[0].clone(), None, None];
        read
    };
    let first = || {
        let mut read = named(&[1, 2], &[], false, &[], "first");
        read.told.rows[0].0 = "src/cart.ts@0a".into();
        read
    };
    let comparison = compared(vec![side("first", vec![first(), first()]), side("second", vec![second(), second()])]);
    assert_eq!(comparison["leftOut"], json!([]));
    assert_eq!(listed(&comparison, "path"), [json!("for#0/body"), json!("for#0/body/if#0/then")]);
}

#[test]
fn page_cases_place_a_frames_work_under_the_line_a_note_the_browser_reported_counts_toward() {
    // On the threw side the browser's report came between the two frames' work, after line 6 began: price ran under
    // line 5 and removeItem under line 6.
    let plain = paged(&[4, 1], &[[0, 5, 0], [1, 6, 0]], &[[0, 0, 2, 2], [1, 0, 1, 1]], &[]);
    let reported = paged(&[4, 1], &[[0, 5, 0], [1, 6, 1]], &[[0, 0, 2, 2], [1, 0, 1, 1]], &[(1, "first paint")]);
    let passing = || paged(&[1, 4], &[[0, 5, 0], [1, 6, 0]], &[[0, 0, 1, 1], [1, 0, 2, 2]], &[]);
    let (reported, plain) = (pages(passing(), reported), pages(passing(), plain));
    assert_eq!(reported["orders"], plain["orders"]);
    assert_eq!(paired(&reported).len(), 1);
}

fn handed(one: &str, two: &str) -> Value {
    compared(vec![side("head", vec![reading(&[1], &[(1, one)], false)]), side("base", vec![reading(&[1], &[(1, two)], false)])])
}

#[test]
fn an_object_a_handed_line_reaches_by_a_path_is_the_same_object_kind_whatever_number_its_run_gave_it() {
    for (one, two) in [
        ("handed app=ref12 Hono, app.routes=ref1700 Array(2)", "handed app=ref13 Hono, app.routes=ref1701 Array(2)"),
        ("handed args=ref8 Array(1), args[0]=ref9 Object", "handed args=ref9 Array(1), args[0]=ref10 Object"),
    ] {
        let comparison = handed(one, two);
        assert_eq!((&comparison["only"], &comparison["orders"]), (&json!([]), &json!([])), "{one}");
    }
}

#[test]
fn an_object_a_handed_line_reaches_by_a_path_still_differs_by_its_kind() {
    assert_eq!(
        handed("handed app=ref1 Hono, app.routes=ref2 Array(2)", "handed app=ref1 Hono, app.routes=ref2 Array(3)")["only"],
        json!([
            { "sides": ["head"], "places": [], "said": ["handed app=ref Hono, app.routes=ref Array(2)"] },
            { "sides": ["base"], "places": [], "said": ["handed app=ref Hono, app.routes=ref Array(3)"] },
        ]),
    );
}

#[test]
fn a_reading_that_is_missing_part_of_its_run_is_counted() {
    // `lost_some` is set where the header says it lost visits, lines said, or a page.
    let whole = reading(&[1], &[], false);
    let mut cut = whole.clone();
    cut.told.lost_some = true;
    assert_eq!(compared(vec![passed(vec![whole.clone(), cut]), threw(vec![whole.clone()])])["incomplete"], 1);
    assert_eq!(compared(vec![passed(vec![whole.clone()]), threw(vec![whole])])["incomplete"], 0);
}

#[test]
fn a_story_is_missing_part_of_its_run_when_it_lost_visits_lines_said_or_a_page() {
    let told = |lost: Value| {
        let mut header = json!({ "file": "a.test.ts", "name": "adds", "rows": [], "untaped": 0 });
        header.as_object_mut().unwrap().extend(lost.as_object().unwrap().clone());
        let header = header.as_object().unwrap().clone();
        crate::story_compare_read::Told::of(crate::story_file::Story { rows: Vec::new(), header, before: Vec::new(), visits: Vec::new(), stamps: None, returns: Vec::new(), ticks: Vec::new(), partial: false })
    };
    for lost in [json!({ "untaped": 3 }), json!({ "unnoted": 2 }), json!({ "lost": true })] {
        assert!(told(lost.clone()).lost_some, "{lost}");
    }
    assert!(!told(json!({ "unnoted": 0, "lost": false })).lost_some);
}
