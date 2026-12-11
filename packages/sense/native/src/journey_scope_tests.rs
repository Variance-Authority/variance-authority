use super::*;
use crate::crossing_sets::SetPool;
use crate::journey_format::{self, CaseExtras, EncodedModule};
use crate::journey_journal::{Test, FINISHED};
use crate::journey_record::{Block, Module};

fn case(name: &str) -> Test {
    Test { id: format!("t.test.ts > {name}"), file: "t.test.ts".to_owned(), name: name.to_owned(), project: None, runner: None, settled: FINISHED, heard: None }
}

/// A record of two cases of `t.test.ts`: each module's regions as `(kind, name, start, end, cases)`.
fn record(modules: &[(&str, Vec<(&str, &str, u32, u32, Vec<u32>)>)]) -> String {
    let tests = [case("one"), case("two")];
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
    let file = std::env::temp_dir().join(format!("journey-scope-{}-{}.bin", std::process::id(), modules.len()));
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
