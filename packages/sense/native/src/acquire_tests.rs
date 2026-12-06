use std::collections::HashMap;
use std::path::Path;

use super::{declined_for_size, open, read_all, read_git, still_too_large, too_large, Answer, Opened, Outcome, TreeObjects};
use crate::git_store::STORE_CROSSOVER;
use crate::git_fixture::{git, repository, write};

/// `files`, committed, as `read_git` answers each out of the repository's
/// store under `largest`, with whether its bytes were the blob the index names.
fn wave(name: &str, files: &[(&str, &[u8])], largest: u32, edit: impl FnOnce(&Path)) -> HashMap<String, (Answer, bool)> {
    let root = repository(name, files);
    edit(&root);
    let staged = git(&root, &["ls-files", "-s"]);
    let ids: HashMap<&str, crate::git::Oid> = staged
        .lines()
        .filter_map(|line| {
            let (meta, path) = line.split_once('\t')?;
            Some((path, crate::git::parse_oid(meta.split(' ').nth(1)?.as_bytes())?))
        })
        .collect();
    let paths: Vec<String> = files.iter().map(|(path, _)| (*path).to_owned()).collect();
    let oids = paths.iter().map(|path| ids.get(path.as_str()).copied()).collect();
    // Opened as a run past the crossover opens it, where the repository lets it.
    let store = TreeObjects::default();
    store.held(&root);
    let (answers, named) = read_git(&store, root.to_string_lossy().into_owned(), paths.clone(), oids, Some(largest), Some(true), None, true);
    std::fs::remove_dir_all(&root).unwrap();
    paths.into_iter().zip(answers.into_iter().zip(named)).collect()
}

/// A parse as the disk read gives it, to compare a wave's answer against.
fn on_disk(root: &Path, file: &str, largest: u32) -> String {
    let read = read_all(root.to_string_lossy().into_owned(), vec![file.to_owned()], Some(largest), Some(true), None, true);
    serde_json::to_string(&read[0].0).unwrap()
}

#[test]
fn a_wave_reads_each_tracked_blob_out_of_the_store_and_declines_an_oversized_one_by_its_size() {
    let answers = wave("acquire-wave", &[("large.ts", b"export const large = 'xxxxxxxxxxxxxxxx';\n"), ("next.ts", b"export const y = 1;\n")], 32, |_| {});

    let (large, named) = &answers["large.ts"];
    assert_eq!(large.2, Outcome::Declined);
    assert!(large.0.unknown.as_deref().is_some_and(|unknown| declined_for_size("large.ts", unknown)));
    assert!(!named);
    let (next, named) = &answers["next.ts"];
    assert_eq!(next.2, Outcome::Parsed);
    assert!(named, "bytes out of Git's object store are the blob asked for");
    assert!(answers.values().all(|(answer, _)| answer.2 != Outcome::Failed));
}

#[test]
fn a_wave_in_a_repository_with_a_replace_ref_parses_the_bytes_on_disk_not_the_replacement() {
    let mut disk = String::new();
    let answers = wave("acquire-replace", &[("a.ts", b"export const a = 1;\n"), ("b.ts", b"export const b = 2;\n")], 1024, |root| {
        let (a, b) = (git(root, &["rev-parse", "HEAD:a.ts"]), git(root, &["rev-parse", "HEAD:b.ts"]));
        git(root, &["replace", &a, &b]);
        disk = on_disk(root, "a.ts", 1024);
    });

    let (a, named) = &answers["a.ts"];
    assert_eq!(serde_json::to_string(&a.0).unwrap(), disk, "a.ts declares `a`, as its checkout does");
    assert!(named, "the disk's bytes hash to the id the index names");
}

#[test]
fn bytes_that_are_not_utf8_are_declined_and_a_missing_file_failed() {
    let root = std::env::temp_dir().join(format!("sense-acquire-{}", std::process::id()));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("latin1.js"), b"export const e = '\xe9';\n").unwrap();

    let outcome = |file| match open(&root, file, 1024, false, None).1 {
        Opened::Settled(read, outcome) => (outcome, read.unknown),
        Opened::Source(_) => (Outcome::Parsed, None),
    };
    let (latin1, missing) = (outcome("latin1.js"), outcome("missing.js"));
    std::fs::remove_dir_all(&root).unwrap();

    assert_eq!(latin1.0, Outcome::Declined);
    assert!(latin1.1.unwrap().starts_with("latin1.js is not UTF-8"));
    assert_eq!(missing.0, Outcome::Failed);
}

