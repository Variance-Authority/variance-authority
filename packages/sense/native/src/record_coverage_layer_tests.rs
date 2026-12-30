use super::*;

#[test]
fn a_carried_test_keeps_every_precondition_its_ids_did_not_list_in_order() {
    use crate::record_fixture::{self as fixture, block, module, spec, test};
    // The fixture names strings as it meets them, so these ids descend and repeat.
    let mut held = test("a.test.ts");
    held.preconditions = vec![("z-input", "z-digest"), ("a-input", "a-digest"), ("z-input", "z-digest")];
    let previous = fixture::write(&spec(vec![held, test("b.test.ts")], vec![module("src/a.ts", vec![block(0, &[0, 1])])]));
    let current = fixture::write(&spec(vec![test("b.test.ts")], vec![module("src/a.ts", vec![block(0, &[0])])]));
    let bytes = laid(&previous, &current, LayOptions::default()).unwrap().unwrap();
    let record = record_coverage::read(&bytes).unwrap();
    let coverage = record.coverage.unwrap();
    let strings = coverage.text().unwrap();
    let carried = (0..coverage.tests()).find(|test| strings.at(coverage.test_path[*test]) == "a.test.ts").unwrap();
    let inputs: Vec<(&str, &str)> = coverage.preconditions(carried)
        .map(|input| (strings.at(coverage.precondition_name[input]), strings.at(coverage.precondition_digest[input])))
        .collect();
    assert_eq!(inputs, [("a-input", "a-digest"), ("z-input", "z-digest")]);
}

#[test]
fn refuses_a_record_under_other_probes_naming_both() {
    use crate::record_fixture::{self as fixture, block, module, spec, test};
    let previous = fixture::write(&spec(vec![test("a.test.ts")], vec![module("src/a.ts", vec![block(0, &[0])])]));
    let mut other = spec(vec![test("b.test.ts")], vec![module("src/a.ts", vec![block(0, &[0])])]);
    other.instrumentation = "v8";
    let error = laid(&previous, &fixture::write(&other), LayOptions::default()).unwrap_err();
    assert!(error.contains("`istanbul`") && error.contains("`v8`"), "{error}");
}

#[test]
fn refuses_a_record_it_cannot_read() {
    use crate::record_fixture::{self as fixture, block, module, spec, test};
    let current = fixture::write(&spec(vec![test("b.test.ts")], vec![module("src/a.ts", vec![block(0, &[0])])]));
    assert!(laid(b"not a record", &current, LayOptions::default()).is_err());
}

#[test]
fn lays_over_the_layout_before_the_record_held_cases() {
    use crate::record_fixture::{self as fixture, block, module, spec, test};
    let mut uncased = spec(vec![test("a.test.ts")], vec![module("src/a.ts", vec![block(0, &[0])])]);
    uncased.version = LAYOUT.coverage.uncased;
    let current = fixture::write(&spec(vec![test("b.test.ts")], vec![module("src/a.ts", vec![block(0, &[0])])]));
    let bytes = laid(&fixture::write(&uncased), &current, LayOptions::default()).unwrap().unwrap();
    let (tests, _) = fixture::read(&bytes);
    assert_eq!(tests.iter().map(|(file, ..)| file.as_str()).collect::<Vec<_>>(), ["a.test.ts", "b.test.ts"]);
}

#[test]
fn pairs_no_callback_of_a_cut_that_lacks_its_sibling_and_owes_nobody_the_region_around_it_kept() {
    use crate::record_fixture::{self as fixture, block, module, spec, test, Block};
    let inside = |ordinal: u32, name: &str, owner: u32, called: &[u32]| Block { name: name.to_owned(), owner, ..block(ordinal, called) };
    // One text: the previous run cut both callbacks, `a` entering the first and
    // `b` the second; this run's writer cut only one of them.
    let both = vec![block(0, &[0, 1]), inside(1, "outer", 0, &[0, 1]), inside(2, "cb", 1, &[0]), inside(3, "cb", 1, &[1])];
    let lacking = vec![block(0, &[0]), inside(1, "outer", 0, &[]), inside(2, "cb", 1, &[])];
    let previous = fixture::write(&spec(vec![test("a.test.ts"), test("b.test.ts")], vec![module("src/a.ts", both)]));
    let current = fixture::write(&spec(vec![test("c.test.ts")], vec![module("src/a.ts", lacking)]));
    let (tests, modules) = fixture::read(&laid(&previous, &current, LayOptions::default()).unwrap().unwrap());
    // The one callback is neither: it takes the region around it, which holds both.
    assert_eq!(modules[0].2[2].1, ["a.test.ts", "b.test.ts"]);
    assert!(tests.iter().all(|(_, complete, _)| *complete), "{tests:?}");
}

