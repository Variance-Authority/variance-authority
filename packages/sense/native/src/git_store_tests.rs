//! Checkout bytes out of git's object store, against fixture repositories
//! built in a temporary directory: each case is a way the store's blob and the
//! file on disk can differ, and the store must step aside for every one.

use std::process::Command;

use super::Store;
use crate::git_fixture::{commit, git, repository, settle, write};

/// The bytes the store gives for `file` under `root`, or `None` when the file
/// is to be read from the worktree.
fn stored(store: &Store, file: &str) -> Option<Vec<u8>> {
    if store.rewritten(&[file.to_owned()]) != [false] {
        return None;
    }
    let blob = store.recorded(file).and_then(|record| store.fresh(record))?;
    store.reader().checkout_bytes(&blob).map(<[u8]>::to_vec)
}

const A: &[u8] = b"export const a = 1;\n";

#[test]
fn a_tracked_file_unchanged_since_the_index_recorded_it_is_read_from_the_store() {
    let root = repository("git-store-clean", &[("src/a.ts", A), ("src/b.ts", b"export const b = 2;\n")]);
    git(&root, &["gc", "--quiet"]);

    let store = Store::open(&root).expect("a plain repository opens");
    assert_eq!(stored(&store, "src/a.ts").as_deref(), Some(A));
    assert_eq!(stored(&store, "src/b.ts").as_deref(), Some(&b"export const b = 2;\n"[..]));
}

#[test]
fn a_loose_object_is_read_like_a_packed_one() {
    let root = repository("git-store-loose", &[("a.ts", A)]);

    let store = Store::open(&root).unwrap();
    assert_eq!(stored(&store, "a.ts").as_deref(), Some(A), "an id, a fresh stat and an equal size prove the bytes wherever the object lies");
}

#[test]
fn a_file_edited_to_the_same_length_is_read_from_the_worktree() {
    let root = repository("git-store-edited", &[("a.ts", A)]);
    write(&root, "a.ts", b"export const a = 2;\n");

    assert_eq!(stored(&Store::open(&root).unwrap(), "a.ts"), None);
}

#[test]
fn a_file_the_index_does_not_hold_as_a_fresh_regular_file_is_read_from_the_worktree() {
    let root = repository("git-store-entries", &[("plain.ts", A), ("skip.ts", A), ("assumed.ts", A), ("linked-target.ts", A)]);
    std::os::unix::fs::symlink("linked-target.ts", root.join("link.ts")).unwrap();
    write(&root, "sub/inner.ts", A);
    git(&root.join("sub"), &["init", "--quiet"]);
    git(&root.join("sub"), &["add", "-A"]);
    git(&root.join("sub"), &["commit", "--quiet", "-m", "inner"]);
    commit(&root);
    git(&root, &["update-index", "--skip-worktree", "skip.ts"]);
    git(&root, &["update-index", "--assume-unchanged", "assumed.ts"]);
    write(&root, "added.ts", A);
    git(&root, &["add", "-N", "added.ts"]);
    write(&root, "untracked.ts", A);

    let store = Store::open(&root).unwrap();
    assert_eq!(stored(&store, "plain.ts").as_deref(), Some(A));
    for file in ["skip.ts", "assumed.ts", "link.ts", "sub", "sub/inner.ts", "added.ts", "untracked.ts", "missing.ts"] {
        assert_eq!(stored(&store, file), None, "{file}");
    }
}

#[test]
fn a_path_in_conflict_is_read_from_the_worktree() {
    let root = repository("git-store-conflict", &[("a.ts", A)]);
    git(&root, &["checkout", "--quiet", "-b", "other"]);
    write(&root, "a.ts", b"export const a = 'other';\n");
    commit(&root);
    git(&root, &["checkout", "--quiet", "main"]);
    write(&root, "a.ts", b"export const a = 'main';\n");
    commit(&root);
    let merged = Command::new("git")
        .args(["-c", "user.email=test@example.test", "-c", "user.name=Test", "merge", "other"])
        .current_dir(&root)
        .output()
        .unwrap();
    assert!(String::from_utf8_lossy(&merged.stdout).contains("CONFLICT"), "the merge conflicts: {merged:?}");
    git(&root, &["checkout", "--ours", "a.ts"]);
    settle(&root);

    assert_eq!(stored(&Store::open(&root).unwrap(), "a.ts"), None, "only stages 1 to 3 are in the index");
}

