use super::*;
use crate::crossing_sets::{self, SetPool};
use crate::journey_journal::{FINISHED, STOPPED, UNSETTLED};
use crate::journey_record::Module;
use crate::line_map::Hunk;

fn case(file: &str, name: &str) -> Test {
    Test { id: format!("{file} > {name}"), file: file.to_owned(), name: name.to_owned(), project: None, runner: Some("vitest".to_owned()), settled: 0, heard: None }
}

fn regions(file: &str, lines: &[u32]) -> Module {
    let blocks = lines
        .iter()
        .enumerate()
        .map(|(at, line)| Block { kind: "function".to_owned(), name: format!("f{at}"), path: format!("f{at}"), start_line: *line, end_line: *line, source: true })
        .collect();
    Module { id: file.to_owned(), file: file.to_owned(), blocks, owners: None }
}

/// An index whose module `file` has a region at each line, `called[region]` naming its cases by position.
fn index(tests: &[Test], modules: &[(&str, &[u32], Vec<Vec<u32>>)]) -> Vec<u8> {
    let mut sets = SetPool::new(tests.len());
    let held: Vec<(Module, Vec<u32>, Vec<bool>)> = modules
        .iter()
        .map(|(file, lines, called)| (regions(file, lines), called.iter().map(|members| sets.intern(members)).collect(), vec![false; called.len()]))
        .collect();
    let encoded: Vec<EncodedModule<'_>> = held.iter().map(|(module, called, loaded)| EncodedModule { module, called, loaded, overwritten: &[] }).collect();
    journey_format::encode(tests, &CaseExtras::default(), &encoded, &mut sets, None).unwrap()
}

/// Each module's file and, per region, the names of the cases it holds.
fn read(bytes: &[u8]) -> Vec<(String, Vec<u32>, Vec<Vec<String>>)> {
    let (shard, cuts) = read_held(bytes).unwrap().unwrap();
    shard
        .modules
        .iter()
        .zip(&cuts)
        .map(|(module, cut)| {
            let named = module
                .called
                .iter()
                .map(|set| {
                    let held = crossing_sets::set_slice(&shard.set_bytes, &shard.set_offsets, *set).unwrap();
                    crossing_sets::decode_set(held, shard.tests.len()).unwrap().into_iter().map(|at| shard.tests[at as usize].name.clone()).collect()
                })
                .collect();
            (module.file.clone(), cut.blocks.iter().map(|block| block.start_line).collect(), named)
        })
        .collect()
}

fn set(files: &[&str]) -> FxHashSet<String> {
    files.iter().map(|file| (*file).to_owned()).collect()
}

fn ran(files: &[&str], present: &[&str]) -> Files<'static> {
    Files { ran: set(files), finished: set(files), cases: None, present: Present::Among(set(present)), edits: Edits::One, same_text: None, same_before_text: None }
}

#[test]
fn writes_the_run_alone_over_no_index() {
    let fresh = index(&[case("a.test.ts", "one")], &[("a.ts", &[1], vec![vec![0]])]);
    let layers = layer(None, &fresh, &ran(&["a.test.ts"], &[]), None, true).unwrap();
    assert_eq!(layers.merged, fresh);
    assert_eq!(layers.cases, ["a.test.ts > one"]);
    assert!(layers.before.is_none());
}

#[test]
fn replaces_a_finished_file_carries_the_rest_and_retires_a_file_the_checkout_lost() {
    let held = index(
        &[case("a.test.ts", "old"), case("b.test.ts", "kept"), case("c.test.ts", "gone")],
        &[("m.ts", &[1, 2], vec![vec![0, 1], vec![2]])],
    );
    let fresh = index(&[case("a.test.ts", "new")], &[("m.ts", &[1, 2], vec![vec![], vec![0]])]);
    let layers = layer(Some(&held), &fresh, &ran(&["a.test.ts"], &["a.test.ts", "b.test.ts"]), None, true).unwrap();
    assert_eq!(layers.cases, ["a.test.ts > new", "b.test.ts > kept"]);
    assert_eq!(read(&layers.merged), [("m.ts".to_owned(), vec![1, 2], vec![vec!["kept".to_owned()], vec!["new".to_owned()]])]);
    let before = layers.before.unwrap();
    assert_eq!(read(&before), [("m.ts".to_owned(), vec![1, 2], vec![vec!["old".to_owned()], vec![]])]);
}

