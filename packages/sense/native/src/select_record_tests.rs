use super::{no_retained, ran_at};
use serde_json::{json, Value};

/// The record of `landings` at commit `c`, each a list of finished tests and the texts it held.
fn landed(landings: &[(&[&str], Value)]) -> Value {
    let landings: Vec<_> = landings.iter().map(|(files, texts)| json!({"files": files, "dirtyTexts": texts})).collect();
    json!({"commit": "c", "landings": landings})
}

#[test]
fn a_record_is_read_where_every_run_held_its_commit_alone() {
    let read = |texts| ran_at(&landed(&[(&["a.test.ts"], texts)]), "c", &["a.test.ts"]);
    assert!(read(json!({})));
    assert!(!read(json!({"a.ts": "abc"})) && !read(json!({"a.ts": null})) && !read(json!({"a.ts": 1})));
    assert!(!ran_at(&landed(&[(&["a.test.ts"], json!({}))]), "d", &["a.test.ts"]));
    assert!(!ran_at(&json!({"commit": "c", "landings": [{"files": ["a.test.ts"]}]}), "c", &["a.test.ts"]));
    assert!(!no_retained(&json!({"installed": {"lock": "x"}}), "installed"));
}

#[test]
fn a_test_no_run_finished_is_not_read() {
    let runs = landed(&[(&["a.test.ts"], json!({})), (&["b.test.ts"], json!({}))]);
    assert!(ran_at(&runs, "c", &["a.test.ts", "b.test.ts"]));
    assert!(!ran_at(&runs, "c", &["a.test.ts", "c.test.ts"]));
}

#[test]
fn a_flat_list_an_older_build_wrote_is_not_read() {
    assert!(!ran_at(&json!({"commit": "c", "files": ["a.test.ts"]}), "c", &[]));
    assert!(ran_at(&json!({"commit": "c", "files": []}), "c", &[]));
    let landed = json!({"commit": "c", "landings": [{"files": ["a.test.ts"], "dirtyTexts": {}}], "files": ["a.test.ts"]});
    assert!(ran_at(&landed, "c", &["a.test.ts"]));
}
