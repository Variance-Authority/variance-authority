//! The worker lane of a test file, and what it started, ride through a fold.

use super::tests::combined;
use super::*;
use crate::record_fixture::{self as fixture, block, module, spec, test, watched, Starts};

#[test]
fn carries_each_test_files_lane_and_reads_the_layout_before_it_as_none_given() {
    let none = LAYOUT.coverage.no_duration;
    let mut unlaned = spec(vec![test("a.test.ts")], vec![module("src/a.ts", vec![block(0, &[0])])]);
    unlaned.version = LAYOUT.coverage.unlaned;
    let mut laned = spec(vec![test("b.test.ts")], vec![module("src/a.ts", vec![block(0, &[0])])]);
    laned.tests[0].lane = Some(3);
    let folded = combined(&[&fixture::write(&unlaned), &fixture::write(&laned)]).unwrap();
    assert_eq!(fixture::lanes(&folded.bytes), [("a.test.ts".to_owned(), none), ("b.test.ts".to_owned(), 3)]);
    assert_eq!(journey_columns::decode_any(&folded.bytes).unwrap().0, LAYOUT.coverage.format);
}

#[test]
fn a_fold_of_shards_carries_every_state_and_reads_the_layout_before_it_as_unwatched() {
    let run = |file: &'static str, started: Starts| {
        let mut ran = test(file);
        ran.started = started;
        spec(vec![ran], vec![module("src/a.ts", vec![block(0, &[0])])])
    };
    let one = || watched(&[("test/run.ts", Some("bin/one.mjs"))]);
    let mut older = run("a.test.ts", Starts::Unwatched);
    older.version = LAYOUT.coverage.unwatched;
    let shards = [older, run("b.test.ts", one()), run("c.test.ts", watched(&[])), run("d.test.ts", Starts::Unwatchable)];
    let written: Vec<Vec<u8>> = shards.iter().map(fixture::write).collect();
    let folded = combined(&written.iter().map(Vec::as_slice).collect::<Vec<_>>()).unwrap();
    let held: Vec<Starts> = fixture::started(&folded.bytes).into_iter().map(|(_, started)| started).collect();
    assert_eq!(held, [Starts::Unwatched, one(), watched(&[]), Starts::Unwatchable]);
}