#[test]
fn replaces_a_case_that_finished_in_a_file_the_run_left_unfinished_and_lays_any_other_over() {
    let held = index(&[case("a.test.ts", "one"), case("a.test.ts", "two")], &[("m.ts", &[1, 2], vec![vec![0], vec![0, 1]]), ("n.ts", &[1], vec![vec![0]])]);
    let laid_when = |settled: u8, cases: Option<&[&str]>| {
        let files = Files { finished: set(&[]), cases: cases.map(set), ..ran(&["a.test.ts"], &["a.test.ts"]) };
        let fresh = index(&[Test { settled, ..case("a.test.ts", "one") }], &[("m.ts", &[1, 2], vec![vec![0], vec![]])]);
        read(&layer(Some(&held), &fresh, &files, None, false).unwrap().merged)
    };
    let named = |names: &[&str]| names.iter().map(|name| (*name).to_owned()).collect::<Vec<_>>();
    let replaced = vec![("m.ts".to_owned(), vec![1, 2], vec![named(&["one"]), named(&["two"])])];
    let laid_over = vec![
        ("m.ts".to_owned(), vec![1, 2], vec![named(&["one"]), named(&["one", "two"])]),
        ("n.ts".to_owned(), vec![1], vec![named(&["one"])]),
    ];
    assert_eq!(laid_when(FINISHED, None), replaced);
    assert_eq!(laid_when(FINISHED, Some(&["a.test.ts > one"])), replaced);
    assert_eq!(laid_when(FINISHED, Some(&["a.test.ts > two"])), laid_over);
    assert_eq!(laid_when(STOPPED, None), laid_over);
    assert_eq!(laid_when(UNSETTLED, None), laid_over);
}

/// Who calls each region of `m.ts` once a run that finished `ran` alone, calling the second region, is laid over `held`, each case calling the region of its place.
fn laid_when_one_of(held: &[&str], ran_id: &str) -> Vec<Vec<String>> {
    let named = |id: &&str| Test { id: (*id).to_owned(), runner: None, settled: FINISHED, ..case("a.test.ts", "pays") };
    let held = index(&held.iter().map(named).collect::<Vec<_>>(), &[("m.ts", &[1, 2], vec![vec![0], vec![1]])]);
    let fresh = index(&[named(&ran_id)], &[("m.ts", &[1, 2], vec![vec![], vec![0]])]);
    let files = Files { finished: set(&[]), ..ran(&["a.test.ts"], &["a.test.ts"]) };
    let shard = read_held(&layer(Some(&held), &fresh, &files, None, false).unwrap().merged).unwrap().unwrap().0;
    let ids_of = |set: &u32| {
        let held = crossing_sets::set_slice(&shard.set_bytes, &shard.set_offsets, *set).unwrap();
        crossing_sets::decode_set(held, shard.tests.len()).unwrap().into_iter().map(|at| shard.tests[at as usize].id.clone()).collect()
    };
    shard.modules[0].called.iter().map(ids_of).collect()
}

#[test]
fn replaces_the_copy_of_a_case_one_project_finished_and_keeps_the_other_projects() {
    let (dom, node) = ("|dom| a.test.ts > pays", "|node| a.test.ts > pays");
    assert_eq!(laid_when_one_of(&[dom, node], dom), [vec![], vec![dom.to_owned(), node.to_owned()]]);
}

#[test]
fn lays_a_run_of_one_of_two_cases_sharing_a_name_over_the_one_its_id_names() {
    // A run of either of the two calls it by the first one's id.
    let (first, second) = ("a.test.ts > pays", "a.test.ts > pays#1");
    assert_eq!(laid_when_one_of(&[first, second], first), [vec![first.to_owned()], vec![first.to_owned(), second.to_owned()]]);
}

