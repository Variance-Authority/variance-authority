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
    named.by_name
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
    assert!(stages_alike(&root, &["both.ts", "ours.ts"], &[]));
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
    assert_eq!((named.by_name, named.names("HEAD", None, false), &named.beside), (true, Some(vec!["out/new.ts".to_owned()]), &None));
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
    assert!(!named.by_name);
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

#[cfg(unix)]
mod packed {
    use super::*;
    use crate::git_fixture::temporary_repository;
    use std::fs;
    use std::os::unix::fs::PermissionsExt;

    fn edits(label: &str) -> (tempfile::TempDir, Vec<String>, Vec<u8>) {
        let repository = temporary_repository(label, &[("held.ts", b"export const held = true;\n")]);
        let root = repository.path();
        let index = fs::read(root.join(".git/index")).unwrap();
        let names: Vec<_> = (0..128).map(|id| format!("edit-{id:03}.ts")).collect();
        for (number, name) in names.iter().enumerate() {
            write(root, name, format!("export const count = {number};\n").as_bytes());
        }
        (repository, names, index)
    }

    fn named(root: &Path, changed: Vec<String>) -> Worktree {
        let index = root.join(".git/index");
        Worktree::staged(root, &index, crate::file_stamp::stamp(&index), Some(DaemonChanges { changed, gone: vec![] })).unwrap()
    }

    fn pack_exists(tree: &Worktree) -> bool {
        fs::read_dir(tree.scratch.path().join("objects/pack"))
            .is_ok_and(|mut children| children.any(|entry| entry.unwrap().path().extension().is_some_and(|ext| ext == "pack")))
    }

    #[test]
    fn named_edits_share_one_pack_and_git_still_builds_the_same_tree() {
        let (repository, names, index) = edits("select-packed");
        let root = repository.path();
        git(root, &["config", "filter.unused.clean", "false"]);
        let objects = git(root, &["count-objects", "-v"]);
        let packed = named(root, names.clone());
        assert!(packed.by_name && pack_exists(&packed));
        let ordinary = Worktree::staged(root, &root.join(".git/index"), None, None).unwrap();
        assert_eq!(packed.tree, ordinary.tree);
        assert!(packed.diff("HEAD", None).unwrap().contains("+export const count = 127;"));
        assert!(!pack_exists(&named(root, vec![names[0].clone()])));
        assert_eq!(fs::read(root.join(".git/index")).unwrap(), index);
        assert_eq!(git(root, &["count-objects", "-v"]), objects);
    }

    #[test]
    fn a_filter_that_looks_in_the_object_store_sees_the_ordinary_stage() {
        let (repository, names, _) = edits("select-packed-filter");
        let root = repository.path();
        write(root, ".gitattributes", b"edit-127.ts filter=observer\n");
        git(root, &["config", "filter.observer.required", "true"]);
        git(root, &["config", "filter.observer.clean",
            r#"if test -d "$GIT_OBJECT_DIRECTORY/pack"; then echo packed >> observed; else echo ordinary >> observed; fi; bytes=$(cat); oid=$(printf '%s\n' "$bytes" | git hash-object --stdin); if git cat-file -e "$oid" 2>/dev/null; then echo seeded; else printf '%s\n' "$bytes"; fi"#,
        ]);
        let named = named(root, names);
        let observed = fs::read_to_string(root.join("observed")).unwrap();
        assert!(!observed.is_empty() && observed.lines().all(|line| line == "ordinary"));
        assert!(named.by_name && !pack_exists(&named));
        assert_eq!(named.names("HEAD", None, false).unwrap().len(), 128);
        assert!(named.diff("HEAD", None).unwrap().contains("+export const count = 127;"));
        let ordinary = Worktree::staged(root, &root.join(".git/index"), None, None).unwrap();
        // The named list deliberately omitted the worktree attributes file.
        assert_eq!(named.diff("HEAD", None).unwrap().matches("+export const count").count(),
                   ordinary.diff("HEAD", None).unwrap().matches("+export const count").count());
    }

    #[test]
    fn an_unreadable_filter_attribute_declines_packing() {
        let (repository, names, _) = edits("select-packed-unreadable-filter");
        let root = repository.path();
        git(root, &["config", "filter.unused.clean", "false"]);
        write(root, ".gitattributes", b"edit-127.ts filter=\xff\n");
        let tree = named(root, names);
        assert!(tree.by_name && !pack_exists(&tree));
    }

