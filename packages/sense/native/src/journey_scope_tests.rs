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
    record_with(&[case(test, "one"), case(test, "two")], modules)
}

/// A record of `tests`, each region's cases numbered in their order.
fn record_with(tests: &[Test], modules: &[(&str, Vec<(&str, &str, u32, u32, Vec<u32>)>)]) -> String {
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
    ScopeAsk { records, scopes: scopes.iter().map(|one| (*one).to_owned()).collect(), test_file: None, test_name: None, rows, limit: 1, storied: vec!["t.test.ts\0one".to_owned()], judged: vec![], target: None, counted: None, policy: None, left_out: None }
}

/// What the cases of `file`, or its case `name`, entered.
fn entered_by(records: Vec<String>, file: &str, name: Option<&str>) -> Result<ScopeRead, String> {
    read(&ScopeAsk { test_file: Some(file.to_owned()), test_name: name.map(str::to_owned), limit: 10, ..ask(records, &[], 10) })
}

/// Three cases: `one` and `two` of `t.test.ts`, which stopped before it finished, and `walks` of the journey `e2e/walk.spec.ts`.
fn three() -> String {
    let stopped = Test { settled: crate::journey_journal::STOPPED, ..case("t.test.ts", "two") };
    record_with(
        &[case("t.test.ts", "one"), stopped, case("e2e/walk.spec.ts", "walks")],
        &[
            ("src/a.ts", vec![("function", "first", 1, 9, vec![0]), ("function", "second", 11, 13, vec![1]), ("function", "walked", 15, 30, vec![2]), ("function", "idle", 31, 40, vec![])]),
            ("src/b.ts", vec![("module", "", 1, 1, vec![0, 1]), ("function", "both", 2, 5, vec![0, 2])]),
            ("src/c.ts", vec![("function", "theirs", 1, 50, vec![2])]),
        ],
    )
}

#[test]
fn a_test_file_scope_lists_only_the_functions_its_cases_entered_and_names_a_case_that_stopped() {
    let file = three();
    let read = entered_by(vec![file.clone()], "t.test.ts", None).unwrap();
    std::fs::remove_file(file).unwrap();

    let rows: Vec<&str> = read.rows.iter().map(|row| row.name.as_str()).collect();
    assert_eq!(rows, ["first", "both", "second"]);
    // `b.ts` ran its top-level code and `both` in `one`: one file of two with a function; `c.ts` only the journey ran.
    assert_eq!((read.total, read.cases, read.unrun, read.unrun_files), (3, Some(2), 0, 0));
    assert_eq!((read.stopped_cases, read.stopped.as_slice()), (1, ["t.test.ts > two".to_owned()].as_slice()));
    assert!(read.unchosen.is_none());
}

#[test]
fn a_case_or_a_journey_scope_lists_the_functions_that_one_entered() {
    let file = three();
    let one = entered_by(vec![file.clone()], "t.test.ts", Some("one")).unwrap();
    let journey = entered_by(vec![file.clone()], "e2e/walk.spec.ts", None).unwrap();
    std::fs::remove_file(file).unwrap();

    assert_eq!(one.rows.iter().map(|row| row.name.as_str()).collect::<Vec<_>>(), ["first", "both"]);
    assert_eq!((one.cases, one.stopped_cases), (Some(1), 0));
    assert_eq!(journey.rows.iter().map(|row| row.name.as_str()).collect::<Vec<_>>(), ["theirs", "walked", "both"]);
    // The test asked is the one to judge what it entered, though `t.test.ts` ran more cases of `b.ts`.
    let judge: Vec<(&str, &str)> = journey.judge.iter().map(|one| (one.file.as_str(), one.test.as_str())).collect();
    assert_eq!(judge, [("src/c.ts", "e2e/walk.spec.ts"), ("src/a.ts", "e2e/walk.spec.ts"), ("src/b.ts", "e2e/walk.spec.ts")]);
    assert_eq!(journey.record, ["e2e/walk.spec.ts"]);
}