#[test]
fn a_checkout_whose_line_endings_an_attribute_since_removed_rewrote_is_read_from_the_worktree() {
    let root = repository("git-store-crlf", &[(".gitattributes", b"* text eol=crlf\n"), ("a.ts", b"one\ntwo\n")]);
    std::fs::remove_file(root.join("a.ts")).unwrap();
    git(&root, &["checkout", "--", "a.ts"]);
    assert_eq!(std::fs::read(root.join("a.ts")).unwrap(), b"one\r\ntwo\r\n");
    settle(&root);
    git(&root, &["update-index", "--refresh"]);
    git(&root, &["rm", "--quiet", ".gitattributes"]);
    git(&root, &["commit", "--quiet", "-m", "no attributes"]);

    assert_eq!(stored(&Store::open(&root).unwrap(), "a.ts"), None, "the blob is shorter than the checkout");
}

#[test]
fn a_blob_over_the_largest_the_store_inflates_is_read_from_the_worktree() {
    let large = vec![b'a'; super::STORE_LARGEST as usize + 1];
    let fits = vec![b'a'; super::STORE_LARGEST as usize];
    let root = repository("git-store-large", &[("large.txt", &large), ("fits.txt", &fits)]);

    let store = Store::open(&root).unwrap();
    assert_eq!(stored(&store, "large.txt"), None);
    assert_eq!(stored(&store, "fits.txt"), Some(fits));
}

#[test]
fn a_blob_that_is_an_lfs_pointer_is_read_from_the_worktree() {
    let pointer = b"version https://git-lfs.github.com/spec/v1\noid sha256:4d7a214614ab2935c943f9e0ff69d22eadbb8f32b1258daaa5e2ca24d17e2393\nsize 20\n";
    let root = repository("git-store-lfs", &[("a.bin", pointer)]);

    assert_eq!(stored(&Store::open(&root).unwrap(), "a.bin"), None);
}

#[test]
fn an_object_whose_pack_is_gone_from_under_the_store_is_read_from_the_worktree() {
    let root = repository("git-store-repacked", &[("a.ts", A)]);
    git(&root, &["gc", "--quiet"]);
    let store = Store::open(&root).unwrap();
    let blob = store.recorded("a.ts").and_then(|record| store.fresh(record)).expect("fresh");
    for entry in std::fs::read_dir(root.join(".git/objects/pack")).unwrap() {
        std::fs::remove_file(entry.unwrap().path()).unwrap();
    }

    assert_eq!(store.reader().checkout_bytes(&blob), None);
}

#[test]
fn a_root_below_the_top_of_the_checkout_names_its_files_from_itself() {
    let root = repository("git-store-nested", &[("src/a.ts", b"export const top = 1;\n"), ("apps/x/src/a.ts", A)]);

    let store = Store::open(&root.join("apps/x")).unwrap();
    assert_eq!(stored(&store, "src/a.ts").as_deref(), Some(A));
}

#[test]
fn a_linked_worktree_and_a_split_index_read_from_the_store() {
    let root = repository("git-store-linked", &[("a.ts", A)]);
    let linked = root.with_file_name(format!("{}-wt", root.file_name().unwrap().to_str().unwrap()));
    let _ = std::fs::remove_dir_all(&linked);
    git(&root, &["worktree", "add", "--quiet", linked.to_str().unwrap()]);
    settle(&linked);
    git(&linked, &["update-index", "--refresh"]);
    git(&root, &["update-index", "--split-index"]);
    settle(&root);
    git(&root, &["update-index", "--refresh"]);

    assert_eq!(stored(&Store::open(&linked).unwrap(), "a.ts").as_deref(), Some(A));
    assert_eq!(stored(&Store::open(&root).unwrap(), "a.ts").as_deref(), Some(A));
    std::fs::remove_dir_all(&linked).unwrap();
}

