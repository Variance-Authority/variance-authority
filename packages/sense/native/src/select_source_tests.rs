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

/// Staged by name and staged whole, `root` has one tree. True where the names were enough.
fn stages_alike(root: &Path, changed: &[&str], gone: &[&str]) -> bool {
    let owned = |paths: &[&str]| paths.iter().map(|path| (*path).to_owned()).collect();
    let index = root.join(".git/index");
    let named = Worktree::staged(root, &index, crate::file_stamp::stamp(&index), Some(DaemonChanges { changed: owned(changed), gone: owned(gone) })).unwrap();
    let whole = Worktree::staged(root, &index, None, None).unwrap();
    assert_eq!(named.tree, whole.tree);
    assert_eq!(named.beside, whole.beside);
    named.confirmed
}

#[test]
fn named_changes_stage_the_tree_of_the_whole_checkout() {
    let root = repository("select-named", &[("kept.ts", b"1\n"), ("[a].ts", b"1\n"), ("gone.ts", b"1\n"), ("folder", b"1\n"), ("untracked.ts", b"1\n")]);
    assert!(stages_alike(&root, &[], &[]));
    write(&root, "[a].ts", b"2\n");
    write(&root, "new.ts", b"1\n");
    std::fs::remove_file(root.join("gone.ts")).unwrap();
    std::fs::remove_file(root.join("folder")).unwrap();
    write(&root, "folder/inside.ts", b"1\n");
    // Out of the index and still on disk, where git no longer lists it.
    git(&root, &["rm", "--quiet", "--cached", "untracked.ts"]);
    write(&root, ".gitignore", b"untracked.ts\n");
    let changed = ["[a].ts", "new.ts", "folder/inside.ts", ".gitignore"];
    assert!(stages_alike(&root, &changed, &["gone.ts", "folder", "untracked.ts"]));
}

#[test]
fn named_changes_stage_a_conflict_as_the_whole_checkout_does() {
    let root = repository("select-conflict", &[("both.ts", b"1\n"), ("ours.ts", b"1\n")]);
    git(&root, &["branch", "theirs"]);
    write(&root, "both.ts", b"2\n");
    std::fs::remove_file(root.join("ours.ts")).unwrap();
    crate::git_fixture::commit(&root);
    git(&root, &["checkout", "--quiet", "theirs"]);
    write(&root, "both.ts", b"3\n");
    write(&root, "ours.ts", b"3\n");
    crate::git_fixture::commit(&root);
    let merged = Command::new("git").current_dir(&root).args(["merge", "--quiet", "@{-1}"]).output().unwrap();
    assert!(!merged.status.success());
    assert!(stages_alike(&root, &["both.ts"], &["ours.ts"]));
}

#[test]
fn a_nested_repository_is_staged_by_name_as_the_whole_checkout_stages_it() {
    let root = repository("select-nested", &[("a.ts", b"1\n")]);
    std::fs::create_dir(root.join("nested")).unwrap();
    git(&root.join("nested"), &["init", "--quiet"]);
    write(&root, "nested/b.ts", b"1\n");
    crate::git_fixture::commit(&root.join("nested"));
    assert!(stages_alike(&root, &["nested/"], &[]));
}

#[test]
fn a_name_that_left_since_the_daemon_listed_it_costs_no_look_at_the_whole_checkout() {
    let root = repository("select-left", &[("a.ts", b"1\n"), ("left.ts", b"1\n")]);
    write(&root, "a.ts", b"2\n");
    std::fs::remove_file(root.join("left.ts")).unwrap();
    assert!(stages_alike(&root, &["a.ts", "left.ts", "nowhere.ts"], &[]));
}

#[test]
fn a_name_git_refuses_stages_the_whole_checkout() {
    let root = repository("select-refused", &[("in/a.ts", b"1\n")]);
    write(&root, "in/a.ts", b"2\n");
    write(&root, "in/new.ts", b"1\n");
    // A folder is no file to stage, and a name before it is not left half staged.
    assert!(!stages_alike(&root, &["in/new.ts", "in"], &[]));
}

#[test]
fn a_new_file_outside_a_sparse_checkout_is_staged_by_name_where_the_whole_checkout_leaves_it_beside() {
    let root = repository("select-sparse", &[("in/a.ts", b"1\n"), ("out/b.ts", b"1\n")]);
    git(&root, &["sparse-checkout", "set", "--cone", "in"]);
    write(&root, "out/new.ts", b"1\n");
    let index = root.join(".git/index");
    let listed = DaemonChanges { changed: vec!["out/new.ts".to_owned()], gone: vec![] };
    let named = Worktree::staged(&root, &index, crate::file_stamp::stamp(&index), Some(listed)).unwrap();
    assert_eq!((named.confirmed, named.names("HEAD", None, false), &named.beside), (true, Some(vec!["out/new.ts".to_owned()]), &None));
    assert!(Worktree::staged(&root, &index, None, None).unwrap().beside.is_some_and(|said| said.contains("out/new.ts")));
}

#[test]
fn an_index_reset_since_the_daemon_was_asked_stages_the_whole_checkout() {
    let root = repository("select-reset", &[("a.ts", b"1\n")]);
    write(&root, "a.ts", b"2\n");
    crate::git_fixture::commit(&root);
    let index = root.join(".git/index");
    let asked = crate::file_stamp::stamp(&index);
    // Nothing differed when the daemon looked; now `a.ts` differs from the index, and no list says so.
    git(&root, &["reset", "--quiet", "HEAD~1"]);
    let named = Worktree::staged(&root, &index, asked, Some(DaemonChanges { changed: vec![], gone: vec![] })).unwrap();
    assert_eq!(named.tree, Worktree::staged(&root, &index, None, None).unwrap().tree);
    assert!(!named.confirmed);
}

#[test]
fn an_index_that_lost_a_segment_justifies_no_skip_though_the_daemon_says_it_is_current() {
    let root = repository("select-damaged-index", &[("a.ts", b"export const a = 1;\n")]);
    let refreshed = || refresh(&root, false, Tsconfig::Off);
    assert!(refreshed().is_some());
    write(&root, "b.ts", b"export const b = 2;\n");
    assert!(refreshed().is_some());
    let index = crate::published_index::source_index(&root).unwrap();
    let index = index.to_str().unwrap();
    let last = read_chain(index).unwrap().unwrap().references.last().unwrap().digest.clone();
    let segments = PathBuf::from(format!("{index}.segments"));
    let lost = std::fs::read_dir(&segments).unwrap().map(|entry| entry.unwrap().path())
        .find(|path| path.to_string_lossy().contains(last.trim_start_matches("v1:"))).unwrap();
    std::fs::remove_file(lost).unwrap();

    let asked = daemon::questions(index, daemon::Kind::Source);
    std::fs::create_dir_all(&asked).unwrap();
    let runs = std::fs::File::create(daemon::runs(index)).unwrap();
    runs.lock().unwrap();
    let answers = std::thread::spawn(move || loop {
        if let Some(question) = std::fs::read_dir(&asked).unwrap().next() {
            return std::fs::remove_file(question.unwrap().path()).unwrap();
        }
        std::thread::sleep(std::time::Duration::from_millis(1));
    });
    assert!(refreshed().is_none());
    answers.join().unwrap();
}
