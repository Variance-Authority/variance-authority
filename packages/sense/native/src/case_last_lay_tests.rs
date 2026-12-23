use super::*;
use crate::crossing_sets::SetPool;
use crate::journey::case_layer::{layer, Edits, Files, Present};
use crate::journey_format::{self, CaseExtras, EncodedModule};
use crate::journey_journal::Test;
use crate::journey_record::{Block, Module};

fn case(file: &str, name: &str) -> Test {
    Test { id: format!("{file} > {name}"), file: file.to_owned(), name: name.to_owned(), project: None, runner: Some("vitest".to_owned()), settled: 0, heard: None }
}

/// An index of the cases `tests`, each of which entered the one region of every module.
fn index(tests: &[Test], modules: &[&str]) -> Vec<u8> {
    let mut sets = SetPool::new(tests.len());
    let every: Vec<u32> = (0..tests.len() as u32).collect();
    let called = [sets.intern(&every)];
    let held: Vec<Module> = modules
        .iter()
        .map(|file| Module {
            id: (*file).to_owned(),
            file: (*file).to_owned(),
            blocks: vec![Block { kind: "function".to_owned(), name: "f".to_owned(), path: "f".to_owned(), start_line: 1, end_line: 1, source: true }],
            owners: None,
        })
        .collect();
    let encoded: Vec<EncodedModule<'_>> = held.iter().map(|module| EncodedModule { module, called: &called, loaded: &[false], overwritten: &[] }).collect();
    journey_format::encode(tests, &CaseExtras::default(), &encoded, &mut sets, None).unwrap()
}

fn set(files: &[&str]) -> FxHashSet<String> {
    files.iter().map(|file| (*file).to_owned()).collect()
}

/// A run at `commit`, over a record holding `held` as its index and its sections.
fn given(commit: Option<&str>, held: Option<&(Vec<u8>, Laid)>, texts: &[(&str, &str)]) -> Given {
    Given {
        prior: held.map(|(_, laid)| laid.last.clone()),
        before: held.and_then(|(_, laid)| laid.before.clone()),
        commit: commit.map(str::to_owned),
        stands: Some("base".to_owned()),
        at: "2026-01-01T00:00:00.000Z".to_owned(),
        texts: Some(texts.iter().map(|(file, text)| ((*file).to_owned(), (*text).to_owned())).collect()),
    }
}

fn land(previous: Option<&[u8]>, fresh: &[u8], ran: FxHashSet<String>, given: Given, cases: Option<&FxHashSet<String>>) -> (Vec<u8>, Laid) {
    let files = Files { finished: ran.clone(), ran, cases: cases.cloned(), present: Present::All, edits: Edits::One, same_text: None, same_before_text: None };
    let mut layers = layer(previous, fresh, &files, None, true).unwrap();
    let laid = lay(given, previous, &mut layers, &files.ran, cases).unwrap();
    (layers.merged, laid)
}

fn last_of(laid: &Laid) -> serde_json::Value {
    serde_json::from_slice(&laid.last).unwrap()
}

#[test]
fn a_run_over_no_index_begins_its_commit_and_no_file_of_it_has_a_base() {
    let fresh = index(&[case("b.test.ts", "one"), case("a.test.ts", "one")], &["m.ts"]);
    let (_, laid) = land(None, &fresh, set(&["b.test.ts", "a.test.ts"]), given(Some("c1"), None, &[("m.ts", "t0")]), None);
    assert!(laid.before.is_none());
    assert_eq!(last_of(&laid), serde_json::json!({
        "commit": "c1", "at": "2026-01-01T00:00:00.000Z", "files": ["a.test.ts", "b.test.ts"], "unbased": ["a.test.ts", "b.test.ts"], "began": true,
        "cases": { "references": [0, 1] },
    }));
}

#[test]
fn the_next_shard_of_a_commit_that_began_the_index_has_no_base_and_a_file_run_again_has() {
    let first = land(None, &index(&[case("a.test.ts", "one")], &["m.ts"]), set(&["a.test.ts"]), given(Some("c1"), None, &[]), None);
    let fresh = index(&[case("a.test.ts", "one"), case("b.test.ts", "one")], &["m.ts"]);
    let (_, laid) = land(Some(&first.0), &fresh, set(&["a.test.ts", "b.test.ts"]), given(Some("c1"), Some(&first), &[]), None);
    let last = last_of(&laid);
    assert_eq!(last["files"], serde_json::json!(["a.test.ts", "b.test.ts"]));
    assert_eq!(last["unbased"], serde_json::json!(["b.test.ts"]));
    assert_eq!(last["began"], serde_json::json!(true));
    assert!(last.get("before").is_none());
}

#[test]
fn a_second_run_at_one_commit_keeps_what_the_first_retired_and_the_text_it_was_cut_from() {
    let base = land(None, &index(&[case("a.test.ts", "one"), case("b.test.ts", "one")], &["m.ts"]), set(&["a.test.ts", "b.test.ts"]), given(Some("c1"), None, &[]), None);
    let first = land(Some(&base.0), &index(&[case("a.test.ts", "one")], &["m.ts"]), set(&["a.test.ts"]), given(Some("c2"), Some(&base), &[("m.ts", "t1")]), None);
    let named = last_of(&first.1);
    assert_eq!(named["before"], serde_json::json!("c1"));
    assert_eq!(named["beforeTexts"], serde_json::json!({ "m.ts": "t1" }));
    let second = land(Some(&first.0), &index(&[case("b.test.ts", "one")], &["n.ts"]), set(&["b.test.ts"]), given(Some("c2"), Some(&first), &[("m.ts", "t2")]), None);
    let last = last_of(&second.1);
    assert_eq!(last["before"], serde_json::json!("c1"));
    assert_eq!(last["files"], serde_json::json!(["a.test.ts", "b.test.ts"]));
    assert_eq!(case_count(journey_columns::recorded_cases_in(&second.1.before.unwrap())).unwrap(), 2);
}

#[test]
fn a_section_that_names_a_row_its_index_does_not_hold_names_no_run() {
    let held = index(&[case("a.test.ts", "one")], &["m.ts"]);
    let last = br#"{"commit":"c1","at":"x","files":["a.test.ts"],"cases":{"references":[1]}}"#.to_vec();
    let fresh = index(&[case("a.test.ts", "one")], &["m.ts"]);
    let (_, laid) = land(Some(&held), &fresh, set(&["a.test.ts"]), given(Some("c2"), Some(&(Vec::new(), Laid { last, before: None })), &[]), None);
    // No run named, so what it retired stands at the snapshot's commit.
    assert_eq!(last_of(&laid)["before"], serde_json::json!("base"));
}

#[test]
fn the_cases_the_caller_names_are_the_ones_the_run_ran() {
    let fresh = index(&[case("a.test.ts", "carried"), case("a.test.ts", "ran")], &["m.ts"]);
    let (_, laid) = land(None, &fresh, set(&["a.test.ts"]), given(None, None, &[]), Some(&set(&["a.test.ts > ran"])));
    assert_eq!(last_of(&laid)["cases"]["references"].as_array().unwrap().len(), 1);
}