#[test]
fn writes_the_run_alone_over_an_index_naming_a_set_its_pool_does_not_hold() {
    let tests = [case("b.test.ts", "kept")];
    let fresh = index(&[case("a.test.ts", "new")], &[("m.ts", &[1], vec![vec![0]])]);
    // Region 0 names a set past the pool in `called`, then in `overwritten`.
    for (called, overwritten) in [(vec![99], vec![]), (vec![0], vec![99])] {
        let mut sets = SetPool::new(tests.len());
        let called: Vec<u32> = called.into_iter().map(|set| if set == 0 { sets.intern(&[0]) } else { set }).collect();
        let module = regions("kept.ts", &[1]);
        let encoded = [EncodedModule { module: &module, called: &called, loaded: &[false], overwritten: &overwritten }];
        let held = journey_format::encode(&tests, &CaseExtras::default(), &encoded, &mut sets, None).unwrap();
        let layers = layer(Some(&held), &fresh, &ran(&["a.test.ts"], &["a.test.ts", "b.test.ts"]), None, true).unwrap();
        assert_eq!(layers.merged, fresh);
        assert_eq!(layers.cases, ["a.test.ts > new"]);
    }
}

#[test]
fn lands_held_cases_where_the_edit_moved_their_region() {
    let held = index(&[case("a.test.ts", "one"), case("b.test.ts", "two")], &[("m.ts", &[1, 2], vec![vec![0], vec![1]])]);
    let fresh = index(&[case("a.test.ts", "one")], &[("m.ts", &[1, 4], vec![vec![0], vec![]])]);
    let mut files = ran(&["a.test.ts"], &["a.test.ts", "b.test.ts"]);
    let edit = |_: &str| Ok(Some(Edit { lines: [Hunk { old_start: 1, old_count: 0, new_start: 2, new_count: 2 }].into_iter().collect(), reading: None }));
    files.edits = Edits::Asked(&edit);
    let layers = layer(Some(&held), &fresh, &files, None, false).unwrap();
    assert_eq!(read(&layers.merged), [("m.ts".to_owned(), vec![1, 4], vec![vec!["one".to_owned()], vec!["two".to_owned()]])]);
}

#[test]
fn lays_a_retired_before_over_the_one_kept() {
    let kept = index(&[case("a.test.ts", "first"), case("b.test.ts", "other")], &[("m.ts", &[1], vec![vec![0, 1]])]);
    let retired = index(&[case("a.test.ts", "second")], &[("m.ts", &[1], vec![vec![0]])]);
    assert_eq!(layer_before(None, Some(&retired), set(&[])).unwrap(), Some(retired.clone()));
    assert_eq!(layer_before(Some(&kept), None, set(&[])).unwrap(), Some(kept.clone()));
    let laid = layer_before(Some(&kept), Some(&retired), set(&["a.test.ts"])).unwrap().unwrap();
    assert_eq!(read(&laid), [("m.ts".to_owned(), vec![1], vec![vec!["second".to_owned(), "other".to_owned()]])]);
}

#[test]
fn follows_each_held_module_onto_the_cut_its_rows_were_landed_at_whatever_its_lines() {
    let held = index(&[case("a.test.ts", "one")], &[("m.ts", &[1, 2], vec![vec![], vec![0]])]);
    let at = |lines: &[u32]| RowCut { file: "m.ts".to_owned(), blocks: regions("m.ts", lines).blocks, owners: vec![NO_OWNER; lines.len()] };
    let asked = std::cell::Cell::new(0);
    let edit = |_: &str| {
        asked.set(asked.get() + 1);
        Ok(Some(Edit { lines: [Hunk { old_start: 1, old_count: 0, new_start: 2, new_count: 3 }].into_iter().collect(), reading: None }))
    };
    let elsewhere = RowCut { file: "n.ts".to_owned(), ..at(&[1, 2]) };
    assert!(follow_cuts(&held, &[elsewhere], &edit).unwrap().is_none());
    // A module the index does not hold asks no edit.
    assert_eq!(asked.get(), 0);
    // An edit in place moves no line, and the case ran another text all the same.
    let in_place = |_: &str| Ok(Some(Edit { lines: [Hunk { old_start: 2, old_count: 1, new_start: 2, new_count: 1 }].into_iter().collect(), reading: Some("bodies".to_owned()) }));
    let edited = follow_cuts(&held, &[at(&[1, 2])], &in_place).unwrap().unwrap();
    assert_eq!(read(&edited), [("m.ts".to_owned(), vec![1, 2], vec![vec![], vec![]])]);
    let followed = follow_cuts(&held, &[at(&[1, 5])], &edit).unwrap().unwrap();
    assert_eq!(read(&followed), [("m.ts".to_owned(), vec![1, 5], vec![vec![], vec!["one".to_owned()]])]);
}

