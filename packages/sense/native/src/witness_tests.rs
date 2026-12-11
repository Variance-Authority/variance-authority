//! Each helper against what Node answers, and the rule against `witness.test.ts`'s cases.

use std::collections::HashSet;

use super::{dirname, join, normalize, witnesses_of};
use crate::read_any::Language;

#[test]
fn normalize_and_dirname_are_nodes() {
    for (path, normalized, parent) in [
        ("", ".", "."),
        ("/", "/", "/"),
        ("//", "/", "/"),
        ("a//b", "a/b", "a/"),
        ("/a", "/a", "/"),
        ("a/", "a/", "."),
        ("./", "./", "."),
        ("../a/./b/../../..", "../..", "../a/./b/../.."),
        ("/../a", "/a", "/.."),
        ("a/b/..", "a", "a/b"),
        ("./a/", "a/", "."),
        ("..", "..", "."),
        ("a/../..", "..", "a/.."),
        ("//a//b/", "/a/b/", "//a/"),
    ] {
        assert_eq!(normalize(path), normalized, "normalize {path:?}");
        assert_eq!(dirname(path), parent, "dirname {path:?}");
    }
}

#[test]
fn join_is_nodes() {
    assert_eq!(join(&["", ""]), ".");
    assert_eq!(join(&["a", "../../b"]), "../b");
    assert_eq!(join(&["", "./x/"]), "x/");
    assert_eq!(join(&["/a", "b"]), "/a/b");
}

#[test]
fn a_relative_request_witnesses_its_directory_and_the_candidate() {
    let directories: HashSet<String> = ["src", "src/button"].iter().map(|value| (*value).to_owned()).collect();
    let found = witnesses_of(
        "src/panel.ts",
        Language::Module,
        ["./button", "~./x?raw", "react"],
        ["src/button/index.ts"],
        &directories,
        [],
    );
    // `./button` names `button` in `src` and the manifest and index of the directory
    // `src/button`, `./x` names `x`, and the edge names `index` where it landed: an
    // entry of another name in either directory answers none of them.
    assert_eq!(found, ["src\0button", "src\0x", "src/button\0index", "src/button\0package"]);
}

#[test]
fn a_stem_is_the_name_lowercased_to_its_first_dot() {
    let found = witnesses_of(
        "a.ts",
        Language::Module, ["./Button.module.css", "./.env"], [], &HashSet::new(), []);
    assert_eq!(found, ["\0", "\0button"]);
}

#[test]
fn a_request_with_a_trailing_slash_names_the_directory() {
    let directories = HashSet::from(["src".to_owned(), "src/x".to_owned()]);
    assert_eq!(
        witnesses_of(
        "src/a.ts",
        Language::Module, ["./x/", "./"], [], &directories, []),
        ["\0src", "src\0index", "src\0package", "src\0x", "src/x\0index", "src/x\0package"],
    );
}

#[test]
fn a_language_that_reads_a_directory_whole_witnesses_the_directory() {
    let directories = HashSet::from(["src/b".to_owned()]);
    let found = witnesses_of(
        "src/A.java",
        Language::Java, ["./b"], ["src/b/B.java"], &directories, []);
    assert_eq!(found, ["src", "src/b"]);
}

#[test]
fn a_stylesheet_request_witnesses_its_partial_and_the_directorys_partial_index() {
    let directories = HashSet::from(["src/x".to_owned()]);
    assert_eq!(
        witnesses_of("src/a.scss", Language::Style, ["./tokens", "./x"], [], &directories, []),
        ["src\0_tokens", "src\0_x", "src\0tokens", "src\0x", "src/x\0_index", "src/x\0index", "src/x\0package"],
    );
}

#[test]
fn an_edge_on_a_main_file_witnesses_the_directory_it_landed_through() {
    let found = witnesses_of("src/a.ts", Language::Module, [], ["src/kit/lib/index.ts"], &HashSet::new(), []);
    assert_eq!(found, ["src/kit\0lib", "src/kit/lib\0index", "src/kit/lib\0package"]);
}

#[test]
fn a_request_outside_the_repository_witnesses_nothing() {
    let found = witnesses_of(
        "a.ts",
        Language::Module, ["../outside"], [], &HashSet::new(), []);
    assert!(found.is_empty());
}

#[test]
fn resolver_candidates_keep_missing_parent_and_existing_directory() {
    let directories = HashSet::from(["src/x".to_owned()]);
    assert_eq!(witnesses_of(
        "a.ts",
        Language::Module, [], [], &directories, ["src/x", "generated/missing"]), ["generated\0missing", "src\0x", "src/x\0index", "src/x\0package"]);
}

#[test]
fn a_java_file_witnesses_its_own_package_though_no_name_landed_there() {
    // `a.b.Helper` is asked of the file's own package and matched no file: a file
    // added there under that name must make the record be read again.
    let found = witnesses_of("src/a/b/Thing.java", Language::Java, ["a.b.Helper"], [], &HashSet::new(), []);
    assert_eq!(found, ["src/a/b"]);
}

#[test]
fn witnesses_sort_by_code_unit() {
    let found = witnesses_of(
        "f.ts",
        Language::Module, [], ["\u{ffff}/a", "\u{10000}/a", "Z/a", "a/a"], &HashSet::new(), []);
    assert_eq!(found, ["Z\0a", "Z\0package", "a\0a", "a\0package", "\u{10000}\0a", "\u{10000}\0package", "\u{ffff}\0a", "\u{ffff}\0package"]);
}