#[test]
fn a_replace_ref_even_packed_keeps_the_store_shut() {
    let root = repository("git-store-replace", &[("a.ts", A), ("b.ts", b"export const b = 2;\n")]);
    let a = git(&root, &["rev-parse", "HEAD:a.ts"]);
    let b = git(&root, &["rev-parse", "HEAD:b.ts"]);
    git(&root, &["replace", &a, &b]);
    git(&root, &["pack-refs", "--all"]);

    assert!(Store::open(&root).is_none());
    assert!(super::Objects::open(&root).is_none(), "the scan's reader refuses it too");
}

#[test]
fn a_loose_replace_ref_seen_from_a_linked_worktree_keeps_the_store_shut() {
    let root = repository("git-store-replace-loose", &[("a.ts", A), ("b.ts", b"export const b = 2;\n")]);
    let linked = root.with_file_name("git-store-replace-loose-linked");
    let _ = std::fs::remove_dir_all(&linked);
    git(&root, &["worktree", "add", "-q", "--detach", linked.to_str().unwrap()]);
    assert!(super::Objects::open(&linked).is_some());

    let a = git(&root, &["rev-parse", "HEAD:a.ts"]);
    let b = git(&root, &["rev-parse", "HEAD:b.ts"]);
    git(&root, &["replace", &a, &b]);

    assert!(Store::open(&linked).is_none());
    assert!(super::Objects::open(&linked).is_none());
    std::fs::remove_dir_all(&linked).unwrap();
}

#[test]
fn a_file_a_custom_filter_cleans_or_smudges_is_read_from_the_worktree_and_lfs_is_not() {
    let root = repository("git-store-filter", &[(".gitattributes", b"a.ts filter=same\nb.ts filter=canonical\nc.ts filter=lfs\n"), ("a.ts", A), ("b.ts", A), ("c.ts", A), ("d.ts", A)]);
    git(&root, &["config", "filter.lfs.clean", "git-lfs clean -- %f"]);
    git(&root, &["config", "filter.lfs.smudge", "git-lfs smudge -- %f"]);
    git(&root, &["config", "filter.lfs.process", "git-lfs filter-process"]);
    // A smudge that keeps the length is caught by nothing else; a clean filter
    // commits other bytes than the checkout holds, at the same length.
    git(&root, &["config", "filter.same.smudge", "tr a b"]);
    git(&root, &["config", "filter.canonical.clean", "tr b a"]);

    let store = Store::open(&root).expect("a filter is a file's, not the store's");
    assert_eq!(stored(&store, "a.ts"), None, "a smudge filter");
    assert_eq!(stored(&store, "b.ts"), None, "a clean filter");
    // git-lfs smudges into the bytes a pointer stands for, which the pointer
    // check refuses whenever the blob is one: its attribute rewrites nothing.
    assert_eq!(store.rewritten(&["c.ts".to_owned()]), [false], "git-lfs");
    assert_eq!(stored(&store, "d.ts").as_deref(), Some(A), "no filter");
}

