use super::*;
use crate::crossing_sets::SetPool;
use crate::journey_format::{encode, CaseExtras, EncodedModule};
use crate::journey_journal::{Test, FINISHED};
use crate::journey_read::Journey;
use crate::journey_masks::tests::owners_by_lines;
use crate::journey_record::{Block, Module};

/// Eight cases. `setup` runs in every one, so it is structure. Two unit tests
/// of `a` take its first branch; `b`'s test takes both of `a`'s branches and
/// `b`; one unit test runs `c`; the end-to-end case runs everything; three
/// cases run setup alone.
fn recorded() -> JourneyMasks {
    recorded_in(|case| if case == 3 { "a.test.ts".to_owned() } else { format!("t{case}.test.ts") })
}

/// The cases of `recorded`, each declared in the file `file` names for it.
fn recorded_in(file: impl Fn(usize) -> String) -> JourneyMasks {
    let names = ["a unit", "b uses a", "c unit", "a again", "end to end", "setup one", "setup two", "setup three"];
    let modules = [
        module("src/a.ts", vec![block("module", "", 1, 20), block("function", "a", 1, 10), block("branch", "a", 3, 4), block("branch", "a", 6, 7)]),
        module("src/b.ts", vec![block("module", "", 1, 9), block("function", "b", 1, 9), block("branch", "b", 3, 4)]),
        module("src/c.ts", vec![block("module", "", 1, 5), block("function", "c", 1, 5)]),
        module("src/setup.ts", vec![block("module", "", 1, 4), block("function", "setup", 1, 4)]),
    ];
    let entered: [&[&[u32]]; 4] = [
        &[&[], &[0, 1, 3, 4], &[0, 1, 3, 4], &[1, 4]],
        &[&[], &[1, 4], &[1, 4]],
        &[&[], &[2, 4]],
        &[&[], &[0, 1, 2, 3, 4, 5, 6, 7]],
    ];
    masks_of(&names, file, &modules, &entered)
}

/// Ten cases over one module of fourteen functions, none of them structure: a
/// whole of eleven regions, a case of ten sharing nine of them (exactly nine
/// tenths), a case of ten sharing eight, and seven cases that run nothing.
fn at_the_threshold() -> JourneyMasks {
    let names = ["whole", "nine tenths", "eight tenths", "idle 1", "idle 2", "idle 3", "idle 4", "idle 5", "idle 6", "idle 7"];
    let mut blocks = vec![block("module", "", 1, 14)];
    blocks.extend((0..14).map(|at| block("function", &format!("f{at}"), at + 1, at + 1)));
    let modules = [module("src/w.ts", blocks)];
    let all: &[u32] = &[0, 1, 2];
    let mut called: Vec<&[u32]> = vec![&[]];
    called.extend([all, all, all, all, all, all, all, all, &[0, 1], &[0], &[0], &[1], &[2], &[2]]);
    masks_of(&names, |case| format!("w{case}.test.ts"), &modules, &[&called])
}

pub(crate) fn block(kind: &str, name: &str, start: u32, end: u32) -> Block {
    Block { kind: kind.to_owned(), name: name.to_owned(), path: String::new(), start_line: start, end_line: end, source: true }
}

pub(crate) fn module(file: &str, blocks: Vec<Block>) -> Module {
    Module { id: file.to_owned(), file: file.to_owned(), owners: Some(owners_by_lines(&blocks)), blocks }
}

/// A recording of `names`, each case in the file `file` names, where
/// `entered[m][b]` lists the cases that entered block `b` of module `m`.
pub(crate) fn masks_of(names: &[&str], file: impl Fn(usize) -> String, modules: &[Module], entered: &[&[&[u32]]]) -> JourneyMasks {
    let tests: Vec<Test> = names
        .iter()
        .enumerate()
        .map(|(case, name)| Test { id: format!("t{case}"), file: file(case), name: (*name).to_owned(), project: None, runner: None, settled: FINISHED, heard: None })
        .collect();
    masks_of_tests(&tests, modules, entered)
}

pub(crate) fn masks_of_tests(tests: &[Test], modules: &[Module], entered: &[&[&[u32]]]) -> JourneyMasks {
    let mut sets = SetPool::new(tests.len());
    let called: Vec<Vec<_>> = entered.iter().map(|blocks| blocks.iter().map(|members| sets.intern(members)).collect()).collect();
    let loaded: Vec<Vec<bool>> = modules.iter().map(|module| vec![false; module.blocks.len()]).collect();
    let encoded: Vec<EncodedModule<'_>> = modules
        .iter()
        .enumerate()
        .map(|(at, module)| EncodedModule { module, called: &called[at], loaded: &loaded[at], overwritten: &[] })
        .collect();
    let bytes = encode(tests, &CaseExtras::default(), &encoded, &mut sets, None).unwrap();
    JourneyMasks::of(Journey::of("recorded", bytes).unwrap()).unwrap()
}

