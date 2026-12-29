use super::*;

const ADDED: &str = "diff --git a/a.ts b/a.ts\nnew file mode 100644\nindex 0000000..1111111\n--- /dev/null\n+++ b/a.ts\n@@ -0,0 +1,2 @@\n+one\n+two\n";
const DELETED: &str = "diff --git a/a.ts b/a.ts\ndeleted file mode 100644\nindex 1111111..0000000\n--- a/a.ts\n+++ /dev/null\n@@ -1,2 +0,0 @@\n-one\n-two\n";

#[test]
fn an_added_file_is_read_from_nothing() {
    let files = changes(ADDED).unwrap();
    assert!(files[0].created && !files[0].deleted);
    assert_eq!(files[0].change.file, "a.ts");
    assert_eq!(files[0].applied("").as_deref(), Some("one\ntwo\n"));
}

#[test]
fn a_deleted_file_leaves_nothing() {
    let files = changes(DELETED).unwrap();
    assert!(files[0].deleted && !files[0].created);
    assert_eq!(files[0].change.file, "a.ts");
    assert_eq!(files[0].applied("one\ntwo\n").as_deref(), Some(""));
    assert!(files[0].applied("other\ntwo\n").is_none(), "a preimage that is not this text");
}

#[test]
fn a_file_named_with_no_hunk_is_charged_whole_wherever_it_stands() {
    let bare = "diff --git a/src/a.ts b/src/a.ts\ndiff --git a/src/b.ts b/src/b.ts";
    let files = changes(bare).unwrap();
    assert_eq!(files.iter().map(|file| file.change.file.as_str()).collect::<Vec<_>>(), ["src/a.ts", "src/b.ts"]);
    assert!(files.iter().all(|file| file.part.as_deref() == Some(&[][..]) && !file.created && !file.deleted));

    let beside = format!("{ADDED}{bare}");
    let after = changes(&beside).unwrap();
    assert_eq!(after.len(), 3);
    assert!(changes("diff --git a/src/a.ts b/src/a.ts\ndiff --git a/src/a.ts b/src/a.ts").is_none());
}

#[test]
fn a_change_git_prints_no_line_of_is_charged_whole() {
    let mode = "diff --git a/src/a.ts b/src/a.ts\nold mode 100644\nnew mode 100755\n";
    let binary = "diff --git a/one.bin b/one.bin\nindex 1111111..2222222 100644\nBinary files a/one.bin and b/one.bin differ\n";
    let patch = format!("{mode}{binary}");
    let files = changes(&patch).unwrap();
    assert_eq!(files.iter().map(|file| file.change.file.as_str()).collect::<Vec<_>>(), ["src/a.ts", "one.bin"]);
    assert!(files.iter().all(|file| file.part.as_deref() == Some(&[][..])));
}