#[test]
fn a_test_no_record_holds_a_run_of_is_named_with_the_reason() {
    let file = three();
    let unnamed = entered_by(vec![file.clone()], "t.test.ts", Some("three")).unwrap();
    let undeclared = entered_by(vec![file.clone()], "u.test.ts", None).unwrap();
    std::fs::remove_file(file).unwrap();

    assert!(unnamed.unchosen.unwrap().starts_with("No recorded test in t.test.ts has three in its name."));
    assert_eq!(undeclared.unchosen.as_deref(), Some("No record holds a test declared in u.test.ts."));
    assert_eq!((undeclared.total, undeclared.cases), (0, Some(0)));
}

#[test]
fn a_record_that_does_not_declare_the_test_neither_answers_why_nor_counts_its_cases_twice() {
    let other = record_of("u.test.ts", &[("src/a.ts", vec![("function", "first", 1, 9, vec![0])])]);
    let file = three();
    let records = vec![other.clone(), file.clone(), file.clone()];
    let unnamed = entered_by(records.clone(), "t.test.ts", Some("three")).unwrap();
    let loose = entered_by(records.clone(), "t.test.ts", Some("ON")).unwrap();
    let whole = entered_by(records, "t.test.ts", None).unwrap();
    std::fs::remove_file(other).unwrap();
    std::fs::remove_file(file).unwrap();

    // The record that declares `t.test.ts` says why `three` chose none, though one that does not was read first.
    assert!(unnamed.unchosen.unwrap().starts_with("No recorded test in t.test.ts has three in its name."));
    // A loose name says the case it chose.
    assert_eq!((loose.cases, loose.chose.as_deref()), (Some(1), Some("one")));
    // A case two records hold is one case.
    assert_eq!((whole.cases, whole.stopped_cases, whole.chose), (Some(2), 1, None));
}

#[test]
fn a_journey_two_projects_ran_is_counted_by_the_record_s_case_id() {
    let walk = |project: &str, settled| Test { id: format!("|{project}| e2e/w.spec.ts > walks"), project: Some(project.to_owned()), settled, ..case("e2e/w.spec.ts", "walks") };
    let modules = [("src/a.ts", vec![("function", "walked", 1, 9, vec![0])])];
    let both = record_with(&[walk("chromium", FINISHED), walk("firefox", crate::journey_journal::STOPPED)], &modules);
    let firefox = record_with(&[walk("firefox", crate::journey_journal::STOPPED)], &modules);
    let numbered = record_with(&[case("t.test.ts", "adds"), case("t.test.ts", "adds")].map(|one| one).iter().enumerate().map(|(at, one)| Test { id: format!("t.test.ts > adds{}", if at == 0 { String::new() } else { format!("#{at}") }), ..one.clone() }).collect::<Vec<_>>(), &modules);
    let read = entered_by(vec![both.clone(), firefox.clone()], "e2e/w.spec.ts", None).unwrap();
    let second = entered_by(vec![numbered.clone()], "t.test.ts", Some("adds#1")).unwrap();
    for file in [both, firefox, numbered] {
        std::fs::remove_file(file).unwrap();
    }

    assert_eq!((read.cases, read.stopped.as_slice()), (Some(2), ["|firefox| e2e/w.spec.ts > walks".to_owned()].as_slice()));
    // The case a name chose is said as the record numbers it, so asking with it again chooses the same case.
    assert_eq!(second.chose.as_deref(), Some("adds#1"));
}

