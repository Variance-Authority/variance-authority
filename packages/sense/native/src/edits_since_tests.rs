use super::*;
use crate::git_fixture::{commit, git, repository, write};

/// Whether each file changed and where line 2 stood, or why git could not say.
fn asked(root: &std::path::Path, then: &str, files: &[&str]) -> Vec<Result<(bool, Option<i64>), String>> {
    edits_since(&root.to_string_lossy(), then, files).into_iter().map(|edit| edit.map(|edit| (edit.changed, edit.lines.back(2)))).collect()
}

fn head(root: &std::path::Path) -> String {
    git(root, &["rev-parse", "HEAD"])
}

const MOVED: Result<(bool, Option<i64>), String> = Ok((true, Some(1)));
const KEPT: Result<(bool, Option<i64>), String> = Ok((false, Some(2)));

#[test]
fn each_file_gets_its_own_edit_whatever_its_name_and_in_the_order_asked() {
    let names = ["src/[id].ts", "src/a b/ b/a b.ts", "src/é.ts"];
    #[cfg(unix)]
    let names = [&names[..], &["src/\"q\"\\.ts", "src/tab\tline\nbell\x07esc\x1b\x7f.ts"]].concat();
    let mut held: Vec<(&str, &[u8])> = names.iter().map(|name| (*name, &b"one\ntwo\n"[..])).collect();
    held.extend([("src/i.ts", &b"one\ntwo\n"[..]), ("src/d.ts", &b"one\ntwo\n"[..])]);
    let root = repository("edits-names", &held);
    let then = head(&root);
    for name in names.iter().chain(&["src/d.ts"]) {
        write(&root, name, b"new\none\ntwo\n");
    }
    let asking: Vec<&str> = names.iter().copied().chain(["src/i.ts", "src/never.ts", "src/d.ts", "src/i.ts"]).collect();
    let mut expected = vec![MOVED; names.len()];
    expected.extend([KEPT, KEPT, MOVED, KEPT]);
    assert_eq!(asked(&root, &then, &asking), expected);
}

#[test]
fn a_file_moved_since_is_new_under_its_name_beside_the_one_it_left() {
    let root = repository("edits-renamed", &[("old.ts", b"one\ntwo\nthree\n")]);
    let then = head(&root);
    std::fs::rename(root.join("old.ts"), root.join("new.ts")).unwrap();
    commit(&root);
    let renames = |on: &str| git(&root, &["config", "diff.renames", on]);
    renames("true");
    assert_eq!(asked(&root, &then, &["new.ts", "old.ts"])[0], Ok((true, None)));
    assert!(asked(&root, &then, &["old.ts"])[0].as_ref().unwrap().0);
}

#[test]
fn the_operators_own_diff_settings_do_not_hide_a_file() {
    let root = repository("edits-config", &[("a.ts", b"one\ntwo\n")]);
    let then = head(&root);
    write(&root, "a.ts", b"new\none\ntwo\n");
    for (key, value) in [("diff.noprefix", "true"), ("diff.mnemonicPrefix", "true"), ("diff.srcPrefix", "x/"), ("diff.dstPrefix", "y/"), ("color.ui", "always")] {
        git(&root, &["config", key, value]);
    }
    assert_eq!(asked(&root, &then, &["a.ts"]), [MOVED]);
}

#[test]
fn a_root_below_the_repository_is_asked_by_its_own_paths() {
    let root = repository("edits-below", &[("a.ts", b"one\ntwo\n"), ("app/a.ts", b"one\ntwo\n"), ("app/b.ts", b"one\ntwo\n")]);
    let then = head(&root);
    write(&root, "a.ts", b"new\none\ntwo\n");
    write(&root, "app/b.ts", b"new\none\ntwo\n");
    assert_eq!(asked(&root.join("app"), &then, &["a.ts", "b.ts"]), [KEPT, MOVED]);
}

#[test]
fn a_path_outside_the_root_is_refused_and_the_others_are_answered() {
    let root = repository("edits-outside", &[("a.ts", b"one\ntwo\n")]);
    let then = head(&root);
    write(&root, "a.ts", b"new\none\ntwo\n");
    let why = Err(format!("git could not diff it against commit {}", &then[..12]));
    assert_eq!(asked(&root, &then, &["../elsewhere.ts", "a.ts", "/etc/hosts", "./a.ts", "", "src/./a.ts", "src//a.ts"]), [why.clone(), MOVED, why.clone(), why.clone(), why.clone(), why.clone(), why.clone()]);
    assert_eq!(asked(&root, &then, &["../elsewhere.ts"]), [why]);
    assert!(asked(&root, &then, &[]).is_empty());
}

#[test]
fn a_commit_the_repository_does_not_hold_refuses_every_file() {
    let root = repository("edits-commit", &[("a.ts", b"one\n"), ("b.ts", b"one\n")]);
    let why = Err("git could not diff it against commit ffffffffffff".to_owned());
    assert_eq!(asked(&root, &"f".repeat(40), &["a.ts", "b.ts"]), [why.clone(), why]);
}

