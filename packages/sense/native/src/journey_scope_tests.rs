use super::*;
use crate::crossing_sets::SetPool;
use crate::journey_format::{self, CaseExtras, EncodedModule};
use crate::journey_journal::{Test, FINISHED};
use crate::journey_record::{Block, Module};

fn case(test: &str, name: &str) -> Test {
    Test { id: format!("{test} > {name}"), file: test.to_owned(), name: name.to_owned(), project: None, runner: None, settled: FINISHED, heard: None }
}

/// A record of two cases of `t.test.ts`: each module's regions as `(kind, name, start, end, cases)`.
fn record(modules: &[(&str, Vec<(&str, &str, u32, u32, Vec<u32>)>)]) -> String {
    record_of("t.test.ts", modules)
}

static RECORDS: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);

/// A record of two cases, `one` and `two`, of `test`.
fn record_of(test: &str, modules: &[(&str, Vec<(&str, &str, u32, u32, Vec<u32>)>)]) -> String {
    let tests = [case(test, "one"), case(test, "two")];
    let mut sets = SetPool::new(tests.len());
    let held: Vec<(Module, Vec<u32>, Vec<bool>)> = modules
        .iter()
        .map(|(file, regions)| {
            let blocks = regions
                .iter()
                .map(|(kind, name, start, end, _)| Block { kind: (*kind).to_owned(), name: (*name).to_owned(), path: "entry".to_owned(), start_line: *start, end_line: *end, source: true })
                .collect();
            let called = regions.iter().map(|(.., cases)| sets.intern(cases)).collect();
            (Module { id: (*file).to_owned(), file: (*file).to_owned(), blocks, owners: None }, called, vec![false; regions.len()])
        })
        .collect();
    let encoded: Vec<EncodedModule<'_>> = held.iter().map(|(module, called, loaded)| EncodedModule { module, called, loaded, overwritten: &[] }).collect();
    let bytes = journey_format::encode(&tests, &CaseExtras::default(), &encoded, &mut sets, None).unwrap();
    let file = std::env::temp_dir().join(format!("journey-scope-{}-{}.bin", std::process::id(), RECORDS.fetch_add(1, std::sync::atomic::Ordering::Relaxed)));
    std::fs::write(&file, bytes).unwrap();
    file.to_string_lossy().into_owned()
}

fn ask(records: Vec<String>, scopes: &[&str], rows: u32) -> ScopeAsk {
    ScopeAsk { records, scopes: scopes.iter().map(|one| (*one).to_owned()).collect(), rows, limit: 1, storied: vec!["t.test.ts\0one".to_owned()], judged: vec![] }
}

#[test]
fn returns_the_longest_rows_and_counts_every_function_and_file_under_the_folder_callbacks_of_one_name_apart() {
    let file = record(&[
        ("src/a.ts", vec![("function", "long", 1, 10, vec![1]), ("function", "short", 12, 13, vec![0]), ("function", "idle", 15, 15, vec![]), ("function", "short", 16, 16, vec![0])]),
        ("src/b.ts", vec![("module", "", 1, 1, vec![1])]),
        ("src/c.ts", vec![("function", "never", 1, 4, vec![])]),
        ("lib/d.ts", vec![("function", "outside", 1, 40, vec![0])]),
        ("t.test.ts", vec![("function", "helper", 1, 50, vec![0, 1])]),
    ]);
    let read = read(&ask(vec![file.clone()], &["src"], 2)).unwrap();
    std::fs::remove_file(file).unwrap();

    let rows: Vec<(&str, &str)> = read.rows.iter().map(|row| (row.file.as_str(), row.name.as_str())).collect();
    assert_eq!(rows, [("src/a.ts", "long"), ("src/c.ts", "never")]);
    assert_eq!((read.total, read.unstoried, read.unrun, read.record_files), (5, 1, 2, 1));
    // `b.ts` ran only top-level code and is still a file to judge; `c.ts` no case ran.
    assert_eq!((read.unjudged, read.unrun_files), (2, 1));
    assert_eq!(read.judge.iter().map(|one| (one.file.as_str(), one.test.as_str())).collect::<Vec<_>>(), [("src/a.ts", "t.test.ts")]);
    assert!(read.empty.is_empty());
}

#[test]
fn names_a_folder_that_holds_no_recorded_file() {
    let file = record(&[("src/a.ts", vec![("function", "one", 1, 2, vec![0])])]);
    let read = read(&ask(vec![file.clone()], &["src", "docs", "sr"], 5)).unwrap();
    std::fs::remove_file(file).unwrap();
    assert_eq!(read.empty, ["docs", "sr"]);
    assert_eq!(read.total, 1);
}

#[test]
fn a_later_record_adds_its_cases_to_the_functions_the_first_framed_and_frames_only_the_files_it_alone_holds() {
    let unit = record_of("t.test.ts", &[("src/a.ts", vec![("function", "kept", 1, 5, vec![]), ("function", "cb", 7, 7, vec![]), ("function", "cb", 9, 9, vec![0])])]);
    let browser = record_of(
        "b.test.ts",
        &[
            // Lines moved since: the first record frames `a.ts`, so its lines and functions stand; `gone` is not one of them.
            ("src/a.ts", vec![("function", "kept", 2, 9, vec![1]), ("function", "cb", 7, 7, vec![0]), ("function", "cb", 9, 9, vec![]), ("function", "gone", 20, 30, vec![0])]),
            ("src/e.ts", vec![("function", "late", 1, 3, vec![0])]),
        ],
    );
    let read = read(&ask(vec![unit.clone(), browser.clone()], &["src"], 10)).unwrap();
    std::fs::remove_file(unit).unwrap();
    std::fs::remove_file(browser).unwrap();

    let rows: Vec<(&str, u32, u32)> = read.rows.iter().map(|row| (row.name.as_str(), row.start_line, row.end_line)).collect();
    assert_eq!(rows, [("kept", 1, 5), ("late", 1, 3), ("cb", 7, 7), ("cb", 9, 9)]);
    // `kept` and the first `cb` ran only in the second record, by the nth of their name; the second `cb` ran in the first.
    assert_eq!((read.total, read.unrun), (4, 0));
    assert_eq!(read.rows.iter().map(|row| row.path.as_str()).collect::<Vec<_>>(), ["entry"; 4]);
}

#[test]
fn callbacks_of_one_name_on_the_same_lines_are_one_function() {
    let file = record(&[("src/a.ts", vec![("function", "cb", 3, 3, vec![0]), ("function", "cb", 3, 3, vec![1]), ("function", "cb", 4, 4, vec![])])]);
    let read = read(&ask(vec![file.clone()], &["src"], 10)).unwrap();
    std::fs::remove_file(file).unwrap();
    assert_eq!(read.rows.iter().map(|row| row.start_line).collect::<Vec<_>>(), [3, 4]);
    // The one on line 3 ran in a case with a story, so the two cases folded into it leave it storied.
    assert_eq!((read.total, read.unstoried, read.unrun), (2, 0, 1));
}