#[test]
fn a_file_under_a_working_tree_encoding_from_any_attributes_source_is_read_from_the_worktree() {
    let root = repository("git-store-encoding-info", &[("a.ts", A), ("a.js", A)]);
    write(&root, ".git/info/attributes", b"*.ts working-tree-encoding=UTF-16LE\n");
    let store = Store::open(&root).unwrap();
    assert_eq!([stored(&store, "a.ts"), stored(&store, "a.js")], [None, Some(A.to_vec())], "the repository's own attributes");

    // Git reads a relative `core.attributesFile` from the top of the worktree,
    // whatever directory asked: here neither this process's nor the root's.
    let root = repository("git-store-encoding-global", &[("apps/x/a.ts", A), ("apps/x/a.js", A)]);
    write(&root, "attrs", b"*.ts working-tree-encoding=UTF-16LE\n");
    git(&root, &["config", "core.attributesFile", "attrs"]);
    let store = Store::open(&root.join("apps/x")).unwrap();
    assert_eq!([stored(&store, "a.ts"), stored(&store, "a.js")], [None, Some(A.to_vec())], "a relative global attributes file");

    let root = repository("git-store-encoding-below", &[("in/a.ts", A), ("a.ts", A)]);
    write(&root, "in/.gitattributes", b"*.ts working-tree-encoding=UTF-16LE\n");
    let store = Store::open(&root).unwrap();
    assert_eq!([stored(&store, "in/a.ts"), stored(&store, "a.ts")], [None, Some(A.to_vec())], "an untracked attributes file below the root");
}

#[test]
fn a_file_under_an_ident_attribute_is_read_from_the_worktree() {
    // Checkout writes `$Id: <the blob's id> $` over whatever `$Id: … $` the
    // blob holds, at the same length when the blob holds forty characters there.
    let root = repository("git-store-ident", &[(".gitattributes", b"*.txt ident\n"), ("a.txt", b"$Id$ x\n"), ("b.ts", b"plain\n")]);

    let store = Store::open(&root).unwrap();
    assert_eq!(stored(&store, "a.txt"), None);
    assert_eq!(stored(&store, "b.ts").as_deref(), Some(&b"plain\n"[..]), "a file the attribute does not name");
}