#[test]
fn a_file_of_exactly_the_limit_is_opened_and_so_is_an_empty_one() {
    let root = std::env::temp_dir().join(format!("sense-acquire-limit-{}", std::process::id()));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("exact.js"), b"export const e = 1;\n").unwrap();
    std::fs::write(root.join("empty.js"), b"").unwrap();

    let opened = |file, largest| matches!(open(&root, file, largest, false, None).1, Opened::Source(_));
    let (exact, over, empty) = (opened("exact.js", 20), opened("exact.js", 19), opened("empty.js", 20));
    std::fs::remove_dir_all(&root).unwrap();

    assert!(exact);
    assert!(!over);
    assert!(empty);
}

#[cfg(unix)]
#[test]
fn a_refusal_reached_through_a_link_failed_and_names_nothing() {
    let root = std::env::temp_dir().join(format!("sense-acquire-link-{}", std::process::id()));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("target.js"), b"export const t = 1;\n").unwrap();
    std::fs::write(root.join("latin1.js"), b"export const e = '\xe9';\n").unwrap();
    std::os::unix::fs::symlink(root.join("target.js"), root.join("large.js")).unwrap();
    std::os::unix::fs::symlink(root.join("latin1.js"), root.join("linked.js")).unwrap();

    let outcome = |file, largest| match open(&root, file, largest, false, None).1 {
        Opened::Settled(_, outcome) => outcome,
        Opened::Source(_) => Outcome::Parsed,
    };
    let (plain, large, linked) = (outcome("target.js", 1), outcome("large.js", 1), outcome("linked.js", 1024));
    std::fs::remove_dir_all(&root).unwrap();

    assert_eq!(plain, Outcome::Declined);
    assert_eq!(large, Outcome::Failed);
    assert_eq!(linked, Outcome::Failed);
}

#[test]
fn a_decline_for_size_is_told_by_its_reason_and_held_while_the_file_is_over() {
    let root = std::env::temp_dir().join(format!("sense-acquire-size-{}", std::process::id()));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("a.css"), b".a { color: red; }\n").unwrap();

    let (over, fits, gone) =
        (still_too_large(&root, "a.css", 8), still_too_large(&root, "a.css", 19), still_too_large(&root, "b.css", 8));
    std::fs::remove_dir_all(&root).unwrap();

    assert!(declined_for_size("a.css", &too_large("a.css", 19, 8)));
    assert!(!declined_for_size("b.css", &too_large("a.css", 19, 8)));
    assert!(!declined_for_size("a.css", "a.css is not UTF-8, so this scan does not parse it: stream"));
    assert!((over, fits, gone) == (true, false, false));
}

const POINTER: &str = "version https://git-lfs.github.com/spec/v1\noid sha256:4d7a214614ab2935c943f9e0ff69d22eadbb8f32b1258daaa5e2ca24d17e2393\nsize 20\n";

#[test]
fn a_blob_git_holds_as_an_lfs_pointer_is_read_from_the_checkout_that_smudged_it() {
    let answers = wave("acquire-lfs-blob", &[("a.ts", POINTER.as_bytes())], 1024, |root| write(root, "a.ts", b"export const a = 1;\n"));

    let ((read, digest, outcome), named) = &answers["a.ts"];
    assert!(!named, "the bytes parsed are the checkout's, not the blob's");
    assert_eq!(*outcome, Outcome::Parsed);
    assert_eq!(*digest, crate::digest::of_string("export const a = 1;\n"), "the content is read, not the pointer");
    assert!(read.unknown.is_none());
}

#[test]
fn a_checkout_holding_an_lfs_pointer_fails_the_file_and_says_why() {
    let root = std::env::temp_dir().join(format!("sense-acquire-lfs-disk-{}", std::process::id()));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("a.ts"), POINTER).unwrap();

    let opened = open(&root, "a.ts", 1024, false, None).1;
    std::fs::remove_dir_all(&root).unwrap();

    let Opened::Settled(read, outcome) = opened else { panic!("a pointer is never parsed as source") };
    assert_eq!(outcome, Outcome::Failed, "a `git lfs pull` changes the bytes, not the object a decline is kept by");
    assert!(read.unknown.unwrap().starts_with("a.ts is a git-LFS pointer"));
}

