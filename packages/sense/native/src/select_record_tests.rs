use super::{no_retained, ran_clean, ran_over_commit};
use serde_json::json;

#[test]
fn a_standing_entry_that_kept_texts_or_an_install_is_not_clean() {
    assert!(ran_over_commit(&json!({"dirtyTexts": {}})));
    assert!(!ran_over_commit(&json!({"dirtyTexts": {"a.ts": "abc"}})));
    assert!(!ran_over_commit(&json!({"dirtyTexts": {"a.ts": null}})));
    assert!(!ran_over_commit(&json!({"texts": {}})));
    assert!(!no_retained(&json!({"installed": {"lock": "x"}}), "installed"));
}

#[test]
fn a_flat_list_an_older_build_wrote_is_not_clean() {
    assert!(ran_clean(&json!({"commit": "c", "files": ["a.test.ts"]}), "c").is_none());
    assert!(ran_clean(&json!({"commit": "c", "files": []}), "c").is_some());
    let landed = json!({"commit": "c", "landings": [{"files": ["a.test.ts"], "dirtyTexts": {}}], "files": ["a.test.ts"]});
    assert!(ran_clean(&landed, "c").is_some_and(|files| files.contains("a.test.ts")));
}