#[test]
fn owes_a_run_to_a_test_whose_region_has_no_place_when_the_region_around_it_does_not_hold_it() {
    use crate::record_fixture::{self as fixture, block, module, spec, test, Block};
    let inside = |ordinal: u32, name: &str, owner: u32, called: &[u32]| Block { name: name.to_owned(), owner, ..block(ordinal, called) };
    // One text: `b` ran the callback from a handler it kept, never the function
    // that passed it; this run's writer did not cut the callback.
    let held = vec![block(0, &[0, 1]), inside(1, "outer", 0, &[0]), inside(2, "cb", 1, &[1])];
    let lacking = vec![block(0, &[0]), inside(1, "outer", 0, &[])];
    let previous = fixture::write(&spec(vec![test("a.test.ts"), test("b.test.ts")], vec![module("src/a.ts", held)]));
    let current = fixture::write(&spec(vec![test("c.test.ts")], vec![module("src/a.ts", lacking)]));
    let (tests, _) = fixture::read(&laid(&previous, &current, LayOptions::default()).unwrap().unwrap());
    let complete: Vec<_> = tests.iter().map(|(file, complete, _)| (file.as_str(), *complete)).collect();
    assert_eq!(complete, [("a.test.ts", true), ("b.test.ts", false), ("c.test.ts", true)]);
}

/// The tests on the function's region after a run recorded `a.test.ts` incomplete
/// under `now` over a row held under `held`, the run entering only the top level.
fn kept_on_the_other_region(held: &[(&'static str, &'static str)], now: &[(&'static str, &'static str)]) -> Vec<String> {
    use crate::record_fixture::{self as fixture, block, module, spec, test, Block, Test};
    let under = |complete: bool, inputs: &[(&'static str, &'static str)]| Test { complete, preconditions: inputs.to_vec(), ..test("a.test.ts") };
    let inner = |called: &[u32]| Block { owner: 0, ..block(1, called) };
    let previous = fixture::write(&spec(vec![under(true, held)], vec![module("src/a.ts", vec![block(0, &[]), inner(&[0])])]));
    let current = fixture::write(&spec(vec![under(false, now)], vec![module("src/a.ts", vec![block(0, &[0]), inner(&[])])]));
    let (_, modules) = fixture::read(&laid(&previous, &current, LayOptions::default()).unwrap().unwrap());
    modules[0].2[1].1.clone()
}

#[test]
fn an_incomplete_run_keeps_what_was_entered_while_every_precondition_it_was_entered_under_stands() {
    let held = [("a.test.ts", "one"), ("desktop.cjs", "one")];
    assert_eq!(kept_on_the_other_region(&held, &held), ["a.test.ts"]);
    // Another project of the file brings a setup file of its own.
    assert_eq!(kept_on_the_other_region(&held, &[held[0], held[1], ("mobile.cjs", "one")]), ["a.test.ts"]);
    // One that changed, and one that is gone.
    assert!(kept_on_the_other_region(&held, &[("a.test.ts", "two"), held[1]]).is_empty());
    assert!(kept_on_the_other_region(&held, &[held[0]]).is_empty());
}

