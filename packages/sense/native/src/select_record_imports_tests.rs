use super::super::install::Installed;
use super::*;
use crate::source_query::tests::{open, tree_of};

const FILES: [&str; 5] = ["src/a.ts", "src/b.ts", "test/far.test.ts", "test/helpers.ts", "test/near.test.ts"];

fn tree() -> RuntimeTree {
    let edges = [("test/near.test.ts", "src/a.ts", "imports"), ("src/a.ts", "src/b.ts", "imports"), ("test/helpers.ts", "src/b.ts", "imports")];
    RuntimeTree::new(open(&tree_of(&FILES, &edges, &[]), "/w"), &[])
}

fn fell(format: Option<&str>) -> Fell<'_> {
    Fell { missing: Missing::journal("x", std::path::Path::new("x.local.bin")), at: "x", format, leg: None, stale: None, source: Vec::new() }
}

#[test]
fn a_test_the_record_lacks_runs_only_when_an_import_reaches_it() {
    let tree = tree();
    let (reached, left, note) = unrecorded(&tree, &HashSet::from(["src/b.ts"]), &HashSet::new());
    assert_eq!(reached.iter().map(|test| test.test).collect::<Vec<_>>(), ["test/near.test.ts"]);
    let Reason::Importer { trail } = &reached[0].via[0] else { panic!("an import reaches it") };
    assert_eq!(trail, &["src/b.ts", "src/a.ts", "test/near.test.ts"]);
    assert_eq!(left, ["test/far.test.ts"], "a helper beside the tests is not a test");
    assert_eq!(note.as_deref(), Some("1 test file this record does not hold is left out: none imports a changed file"));
}

#[test]
fn a_changed_test_is_its_own_reason_and_a_recorded_one_is_not_asked() {
    let tree = tree();
    let (reached, left, note) = unrecorded(&tree, &HashSet::from(["test/far.test.ts"]), &HashSet::from(["test/near.test.ts"]));
    assert!(matches!(&reached[0].via[0], Reason::Precondition { name } if *name == "test/far.test.ts"));
    assert_eq!((reached.len(), left.len(), note), (1, 0, None));
}

#[test]
fn the_fallback_skips_what_no_import_reaches_and_names_a_file_the_index_lacks() {
    let tree = tree();
    let changed = HashSet::from(["src/a.ts", "notes.txt"]);
    let (out, err) = fallback(&tree, &changed, &[], &Installed::default(), fell(None)).unwrap();
    assert!(out.lines().any(|test| test == "test/far.test.ts") && !out.contains("near"), "{out}");
    assert!(err.starts_with("no execution journal at x, so imports chose:"), "{err}");
    assert!(err.contains("does not hold 1 changed file, so it selects no test file") && err.contains("notes.txt"), "{err}");
}

#[test]
fn no_change_selects_no_test() {
    let tree = tree();
    let (out, _) = fallback(&tree, &HashSet::new(), &[], &Installed::default(), fell(Some("json"))).unwrap();
    let answer: serde_json::Value = serde_json::from_str(&out).unwrap();
    assert_eq!(answer["fell"]["selected"], serde_json::json!([]));
    assert!(answer["notes"][0].as_str().unwrap().starts_with("nothing changed"));
}