#[cfg(unix)]
#[test]
fn a_file_that_does_not_open_is_refused_and_the_others_are_answered() {
    use std::os::unix::fs::PermissionsExt;
    let root = repository("edits-unreadable", &[("a.ts", b"one\ntwo\n"), ("b.ts", b"one\ntwo\n")]);
    let then = head(&root);
    for name in ["a.ts", "b.ts"] { write(&root, name, b"new\none\ntwo\n"); }
    std::fs::set_permissions(root.join("a.ts"), std::fs::Permissions::from_mode(0)).unwrap();
    // Root opens a file whatever its mode.
    if std::fs::File::open(root.join("a.ts")).is_ok() { return }
    assert_eq!(asked(&root, &then, &["a.ts", "b.ts"]), [Err(format!("git could not diff it against commit {}", &then[..12])), MOVED]);
}

#[cfg(unix)]
#[test]
fn a_new_mode_new_binary_bytes_and_a_file_become_a_link_are_changes() {
    use std::os::unix::fs::PermissionsExt;
    let root = repository("edits-modes", &[("mode.sh", b"one\ntwo\n"), ("bytes.bin", b"\0\x01"), ("link.ts", b"one\ntwo\n"), ("same.ts", b"one\ntwo\n")]);
    let then = head(&root);
    std::fs::set_permissions(root.join("mode.sh"), std::fs::Permissions::from_mode(0o755)).unwrap();
    write(&root, "bytes.bin", b"\0\x02\x03");
    std::fs::remove_file(root.join("link.ts")).unwrap();
    std::os::unix::fs::symlink("same.ts", root.join("link.ts")).unwrap();
    let edits = edits_since(&root.to_string_lossy(), &then, &["mode.sh", "bytes.bin", "link.ts", "same.ts"]);
    assert_eq!(edits.iter().map(|edit| edit.as_ref().unwrap().changed).collect::<Vec<_>>(), [true, true, true, false]);
    assert_eq!(edits[0].as_ref().unwrap().lines.back(2), Some(2));
    assert_eq!(edits[2].as_ref().unwrap().lines.back(1), None);
}

#[test]
fn more_names_than_one_command_line_takes_are_all_answered() {
    let root = repository("edits-many", &[("a.ts", b"one\ntwo\n"), ("b.ts", b"one\ntwo\n"), ("z.ts", b"one\ntwo\n")]);
    let then = head(&root);
    for name in ["a.ts", "z.ts"] { write(&root, name, b"new\none\ntwo\n"); }
    let absent: Vec<String> = (0..40).map(|at| format!("m{at}/{}", "x".repeat(crate::git::NAMED_BYTES / 20))).collect();
    let mut asking = vec!["z.ts", "a.ts", "b.ts"];
    asking.extend(absent.iter().map(String::as_str));
    let answered = asked(&root, &then, &asking);
    assert_eq!(answered[..3], [MOVED, MOVED, KEPT]);
    assert!(answered[3..].iter().all(|one| *one == KEPT));
}

#[test]
fn a_file_git_cannot_diff_is_refused_and_the_others_are_answered() {
    let names = ["a.ts", "b.held", "c.ts", "d.held", "e.ts"];
    let mut held: Vec<(&str, &[u8])> = names.iter().map(|name| (*name, &b"one\ntwo\n"[..])).collect();
    held.push((".gitattributes", b"*.held filter=missing\n"));
    let root = repository("edits-filter", &held);
    let then = head(&root);
    for (key, value) in [("filter.missing.required", "true"), ("filter.missing.clean", "false")] { git(&root, &["config", key, value]); }
    for name in ["a.ts", "b.held", "d.held", "e.ts"] { write(&root, name, b"new\none\ntwo\n"); }
    let why = Err(format!("git could not diff it against commit {}", &then[..12]));
    assert_eq!(asked(&root, &then, &names), [MOVED, why.clone(), KEPT, why, MOVED]);
}

#[test]
fn lines_kept_between_two_edits_stay_where_they_were_whatever_the_operator_joins() {
    let root = repository("edits-joined", &[("a.ts", b"1\n2\n3\n4\n5\n")]);
    let then = head(&root);
    write(&root, "a.ts", b"1\nx\n3\n4\ny\n");
    git(&root, &["config", "diff.interHunkContext", "5"]);
    let edits = edits_since(&root.to_string_lossy(), &then, &["a.ts"]);
    let lines = &edits[0].as_ref().unwrap().lines;
    assert_eq!([2, 3, 4, 5].map(|line| lines.back(line)), [None, Some(3), Some(4), None]);
}

#[test]
fn a_name_git_may_have_respelled_is_refused_and_not_read_as_unchanged() {
    let printed = "diff --git a/caf\u{e9}.ts b/caf\u{e9}.ts\n@@ -0,0 +1 @@\n+a\n";
    let edits = edits_of(printed, &["cafe\u{301}.ts", "a.ts"]);
    assert_eq!(edits["cafe\u{301}.ts"].as_ref().err().map(String::as_str), Some("git's diff names a changed file in other Unicode, which may be this one"));
    assert!(!edits["a.ts"].as_ref().unwrap().changed);
    assert!(edits_of(printed, &["caf\u{e9}.ts"])["caf\u{e9}.ts"].as_ref().unwrap().changed);
}