#[test]
fn a_root_outside_any_sha1_repository_opens_nothing() {
    let plain = std::env::temp_dir().join(format!("sense-git-store-none-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&plain);
    std::fs::create_dir_all(&plain).unwrap();
    assert!(Store::open(&plain).is_none());

    let sha256 = std::env::temp_dir().join(format!("sense-git-store-sha256-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&sha256);
    std::fs::create_dir_all(&sha256).unwrap();
    git(&sha256, &["init", "--quiet", "--object-format=sha256"]);
    write(&sha256, "a.ts", A);
    commit(&sha256);
    assert!(Store::open(&sha256).is_none());
    assert!(super::Objects::open(&sha256).is_none() && super::Objects::open(&plain).is_none());
}

#[test]
fn an_entry_not_older_than_the_index_is_read_from_the_worktree() {
    let root = repository("git-store-racy", &[("a.ts", A)]);
    write(&root, "b.ts", A);
    // Ahead of the index whatever the clock says: a same-size write after the
    // index did would match the entry's stat and still differ.
    assert!(Command::new("touch").args(["-t", "203001010000", "b.ts"]).current_dir(&root).status().unwrap().success());
    git(&root, &["add", "b.ts"]);

    let store = Store::open(&root).unwrap();
    assert_eq!(stored(&store, "a.ts").as_deref(), Some(A));
    assert_eq!(stored(&store, "b.ts"), None, "a racy entry proves nothing");
}

#[test]
fn more_packs_than_the_limit_keep_the_store_shut_until_a_multi_pack_index_covers_them() {
    let root = repository("git-store-packs", &[("a.ts", A)]);
    git(&root, &["config", "gc.auto", "0"]);
    git(&root, &["config", "maintenance.auto", "false"]);
    for at in 0..super::PACK_LIMIT {
        write(&root, &format!("p{at}.ts"), format!("export const p = {at};\n").as_bytes());
        git(&root, &["add", "-A"]);
        git(&root, &["commit", "--quiet", "-m", "pack"]);
        git(&root, &["repack", "-d", "-q"]);
    }
    let packs = std::fs::read_dir(root.join(".git/objects/pack")).unwrap();
    assert_eq!(packs.flatten().filter(|entry| entry.path().extension().is_some_and(|ext| ext == "pack")).count(), super::PACK_LIMIT);
    assert!(Store::open(&root).is_some(), "at the limit");

    write(&root, "over.ts", A);
    git(&root, &["add", "-A"]);
    git(&root, &["commit", "--quiet", "-m", "over"]);
    git(&root, &["repack", "-d", "-q"]);
    assert!(Store::open(&root).is_none(), "one pack over it");

    git(&root, &["multi-pack-index", "write"]);
    assert!(Store::open(&root).is_some(), "a multi-pack index answers a miss in one lookup");
}

#[test]
fn any_git_call_that_failed_keeps_the_store_shut() {
    let root = repository("git-store-asked", &[("a.ts", A)]);
    assert!(Store::answered(&root, super::Answers::asked(&root)).is_some());

    for failed in ["located", "replaced", "rewrites"] {
        let mut answers = super::Answers::asked(&root);
        match failed {
            "located" => answers.located = None,
            "replaced" => answers.replaced = None,
            _ => answers.rewrites = super::Rewrites::unread(),
        }
        assert!(Store::answered(&root, answers).is_none(), "{failed}");
    }
}

#[test]
fn a_file_the_sparse_checkout_leaves_out_is_its_blob_and_one_it_holds_is_the_disk() {
    let root = repository("git-store-left-out", &[("in/a.ts", A), ("out/b.ts", b"export const b = 2;\n"), ("out/c.ts", b"export const c = 3;\n")]);
    git(&root, &["update-index", "--skip-worktree", "out/b.ts", "out/c.ts"]);
    std::fs::remove_file(root.join("out/b.ts")).unwrap();
    std::fs::remove_file(root.join("out/c.ts")).unwrap();
    let lost = git(&root, &["rev-parse", "HEAD:out/c.ts"]);
    std::fs::remove_file(root.join(".git/objects").join(&lost[..2]).join(&lost[2..])).unwrap();

    let left_out = super::LeftOutLazily::new(&root);
    assert_eq!(left_out.bytes(&root.join("out/b.ts")).unwrap(), b"export const b = 2;\n");
    assert_eq!(left_out.bytes(&root.join("in/a.ts")).unwrap(), A);
    assert!(matches!(left_out.read("out/c.ts"), Some(super::Committed::NotHeld)), "a blob git never fetched is not held");
    assert!(left_out.read("in/a.ts").is_none(), "a file the checkout holds is not left out");
    assert_eq!(left_out.bytes(&root.join("out/c.ts")).unwrap_err().kind(), std::io::ErrorKind::NotFound);
}

/// A checkout made without git-lfs holds the pointer itself on disk: the
/// by-path read refuses it, as the scan fails it, so no reader parses it as
/// source; a file the disk holds is its bytes, and one neither holds is none.
#[test]
fn a_file_checked_out_as_an_lfs_pointer_is_refused_by_the_by_path_read() {
    const POINTER: &[u8] = b"version https://git-lfs.github.com/spec/v1\noid sha256:4d7a214614ab2935c943f9e0ff69d22eadbb8f32b1258daaa5e2ca24d17e2393\nsize 22\n";
    let root = repository("git-store-lfs-on-disk", &[("a.ts", POINTER), ("b.ts", A)]);

    let left_out = super::LeftOutLazily::new(&root);
    let pointer = left_out.file("a.ts");
    let held = left_out.file("b.ts");
    let gone = left_out.file("gone.ts");
    std::fs::remove_dir_all(&root).unwrap();

    let Err(super::Unread::Refused(refused)) = pointer else { panic!("a pointer on disk is refused, never read as the file") };
    assert_eq!(refused, crate::lfs::checked_out("a.ts"));
    assert!(matches!(held, Ok(Some(bytes)) if bytes == A));
    assert!(matches!(gone, Ok(None)), "a file neither the disk nor git holds is none");
}

#[test]
fn a_file_left_out_whose_checkout_would_filter_its_blob_is_not_read() {
    let root = repository("git-store-left-out-filtered", &[(".gitattributes", b"out/*.ts filter=upper\n"), ("in/a.ts", A), ("out/b.ts", b"export const b = 2;\n")]);
    git(&root, &["config", "filter.upper.smudge", "tr a-z A-Z"]);
    git(&root, &["update-index", "--skip-worktree", "out/b.ts"]);
    std::fs::remove_file(root.join("out/b.ts")).unwrap();

    let left_out = super::LeftOutLazily::new(&root);
    let read = left_out.read("out/b.ts");
    let bytes = left_out.bytes(&root.join("out/b.ts"));
    std::fs::remove_dir_all(&root).unwrap();

    let Some(super::Committed::Rewritten(why)) = read else { panic!("a blob checkout filters is not the file's bytes") };
    assert_eq!(why, "out/b.ts is not read: the checkout leaves it out of the working tree, and would rewrite its blob through the `upper` filter, which this scan does not apply");
    assert_eq!(bytes.unwrap_err().kind(), std::io::ErrorKind::NotFound, "a reader by path keeps the disk's answer");
}

#[test]
fn a_file_left_out_under_an_untracked_attributes_file_that_rewrites_it_is_not_read() {
    let root = repository("git-store-left-out-untracked-attributes", &[("in/a.ts", A), ("out/b.ts", b"export const b = 2;\n")]);
    git(&root, &["update-index", "--skip-worktree", "out/b.ts"]);
    std::fs::remove_file(root.join("out/b.ts")).unwrap();
    write(&root, ".gitattributes", b"*.ts ident\n");

    let read = super::LeftOutLazily::new(&root).read("out/b.ts");
    std::fs::remove_dir_all(&root).unwrap();

    let Some(super::Committed::Rewritten(why)) = read else { panic!("an untracked attributes file applies to checkout as a tracked one does") };
    assert!(why.ends_with("would rewrite its blob through ident, which this scan does not apply"), "{why}");
}

/// The scan's read by the listing's id and a read by path, through the index,
/// are one read: each left-out file answers alike through both.
#[test]
fn a_file_left_out_reads_alike_by_the_id_its_caller_holds_and_by_its_path() {
    const POINTER: &[u8] = b"version https://git-lfs.github.com/spec/v1\noid sha256:4d7a214614ab2935c943f9e0ff69d22eadbb8f32b1258daaa5e2ca24d17e2393\nsize 20\n";
    let root = repository("git-store-left-out-one-read", &[("in/a.ts", A), ("out/b.ts", b"export const b = 2;\n"), ("out/c.ts", b"export const c = 3;\n"), ("out/d.ts", POINTER)]);
    git(&root, &["update-index", "--skip-worktree", "out/b.ts", "out/c.ts", "out/d.ts"]);
    for file in ["out/b.ts", "out/c.ts", "out/d.ts"] {
        std::fs::remove_file(root.join(file)).unwrap();
    }
    let id = |file: &str| gix_hash::ObjectId::from_hex(git(&root, &["rev-parse", &format!("HEAD:{file}")]).as_bytes()).unwrap();
    let lost = git(&root, &["rev-parse", "HEAD:out/c.ts"]);
    std::fs::remove_file(root.join(".git/objects").join(&lost[..2]).join(&lost[2..])).unwrap();
    let asked = [("out/b.ts", id("out/b.ts")), ("out/c.ts", id("out/c.ts")), ("out/d.ts", id("out/d.ts"))];

    let objects = super::Objects::open(&root).unwrap();
    let by_id = super::committed(&objects, &super::Rewrites::asked(&root), &root, &asked, u64::MAX);
    let left_out = super::LeftOutLazily::new(&root);
    let by_path: Vec<_> = asked.iter().map(|(file, _)| left_out.read(file)).collect();
    std::fs::remove_dir_all(&root).unwrap();

    let spelled = |read: &super::Committed| match read {
        super::Committed::Blob(bytes) => format!("blob {}", String::from_utf8_lossy(bytes)),
        super::Committed::NotHeld => "not held".to_owned(),
        super::Committed::Pointer => "pointer".to_owned(),
        super::Committed::Large(size) => format!("large {size}"),
        super::Committed::Rewritten(why) => why.clone(),
    };
    assert_eq!(by_id.iter().map(spelled).collect::<Vec<_>>(), ["blob export const b = 2;\n", "not held", "pointer"]);
    assert_eq!(by_path.iter().map(|read| read.as_ref().map(spelled)).collect::<Vec<_>>(), by_id.iter().map(|read| Some(spelled(read))).collect::<Vec<_>>());
}

/// A directory read once for one file is not where a later file's walk stops:
/// an attributes file above it still applies.
#[test]
fn files_left_out_beside_each_other_under_an_untracked_attributes_file_are_none_read() {
    let root = repository("git-store-left-out-siblings", &[("in/a.ts", A), ("out/x/b.ts", b"export const b = 2;\n"), ("out/x/c.ts", b"export const c = 3;\n")]);
    git(&root, &["update-index", "--skip-worktree", "out/x/b.ts", "out/x/c.ts"]);
    std::fs::remove_file(root.join("out/x/b.ts")).unwrap();
    std::fs::remove_file(root.join("out/x/c.ts")).unwrap();
    write(&root, ".gitattributes", b"*.ts ident\n");

    let left_out = super::LeftOutLazily::new(&root);
    let reads = [left_out.read("out/x/b.ts"), left_out.read("out/x/c.ts")];
    std::fs::remove_dir_all(&root).unwrap();

    for read in reads {
        assert!(matches!(read, Some(super::Committed::Rewritten(_))), "the second file under the same directory is declined as the first is");
    }
}

/// `core.autocrlf` is read as git reads a boolean: `yes`, `on` and `1` turn
/// it on, and `input` rewrites nothing on checkout.
#[test]
fn a_file_left_out_reads_core_autocrlf_as_git_does() {
    let spellings: Vec<_> = ["yes", "on", "1", "input", "off"]
        .into_iter()
        .map(|value| {
            let root = repository(&format!("git-store-left-out-autocrlf-{value}"), &[("in/a.ts", A), ("out/b.ts", b"export const b = 2;\n")]);
            git(&root, &["update-index", "--skip-worktree", "out/b.ts"]);
            std::fs::remove_file(root.join("out/b.ts")).unwrap();
            git(&root, &["config", "core.autocrlf", value]);
            let read = super::LeftOutLazily::new(&root).read("out/b.ts");
            std::fs::remove_dir_all(&root).unwrap();
            (value, matches!(read, Some(super::Committed::Rewritten(_))))
        })
        .collect();
    assert_eq!(spellings, [("yes", true), ("on", true), ("1", true), ("input", false), ("off", false)]);
}

/// Git's default `core.eol` is `native`: a file marked `text` checks out with
/// CRLF where the platform's line ending is CRLF, and as committed where it is
/// LF. The platform is passed in, so every platform runs both.
#[test]
fn a_file_left_out_marked_text_is_rewritten_where_the_native_line_ending_is_crlf() {
    let root = repository("git-store-left-out-native-eol", &[(".gitattributes", b"*.ts text\n"), ("in/a.ts", A), ("out/b.ts", b"export const b = 2;\n")]);
    git(&root, &["update-index", "--skip-worktree", "out/b.ts"]);
    std::fs::remove_file(root.join("out/b.ts")).unwrap();
    let mut seen = Vec::new();
    for eol in ["unset", "native", "lf"] {
        if eol != "unset" {
            git(&root, &["config", "core.eol", eol]);
        }
        for native_crlf in [true, false] {
            let why = super::Rewrites::asked_on(&root, native_crlf).of(&root, &["out/b.ts"]).pop().flatten();
            seen.push((eol, native_crlf, why.is_some()));
        }
    }
    std::fs::remove_dir_all(&root).unwrap();

    assert_eq!(seen, [("unset", true, true), ("unset", false, false), ("native", true, true), ("native", false, false), ("lf", true, false), ("lf", false, false)]);
}
