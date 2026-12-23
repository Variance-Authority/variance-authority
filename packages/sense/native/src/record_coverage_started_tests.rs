use super::*;
use crate::record_coverage_layer::{laid, LayOptions};
use crate::record_fixture::{self as fixture, block, module, spec, test, watched, Starts};
use crate::record_layout::LAYOUT;

/// One run of one test file, whole or cut to some of its cases, that started `started`.
fn run(file: &'static str, complete: bool, started: Starts) -> fixture::Spec {
    let mut ran = test(file);
    (ran.complete, ran.started) = (complete, started);
    spec(vec![ran], vec![module("src/a.ts", vec![block(0, &[0])])])
}

/// What `a.test.ts` holds once `now` is laid over `held`.
fn after(held: Starts, complete: bool, now: Starts) -> Starts {
    let (held, now) = (run("a.test.ts", true, held), run("a.test.ts", complete, now));
    let bytes = laid(&fixture::write(&held), &fixture::write(&now), LayOptions::default()).unwrap().unwrap();
    fixture::started(&bytes).remove(0).1
}

fn one() -> Starts {
    watched(&[("test/run.ts", Some("bin/one.mjs"))])
}

fn other() -> Starts {
    watched(&[("test/run.ts", None), ("a.test.ts", Some("node_modules/tool/cli.js"))])
}

#[test]
fn a_whole_run_replaces_what_was_held() {
    assert_eq!(after(one(), true, watched(&[])), watched(&[]));
    assert_eq!(after(Starts::Unwatched, true, one()), one());
    assert_eq!(after(one(), true, Starts::Unwatched), Starts::Unwatched);
}

#[test]
fn a_run_of_some_cases_adds_to_what_a_whole_run_held() {
    assert_eq!(after(one(), false, watched(&[])), one());
    let both = watched(&[("a.test.ts", Some("node_modules/tool/cli.js")), ("test/run.ts", Some("bin/one.mjs")), ("test/run.ts", None)]);
    assert_eq!(after(one(), false, other()), both);
}

#[test]
fn a_run_of_some_cases_cannot_make_up_for_a_run_nobody_watched() {
    assert_eq!(after(Starts::Unwatched, false, one()), Starts::Unwatched);
    assert_eq!(after(one(), false, Starts::Unwatched), Starts::Unwatched);
    assert_eq!(after(Starts::Unwatchable, false, one()), Starts::Unwatchable);
}

#[test]
fn a_test_that_did_not_run_keeps_what_it_held() {
    let (held, now) = (run("a.test.ts", true, one()), run("b.test.ts", true, watched(&[])));
    let bytes = laid(&fixture::write(&held), &fixture::write(&now), LayOptions::default()).unwrap().unwrap();
    assert_eq!(fixture::started(&bytes), [("a.test.ts".to_owned(), one()), ("b.test.ts".to_owned(), watched(&[]))]);
}

#[test]
fn refuses_starts_no_reader_would_look_at() {
    let refused = |watch: Vec<u8>, offsets: Vec<u32>, caller: Vec<u32>, program: Vec<u32>| StartedColumns::checked(watch, offsets, caller, program, 1, 2).err();
    assert_eq!(refused(vec![1], vec![0, 1], vec![0], vec![LAYOUT.coverage.no_program]), None);
    assert!(refused(vec![0], vec![0, 1], vec![0], vec![1]).unwrap().contains("nobody watched"));
    assert!(refused(vec![1], vec![0, 1], vec![2], vec![1]).unwrap().contains("past the dictionary"));
    assert!(refused(vec![9], vec![0, 0], vec![], vec![]).unwrap().contains("a state this build does not know"));
}