#[test]
fn a_tree_opens_the_store_once_its_scans_have_read_the_crossover_and_keeps_it() {
    let root = repository("acquire-wave-store", &[("a.ts", b"export const a = 1;\n")]);
    let store = TreeObjects::default();

    let short = store.objects(&root, STORE_CROSSOVER - 1).is_some();
    let reached = store.objects(&root, 1);
    let after = store.objects(&root, 1);
    let alone = TreeObjects::default().objects(&root, 10).is_some();
    std::fs::remove_dir_all(&root).unwrap();

    assert!(!short, "scans that have read fewer files than the crossover open no store");
    let (reached, after) = (reached.expect("the read that reaches the crossover comes from the store"), after.unwrap());
    assert!(std::sync::Arc::ptr_eq(&reached, &after), "every later read comes from the store already open");
    assert!(!alone, "a tree whose scans read a few files reads them off the disk");
}

/// `out.ts` committed, marked skip-worktree and gone from the disk, as a sparse
/// checkout leaves it; without its loose object too when `lost`, as a
/// `blob:none` clone leaves it. The record of `out.ts` through `store`.
fn left_out(name: &str, lost: bool, store: impl Fn(&Path) -> TreeObjects) -> (String, Outcome) {
    left_out_beside(name, &[], lost, store)
}

/// As [`left_out`], with `beside` committed too.
fn left_out_beside(name: &str, beside: &[(&str, &[u8])], lost: bool, store: impl Fn(&Path) -> TreeObjects) -> (String, Outcome) {
    left_out_under(name, beside, lost, None, store)
}

fn left_out_under(name: &str, beside: &[(&str, &[u8])], lost: bool, largest: Option<u32>, store: impl Fn(&Path) -> TreeObjects) -> (String, Outcome) {
    let files = [&[("in.ts", b"export const kept = 1;\n".as_slice()), ("out.ts", b"export const left = 2;\n".as_slice())], beside].concat();
    let root = repository(name, &files);
    git(&root, &["config", "core.sparseCheckout", "true"]);
    git(&root, &["update-index", "--skip-worktree", "out.ts"]);
    std::fs::remove_file(root.join("out.ts")).unwrap();
    let hex = git(&root, &["rev-parse", "HEAD:out.ts"]);
    if lost {
        std::fs::remove_file(root.join(".git/objects").join(&hex[..2]).join(&hex[2..])).unwrap();
    }
    let oid = crate::git::parse_oid(hex.as_bytes());
    let read = read_git(&store(&root), root.to_string_lossy().into_owned(), vec!["out.ts".to_owned()], vec![oid], largest, Some(true), None, true);
    std::fs::remove_dir_all(&root).unwrap();
    (serde_json::to_string(&read.0[0].0).unwrap(), read.0[0].2)
}

#[test]
fn a_file_the_sparse_checkout_leaves_out_is_its_blob_whatever_the_run_read() {
    let below = left_out("acquire-sparse-below", false, |_| TreeObjects::default());
    let above = left_out("acquire-sparse-above", false, |root| {
        let store = TreeObjects::default();
        assert!(store.objects(root, STORE_CROSSOVER).is_some(), "the run has read the crossover");
        store
    });
    let disk = left_out("acquire-sparse-disk", false, |_| TreeObjects::disk());

    assert_eq!(below, above, "a run under the crossover writes the record one over it writes");
    assert_eq!(disk, above, "a run that reads the disk reads the file it does not hold out of git's objects");
    assert_eq!(below.1, Outcome::Parsed);
    assert!(below.0.contains("\"exported\":\"left\""));
}

#[test]
fn a_file_neither_the_disk_nor_the_objects_hold_is_recorded_as_not_held() {
    let below = left_out("acquire-lost-below", true, |_| TreeObjects::default());
    let above = left_out("acquire-lost-above", true, |root| {
        let store = TreeObjects::default();
        assert!(store.objects(root, STORE_CROSSOVER).is_some(), "the run has read the crossover");
        store
    });

    assert_eq!(below, above);
    assert_eq!(below.1, Outcome::Failed, "a blob fetched later is read then");
    assert!(below.0.contains("out.ts is not held: the checkout leaves it out of the working tree, and git's objects hold no blob for it"), "{}", below.0);
    assert!(below.0.contains("\"notHeld\":true"), "the read says so as a state, not only in its words: {}", below.0);
}

