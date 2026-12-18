use super::*;
use crate::source_query::tests::{open, tree_of};

fn entry(directory: &str, patterns: Option<&[&str]>) -> EntryToScope {
    EntryToScope { directory: directory.to_owned(), patterns: patterns.map(|patterns| patterns.iter().map(|pattern| pattern.to_string()).collect()) }
}

/// Two applications sharing a widget, a sibling's unused file, and tooling nothing imports.
fn repository() -> Vec<u8> {
    let paths = [
        "apps/main/src/main.tsx", "apps/main/src/app.tsx", "apps/main/src/orphan.ts", "apps/next/app/page.tsx",
        "apps/next/app/shop/page.tsx", "apps/next/lib/unused.ts", "libs/ui/button.tsx", "libs/ui/icon.tsx", "tooling/lint.py",
    ];
    let edges = [
        ("apps/main/src/main.tsx", "apps/main/src/app.tsx", "imports"), ("apps/main/src/app.tsx", "libs/ui/button.tsx", "imports"),
        ("apps/next/app/shop/page.tsx", "libs/ui/button.tsx", "imports"), ("libs/ui/button.tsx", "libs/ui/icon.tsx", "type"),
        ("libs/ui/icon.tsx", "libs/ui/button.tsx", "imports"),
    ];
    tree_of(&paths, &edges, &[])
}

#[test]
fn every_file_is_the_scope_when_no_directory_is_asked_about() {
    let tree = open(&repository(), "");
    let (listed, ids) = walked(&tree.graph, &[]);
    assert_eq!((listed.seeds.as_str(), listed.files, ids.len()), ("everything", None, 9));
}

#[test]
fn declared_entry_points_reach_along_imports_and_types_through_a_cycle_and_name_a_pattern_that_matched_nothing() {
    let tree = open(&repository(), "");
    let (listed, _) = walked(&tree.graph, &[entry("apps/next", Some(&["app/**/*", "pages/*"]))]);
    assert_eq!((listed.seeds.as_str(), listed.unmatched.clone()), ("entrypoints", vec!["pages/*".to_owned()]));
    assert_eq!(listed.files.unwrap(), ["apps/next/app/page.tsx", "apps/next/app/shop/page.tsx", "libs/ui/button.tsx", "libs/ui/icon.tsx"]);
}

#[test]
fn several_directories_list_what_they_reach_together_once_and_name_one_the_index_holds_nothing_under() {
    let tree = open(&repository(), "");
    let (listed, _) = walked(&tree.graph, &[entry("apps/main", Some(&["src/main.tsx"])), entry("apps/mian", None), entry("tooling", None)]);
    assert_eq!(listed.files.unwrap(), ["apps/main/src/app.tsx", "apps/main/src/main.tsx", "libs/ui/button.tsx", "libs/ui/icon.tsx", "tooling/lint.py"]);
    assert_eq!(listed.missed, ["the source index holds no file under \"apps/mian\"; spell the directory from the repository root"]);
}

#[test]
fn the_root_is_spelled_dot_and_what_its_patterns_leave_out_is_out_of_scope() {
    let tree = open(&repository(), "");
    let (listed, _) = walked(&tree.graph, &[entry(".", Some(&["apps/**", "libs/**"]))]);
    let files = listed.files.unwrap();
    assert!(files.iter().any(|file| file == "apps/next/lib/unused.ts"));
    assert!(!files.iter().any(|file| file == "tooling/lint.py"));
}

#[test]
fn a_directory_without_entry_points_is_seeded_from_every_file_under_it() {
    let tree = open(&repository(), "");
    let (listed, _) = walked(&tree.graph, &[entry("tooling", None)]);
    assert_eq!((listed.seeds.as_str(), listed.files.unwrap()), ("directory", vec!["tooling/lint.py".to_owned()]));
}