fn cases(pieces: &[JourneyPiece]) -> Vec<(u32, u32, u32)> {
    pieces.iter().map(|piece| (piece.case.case, piece.case.blocks, piece.shared)).collect()
}

fn lines(blocks: &[JourneyBlock]) -> Vec<(&str, u32)> {
    blocks.iter().map(|block| (block.file.as_str(), block.line)).collect()
}

#[test]
fn what_a_test_alone_runs_is_split_from_what_its_pieces_run() {
    let mut masks = recorded();
    let answer = compose(&mut masks, "t1.test.ts", None).unwrap();
    assert!(answer.not_recorded.is_none());
    let test = answer.test.unwrap();
    assert_eq!((test.case, test.blocks, answer.suite, answer.structure), (1, 5, 8, 1));
    // Both unit tests of `a` sit inside it; the end-to-end case holds it.
    assert_eq!(cases(&answer.pieces), vec![(0, 2, 2), (3, 2, 2)]);
    assert_eq!(cases(&answer.wholes), vec![(4, 6, 5)]);
    assert_eq!(answer.explained, 2);
    assert!(answer.alike.is_empty());
    // `b` is its own layer; `a`'s second branch is a path of a piece that only it reaches.
    assert_eq!(lines(&answer.own), vec![("src/b.ts", 1), ("src/b.ts", 3)]);
    assert_eq!(lines(&answer.reached), vec![("src/a.ts", 6)]);
}

#[test]
fn a_test_its_pieces_explain_leaves_nothing() {
    let mut masks = recorded();
    let answer = compose(&mut masks, "t4.test.ts", None).unwrap();
    assert_eq!(answer.test.unwrap().blocks, 6);
    assert_eq!(cases(&answer.pieces), vec![(1, 5, 5), (0, 2, 2), (3, 2, 2), (2, 1, 1)]);
    assert!(answer.wholes.is_empty());
    assert_eq!(answer.explained, 6);
    assert!(answer.own.is_empty() && answer.reached.is_empty());
}

#[test]
fn a_test_with_the_same_journey_is_alike_and_not_a_piece() {
    let mut masks = recorded();
    let answer = compose(&mut masks, "a.test.ts", None).unwrap();
    assert_eq!(answer.test.unwrap().case, 3);
    assert!(answer.pieces.is_empty());
    // Named, so a reader can say which test it duplicates, not only that one does.
    assert_eq!(answer.alike.iter().map(|case| (case.case, case.name.as_str(), case.blocks)).collect::<Vec<_>>(), vec![(0, "a unit", 2)]);
    assert_eq!(cases(&answer.wholes), vec![(1, 5, 2), (4, 6, 2)]);
    assert_eq!(lines(&answer.own), vec![("src/a.ts", 1), ("src/a.ts", 3)]);
    assert!(answer.reached.is_empty());
}

#[test]
fn a_test_that_runs_only_structure_has_no_footprint_and_is_alike_every_other_that_runs_only_structure() {
    let mut masks = recorded();
    let answer = compose(&mut masks, "t5.test.ts", None).unwrap();
    assert_eq!((answer.test.unwrap().blocks, answer.structure), (0, 1));
    assert!(answer.pieces.is_empty() && answer.wholes.is_empty() && answer.own.is_empty());
    assert_eq!(answer.alike.iter().map(|case| (case.case, case.blocks)).collect::<Vec<_>>(), vec![(6, 0), (7, 0)]);
}

#[test]
fn a_test_is_named_by_its_file_and_a_word_of_its_name() {
    let mut masks = recorded();
    assert_eq!(compose(&mut masks, "t1.test.ts", Some("USES")).unwrap().test.unwrap().case, 1);
    assert_eq!(
        compose(&mut masks, "t1.test.ts", Some("nothing")).unwrap().not_recorded.unwrap(),
        "No recorded test in t1.test.ts has nothing in its name. Its 1 recorded test:\n  b uses a"
    );
    assert_eq!(
        compose(&mut masks, "absent.test.ts", None).unwrap().not_recorded.unwrap(),
        "The recording holds no test declared in absent.test.ts."
    );
}

