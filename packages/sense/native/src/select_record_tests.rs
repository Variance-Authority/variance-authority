use super::{no_retained, ran_at};
use serde_json::{json, Value};

/// The record of `landings` at commit `c`, each a list of finished tests and the texts it held.
fn landed(landings: &[(&[&str], Value)]) -> Value {
    let landings: Vec<_> = landings.iter().map(|(files, texts)| json!({"files": files, "dirtyTexts": texts})).collect();
    json!({"commit": "c", "landings": landings})
}

#[test]
fn the_texts_a_run_held_are_read_with_the_unknown_ones_matching_no_text() {
    let read = |texts| ran_at(&landed(&[(&["a.test.ts"], texts)]), "c", &["a.test.ts"]);
    assert!(read(json!({})).is_some_and(|dirty| dirty.is_empty()));
    let dirty = read(json!({"a.ts": "abc", "b.json": null})).unwrap();
    assert!(dirty["a.ts"].contains(&Some("abc".to_owned())) && dirty["b.json"].contains(&None));
    assert!(read(json!({"a.ts": 1})).is_none());
    assert!(ran_at(&json!({"commit": "c", "landings": [{"files": ["a.test.ts"]}]}), "c", &["a.test.ts"]).is_none());
    assert!(!no_retained(&json!({"installed": {"lock": "x"}}), "installed"));
}

#[test]
fn a_test_stands_over_the_texts_of_the_last_run_that_finished_it() {
    let runs = landed(&[
        (&["a.test.ts", "b.test.ts"], json!({"a.ts": "first"})),
        (&["a.test.ts", "b.test.ts"], json!({"a.ts": "second"})),
        (&[], json!({"cut.ts": "short"})),
    ]);
    let dirty = ran_at(&runs, "c", &["a.test.ts", "b.test.ts"]).unwrap();
    assert_eq!(dirty["a.ts"], [Some("second".to_owned())].into());
    // Still named: the rows a cut-short run left may be of a text the checkout no longer holds.
    assert!(dirty["cut.ts"].is_empty());
    assert!(ran_at(&runs, "c", &["c.test.ts"]).is_none());
}

#[test]
fn a_flat_list_an_older_build_wrote_is_not_read() {
    assert!(ran_at(&json!({"commit": "c", "files": ["a.test.ts"]}), "c", &[]).is_none());
    assert!(ran_at(&json!({"commit": "c", "files": []}), "c", &[]).is_some());
    let landed = json!({"commit": "c", "landings": [{"files": ["a.test.ts"], "dirtyTexts": {}}], "files": ["a.test.ts"]});
    assert!(ran_at(&landed, "c", &["a.test.ts"]).is_some_and(|dirty| dirty.is_empty()));
}