#[test]
fn asks_an_edit_only_of_a_module_both_indexes_hold() {
    let held = index(&[case("a.test.ts", "one")], &[("m.ts", &[1], vec![vec![0]])]);
    let fresh = index(&[case("a.test.ts", "one")], &[("m.ts", &[1], vec![vec![0]]), ("n.ts", &[1], vec![vec![0]])]);
    let asked = std::cell::RefCell::new(Vec::new());
    let ask = |file: &str| -> Result<Option<Edit>, String> {
        asked.borrow_mut().push(file.to_owned());
        Ok(Some(Edit::default()))
    };
    let mut files = ran(&["a.test.ts"], &["a.test.ts"]);
    files.edits = Edits::Asked(&ask);
    layer(Some(&held), &fresh, &files, None, false).unwrap();
    assert_eq!(*asked.borrow(), ["m.ts"]);
    // No index to lay over asks nothing.
    asked.borrow_mut().clear();
    layer(None, &fresh, &files, None, false).unwrap();
    assert!(asked.borrow().is_empty());
}

#[test]
fn folds_many_removed_regions_onto_one_and_keeps_no_set_of_only_some_of_their_cases() {
    const REMOVED: u32 = 300;
    let block = |kind: &str, at: u32, end: u32| Block { kind: kind.to_owned(), name: format!("f{at}"), path: format!("f{at}"), start_line: at, end_line: end, source: true };
    let cut = |blocks: Vec<Block>, tests: &[Test], called: Vec<Vec<u32>>| {
        let mut sets = SetPool::new(tests.len());
        let called: Vec<u32> = called.iter().map(|members| sets.intern(members)).collect();
        let module = Module { id: "m.ts".to_owned(), file: "m.ts".to_owned(), blocks, owners: None };
        let encoded = [EncodedModule { module: &module, called: &called, loaded: &vec![false; called.len()], overwritten: &[] }];
        journey_format::encode(tests, &CaseExtras::default(), &encoded, &mut sets, None).unwrap()
    };
    let tests: Vec<Test> = (0..REMOVED).map(|at| case("a.test.ts", &format!("case {at}"))).collect();
    let held = cut(
        std::iter::once(block("module", 1, REMOVED + 2)).chain((2..REMOVED + 2).map(|line| block("function", line, line))).collect(),
        &tests,
        std::iter::once(vec![]).chain((0..REMOVED).map(|at| vec![at])).collect(),
    );
    let fresh = cut(vec![block("module", 1, 2)], &[case("b.test.ts", "one")], vec![vec![0]]);
    let mut files = ran(&["b.test.ts"], &["a.test.ts", "b.test.ts"]);
    let edit = |_: &str| Ok(Some(Edit { lines: [Hunk { old_start: 2, old_count: i64::from(REMOVED), new_start: 1, new_count: 0 }].into_iter().collect(), reading: Some("bodies".to_owned()) }));
    files.edits = Edits::Asked(&edit);

    let shard = read_held(&layer(Some(&held), &fresh, &files, None, false).unwrap().merged).unwrap().unwrap().0;

    let marked = crossing_sets::set_slice(&shard.set_bytes, &shard.set_offsets, shard.modules[0].overwritten[0]).unwrap();
    assert_eq!(crossing_sets::decode_set(marked, shard.tests.len()).unwrap().len(), REMOVED as usize);
    // Each case's own set, the whole, the empty one and the run's; not one per region joined.
    assert!(shard.set_offsets.len() <= REMOVED as usize + 5, "{} sets", shard.set_offsets.len());
}
