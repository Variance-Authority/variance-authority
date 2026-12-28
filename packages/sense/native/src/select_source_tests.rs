use super::*;
use crate::git_fixture::{git, repository, write, OPERATORS_DIFF};

/// Each reader's patch under every setting alone, against the one it reads with none.
fn reads_alike(name: &str, read: impl Fn(&Path) -> Option<String>) {
    let root = repository(name, &[("a.ts", b"1\n2\n3\n4\n5\n"), ("b.ts", b"/**\n * a\n */\na();\n\n/**\n * c\n */\nc();\n\n")]);
    write(&root, "a.ts", b"1\nx\n3\ny\n5\n");
    write(&root, "b.ts", b"/**\n * a\n */\na();\n\n/**\n * b\n */\nb();\n\n/**\n * c\n */\nc();\n\n");
    let plain = read(&root).unwrap();
    assert!(plain.contains("--- a/a.ts\n+++ b/a.ts\n@@ -2 +2 @@\n-2\n+x\n@@ -4 +4 @@\n-4\n+y\n"), "{plain}");
    assert!(plain.contains("@@ -5,0 +6,5 @@"), "{plain}");
    for (key, value) in OPERATORS_DIFF {
        git(&root, &["config", key, value]);
        assert_eq!(read(&root).as_ref(), Some(&plain), "{key}");
        git(&root, &["config", "--unset", key]);
    }
}

#[test]
fn the_operators_diff_settings_do_not_reword_the_change_since_a_ref() {
    reads_alike("select-since", |root| diff_since(root, "HEAD"));
}

#[test]
fn the_operators_diff_settings_do_not_reword_the_change_since_a_record() {
    reads_alike("select-recorded", |root| recorded_diff(root, "HEAD"));
}

#[cfg(unix)]
#[test]
fn staging_the_daemons_literal_paths_writes_the_full_worktree_tree() {
    let root = repository("worktree-paths", &[("edited.ts", b"before\n"), ("deleted.ts", b"old\n"), ("staged.ts", b"before\n")]);
    write(&root, "staged.ts", b"staged\n");
    git(&root, &["add", "--", "staged.ts"]);
    write(&root, "edited.ts", b"edited\n");
    std::fs::remove_file(root.join("deleted.ts")).unwrap();
    write(&root, ":(glob)**.ts", b"literal name\n");
    let paths = ["edited.ts", "deleted.ts", ":(glob)**.ts"].map(str::to_owned);
    let narrower = Worktree::snapshot(&root, Some(&paths)).unwrap();
    let whole = Worktree::take(&root).unwrap();
    assert_eq!(narrower.tree, whole.tree);
}

#[test]
fn a_shared_git_view_reports_configured_external_clean_programs() {
    let root = repository("worktree-filter", &[("src.ts", b"before\n")]);
    git(&root, &["config", "filter.fixture.clean", "fixture-clean"]);
    assert!(crate::git_inputs::worktree_view(root.to_str().unwrap()).unwrap().2);
}