#[test]
fn several_tests_in_a_file_are_named_rather_than_chosen() {
    let tests: Vec<Test> = ["first", "second"]
        .iter()
        .map(|name| Test { id: (*name).to_owned(), file: "x.test.ts".to_owned(), name: (*name).to_owned(), project: None, runner: None, settled: FINISHED, heard: None })
        .collect();
    let module = Module { id: "src/x.ts".to_owned(), file: "src/x.ts".to_owned(), blocks: Vec::new(), owners: None };
    let mut sets = SetPool::new(tests.len());
    let encoded = [EncodedModule { module: &module, called: &[], loaded: &[], overwritten: &[] }];
    let mut masks = JourneyMasks::of(Journey::of("two", encode(&tests, &CaseExtras::default(), &encoded, &mut sets, None).unwrap()).unwrap()).unwrap();
    assert_eq!(
        compose(&mut masks, "x.test.ts", None).unwrap().not_recorded.unwrap(),
        "x.test.ts declares 2 recorded tests; name one of them:\n  first\n  second"
    );
}

#[test]
fn nine_tenths_inside_is_a_piece_and_eight_tenths_is_not() {
    let mut masks = at_the_threshold();
    let whole = compose(&mut masks, "w0.test.ts", None).unwrap();
    assert_eq!((whole.test.unwrap().blocks, whole.structure), (11, 0));
    assert_eq!(cases(&whole.pieces), vec![(1, 10, 9)]);
    let nine = compose(&mut masks, "w1.test.ts", None).unwrap();
    assert_eq!(cases(&nine.wholes), vec![(0, 11, 9)]);
    let eight = compose(&mut masks, "w2.test.ts", None).unwrap();
    assert!(eight.pieces.is_empty() && eight.wholes.is_empty());
}

fn regions(answer: &TestRan) -> Vec<(&str, &str, u32, u32, bool)> {
    answer
        .modules
        .iter()
        .flat_map(|module| module.regions.iter().map(move |region| (module.file.as_str(), region.kind.as_str(), region.line, region.end, region.entered)))
        .collect()
}

#[test]
fn a_test_ran_marks_each_region_of_the_modules_it_entered() {
    let mut masks = recorded();
    let answer = ran_each(&mut masks, "t0.test.ts", &[None]).unwrap().remove(0);
    assert!(answer.not_recorded.is_none());
    assert_eq!((answer.test.as_ref().unwrap().case, answer.suite), (0, 8));
    // `b.ts` and `c.ts` it never entered, so they are left out; `a`'s second branch it passed by.
    assert_eq!(
        regions(&answer),
        vec![
            ("src/a.ts", "function", 1, 10, true),
            ("src/a.ts", "branch", 3, 4, true),
            ("src/a.ts", "branch", 6, 7, false),
            ("src/setup.ts", "function", 1, 4, true),
        ]
    );
    assert_eq!(answer.modules[0].regions[2].function.as_deref(), Some("a"));
}

fn taken(answer: &TestRan) -> Vec<(u32, u32, Option<u32>)> {
    answer
        .modules
        .iter()
        .flat_map(|module| module.regions.iter().map(|region| (region.line, region.others, region.smallest.as_ref().map(|case| case.case))))
        .collect()
}

#[test]
fn a_test_ran_says_how_many_other_tests_entered_each_region_and_the_smallest_of_them() {
    let mut masks = recorded();
    // `a again` (3 regions) is smaller than `b uses a` (6) and the end-to-end case (7);
    // the branch `t0` passed by only `b uses a` and the end-to-end case take.
    assert_eq!(taken(&ran_each(&mut masks, "t0.test.ts", &[None]).unwrap().remove(0)), vec![(1, 3, Some(3)), (3, 3, Some(3)), (6, 2, Some(1)), (1, 7, Some(5))]);
    let mut masks = at_the_threshold();
    // `f9` and `f10` only the whole enters; `f11` it passes by, and `nine tenths` takes it.
    let rows = taken(&ran_each(&mut masks, "w0.test.ts", &[None]).unwrap().remove(0));
    assert_eq!(&rows[9..12], &[(10, 0, None), (11, 0, None), (12, 1, Some(1))]);
}