#[test]
fn a_dropped_test_leaves_with_everything_it_entered_and_the_rest_stays_as_it_was() {
    use crate::record_fixture::{self as fixture, block, module, spec, test, Block};
    let inner = |called: &[u32]| Block { owner: 0, ..block(1, called) };
    let previous = fixture::write(&spec(vec![test("a.test.ts"), test("b.test.ts")], vec![module("src/a.ts", vec![block(0, &[0, 1]), inner(&[0])])]));
    let current = fixture::write(&spec(vec![], vec![]));
    let options = LayOptions { drop: Some(vec!["a.test.ts".to_owned(), "never.test.ts".to_owned()]), ..LayOptions::default() };
    let (tests, modules) = fixture::read(&laid(&previous, &current, options).unwrap().unwrap());
    let complete: Vec<_> = tests.iter().map(|(file, complete, _)| (file.as_str(), *complete)).collect();
    assert_eq!(complete, [("b.test.ts", true)]);
    assert_eq!(modules[0].2[0].1, ["b.test.ts"]);
    assert!(modules[0].2[1].1.is_empty());
}

/// How `a.test.ts`, held `was` in `src/a.ts`'s function `f1`, stands after a run
/// of `b.test.ts` recorded the file again under other text, cut into `now`.
fn stands_after(was: bool, now: &[&str]) -> u8 {
    use crate::record_fixture::{self as fixture, block, module, spec, test, Block, Module, Test};
    let held = Test { complete: was, ..test("a.test.ts") };
    let previous = fixture::write(&spec(vec![held], vec![module("src/a.ts", vec![block(0, &[]), Block { owner: 0, ..block(1, &[0]) }])]));
    // The fixture digests a region by its ordinal, so one that moved down reads as edited.
    let cut = now.iter().enumerate().map(|(at, name)| Block { name: (*name).to_owned(), owner: 0, ..block(at as u32 + 1, &[0]) });
    let blocks = std::iter::once(block(0, &[0])).chain(cut).collect();
    let current = fixture::write(&spec(vec![test("b.test.ts")], vec![Module { source: "text-2", ..module("src/a.ts", blocks) }]));
    stand(&laid(&previous, &current, LayOptions::default()).unwrap().unwrap(), "a.test.ts")
}

fn stand(bytes: &[u8], file: &str) -> u8 {
    let coverage = record_coverage::read(bytes).unwrap().coverage.unwrap();
    let strings = coverage.text().unwrap();
    let test = (0..coverage.tests()).find(|test| strings.at(coverage.test_path[*test]) == file).unwrap();
    coverage.test_complete[test]
}

#[test]
fn a_finished_test_whose_region_was_edited_and_still_holds_it_is_outrun_and_not_unfinished() {
    assert_eq!(stands_after(true, &["f1"]), 1, "nothing it entered moved");
    assert_eq!(stands_after(true, &["other", "f1"]), 2);
}

#[test]
fn a_test_that_never_finished_or_lost_a_region_stays_unfinished() {
    assert_eq!(stands_after(false, &["other", "f1"]), 0);
    assert_eq!(stands_after(true, &["other"]), 0);
}

#[test]
fn an_outrun_test_stays_outrun_until_it_loses_a_region() {
    use crate::record_fixture::{self as fixture, block, module, spec, test, Block, Module};
    let inside = |ordinal: u32, name: &str, called: &[u32]| Block { name: name.to_owned(), owner: 0, ..block(ordinal, called) };
    let run = |source: &'static str, blocks: Vec<Block>| fixture::write(&spec(vec![test("b.test.ts")], vec![Module { source, ..module("src/a.ts", blocks) }]));
    let lay = |previous: &[u8], current: &[u8]| laid(previous, current, LayOptions::default()).unwrap().unwrap();
    let first = fixture::write(&spec(vec![test("a.test.ts")], vec![module("src/a.ts", vec![block(0, &[]), inside(1, "f1", &[0])])]));
    let edited = || vec![block(0, &[0]), inside(1, "other", &[0]), inside(2, "f1", &[0])];
    let outrun = lay(&first, &run("text-2", edited()));
    assert_eq!(stand(&outrun, "a.test.ts"), 2);
    let again = lay(&outrun, &run("text-2", edited()));
    assert_eq!(stand(&again, "a.test.ts"), 2);
    let lost = lay(&again, &run("text-3", vec![block(0, &[0]), inside(1, "other", &[0])]));
    assert_eq!(stand(&lost, "a.test.ts"), 0);
}
