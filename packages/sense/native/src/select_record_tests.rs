use super::placed;
use serde_json::{json, Value};

/// Where `a.test.ts` last ran: its commit, whether that is assumed, and whether it ran over edits.
fn place(runs: &Value) -> Option<(String, bool, bool)> {
    let placed = placed(runs, "c", &["a.test.ts"])?;
    let one = placed.at[0];
    Some((one.at.to_owned(), one.assumed, one.over_edits))
}

fn landed(run: Value) -> Option<(String, bool, bool)> {
    let mut run = run;
    run["files"] = json!(["a.test.ts"]);
    place(&json!({"commit": "c", "landings": [run]}))
}

fn at(commit: &str, assumed: bool, over_edits: bool) -> Option<(String, bool, bool)> {
    Some((commit.to_owned(), assumed, over_edits))
}

#[test]
fn a_run_over_edits_is_told_from_one_its_commit_answers_for() {
    assert_eq!(landed(json!({"dirtyTexts": {}})), at("c", false, false));
    assert_eq!(landed(json!({"dirtyTexts": {"a.ts": "abc"}})), at("c", false, true));
    assert_eq!(landed(json!({"dirtyTexts": {"a.ts": null}})), at("c", false, true));
    assert_eq!(landed(json!({"texts": {}})), at("c", false, true));
    assert_eq!(landed(json!({"texts": {"a.ts": 1}})), at("c", false, false));
    assert_eq!(landed(json!({})), at("c", false, false));
    assert_eq!(landed(json!({"dirtyTexts": {}, "installed": {"lock": "x"}})), at("c", false, false));
}

#[test]
fn a_case_that_ran_alone_over_edits_marks_its_file() {
    let whole = json!({"files": ["a.test.ts"], "dirtyTexts": {}});
    let alone = |texts| json!({"commit": "c", "landings": [whole, {"files": [], "partly": ["a.test.ts"], "dirtyTexts": texts}]});
    assert_eq!(place(&alone(json!({"a.ts": "abc"}))), at("c", false, true));
    assert_eq!(place(&alone(json!({}))), at("c", false, false));
}

#[test]
fn a_test_no_run_finished_is_assumed_where_the_runs_started() {
    assert_eq!(place(&json!({"commit": "c", "landings": []})), at("c", true, false));
    assert_eq!(place(&json!({"commit": "c", "over": "b", "landings": []})), at("b", true, false));
    let carried = json!({"commit": "c", "standing": [{"commit": "b", "files": ["a.test.ts"], "assumed": true, "dirtyTexts": {"a.ts": "abc"}}], "landings": []});
    assert_eq!(place(&carried), at("b", true, false));
}

#[test]
fn a_flat_list_is_read_where_the_landings_do_not_match_it() {
    assert_eq!(place(&json!({"commit": "c", "files": ["a.test.ts"]})), at("c", false, false));
    let beside = |flat| json!({"commit": "c", "files": flat, "landings": [{"files": ["a.test.ts"], "dirtyTexts": {"a.ts": "abc"}}]});
    assert_eq!(place(&beside(json!(["a.test.ts"]))), at("c", false, true));
    assert_eq!(place(&beside(json!(["a.test.ts", "b.test.ts"]))), at("c", false, false));
    assert_eq!(place(&beside(json!([]))), at("c", true, false));
    assert_eq!(place(&json!({"commit": "c"})), None);
}
