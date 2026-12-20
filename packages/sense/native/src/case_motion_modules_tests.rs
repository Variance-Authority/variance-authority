use super::*;
use crate::crossing_sets::SetPool;
use crate::journey_columns::{encode as frame, Column};
use crate::journey_format::{encode, CaseExtras, EncodedModule};
use crate::journey_journal::{Test, FINISHED};
use crate::journey_record::{Block, Module};

fn block(name: &str, start: u32) -> Block {
    Block { kind: "function".to_owned(), name: name.to_owned(), path: "entry".to_owned(), start_line: start, end_line: start + 4, source: true }
}

/// `src/total.ts` with `apply` and `round`, and `src/other.ts` with `format`.
fn shape() -> Vec<Module> {
    let module = |file: &str, blocks| Module { id: file.to_owned(), file: file.to_owned(), owners: None, blocks };
    vec![module("src/other.ts", vec![block("format", 1)]), module("src/total.ts", vec![block("apply", 10), block("round", 30)])]
}

/// A case index over `cases`, each `(id, file)`, where `entered[m][b]` lists the
/// cases that entered region `b` of module `m` of `modules`.
fn bytes_of(cases: &[(&str, &str)], modules: &[Module], entered: &[&[&[u32]]]) -> Vec<u8> {
    let tests: Vec<Test> = cases
        .iter()
        .map(|(id, file)| Test { id: (*id).to_owned(), file: (*file).to_owned(), name: (*id).to_owned(), project: None, runner: None, settled: FINISHED, heard: None })
        .collect();
    let mut sets = SetPool::new(tests.len());
    let called: Vec<Vec<_>> = entered.iter().map(|regions| regions.iter().map(|members| sets.intern(members)).collect()).collect();
    let loaded: Vec<Vec<bool>> = modules.iter().map(|module| vec![false; module.blocks.len()]).collect();
    let encoded: Vec<EncodedModule<'_>> = modules
        .iter()
        .enumerate()
        .map(|(at, module)| EncodedModule { module, called: &called[at], loaded: &loaded[at], overwritten: &[] })
        .collect();
    encode(&tests, &CaseExtras::default(), &encoded, &mut sets, None).unwrap()
}

fn journey(cases: &[(&str, &str)], modules: &[Module], entered: &[&[&[u32]]]) -> Journey {
    Journey::of("recorded", bytes_of(cases, modules, entered)).unwrap()
}

const CASES: [(&str, &str); 2] = [("discounts", "total.test.ts"), ("checks out", "flow.test.ts")];

fn every(journey: &Journey) -> Vec<bool> {
    vec![true; journey.tests()]
}

fn answer(base: &Journey, now: &Journey) -> (Vec<String>, Vec<String>, Vec<String>) {
    let MotionModules { moved, unread, cased } = modules(base, &every(base), now, &every(now)).unwrap();
    (moved, unread, cased)
}

#[test]
fn the_same_cases_in_the_same_regions_name_no_module() {
    let base = journey(&CASES, &shape(), &[&[&[1]], &[&[0, 1], &[0]]]);
    let now = journey(&CASES, &shape(), &[&[&[1]], &[&[0, 1], &[0]]]);
    assert_eq!(answer(&base, &now), (vec![], vec![], vec!["src/other.ts".to_owned(), "src/total.ts".to_owned()]));
}

#[test]
fn a_region_a_case_stopped_calling_names_its_module_alone() {
    let base = journey(&CASES, &shape(), &[&[&[1]], &[&[0], &[0]]]);
    let now = journey(&CASES, &shape(), &[&[&[1]], &[&[0], &[]]]);
    assert_eq!(answer(&base, &now).0, vec!["src/total.ts".to_owned()]);
}

#[test]
fn cases_are_matched_by_id_whatever_their_place() {
    let base = journey(&CASES, &shape(), &[&[&[1]], &[&[0], &[0]]]);
    let reversed = [CASES[1], CASES[0]];
    let now = journey(&reversed, &shape(), &[&[&[0]], &[&[1], &[1]]]);
    assert_eq!(answer(&base, &now).0, Vec::<String>::new());
}

