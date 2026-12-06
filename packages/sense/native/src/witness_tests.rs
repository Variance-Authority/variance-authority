//! Each helper against what Node answers, and the rule against `witness.test.ts`'s cases.

use std::collections::HashSet;

use super::{dirname, join, normalize, witnesses_of};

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
        ["./button", "~./x?raw", "react"],
        ["src/button/index.ts"],
        &directories,
        [],
    );
    // `./button` names `button` in `src` and the manifest and index of the directory
    // `src/button`, `./x` names `x`, and the edge names `index` where it landed: an
    // entry of another name in either directory answers none of them.
    assert_eq!(found, ["src\0button", "src\0x", "src/button\0_index", "src/button\0index", "src/button\0package"]);
}

#[test]
fn a_stem_is_the_name_lowercased_to_its_first_dot() {
    let found = witnesses_of("a.ts", ["./Button.module.css", "./.env"], [], &HashSet::new(), []);
    assert_eq!(found, ["\0", "\0button"]);
}

#[test]
fn a_request_with_a_trailing_slash_names_the_directory() {
    let directories = HashSet::from(["src".to_owned(), "src/x".to_owned()]);
    assert_eq!(
        witnesses_of("src/a.ts", ["./x/", "./"], [], &directories, []),
        ["\0src", "src\0_index", "src\0index", "src\0package", "src\0x", "src/x\0_index", "src/x\0index", "src/x\0package"],
    );
}

#[test]
fn a_language_that_reads_a_directory_whole_witnesses_the_directory() {
    let directories = HashSet::from(["src/b".to_owned()]);
    let found = witnesses_of("src/A.java", ["./b"], ["src/b/B.java"], &directories, []);
    assert_eq!(found, ["src", "src/b"]);
}

#[test]
fn a_request_outside_the_repository_witnesses_nothing() {
    let found = witnesses_of("a.ts", ["../outside"], [], &HashSet::new(), []);
    assert!(found.is_empty());
}

#[test]
fn resolver_candidates_keep_missing_parent_and_existing_directory() {
    let directories = HashSet::from(["src/x".to_owned()]);
    assert_eq!(witnesses_of("a.ts", [], [], &directories, ["src/x", "generated/missing"]), ["generated\0missing", "src\0x", "src/x\0_index", "src/x\0index", "src/x\0package"]);
}

#[test]
fn witnesses_sort_by_code_unit() {
    let found = witnesses_of("f.ts", [], ["\u{ffff}/a", "\u{10000}/a", "Z/a", "a/a"], &HashSet::new(), []);
    assert_eq!(found, ["Z\0a", "a\0a", "\u{10000}\0a", "\u{ffff}\0a"]);
}