#[test]
fn a_case_one_record_stopped_is_named_and_a_name_one_record_finds_ambiguous_is_refused() {
    let modules = [("src/a.ts", vec![("function", "first", 1, 9, vec![0])])];
    let finished = record_with(&[case("t.test.ts", "pays")], &modules);
    let stopped = record_with(&[Test { settled: crate::journey_journal::STOPPED, ..case("t.test.ts", "pays") }, case("t.test.ts", "pays back")], &modules);
    let read = entered_by(vec![finished.clone(), stopped.clone()], "t.test.ts", None).unwrap();
    let loose = entered_by(vec![finished.clone(), stopped.clone()], "t.test.ts", Some("PAY")).unwrap();
    std::fs::remove_file(finished).unwrap();
    std::fs::remove_file(stopped).unwrap();

    // The run the second record holds stopped, though the first finished it.
    assert_eq!((read.cases, read.stopped.as_slice()), (Some(2), ["t.test.ts > pays".to_owned()].as_slice()));
    // `PAY` chooses `pays` in the first record and two cases in the second: the second's refusal stands.
    assert!(loose.unchosen.unwrap().starts_with("2 recorded tests in t.test.ts have PAY in their names"));
}

#[test]
fn a_later_record_adds_the_functions_its_cases_of_the_test_entered_to_those_the_first_framed() {
    let unit = record_of("t.test.ts", &[("src/a.ts", vec![("function", "kept", 1, 5, vec![0])])]);
    let browser = record_with(&[case("e2e/walk.spec.ts", "walks")], &[("src/a.ts", vec![("function", "kept", 2, 9, vec![0])]), ("src/e.ts", vec![("function", "late", 1, 3, vec![0])])]);
    let read = entered_by(vec![unit.clone(), browser.clone()], "e2e/walk.spec.ts", None).unwrap();
    std::fs::remove_file(unit).unwrap();
    std::fs::remove_file(browser).unwrap();

    // The first record frames `a.ts`, so `kept` stands at its lines, though only the journey's record entered it for this scope.
    assert_eq!(read.rows.iter().map(|row| (row.name.as_str(), row.start_line)).collect::<Vec<_>>(), [("kept", 1), ("late", 1)]);
    assert_eq!(read.cases, Some(1));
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
    assert_eq!(read.cases, None);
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

/// A folder of four functions, one at each grade a record alone gives: no case ran `idle`, `touched` ran with one of its
/// three branches, `halved` with two of three, and `whole` with every one.
fn graded() -> String {
    record(&[
        (
            "src/a.ts",
            vec![
                ("module", "", 1, 1, vec![0]),
                ("function", "idle", 3, 5, vec![]),
                ("function", "touched", 7, 20, vec![0]),
                ("branch", "", 8, 9, vec![]),
                ("branch", "", 10, 12, vec![]),
                ("function", "halved", 22, 40, vec![0]),
                ("branch", "", 23, 25, vec![0]),
                ("branch", "", 26, 30, vec![]),
                ("function", "whole", 42, 50, vec![0]),
                ("branch", "", 43, 45, vec![0]),
            ],
        ),
        ("src/b.ts", vec![("function", "never", 1, 4, vec![])]),
        ("lib/c.ts", vec![("function", "apart", 1, 4, vec![0])]),
    ])
}

fn grade_of(read: &ScopeRead, name: &str) -> String {
    read.rows.iter().find(|row| row.name == name).and_then(|row| row.grade.clone()).unwrap()
}

#[test]
fn a_function_is_graded_by_the_regions_a_case_entered_and_a_scope_by_the_median_of_the_level_below_with_its_counts() {
    let file = graded();
    let read = read(&ScopeAsk { limit: 10, ..ask(vec![file.clone()], &["src"], 10) }).unwrap();
    std::fs::remove_file(file).unwrap();

    // F: no case ran it. E: its own region alone of three. D: two of three. C: every one.
    assert_eq!(["idle", "touched", "halved", "whole", "never"].map(|name| grade_of(&read, name)), ["F", "E", "D", "C", "F"]);
    // `touched` is entered at its own region alone: one of three, below half.
    // The module's own top-level code is one more function of `a.ts`, entered and with no region of its own to miss: C.
    let counts = |scope: &str| read.grades.scopes.iter().find(|one| one.path == scope).map(|one| (one.level.clone(), one.median.clone(), one.counts.clone())).unwrap();
    // F E D C CC CCC B BB BBB A AA AAA
    assert_eq!(counts("src/a.ts"), ("module".to_owned(), "D".to_owned(), vec![1, 1, 1, 2, 0, 0, 0, 0, 0, 0, 0, 0]));
    assert_eq!(counts("src/b.ts"), ("module".to_owned(), "F".to_owned(), vec![1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]));
    // Two modules, medians D and F: between two middle grades the lower one counts.
    assert_eq!(counts("src"), ("folder".to_owned(), "F".to_owned(), vec![2, 1, 1, 2, 0, 0, 0, 0, 0, 0, 0, 0]));
    assert_eq!((read.grades.median.as_deref(), read.grades.counts.iter().sum::<u32>()), (Some("F"), 6));
}

#[test]
fn a_target_lists_only_the_scopes_below_it_worst_first_and_each_function_names_its_one_missing_requirement() {
    let file = graded();
    let target = read(&ScopeAsk { target: Some("E".to_owned()), limit: 10, ..ask(vec![file.clone()], &["."], 10) }).unwrap();
    let rows = read(&ScopeAsk { limit: 10, ..ask(vec![file.clone()], &["src"], 10) }).unwrap();
    std::fs::remove_file(file).unwrap();

    assert_eq!(target.grades.scopes.iter().map(|one| one.path.as_str()).collect::<Vec<_>>(), [".", "src", "src/b.ts"]);
    let next = |name: &str| rows.rows.iter().find(|row| row.name == name).map(|row| (row.next.clone().unwrap(), row.missing.as_ref().unwrap().iter().map(|one| one.start_line).collect::<Vec<_>>())).unwrap();
    assert_eq!(next("idle"), ("enter".to_owned(), vec![]));
    assert_eq!(next("touched"), ("half".to_owned(), vec![8, 10]));
    assert_eq!(next("halved"), ("every".to_owned(), vec![26]));
    assert_eq!(next("whole"), ("breaks".to_owned(), vec![]));
}

#[test]
fn a_region_belongs_to_the_innermost_function_around_it_and_a_function_is_not_a_region_of_the_one_around_it() {
    let file = record(&[(
        "src/n.ts",
        vec![
            ("function", "outer", 1, 20, vec![0]),
            ("function", "inner", 5, 12, vec![0]),
            ("branch", "", 6, 8, vec![]),
        ],
    )]);
    let read = read(&ScopeAsk { limit: 10, ..ask(vec![file.clone()], &["src"], 10) }).unwrap();
    std::fs::remove_file(file).unwrap();

    // `inner` holds the branch no case entered: its own region of two is entered, so half. `outer` holds no region but its own: every one.
    assert_eq!((grade_of(&read, "outer"), grade_of(&read, "inner")), ("C".to_owned(), "D".to_owned()));
}

#[test]
fn a_target_under_a_folder_lists_no_scope_above_it_and_a_branch_on_its_functions_one_line_belongs_to_that_function() {
    let file = record(&[
        ("src/a.ts", vec![("function", "line", 1, 1, vec![0]), ("branch", "", 1, 1, vec![]), ("function", "idle", 3, 5, vec![])]),
        ("lib/c.ts", vec![("function", "apart", 1, 4, vec![])]),
    ]);
    let read = read(&ScopeAsk { target: Some("AAA".to_owned()), limit: 10, ..ask(vec![file.clone()], &["src"], 10) }).unwrap();
    std::fs::remove_file(file).unwrap();

    // The project is above `src`: it is not under it, whatever its median.
    assert_eq!(read.grades.scopes.iter().map(|one| one.path.as_str()).collect::<Vec<_>>(), ["src", "src/a.ts"]);
    // The branch sharing the one-line function's line is that function's own region, not the module's: entered at its own region, one of two: half.
    assert_eq!(grade_of(&read, "line"), "D");
}

#[test]
fn a_folder_asked_with_its_parent_is_graded_once() {
    let file = graded();
    let alone = read(&ScopeAsk { limit: 10, ..ask(vec![file.clone()], &["."], 10) }).unwrap();
    let both = read(&ScopeAsk { limit: 10, ..ask(vec![file.clone()], &[".", "src"], 10) }).unwrap();
    std::fs::remove_file(file).unwrap();

    assert_eq!((both.grades.median, both.grades.counts), (alone.grades.median, alone.grades.counts));
}

#[test]
fn each_folder_counted_has_the_counts_it_has_when_asked_alone_whatever_holds_it_and_one_nothing_recorded_is_left_out() {
    let file = graded();
    let named = |paths: &[&str]| Some(paths.iter().map(|one| (*one).to_owned()).collect());
    let counted = read(&ScopeAsk { counted: named(&["src", ".", "lib", "docs"]), limit: 0, ..ask(vec![file.clone()], &["."], 0) }).unwrap();
    let alone = |scope: &str| read(&ScopeAsk { limit: 10, ..ask(vec![file.clone()], &[scope], 10) }).unwrap().grades.counts;
    let expected: Vec<_> = ["src", ".", "lib"].map(|scope| (scope.to_owned(), alone(scope))).into();
    std::fs::remove_file(file).unwrap();

    assert_eq!(counted.grades.counted.unwrap().into_iter().map(|one| (one.path, one.counts)).collect::<Vec<_>>(), expected);
}

#[test]
fn a_folder_counted_whose_recorded_files_are_in_no_grade_has_a_count_of_none_at_every_grade() {
    let file = graded();
    // `lib/c.ts` is a test file in the second record, and a test file is graded in none.
    let tested = record_of("lib/c.ts", &[]);
    let read = read(&ScopeAsk { counted: Some(vec!["lib".to_owned()]), ..ask(vec![file.clone(), tested.clone()], &["."], 0) }).unwrap();
    for one in [file, tested] {
        std::fs::remove_file(one).unwrap();
    }

    assert_eq!(read.grades.counted.unwrap().iter().map(|one| one.counts.iter().sum::<u32>()).collect::<Vec<_>>(), [0]);
}

#[test]
fn a_function_a_comment_leaves_out_is_in_no_grade_and_neither_it_nor_its_file_is_counted_as_unrun() {
    let file = record(&[
        ("src/a.ts", vec![("module", "", 1, 20, vec![]), ("function", "left", 2, 4, vec![]), ("function", "idle", 6, 9, vec![]), ("function", "ran", 11, 14, vec![0])]),
        ("src/b.ts", vec![("module", "", 1, 3, vec![])]),
        ("src/c.ts", vec![("module", "", 1, 3, vec![])]),
    ]);
    let left = |file: &str, functions: &[(u32, u32)]| ScopeLeftOut { record: 0, file: file.to_owned(), functions: functions.to_vec() };
    let asked = Some(vec![left("src/a.ts", &[(2, 4)]), left("src/b.ts", &[(2, 2), (3, 3)]), left("lib/z.ts", &[(1, 1)]), ScopeLeftOut { record: 1, ..left("src/c.ts", &[(1, 3)]) }]);
    let read = read(&ScopeAsk { left_out: asked, limit: 10, ..ask(vec![file.clone()], &["src"], 10) }).unwrap();
    std::fs::remove_file(file).unwrap();

    // `idle` and the top level of `c.ts` at F, `ran` at C.
    assert_eq!(&read.grades.counts[..4], [2, 0, 0, 1]);
    let left = read.rows.iter().find(|row| row.name == "left").unwrap();
    assert_eq!((left.grade.as_deref(), left.next.as_deref()), (None, None));
    // `left` of `a.ts` and two of `b.ts`; `lib/z.ts` is not of the area, and another record's `c.ts` is not the one its functions are read from.
    assert_eq!((read.unrun, read.unrun_files, read.left_out), (1, 1, 3));
}
