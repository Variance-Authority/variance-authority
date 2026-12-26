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
