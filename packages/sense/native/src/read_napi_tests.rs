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

/// On Windows, a path asked with its separators names the same file the index
/// holds with `/`: a file the checkout leaves out is read from its blob all the
/// same.
#[cfg(windows)]
#[test]
fn a_file_left_out_asked_with_backslashes_is_read_from_its_blob() {
    let root = repository("read-texts-backslash", &[("in.ts", b"export const kept = 1;\n"), ("packages/b/src/index.ts", b"export const left = 1;\n")]);
    git(&root, &["config", "core.sparseCheckout", "true"]);
    git(&root, &["update-index", "--skip-worktree", "packages/b/src/index.ts"]);
    std::fs::remove_file(root.join("packages/b/src/index.ts")).unwrap();
    let absolute = format!("{}/packages\\b\\src\\index.ts", root.display());

    let texts = read_texts(vec![r"packages\b\src\index.ts".to_owned(), absolute], root.to_string_lossy().into_owned()).unwrap();
    std::fs::remove_dir_all(&root).unwrap();

    for text in &texts {
        assert_eq!(text.as_ref().and_then(|text| text.text.as_deref()), Some("export const left = 1;\n"));
    }
}

/// A file the checkout leaves out whose blob is over the size the scan opens
/// is not inflated: its text is not read, and the reader says why, in the
/// scan's words.
#[test]
fn a_file_left_out_over_the_largest_is_unread_with_the_scans_reason() {
    let largest = u64::from(crate::acquire::LARGEST_FILE);
    let big = vec![b'x'; largest as usize + 1];
    let root = repository("read-texts-large-left-out", &[("in.ts", b"export const kept = 1;\n"), ("big.ts", &big)]);
    git(&root, &["config", "core.sparseCheckout", "true"]);
    git(&root, &["update-index", "--skip-worktree", "big.ts"]);
    std::fs::remove_file(root.join("big.ts")).unwrap();

    let texts = read_texts(vec!["big.ts".to_owned()], root.to_string_lossy().into_owned()).unwrap();
    std::fs::remove_dir_all(&root).unwrap();

    let read = texts[0].as_ref().expect("a tracked file is in the checkout");
    assert_eq!(read.text, None);
    assert_eq!(read.unread.as_deref(), Some(crate::acquire::too_large("big.ts", largest + 1, largest).as_str()));
}

/// Where `\` is no path separator it is a character of the file's name: a
/// file left out named `a\b.ts` is its own blob, not that of `a/b.ts`.
#[cfg(unix)]
#[test]
fn a_file_left_out_whose_name_holds_a_backslash_is_its_own_blob() {
    let root = repository("read-texts-backslash-name", &[("in.ts", b"export const kept = 1;\n"), ("a\\b.ts", b"export const named = 1;\n"), ("a/b.ts", b"export const nested = 1;\n")]);
    git(&root, &["config", "core.sparseCheckout", "true"]);
    for file in ["a\\b.ts", "a/b.ts"] {
        git(&root, &["update-index", "--skip-worktree", file]);
        std::fs::remove_file(root.join(file)).unwrap();
    }

    let texts = read_texts(vec![r"a\b.ts".to_owned(), "a/b.ts".to_owned()], root.to_string_lossy().into_owned()).unwrap();
    std::fs::remove_dir_all(&root).unwrap();

    let read: Vec<Option<&str>> = texts.iter().map(|text| text.as_ref().and_then(|text| text.text.as_deref())).collect();
    assert_eq!(read, [Some("export const named = 1;\n"), Some("export const nested = 1;\n")]);
}