    #[test]
    fn a_post_index_change_hook_observes_normal_staging() {
        let (repository, names, _) = edits("select-packed-hook");
        let root = repository.path();
        let hook = root.join(".git/hooks/post-index-change");
        fs::write(&hook, "#!/bin/sh\ntest ! -d \"$GIT_OBJECT_DIRECTORY/pack\" && echo ordinary >> callback\n").unwrap();
        fs::set_permissions(&hook, fs::Permissions::from_mode(0o755)).unwrap();
        let tree = named(root, names);
        assert!(tree.by_name && !pack_exists(&tree));
        assert!(fs::read_to_string(root.join("callback")).unwrap().lines().all(|line| line == "ordinary"));
    }

    #[test]
    fn hooks_configured_in_git_receive_ordinary_staging() {
        let (repository, names, _) = edits("select-packed-config-hook");
        let root = repository.path();
        let hook = root.join("observer");
        fs::write(&hook, r#"#!/bin/sh
test ! -d "$GIT_OBJECT_DIRECTORY/pack" && echo ordinary >> callback
"#).unwrap();
        fs::set_permissions(&hook, fs::Permissions::from_mode(0o755)).unwrap();
        git(root, &["config", "hook.observer.event", "post-index-change"]);
        git(root, &["config", "hook.observer.command", hook.to_str().unwrap()]);
        let available = Command::new("git").current_dir(root)
            .args(["hook", "list", "post-index-change"]).output().unwrap().status.success();
        let tree = named(root, names);
        assert!(tree.by_name && !pack_exists(&tree));
        if available {
            assert!(fs::read_to_string(root.join("callback")).unwrap().lines().all(|line| line == "ordinary"));
        }
    }

    #[test]
    fn a_raw_candidate_cannot_repair_a_missing_object() {
        let repository = temporary_repository("select-packed-missing-object", &[
            (".gitattributes", b"*.ts text\n"),
            ("held.bin", b"file 127\r\n"),
        ]);
        let root = repository.path();
        let oid = git(root, &["rev-parse", "HEAD:held.bin"]);
        fs::remove_file(root.join(".git/objects").join(&oid[..2]).join(&oid[2..])).unwrap();
        let names: Vec<_> = (0..128).map(|id| {
            let name = format!("edit-{id:03}.ts");
            write(root, &name, format!("file {id}\r\n").as_bytes());
            name
        }).collect();
        let index = root.join(".git/index");
        let result = Worktree::staged(root, &index, crate::file_stamp::stamp(&index), Some(DaemonChanges { changed: names, gone: vec![] }));
        assert!(result.err().is_some_and(|error| error.contains("invalid object") && error.contains("held.bin")));
    }

    #[test]
    fn a_raw_candidate_cannot_feed_an_alternate_attribute_tree() {
        let attr = b"*.ts text\n";
        let repository = temporary_repository("select-packed-attr-tree", &[(".gitattributes", attr)]);
        let root = repository.path();
        let oid = git(root, &["rev-parse", "HEAD:.gitattributes"]);
        git(root, &["rm", "--quiet", ".gitattributes"]);
        fs::remove_file(root.join(".git/objects").join(&oid[..2]).join(&oid[2..])).unwrap();
        git(root, &["config", "attr.tree", "HEAD"]);
        let mut names = vec!["attr.bin".to_owned(), "raw.bin".to_owned(), "raw.ts".to_owned()];
        write(root, "attr.bin", attr);
        write(root, "raw.bin", b"raw\r\n");
        write(root, "raw.ts", b"raw\r\n");
        for id in names.len()..128 {
            let name = format!("edit-{id:03}.ts");
            write(root, &name, name.as_bytes());
            names.push(name);
        }
        let tree = named(root, names);
        let ordinary = Worktree::staged(root, &root.join(".git/index"), None, None).unwrap();
        assert!(tree.by_name && !pack_exists(&tree));
        assert_eq!(tree.tree, ordinary.tree);
    }

    #[test]
    fn a_packed_attempt_that_git_refuses_stages_the_checkout_without_its_pack() {
        let (repository, mut names, _) = edits("select-packed-refused");
        let root = repository.path();
        write(root, "later/extra.ts", b"export const extra = true;\n");
        names.push("later".to_owned());
        let fallback = named(root, names);
        let ordinary = Worktree::staged(root, &root.join(".git/index"), None, None).unwrap();
        assert!(!fallback.by_name && !pack_exists(&fallback));
        assert_eq!(fallback.tree, ordinary.tree);
    }

    #[test]
    fn fewer_packable_files_than_the_crossover_use_ordinary_staging() {
        let (repository, names, _) = edits("select-packed-missing");
        let root = repository.path();
        fs::remove_file(root.join(&names[0])).unwrap();
        let tree = named(root, names);
        assert!(tree.by_name && !pack_exists(&tree));
        assert_eq!(tree.names("HEAD", None, false).unwrap().len(), 127);
    }
}