#[test]
fn tests_ran_together_answer_each_name_as_it_is_answered_alone_in_the_order_asked() {
    let mut masks = recorded_in(|_| "s.test.ts".to_owned());
    let asked = [Some("b uses a"), Some("absent"), Some("a unit"), Some("b uses a")];
    let together = ran_each(&mut masks, "s.test.ts", &asked).unwrap();
    let alone: Vec<TestRan> = asked.iter().map(|&name| ran_each(&mut recorded_in(|_| "s.test.ts".to_owned()), "s.test.ts", &[name]).unwrap().remove(0)).collect();
    let read = |answers: &[TestRan]| -> Vec<(Option<u32>, Option<String>, Vec<(String, String, u32, u32, bool)>, Vec<(u32, u32, Option<u32>)>)> {
        answers
            .iter()
            .map(|answer| {
                let held = regions(answer).into_iter().map(|(file, kind, line, end, entered)| (file.to_owned(), kind.to_owned(), line, end, entered)).collect();
                (answer.test.as_ref().map(|case| case.case), answer.not_recorded.clone(), held, taken(answer))
            })
            .collect()
    };
    assert_eq!(read(&together), read(&alone));
    assert_eq!(together.iter().map(|answer| answer.test.as_ref().map(|case| case.case)).collect::<Vec<_>>(), vec![Some(1), None, Some(0), Some(1)]);
    assert!(together[1].not_recorded.as_deref().unwrap().starts_with("No recorded test in s.test.ts has absent in its name."));
}

#[test]
fn tests_ran_together_give_a_read_failure_only_to_the_names_that_chose_a_case() {
    let mut masks = recorded_in(|_| "s.test.ts".to_owned());
    let damaged = masks.bits.iter().position(|bit| bit.shape != Shape::Module).unwrap();
    masks.bits[damaged].called = u32::MAX;
    let answers = ran_each(&mut masks, "s.test.ts", &[Some("absent"), Some("a unit")]).unwrap();
    let reasons: Vec<&str> = answers.iter().map(|answer| answer.not_recorded.as_deref().unwrap()).collect();
    assert!(reasons[0].starts_with("No recorded test in s.test.ts has absent in its name."), "{}", reasons[0]);
    assert!(reasons[1].starts_with("the recording did not read ("), "{}", reasons[1]);
}

#[test]
fn a_test_ran_refuses_a_test_the_recording_cannot_choose() {
    let mut masks = recorded();
    assert_eq!(ran_each(&mut masks, "absent.test.ts", &[None]).unwrap().remove(0).not_recorded.unwrap(), "The recording holds no test declared in absent.test.ts.");
}

#[test]
fn a_test_ran_says_which_modules_the_record_names_no_owners_for() {
    // The same module twice, once as an instrumenter writes it and once as a record written before regions named their owners.
    let blocks = || vec![block("module", "", 1, 10), block("function", "f", 1, 10), block("branch", "f", 3, 4)];
    let modules = [module("src/m.ts", blocks()), Module { owners: None, ..module("src/n.ts", blocks()) }];
    let entered: [&[&[u32]]; 2] = [&[&[], &[0], &[]], &[&[], &[0], &[]]];
    let mut masks = masks_of(&["unit"], |_| "m0.test.ts".to_owned(), &modules, &entered);
    let answer = ran_each(&mut masks, "m0.test.ts", &[None]).unwrap().remove(0);
    let named: Vec<(&str, bool)> = answer.modules.iter().map(|module| (module.file.as_str(), module.owners_named)).collect();
    assert_eq!(named, vec![("src/m.ts", true), ("src/n.ts", false)]);
}

#[test]
fn a_test_ran_marks_structure_whether_each_regions_function_was_entered_and_the_case_id() {
    // Two cases over `f`, `g` and `setup`: each enters its own function, and both enter `setup`.
    let modules = [module(
        "src/m.ts",
        vec![
            block("module", "", 1, 30),
            block("function", "f", 1, 10),
            block("branch", "f", 3, 4),
            block("function", "g", 12, 20),
            block("handler", "g", 14, 15),
            block("function", "setup", 22, 30),
        ],
    )];
    let entered: [&[&[u32]]; 1] = [&[&[], &[0], &[0], &[1], &[1], &[0, 1]]];
    let mut masks = masks_of(&["f unit", "g unit"], |case| format!("m{case}.test.ts"), &modules, &entered);
    let answer = ran_each(&mut masks, "m0.test.ts", &[None]).unwrap().remove(0);
    assert_eq!(answer.test.as_ref().unwrap().id, "t0");
    let rows: Vec<(&str, u32, bool, Option<bool>)> =
        answer.modules[0].regions.iter().map(|region| (region.kind.as_str(), region.line, region.structure, region.function_entered)).collect();
    assert_eq!(
        rows,
        vec![
            ("function", 1, false, Some(true)),
            ("branch", 3, false, Some(true)),
            ("function", 12, false, Some(false)),
            ("handler", 14, false, Some(false)),
            ("function", 22, true, Some(true)),
        ]
    );
}
