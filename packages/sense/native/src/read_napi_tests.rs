use super::read_texts;
use crate::git_fixture::{git, repository};

const POINTER: &[u8] = b"version https://git-lfs.github.com/spec/v1\noid sha256:4d7a214614ab2935c943f9e0ff69d22eadbb8f32b1258daaa5e2ca24d17e2393\nsize 20\n";

/// A tracked file the checkout leaves out whose blob is a git-LFS pointer is
/// in the checkout all the same: its text is not read, and the reader says
/// why, as the scan's record does, rather than that no such file exists.
#[test]
fn a_file_left_out_whose_blob_is_an_lfs_pointer_is_unread_with_its_reason() {
    let root = repository("read-texts-lfs-left-out", &[("in.ts", b"export const kept = 1;\n"), ("out.bin", POINTER)]);
    git(&root, &["config", "core.sparseCheckout", "true"]);
    git(&root, &["update-index", "--skip-worktree", "out.bin"]);
    std::fs::remove_file(root.join("out.bin")).unwrap();

    let texts = read_texts(vec!["out.bin".to_owned(), "missing.ts".to_owned()], root.to_string_lossy().into_owned()).unwrap();
    std::fs::remove_dir_all(&root).unwrap();

    let pointer = texts[0].as_ref().expect("a tracked file is in the checkout");
    assert_eq!(pointer.text, None);
    assert_eq!(pointer.unread.as_deref(), Some(crate::lfs::checked_out("out.bin").as_str()));
    assert!(texts[1].is_none(), "a file neither the disk nor git holds is not in the checkout");
}