#[test]
fn a_file_left_out_where_the_objects_cannot_be_read_keeps_the_disk_answer() {
    let (record, outcome) = left_out("acquire-sparse-replaced", false, |root| {
        let (kept, left) = (git(root, &["rev-parse", "HEAD:in.ts"]), git(root, &["rev-parse", "HEAD:out.ts"]));
        git(root, &["replace", &kept, &left]);
        TreeObjects::default()
    });

    assert_eq!(outcome, Outcome::Failed);
    assert!(!record.contains("is not held"), "a store this scan cannot read says nothing of what git holds: {record}");
}

#[test]
fn a_file_left_out_whose_checkout_would_rewrite_its_blob_is_not_read_whatever_the_run_read() {
    let attributes: &[(&str, &[u8])] = &[(".gitattributes", b"out.ts ident\n")];
    let below = left_out_beside("acquire-rewrite-below", attributes, false, |_| TreeObjects::default());
    let above = left_out_beside("acquire-rewrite-above", attributes, false, |root| {
        let store = TreeObjects::default();
        assert!(store.objects(root, STORE_CROSSOVER).is_some(), "the run has read the crossover");
        store
    });

    assert_eq!(below, above, "a run under the crossover writes the record one over it writes");
    assert_eq!(below.1, Outcome::Failed, "the blob is not the bytes a checkout writes");
    assert!(below.0.contains("out.ts is not read: the checkout leaves it out of the working tree, and would rewrite its blob through ident"), "{}", below.0);
}

#[test]
fn a_file_left_out_whose_checkout_would_rewrite_its_blob_is_declined_so_whatever_its_size_and_the_run_read() {
    let attributes: &[(&str, &[u8])] = &[(".gitattributes", b"out.ts ident\n")];
    let below = left_out_under("acquire-rewrite-large-below", attributes, false, Some(8), |_| TreeObjects::default());
    let above = left_out_under("acquire-rewrite-large-above", attributes, false, Some(8), |root| {
        let store = TreeObjects::default();
        assert!(store.objects(root, STORE_CROSSOVER).is_some(), "the run has read the crossover");
        store
    });

    assert_eq!(below, above, "a run under the crossover writes the record one over it writes, whatever the blob's size");
    assert!(below.0.contains("would rewrite its blob through ident"), "{}", below.0);
}

/// A symbolic link the checkout leaves out has a blob that holds the path it
/// points to, not a file's text. The listing git's snapshot makes names no blob
/// for it, as it names none for any link the disk does not hold as a file, so
/// no read parses that blob, whatever the run read.
#[cfg(unix)]
#[test]
fn a_symbolic_link_the_checkout_leaves_out_is_not_parsed_whatever_the_run_read() {
    let record = |name: &str, store: &dyn Fn(&Path) -> TreeObjects| {
        let root = repository(name, &[("in.ts", b"export const kept = 1;\n")]);
        std::os::unix::fs::symlink("in.ts", root.join("out.ts")).unwrap();
        git(&root, &["add", "out.ts"]);
        git(&root, &["commit", "-qm", "link"]);
        git(&root, &["config", "core.sparseCheckout", "true"]);
        git(&root, &["update-index", "--skip-worktree", "out.ts"]);
        std::fs::remove_file(root.join("out.ts")).unwrap();
        // The id a tree's scans read `out.ts` by: the one git's snapshot lists.
        let snapshot = crate::git::snapshot(&root.to_string_lossy()).expect("git lists the checkout");
        let oid = snapshot.paths.iter().position(|path| path == "out.ts").map(|at| snapshot.oids[at]);
        let read = read_git(&store(&root), root.to_string_lossy().into_owned(), vec!["out.ts".to_owned()], vec![oid], None, Some(true), None, true);
        std::fs::remove_dir_all(&root).unwrap();
        (serde_json::to_string(&read.0[0].0).unwrap(), read.0[0].2)
    };
    let below = record("acquire-link-below", &|_| TreeObjects::default());
    let above = record("acquire-link-above", &|root| {
        let store = TreeObjects::default();
        assert!(store.objects(root, STORE_CROSSOVER).is_some(), "the run has read the crossover");
        store
    });

    assert_eq!(below, above, "a run under the crossover writes the record one over it writes");
    assert_eq!(below.1, Outcome::Failed, "a link's blob is no text of the file: {}", below.0);
}
