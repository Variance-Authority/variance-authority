use std::fs;
use std::path::PathBuf;

use super::{failures, CaseEnd, LandedFile, RecordedFailures, UnfinishedFile};
use crate::journey_columns::{compress, encode, Column};
use crate::journey_journal::{FINISHED, STOPPED, UNSETTLED};
use crate::record_fixture::{self as fixture, block, module, spec, test, Spec, Test};
use crate::record_layout::LAYOUT;

fn unfinished(file: &'static str) -> Test {
    Test { complete: false, ..test(file) }
}

/// A case index of `(file, name, stopped)` rows, each case's id its name.
fn cases(version: u8, rows: &[(&str, &str, u8)]) -> Vec<u8> {
    laid(version, rows, |_| {})
}

/// [`cases`], its string offsets as `damage` leaves them.
fn laid(version: u8, rows: &[(&str, &str, u8)], damage: impl Fn(&mut [u32])) -> Vec<u8> {
    let (mut blob, mut offsets, mut files, mut names) = (Vec::new(), vec![0], Vec::new(), Vec::new());
    for (file, name, _) in rows {
        for (text, ids) in [(file, &mut files), (name, &mut names)] {
            ids.push(offsets.len() as u32 - 1);
            blob.extend_from_slice(text.as_bytes());
            offsets.push(blob.len() as u32);
        }
    }
    let stopped = rows.iter().map(|row| row.2).collect();
    let blob = Column::Blob("strings.blob", blob, offsets.clone());
    damage(&mut offsets);
    encode(
        vec![
            blob,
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

fn end(name: &str, ended: Option<&str>, stopped: Option<bool>) -> CaseEnd {
    CaseEnd { name: name.to_owned(), ended: ended.map(str::to_owned), stopped }
}

fn left(file: &str, cases: Vec<CaseEnd>, read: Option<&[&str]>) -> UnfinishedFile {
    UnfinishedFile { file: file.to_owned(), cases, read: read.map(|all| all.iter().map(|one| (*one).to_owned()).collect()) }
}

fn with_index(tests: Vec<Test>, modules: Vec<fixture::Module>, index: Vec<u8>) -> Spec {
    Spec { parts: vec![("index", index)], ..spec(tests, modules) }
}

#[test]
fn says_how_each_case_of_an_unfinished_file_ended_and_every_module_the_file_entered_once() {
    let spec = with_index(
        vec![unfinished("b.test.ts"), Test { preconditions: vec![("setup.ts", "v1:0")], ..unfinished("a.test.ts") }, test("c.test.ts"), test("old.test.ts")],
        vec![
            module("src/one.ts", vec![block(0, &[0, 1]), block(1, &[1])]),
            module("src/two.ts", vec![block(0, &[2])]),
        ],
        cases(LAYOUT.cases.format, &[("a.test.ts", "z", STOPPED), ("a.test.ts", "m", STOPPED), ("a.test.ts", "ok", FINISHED), ("b.test.ts", "quiet", UNSETTLED), ("c.test.ts", "c", STOPPED)]),
    );
    let landed = [whole("a.test.ts"), whole("b.test.ts"), whole("c.test.ts")];
    assert_eq!(
        read("named", &spec, Some(&landed)).unwrap(),
        RecordedFailures {
            unfinished: vec![
                left("a.test.ts", vec![end("z", None, Some(true)), end("m", None, Some(true)), end("ok", None, Some(false))], Some(&["a.test.ts", "setup.ts", "src/one.ts"])),
                left("b.test.ts", vec![end("quiet", None, None)], Some(&["b.test.ts", "src/one.ts"])),
            ],
            kept: false,
            beside: vec!["c.test.ts".to_owned()],
        }
    );
}

#[test]
fn says_the_end_of_each_cases_last_attempt_unless_the_section_does_not_fit_its_index() {
    let index = cases(LAYOUT.cases.format, &[("a.test.ts", "slow", FINISHED), ("a.test.ts", "unreported", STOPPED)]);
    let attempts = |rows: &str| compress(format!("{{\"version\":2,\"cases\":[{rows}]}}\n").as_bytes(), LAYOUT.levels.text).unwrap();
    let read = |name: &str, rows: &str| {
        let parts = vec![("index", index.clone()), ("attempts", attempts(rows))];
        read(name, &Spec { parts, ..spec(vec![unfinished("a.test.ts")], vec![]) }, Some(&[whole("a.test.ts")])).unwrap()
    };
    let retried = r#"[{"attempt":1,"ended":"failed"},{"attempt":2,"ended":"timedOut"}]"#;
    let found = read("attempts", &format!("{retried},null"));
    assert!(found.kept);
    assert_eq!(found.unfinished[0].cases, vec![end("slow", Some("timedOut"), Some(false)), end("unreported", None, Some(true))]);
    let other = read("other-index", retried);
    assert!(!other.kept);
    assert_eq!(other.unfinished[0].cases[0], end("slow", None, Some(false)));
}

#[test]
fn leaves_out_the_cases_a_run_of_part_of_a_file_did_not_lay() {
    let index = cases(LAYOUT.cases.format, &[("a.test.ts", "earlier", STOPPED), ("a.test.ts", "own", STOPPED)]);
    let spec = with_index(vec![unfinished("a.test.ts")], vec![], index);
    assert_eq!(read("part", &spec, Some(&[part("a.test.ts", &["own"])])).unwrap().unfinished, vec![left("a.test.ts", vec![end("own", None, Some(true))], None)]);
    // No runs record says which cases are the run's.
    assert_eq!(read("unsaid", &spec, None).unwrap().unfinished, vec![left("a.test.ts", vec![], None)]);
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
    let spec = with_index(vec![unfinished("a.test.ts")], vec![], cases(LAYOUT.cases.format, &[("a.test.ts", "one", 9)]));
    assert_eq!(read("flag", &spec, None).unwrap().unfinished, vec![left("a.test.ts", vec![], None)]);
    assert_eq!(read("own-flag", &spec, Some(&[whole("a.test.ts")])).unwrap_err(), "unknown end of a case: 9");
}

#[test]
fn refuses_a_case_index_whose_string_offsets_go_back() {
    let index = laid(LAYOUT.cases.format, &[("a.test.ts", "one", STOPPED), ("a.test.ts", "two", STOPPED)], |offsets| offsets.swap(1, 2));
    let spec = with_index(vec![unfinished("a.test.ts")], vec![], index);
    assert_eq!(read("offsets", &spec, None).unwrap_err(), "record section strings.off holds offsets outside what it indexes");
}
