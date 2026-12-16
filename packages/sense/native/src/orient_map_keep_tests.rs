//! A kept map: what it stands on, what folds it again, and that a keep reads
//! no segment and answers as a fresh fold does.

use super::*;

fn git(root: &str, arguments: &[&str]) {
    let status = std::process::Command::new("git").arg("-C").arg(root).args(arguments).status().unwrap();
    assert!(status.success(), "git {arguments:?}");
}

fn inode(path: &str) -> u64 {
    std::os::unix::fs::MetadataExt::ino(&std::fs::metadata(path).unwrap())
}

/// What the map kept beside `index` answers, and the shipped list beside it,
/// taken by inclusion: a field the map holds for its key or its provenance is
/// in no comparison of answers.
fn payload(index: &str) -> (serde_json::Value, Option<(Vec<String>, Option<Vec<String>>)>) {
    let map: serde_json::Value = serde_json::from_slice(&std::fs::read(map_path(index)).unwrap()).unwrap();
    let answers = ["made", "pages", "placed", "unmade", "unmarked"].map(|field| (field.to_owned(), map[field].clone()));
    let shipped = crate::orient_map_shipped::orient_shipped(index.to_owned()).unwrap().map(|shipped| (shipped.files, shipped.catalogued));
    (serde_json::Value::Object(answers.into_iter().collect()), shipped)
}

/// Publish the index at `index` again with the same segments, as an update
/// that changed no source fact does: its manifest's bytes move, its content does not.
fn refresh_metadata(index: &str) {
    let published = std::fs::read(index).unwrap();
    let (references, working) = crate::index_chain::manifest_references_of(&published).unwrap();
    let kept: Vec<_> = references.into_iter().map(|reference| crate::log::LogSegment { digest: reference.digest, length: reference.length as i64 }).collect();
    assert!(crate::log::written_same_content(index, &published, &kept, &[], &[], working).unwrap());
    assert_ne!(std::fs::read(index).unwrap(), published);
}