#[test]
fn a_case_the_other_side_does_not_hold_moves_every_region_it_called() {
    let base = journey(&CASES, &shape(), &[&[&[1]], &[&[0], &[]]]);
    let now = journey(&CASES[..1], &shape(), &[&[&[]], &[&[0], &[]]]);
    assert_eq!(answer(&base, &now).0, vec!["src/other.ts".to_owned()]);
}

#[test]
fn a_region_on_other_lines_names_its_module() {
    let base = journey(&CASES, &shape(), &[&[&[1]], &[&[0], &[0]]]);
    let mut moved = shape();
    moved[1].blocks[1].start_line = 31;
    let now = journey(&CASES, &moved, &[&[&[1]], &[&[0], &[0]]]);
    assert_eq!(answer(&base, &now).0, vec!["src/total.ts".to_owned()]);
}

#[test]
fn a_module_only_the_base_holds_is_unread_and_a_module_no_case_crossed_is_not_cased() {
    let base = journey(&CASES, &shape(), &[&[&[]], &[&[0], &[0]]]);
    let now = journey(&CASES, &shape()[1..], &[&[&[0], &[0]]]);
    assert_eq!(answer(&base, &now), (vec![], vec!["src/other.ts".to_owned()], vec!["src/total.ts".to_owned()]));
}

#[test]
fn only_the_cases_each_side_keeps_are_compared() {
    // `checks out` stopped calling `format`, and `discounts` stopped calling `round`.
    let base = journey(&CASES, &shape(), &[&[&[1]], &[&[0], &[0]]]);
    let now = journey(&CASES, &shape(), &[&[&[]], &[&[0], &[]]]);
    let side = |file: Option<&str>, cases: Option<&str>| MotionSide {
        file: String::new(),
        section: None,
        cases: cases.map(|id| vec![id.to_owned()]),
        files: file.map(|file| vec![file.to_owned()]),
    };
    let base_kept = kept(&base, &side(Some("total.test.ts"), None)).unwrap();
    let now_kept = kept(&now, &side(None, Some("discounts"))).unwrap();
    assert_eq!((base_kept.clone(), now_kept.clone()), (vec![true, false], vec![true, false]));
    let read = modules(&base, &base_kept, &now, &now_kept).unwrap();
    assert_eq!((read.moved, read.cased), (vec!["src/total.ts".to_owned()], vec!["src/total.ts".to_owned()]));
}

#[test]
fn a_side_is_read_from_the_part_of_a_record_it_names() {
    let dir = tempfile::tempdir().unwrap();
    let index = bytes_of(&CASES, &shape(), &[&[&[1]], &[&[0], &[]]]);
    let before = bytes_of(&CASES, &shape(), &[&[&[1]], &[&[0], &[0]]]);
    let record = frame(
        vec![Column::Plain(LAYOUT.coverage.part("index"), index), Column::Plain(LAYOUT.coverage.part("before"), before)],
        LAYOUT.coverage.format,
    )
    .unwrap();
    let file = dir.path().join("coverage.bin");
    fs::write(&file, record).unwrap();
    let side = |section: Option<&str>| MotionSide { file: file.to_string_lossy().into_owned(), section: section.map(str::to_owned), cases: None, files: None };
    let read = compare(&side(Some("before")), &side(None)).unwrap().unwrap();
    assert_eq!(read.moved, vec!["src/total.ts".to_owned()]);
    assert_eq!(compare(&side(None), &side(None)).unwrap().unwrap().moved, Vec::<String>::new());
}

#[test]
fn cases_in_another_spelling_are_left_to_the_caller() {
    let dir = tempfile::tempdir().unwrap();
    let file = dir.path().join("rows.bin");
    fs::write(&file, b"{\"tests\":[],\"modules\":[]}").unwrap();
    let side = MotionSide { file: file.to_string_lossy().into_owned(), section: None, cases: None, files: None };
    assert!(side_bytes(&side.file, None).unwrap().is_none());
    assert!(compare(&side, &side).unwrap().is_none());
}
