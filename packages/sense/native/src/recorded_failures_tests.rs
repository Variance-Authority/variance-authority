use std::fs;
use std::path::PathBuf;

use super::{failures, FailedFile, LandedFile, RecordedFailures};
use crate::journey_columns::{encode, Column};
use crate::journey_journal::{FINISHED, STOPPED};
use crate::record_fixture::{self as fixture, block, module, spec, test, Spec, Test};
use crate::record_layout::LAYOUT;

fn unfinished(file: &'static str) -> Test {
    Test { complete: false, ..test(file) }
}

/// A case index of `(file, name, stopped)` rows, each case's id its name.
fn cases(version: u8, rows: &[(&str, &str, u8)]) -> Vec<u8> {
    let (mut blob, mut offsets, mut files, mut names) = (Vec::new(), vec![0], Vec::new(), Vec::new());
    for (file, name, _) in rows {
        for (text, ids) in [(file, &mut files), (name, &mut names)] {
            ids.push(offsets.len() as u32 - 1);
            blob.extend_from_slice(text.as_bytes());
            offsets.push(blob.len() as u32);
        }
    }
    let stopped = rows.iter().map(|row| row.2).collect();
    encode(
        vec![
            Column::Blob("strings.blob", blob, offsets.clone()),
            Column::Words("strings.off", offsets),
            Column::Words("tests.id", names.clone()),
            Column::Words("tests.file", files),
            Column::Words("tests.name", names),
            Column::Bytes("tests.stopped", stopped),
        ],
        version,
    )
    .unwrap()
}

fn written(name: &str, spec: &Spec) -> PathBuf {
    let path = std::env::temp_dir().join(format!("va-recorded-failures-{}-{name}.bin", std::process::id()));
    fs::write(&path, fixture::write(spec)).unwrap();
    path
}

fn read(name: &str, spec: &Spec, landed: Option<&[LandedFile]>) -> Result<RecordedFailures, String> {
    let path = written(name, spec);
    let found = failures(&path, landed);
    fs::remove_file(path).unwrap();
    found
}

fn whole(file: &str) -> LandedFile {
    LandedFile { file: file.to_owned(), cases: None }
}

fn part(file: &str, cases: &[&str]) -> LandedFile {
    LandedFile { file: file.to_owned(), cases: Some(cases.iter().map(|id| (*id).to_owned()).collect()) }
}

fn failed(file: &str, cases: &[&str], unsure: bool, read: Option<&[&str]>) -> FailedFile {
    let owned = |all: &[&str]| all.iter().map(|one| (*one).to_owned()).collect();
    FailedFile { file: file.to_owned(), cases: owned(cases), unsure, read: read.map(owned) }
}

fn with_index(tests: Vec<Test>, modules: Vec<fixture::Module>, index: Vec<u8>) -> Spec {
    Spec { parts: vec![("index", index)], ..spec(tests, modules) }
}

#[test]
fn names_the_failed_cases_of_each_landed_file_and_every_module_it_entered_once() {
    let spec = with_index(
        vec![unfinished("b.test.ts"), Test { preconditions: vec![("setup.ts", "v1:0")], ..unfinished("a.test.ts") }, test("c.test.ts"), test("old.test.ts")],
        vec![
            module("src/one.ts", vec![block(0, &[0, 1]), block(1, &[1])]),
            module("src/two.ts", vec![block(0, &[2])]),
        ],
        cases(LAYOUT.cases.format, &[("a.test.ts", "z", STOPPED), ("a.test.ts", "m", STOPPED), ("a.test.ts", "ok", FINISHED), ("b.test.ts", "quiet", FINISHED), ("c.test.ts", "c", STOPPED)]),
    );
    let landed = [whole("a.test.ts"), whole("b.test.ts"), whole("c.test.ts")];
    assert_eq!(
        read("named", &spec, Some(&landed)).unwrap(),
        RecordedFailures {
            failures: vec![
                failed("a.test.ts", &["m", "z"], false, Some(&["a.test.ts", "setup.ts", "src/one.ts"])),
                failed("b.test.ts", &[], true, Some(&["b.test.ts", "src/one.ts"])),
            ],
            beside: vec!["c.test.ts".to_owned()],
        }
    );
}

#[test]
fn leaves_out_the_cases_a_run_of_part_of_a_file_did_not_lay() {
    let index = cases(LAYOUT.cases.format, &[("a.test.ts", "earlier", STOPPED), ("a.test.ts", "own", STOPPED)]);
    let spec = with_index(vec![unfinished("a.test.ts")], vec![], index);
    assert_eq!(read("part", &spec, Some(&[part("a.test.ts", &["own"])])).unwrap().failures, vec![failed("a.test.ts", &["own"], false, None)]);
    // No runs record says which cases are the run's.
    assert_eq!(read("unsaid", &spec, None).unwrap().failures, vec![failed("a.test.ts", &[], false, None)]);
}

#[test]
fn says_nothing_of_a_run_whose_every_file_finished() {
    let spec = spec(vec![test("a.test.ts")], vec![]);
    assert_eq!(read("finished", &spec, None).unwrap(), RecordedFailures::default());
}

#[test]
fn refuses_a_record_that_is_not_there_and_a_case_index_it_does_not_read() {
    let absent = std::env::temp_dir().join("va-recorded-failures-absent.bin");
    assert!(failures(&absent, None).unwrap_err().starts_with("no record at "));
    let spec = with_index(vec![unfinished("a.test.ts")], vec![], cases(99, &[("a.test.ts", "one", STOPPED)]));
    assert_eq!(read("version", &spec, None).unwrap_err(), "unsupported execution index version: 99");
}