#[test]
fn in_git_an_unchanged_index_and_unchanged_manifests_keep_the_map_unfolded() {
    let (fixture, root, index) = indexed("kept");
    git(&root, &["init", "-q"]);
    git(&root, &["add", "-A"]);
    // The listing the scan took is carried; git is not asked again.
    let scanned = crate::git_tree(root.clone()).expect("a checkout");
    let first = carried(&scanned, &root, &index).unwrap().unwrap();
    assert!(!first.walked && !first.relisted && !first.kept && first.map.is_some());
    let (folded, state) = (inode(&map_path(&index)), inode(&format!("{index}.map.state")));
    // Reuse reads the path table to verify actual entry-resolution inputs,
    // while skipping request decoding and runtime closure computation.
    let again = carried(&scanned, &root, &index).unwrap().unwrap();
    assert_eq!(inode(&map_path(&index)), folded, "nothing moved, so nothing was written");
    assert!(again.kept);
    assert_eq!(again.map.map(|map| (map.packages, map.areas)), Some((20, 4)));
    // With no scan to carry, git lists the checkout for the map, and says so.
    let alone = prepare_orient_map(&root, &index, None, false, crate::resolve::Tsconfig::Auto, &[]).unwrap().unwrap();
    assert!(alone.relisted && !alone.walked && alone.kept);
    assert_eq!(inode(&map_path(&index)), folded);
    // A manifest git holds a new blob for is read again; a field the map does not read writes no page.
    std::fs::write(fixture.0.join("packages/ui/ui1/package.json"), r#"{"name": "@t/ui-1", "private": true}"#).unwrap();
    git(&root, &["add", "-A"]);
    let updated = carried(&crate::git_tree(root.clone()).unwrap(), &root, &index).unwrap().unwrap();
    assert_eq!((updated.kept, updated.derived, updated.changed), (false, Some(0), Some(0)));
    assert_eq!(updated.rewritten.as_deref(), Some("basis, head"), "the blob moved in the basis; nothing the map or its state holds moved");
    let refolded = inode(&map_path(&index));
    assert_eq!(refolded, folded);
    assert_eq!(inode(&format!("{index}.map.state")), state, "the state stands under the stamp it was written with");
    // So does a new answer to whether the root declares workspaces, with nothing
    // git lists changed: the file that says so may be one git ignores.
    prepare_orient_map(&root, &index, None, true, crate::resolve::Tsconfig::Auto, &[]).unwrap().unwrap();
    assert_ne!(inode(&map_path(&index)), refolded);
}

#[test]
fn in_git_an_index_published_again_folds_the_map_again_with_the_listing_and_the_workspaces_unchanged() {
    let (_fixture, root, index) = indexed("moved");
    git(&root, &["init", "-q"]);
    git(&root, &["add", "-A"]);
    let scanned = crate::git_tree(root.clone()).expect("a checkout");
    assert!(!carried(&scanned, &root, &index).unwrap().unwrap().kept);
    let folded = inode(&map_path(&index));
    // The index is published again with one more segment: its manifest moves, and the listing carried does not.
    let (references, _) = crate::index_chain::manifest_references_of(&std::fs::read(&index).unwrap()).expect("a published manifest");
    let kept: Vec<crate::log::LogSegment> =
        references.into_iter().map(|reference| crate::log::LogSegment { digest: reference.digest, length: reference.length as i64 }).collect();
    let empty = r#"{"records": [], "parses": [], "deletedRecords": [], "deletedParses": []}"#.to_owned();
    crate::log::publish(&index, &kept, &[&merged(&[], &Delta::of(vec![empty]).unwrap())], &[]).unwrap();
    // The shipped list beside the map is made to name the new manifest, so the map's own key is what moves it.
    let shipped = format!("{index}.shipped");
    let mut list: serde_json::Value = serde_json::from_slice(&std::fs::read(&shipped).unwrap()).unwrap();
    list["index"] = serde_json::Value::String(super::super::manifest_digest(&index).unwrap());
    std::fs::write(&shipped, serde_json::to_vec(&list).unwrap()).unwrap();

    let again = carried(&scanned, &root, &index).unwrap().unwrap();

    assert!(!again.kept);
    assert_ne!(inode(&map_path(&index)), folded, "the manifest moved, so the map was folded again");
    assert_eq!(again.map.map(|map| (map.packages, map.areas)), Some((20, 4)));
}

#[test]
fn metadata_only_publication_keeps_the_map_and_its_current_marker() {
    let (_fixture, root, index) = indexed("metadata-only");
    git(&root, &["init", "-q"]);
    git(&root, &["add", "-A"]);
    let scanned = crate::git_tree(root.clone()).unwrap();
    carried(&scanned, &root, &index).unwrap().unwrap();
    let before = payload(&index);
    refresh_metadata(&index);
    assert!(!orient_map_page(index.clone(), None).unwrap().unwrap().current, "readers retain the raw manifest freshness guard until inputs are checked");
    assert!(carried(&scanned, &root, &index).unwrap().unwrap().kept);
    assert_eq!(payload(&index), before, "rebinding changes provenance, not map answers");
    assert!(orient_map_page(index, None).unwrap().unwrap().current);
}

#[test]
fn a_map_kept_over_a_metadata_refresh_has_the_payload_a_fresh_fold_makes() {
    let (_fixture, root, index) = indexed("kept-is-fresh");
    git(&root, &["init", "-q"]);
    git(&root, &["add", "-A"]);
    let scanned = crate::git_tree(root.clone()).unwrap();
    carried(&scanned, &root, &index).unwrap().unwrap();
    refresh_metadata(&index);
    assert!(carried(&scanned, &root, &index).unwrap().unwrap().kept);
    let kept = payload(&index);
    std::fs::remove_file(map_path(&index)).unwrap();
    std::fs::remove_file(format!("{index}.shipped")).unwrap();

    assert!(!carried(&scanned, &root, &index).unwrap().unwrap().kept);

    assert_eq!(payload(&index), kept);
}

#[test]
fn a_package_is_taken_for_what_its_importers_take_and_not_what_an_export_type_passes_on() {
    let root = std::env::temp_dir().join(format!("sense-orient-map-{}-republished", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    for (directory, name) in [("packages/a", "@t/a"), ("packages/b", "@t/b")] {
        std::fs::create_dir_all(root.join(directory).join("src")).unwrap();
        std::fs::write(root.join(directory).join("package.json"), format!(r#"{{"name": "{name}"}}"#)).unwrap();
    }
    std::fs::write(root.join("package.json"), r#"{"private": true}"#).unwrap();
    let _root = Fixture(root.clone());
    let a = "packages/a/src/index.ts";
    let b = "packages/b/src/index.ts";
    // `import { make } from '@t/a'; export type { Make } from '@t/a'`: one request takes, the other passes on.
    let requests = [
        r#"{"value": "@t/a", "kind": "imports", "line": 1, "bindings": [{"imported": "make", "local": "make", "type": false, "line": 1}]}"#,
        r#"{"value": "@t/a", "kind": "type", "line": 2, "republishes": true, "bindings": [{"imported": "Make", "local": "Make", "type": true, "line": 2}]}"#,
    ];
    let document = format!(
        r#"{{"records": [["{a}", {{"record": {{"file": "{a}", "digest": "da"}}, "witnesses": [], "targets": []}}], ["{b}", {{"record": {{"file": "{b}", "digest": "db"}}, "witnesses": [], "targets": ["{a}", "{a}"]}}]], "parses": [["da\u0000.ts\u0000+", {{"requests": []}}], ["db\u0000.ts\u0000+", {{"requests": [{}]}}]], "deletedRecords": [], "deletedParses": []}}"#,
        requests.join(", ")
    );
    let segment = merged(&[], &Delta::of(vec![document]).unwrap());
    let layers = [Layer::open(&segment).unwrap()];
    let paths: Vec<String> = ["package.json", "packages/a/package.json", a, "packages/b/package.json", b].iter().map(|path| (*path).to_owned()).collect();

    let read = read(&root.to_string_lossy(), &layers, Some(&paths), &crate::orient_map_inputs::Notes::new(&root, false, None, crate::resolve::Tsconfig::Auto), HashSet::new, &[]);

    let at = read.packages.iter().position(|package| package.name == "@t/a").unwrap();
    assert_eq!(read.head[at], ["make"]);
}

#[test]
fn a_package_held_whole_is_taken_for_the_names_read_off_it_and_not_off_its_default() {
    let root = std::env::temp_dir().join(format!("sense-orient-map-{}-through-default", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    for (directory, name) in [("packages/a", "@t/a"), ("packages/b", "@t/b")] {
        std::fs::create_dir_all(root.join(directory).join("src")).unwrap();
        std::fs::write(root.join(directory).join("package.json"), format!(r#"{{"name": "{name}"}}"#)).unwrap();
    }
    std::fs::write(root.join("package.json"), r#"{"private": true}"#).unwrap();
    let _root = Fixture(root.clone());
    let a = "packages/a/src/index.ts";
    let b = "packages/b/src/index.ts";
    // `import * as a from '@t/a'; a.make; a.default.inner`: `inner` is the default's.
    let request = r#"{"value": "@t/a", "kind": "imports", "line": 1, "bindings": [{"imported": "*", "local": "a", "type": false, "line": 1}]}"#;
    let members = r#"[{"request": 0, "name": "make", "line": 2}, {"request": 0, "name": "default", "line": 3}, {"request": 0, "name": "inner", "line": 3, "throughDefault": true}]"#;
    let document = format!(
        r#"{{"records": [["{a}", {{"record": {{"file": "{a}", "digest": "da"}}, "witnesses": [], "targets": []}}], ["{b}", {{"record": {{"file": "{b}", "digest": "db"}}, "witnesses": [], "targets": ["{a}"]}}]], "parses": [["da\u0000.ts\u0000+", {{"requests": []}}], ["db\u0000.ts\u0000+", {{"requests": [{request}], "members": {members}}}]], "deletedRecords": [], "deletedParses": []}}"#
    );
    let segment = merged(&[], &Delta::of(vec![document]).unwrap());
    let layers = [Layer::open(&segment).unwrap()];
    let paths: Vec<String> = ["package.json", "packages/a/package.json", a, "packages/b/package.json", b].iter().map(|path| (*path).to_owned()).collect();

    let read = read(&root.to_string_lossy(), &layers, Some(&paths), &crate::orient_map_inputs::Notes::new(&root, false, None, crate::resolve::Tsconfig::Auto), HashSet::new, &[]);

    let at = read.packages.iter().position(|package| package.name == "@t/a").unwrap();
    assert_eq!(read.head[at], ["default", "make"]);
}

#[test]
fn in_git_a_config_git_ignores_in_a_listed_directory_declares_no_output_for_the_map() {
    // `@t/ui-0` offers its build output, which only its `tsconfig.json` maps back to the source.
    let declares = |name: &str, ignored: bool| {
        let (fixture, root, index) = indexed(name);
        let package = fixture.0.join("packages/ui/ui0");
        std::fs::write(package.join("package.json"), r#"{"name": "@t/ui-0", "exports": {"./*": "./dist/*.js"}}"#).unwrap();
        std::fs::write(package.join("tsconfig.json"), r#"{"compilerOptions": {"rootDir": "src", "outDir": "dist"}}"#).unwrap();
        if ignored {
            std::fs::write(package.join(".gitignore"), "tsconfig.json\n").unwrap();
        }
        git(&root, &["init", "-q"]);
        git(&root, &["add", "-A"]);
        carried(&crate::git_tree(root.clone()).unwrap(), &root, &index).unwrap().unwrap();
        let packages = crate::orient_map_layers::orient_layers(index).unwrap().unwrap().packages.unwrap();
        !packages.iter().find(|package| package.package == "@t/ui-0").unwrap().undeclared
    };
    assert!(declares("config-listed", false));
    // The scan reads the same directory from the listing, so the map agrees with it.
    assert!(!declares("config-ignored", true));
}

#[test]
fn metadata_only_publication_checks_effective_git_marks() {
    let (_fixture, root, index) = indexed("external-attributes");
    git(&root, &["init", "-q"]);
    git(&root, &["add", "-A"]);
    let scanned = crate::git_tree(root.clone()).unwrap();
    carried(&scanned, &root, &index).unwrap().unwrap();
    let before: serde_json::Value = serde_json::from_slice(&std::fs::read(map_path(&index)).unwrap()).unwrap();
    refresh_metadata(&index);
    std::fs::write(std::path::Path::new(&root).join(".git/global-attributes"), "*.ts linguist-generated\n").unwrap();
    git(&root, &["config", "core.attributesFile", ".git/global-attributes"]);
    let refolded = carried(&scanned, &root, &index).unwrap().unwrap();
    // The marks decide which files are counted, which no update asks again: the fold says which input moved.
    assert!(refolded.line.contains("folded whole, because"), "{}", refolded.line);
    let after: serde_json::Value = serde_json::from_slice(&std::fs::read(map_path(&index)).unwrap()).unwrap();
    assert_ne!(before["placed"], after["placed"], "new generated marks change the map's counted files");
}

#[test]
fn a_configuration_rewritten_without_a_setting_attributes_are_read_under_keeps_the_map() {
    let (_fixture, root, index) = indexed("config-rewritten");
    git(&root, &["init", "-q"]);
    git(&root, &["add", "-A"]);
    let scanned = crate::git_tree(root.clone()).unwrap();
    carried(&scanned, &root, &index).unwrap().unwrap();
    // What pushing a branch, or checking one out that tracks a remote, writes.
    git(&root, &["config", "branch.probe.remote", "origin"]);
    let again = carried(&scanned, &root, &index).unwrap().unwrap();
    assert!(again.kept, "{}", again.line);
}

#[test]
fn a_setting_named_with_no_value_and_one_set_to_nothing_are_two_settings() {
    let (_fixture, root, index) = indexed("config-bare");
    git(&root, &["init", "-q"]);
    git(&root, &["add", "-A"]);
    // Git reads a key named with no value as true, and one set to nothing as false.
    let included = std::path::Path::new(&root).join(".git/case.gitconfig");
    std::fs::write(&included, "[core]\n\tignoreCase\n").unwrap();
    git(&root, &["config", "include.path", "case.gitconfig"]);
    let scanned = crate::git_tree(root.clone()).unwrap();
    carried(&scanned, &root, &index).unwrap().unwrap();
    std::fs::write(&included, "[core]\n\tignoreCase =\n").unwrap();
    let refolded = carried(&scanned, &root, &index).unwrap().unwrap();
    assert!(refolded.line.contains("folded whole, because core.ignorecase is not the one the last fold read"), "{}", refolded.line);
}

#[test]
fn a_setting_attributes_are_matched_under_folds_the_map_whole_and_is_named() {
    let (_fixture, root, index) = indexed("config-ignorecase");
    git(&root, &["init", "-q"]);
    git(&root, &["add", "-A"]);
    let scanned = crate::git_tree(root.clone()).unwrap();
    carried(&scanned, &root, &index).unwrap().unwrap();
    let flipped = if crate::git::git(&root, &["config", "--bool", "core.ignoreCase"], None).is_some_and(|value| value.starts_with(b"true")) { "false" } else { "true" };
    git(&root, &["config", "core.ignoreCase", flipped]);
    let refolded = carried(&scanned, &root, &index).unwrap().unwrap();
    assert!(refolded.line.contains("folded whole, because core.ignorecase"), "{}", refolded.line);
}

#[test]
fn a_repository_set_bare_folds_the_map_whole_and_is_named() {
    let (_fixture, root, index) = indexed("config-bare-repository");
    git(&root, &["init", "-q"]);
    git(&root, &["add", "-A"]);
    let scanned = crate::git_tree(root.clone()).unwrap();
    carried(&scanned, &root, &index).unwrap().unwrap();
    // A bare repository reads attributes from HEAD's tree, and git then marks none of the files it lists.
    git(&root, &["config", "core.bare", "true"]);
    let refolded = carried(&scanned, &root, &index).unwrap().unwrap();
    assert!(refolded.line.contains("folded whole, because core.bare is not the one the last fold read"), "{}", refolded.line);
}

#[test]
fn a_deleted_config_that_named_the_attributes_file_folds_the_map_whole() {
    let (_fixture, root, index) = indexed("included-attributes");
    git(&root, &["init", "-q"]);
    git(&root, &["add", "-A"]);
    let dot_git = std::path::Path::new(&root).join(".git");
    let attributes = dot_git.join("generated-attributes");
    std::fs::write(&attributes, "*.ts linguist-generated\n").unwrap();
    // An included config names the attributes file; deleting it leaves git's config and names no source today.
    let included = dot_git.join("attributes.gitconfig");
    std::fs::write(&included, format!("[core]\n\tattributesFile = {}\n", attributes.display())).unwrap();
    git(&root, &["config", "include.path", "attributes.gitconfig"]);
    let scanned = crate::git_tree(root.clone()).unwrap();
    carried(&scanned, &root, &index).unwrap().unwrap();
    let before: serde_json::Value = serde_json::from_slice(&std::fs::read(map_path(&index)).unwrap()).unwrap();
    std::fs::remove_file(&included).unwrap();
    let refolded = carried(&scanned, &root, &index).unwrap().unwrap();
    // The configuration that named the file is gone, so the setting that names it is not the one the last fold read.
    assert!(refolded.line.contains("folded whole, because core.attributesfile is not the one the last fold read"), "{}", refolded.line);
    let after: serde_json::Value = serde_json::from_slice(&std::fs::read(map_path(&index)).unwrap()).unwrap();
    assert_ne!(before["placed"], after["placed"], "the generated marks are gone, so the map counts the files again");
}

#[test]
fn a_map_kept_over_an_unchanged_checkout_or_a_metadata_refresh_opens_no_segment() {
    let (_fixture, root, index) = indexed("kept-unopened");
    git(&root, &["init", "-q"]);
    git(&root, &["add", "-A"]);
    let scanned = crate::git_tree(root.clone()).unwrap();
    assert!(!carried(&scanned, &root, &index).unwrap().unwrap().kept);
    let before = payload(&index);
    // With the segments out of reach, only a keep that reads none of them answers.
    let segments = format!("{index}.segments");
    let away = format!("{segments}.away");
    let kept = |index: &str| {
        std::fs::rename(&segments, &away).unwrap();
        let prepared = carried(&scanned, &root, index);
        std::fs::rename(&away, &segments).unwrap();
        prepared.unwrap().unwrap().kept
    };
    assert!(kept(&index), "nothing moved");
    refresh_metadata(&index);
    assert!(kept(&index), "the manifest's bytes moved, its content did not");
    assert_eq!(payload(&index), before);
    assert!(orient_map_page(index, None).unwrap().unwrap().current);
}

#[test]
fn a_config_base_git_ignores_is_not_read_so_changing_it_keeps_the_map() {
    let (fixture, root, index) = indexed("ignored-base");
    let package = fixture.0.join("packages/ui/ui0");
    // `@t/ui-0` offers its build output; its listed config extends a base git ignores, which is not there.
    std::fs::write(package.join("package.json"), r#"{"name": "@t/ui-0", "exports": {"./*": "./dist/*.js"}}"#).unwrap();
    std::fs::write(package.join("tsconfig.json"), r#"{"extends": "./tsconfig.base.json"}"#).unwrap();
    std::fs::write(package.join(".gitignore"), "tsconfig.base.json\n").unwrap();
    let base = package.join("tsconfig.base.json");
    std::fs::write(&base, r#"{"compilerOptions": {"rootDir": "src"}}"#).unwrap();
    git(&root, &["init", "-q"]);
    git(&root, &["add", "-A"]);
    let scanned = crate::git_tree(root.clone()).unwrap();
    let undeclared = |index: &str| {
        let packages = crate::orient_map_layers::orient_layers(index.to_owned()).unwrap().unwrap().packages.unwrap();
        packages.iter().find(|package| package.package == "@t/ui-0").unwrap().undeclared
    };
    assert!(!carried(&scanned, &root, &index).unwrap().unwrap().kept);
    assert!(undeclared(&index), "no outDir, so the output maps to nothing");
    std::fs::write(&base, r#"{"compilerOptions": {"rootDir": "src", "outDir": "dist"}}"#).unwrap();
    assert!(carried(&scanned, &root, &index).unwrap().unwrap().kept, "a base git does not list is not read");
    assert!(undeclared(&index), "the ignored base declares nothing");
}

#[test]
fn a_map_seeded_into_a_worktree_is_kept_only_where_the_worktree_reads_the_attributes_it_was_folded_under() {
    let (_fixture, root, index) = indexed("seeded-worktree-attributes");
    let elsewhere = tempfile::tempdir().unwrap();
    git(&root, &["init", "-q"]);
    // Set before the donor's map is folded, so the donor's own configuration does not move after it.
    git(&root, &["config", "extensions.worktreeConfig", "true"]);
    git(&root, &["add", "-A"]);
    git(&root, &["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "files"]);
    let worktree = |name: &str| {
        let at = elsewhere.path().join(name).to_string_lossy().into_owned();
        git(&root, &["worktree", "add", "-q", "--detach", &at]);
        at
    };
    let (plain, own) = (worktree("plain"), worktree("own"));
    let attributes = elsewhere.path().join("own-attributes");
    std::fs::write(&attributes, "*.ts linguist-generated\n").unwrap();
    git(&own, &["config", "--worktree", "core.attributesFile", &attributes.to_string_lossy()]);
    assert!(!carried(&crate::git_tree(root.clone()).unwrap(), &root, &index).unwrap().unwrap().kept);
    let donor = payload(&index);
    let seeded = |checkout: &str| {
        let here = std::path::Path::new(checkout).with_extension("index");
        std::fs::create_dir_all(&here).unwrap();
        let at = here.join("source-index.bin").to_string_lossy().into_owned();
        publish(&at);
        crate::publication_seed::seeded(&index, &at, checkout);
        let kept = carried(&crate::git_tree(checkout.to_owned()).unwrap(), checkout, &at).unwrap().unwrap().kept;
        (kept, payload(&at))
    };
    assert_eq!(seeded(&plain), (true, donor.clone()), "a worktree that reads what the donor read keeps the donor's map");
    let (kept, map) = seeded(&own);
    assert!(!kept, "this worktree's own configuration names another attributes file");
    assert_ne!(map.0["placed"], donor.0["placed"], "its generated marks change the files the map counts");
}

/// Git before 2.42 names no attributes file to `git var`, so a keep that stood on that answer would fold every time.
#[test]
fn under_a_git_that_names_no_attributes_file_an_unchanged_checkout_keeps_the_map() {
    const CHILD: &str = "VARIANCE_AUTHORITY_TEST_UNNAMED_ATTRIBUTES";
    if std::env::var_os(CHILD).is_some() {
        let (_fixture, root, index) = indexed("unnamed-attributes");
        git(&root, &["init", "-q"]);
        git(&root, &["add", "-A"]);
        assert_eq!(crate::git_inputs::attribute_files(&root), None, "the wrapper names an attributes file");
        let scanned = crate::git_tree(root.clone()).expect("a checkout");
        assert!(!carried(&scanned, &root, &index).unwrap().unwrap().kept);
        assert!(carried(&scanned, &root, &index).unwrap().unwrap().kept, "an unchanged checkout folded its map again");
        return;
    }
    let bin = tempfile::tempdir().unwrap();
    let wrapper = bin.path().join("git");
    std::fs::write(&wrapper, r#"#!/bin/sh
for arg in "$@"; do
    if [ "$arg" = var ]; then
        "$VARIANCE_AUTHORITY_TEST_REAL_GIT" "$@" | sed '/^GIT_ATTR_/d'
        exit
    fi
done
exec "$VARIANCE_AUTHORITY_TEST_REAL_GIT" "$@"
"#).unwrap();
    std::fs::set_permissions(&wrapper, std::os::unix::fs::PermissionsExt::from_mode(0o755)).unwrap();
    let real = std::process::Command::new("which").arg("git").output().unwrap();
    assert!(real.status.success());
    let mut paths = vec![bin.path().to_owned()];
    paths.extend(std::env::split_paths(&std::env::var_os("PATH").unwrap_or_default()));
    // Only this child sees the wrapper; parallel tests keep their own git.
    let name = std::thread::current().name().unwrap().to_owned();
    let output = std::process::Command::new(std::env::current_exe().unwrap())
        .args([name.as_str(), "--exact", "--nocapture", "--test-threads=1"])
        .env(CHILD, "1")
        .env("VARIANCE_AUTHORITY_TEST_REAL_GIT", String::from_utf8(real.stdout).unwrap().trim())
        .env("PATH", std::env::join_paths(paths).unwrap())
        .output()
        .unwrap();
    let said = String::from_utf8_lossy(&output.stdout);
    assert!(output.status.success() && said.contains("1 passed"), "{said}\n{}", String::from_utf8_lossy(&output.stderr));
}
