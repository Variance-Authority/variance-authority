use super::{no_retained, ran_at, ran_over, Dirty};
use serde_json::json;

#[test]
fn the_texts_a_run_held_are_read_with_the_unknown_ones_matching_no_text() {
    let mut dirty = Dirty::new();
    assert!(ran_over(&json!({"dirtyTexts": {}}), &mut dirty).is_some() && dirty.is_empty());
    assert!(ran_over(&json!({"dirtyTexts": {"a.ts": "abc"}}), &mut dirty).is_some());
    assert!(dirty["a.ts"].contains(&Some("abc".to_owned())));
    assert!(ran_over(&json!({"dirtyTexts": {"b.json": null}}), &mut dirty).is_some() && dirty["b.json"].contains(&None));
    assert!(ran_over(&json!({"dirtyTexts": {"a.ts": 1}}), &mut dirty).is_none());
    assert!(ran_over(&json!({"texts": {}}), &mut dirty).is_none());
    assert!(!no_retained(&json!({"installed": {"lock": "x"}}), "installed"));
}

#[test]
fn a_flat_list_an_older_build_wrote_is_not_read() {
    assert!(ran_at(&json!({"commit": "c", "files": ["a.test.ts"]}), "c").is_none());
    assert!(ran_at(&json!({"commit": "c", "files": []}), "c").is_some());
    let landed = json!({"commit": "c", "landings": [{"files": ["a.test.ts"], "dirtyTexts": {}}], "files": ["a.test.ts"]});
    assert!(ran_at(&landed, "c").is_some_and(|(files, dirty)| files.contains("a.test.ts") && dirty.is_empty()));
}
