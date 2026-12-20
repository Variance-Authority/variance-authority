//! A file added to a package or deleted from one: the map derives the packages
//! whose counted files moved, and holds the bytes a fresh fold writes.

use super::*;

/// `path`, a new file of the fixture written to disk and listed by git, as a put of the working layer.
fn added(fixture: &Fixture, root: &str, path: &str, digest: &'static str) -> (crate::GitTree, Put) {
    std::fs::write(fixture.0.join(path), "export const more = 1;\n").unwrap();
    git(root, &["add", "-A"]);
    (crate::git_tree(root.to_owned()).unwrap(), Put { path: path.to_owned(), ..member(0, digest, 3) })
}

/// `path` removed from disk and from git's listing.
fn removed(fixture: &Fixture, root: &str, path: &str) -> crate::GitTree {
    std::fs::remove_file(fixture.0.join(path)).unwrap();
    git(root, &["add", "-A"]);
    crate::git_tree(root.to_owned()).unwrap()
}

#[test]
fn a_file_added_to_a_package_derives_that_package_alone_and_equals_a_fresh_fold() {
    let (fixture, root, index, _) = listed("part-added");
    let base = base(&index);
    let (scanned, more) = added(&fixture, &root, "packages/ui/ui1/src/more.ts", "m1");

    update(&index, &base, &[more]);
    let updated = carried(&scanned, &root, &index).unwrap().unwrap();

    assert_eq!((updated.kept, updated.derived, updated.refused.as_deref()), (false, Some(1), None), "{}", updated.line);
    assert!(updated.rewritten.unwrap().contains("shipped list"), "the added file ships");
    as_fresh(&scanned, &root, &index);
}

#[test]
fn a_file_deleted_from_a_package_derives_that_package_alone_and_equals_a_fresh_fold() {
    let (fixture, root, index, _) = listed("part-deleted");
    let base = base(&index);
    // Nothing imports the last interface member.
    let gone = "packages/ui/ui4/src/index.ts";
    let scanned = removed(&fixture, &root, gone);

    layer(&index, &base, &[], Vec::new(), &[gone]);
    let updated = carried(&scanned, &root, &index).unwrap().unwrap();

    assert_eq!((updated.kept, updated.derived, updated.refused.as_deref()), (false, Some(1), None), "{}", updated.line);
    as_fresh(&scanned, &root, &index);
}

#[test]
fn a_file_added_then_dropped_from_the_working_layer_derives_its_package_each_time_and_equals_a_fresh_fold() {
    let (fixture, root, index, _) = listed("part-added-dropped");
    let (base, before) = (base(&index), payload(&index));
    let path = "packages/ui/ui1/src/more.ts";
    let (scanned, more) = added(&fixture, &root, path, "m1");
    update(&index, &base, &[more]);
    assert_eq!(carried(&scanned, &root, &index).unwrap().unwrap().derived, Some(1));
    as_fresh(&scanned, &root, &index);

    // The next update's working layer no longer puts it: the file reads from the base, which never held it.
    let scanned = removed(&fixture, &root, path);
    update(&index, &base, &[]);
    let dropped = carried(&scanned, &root, &index).unwrap().unwrap();

    assert_eq!((dropped.kept, dropped.derived, dropped.refused.as_deref()), (false, Some(1), None), "{}", dropped.line);
    assert_eq!(payload(&index), before);
    as_fresh(&scanned, &root, &index);
}

#[test]
fn a_file_deleted_that_others_import_derives_its_importers_packages_and_equals_a_fresh_fold() {
    let (fixture, root, index, _) = listed("part-deleted-imported");
    let base = base(&index);
    // Members 2, 3 and 4 import member 1; their records still name it, and a fresh fold leaves it a leaf of each.
    let gone = "packages/ui/ui1/src/index.ts";
    let scanned = removed(&fixture, &root, gone);

    layer(&index, &base, &[], Vec::new(), &[gone]);
    let updated = carried(&scanned, &root, &index).unwrap().unwrap();

    assert_eq!((updated.kept, updated.derived, updated.refused.as_deref()), (false, Some(4), None), "{}", updated.line);
    as_fresh(&scanned, &root, &index);
}

#[test]
fn a_file_moved_across_packages_derives_both_packages_and_equals_a_fresh_fold() {
    let (fixture, root, index, _) = listed("part-moved");
    let base = base(&index);
    let gone = "packages/ui/ui4/src/index.ts";
    removed(&fixture, &root, gone);
    let (scanned, moved) = added(&fixture, &root, "packages/ui/ui3/src/moved.ts", "v1");

    layer(&index, &base, &[moved], Vec::new(), &[gone]);
    let updated = carried(&scanned, &root, &index).unwrap().unwrap();

    assert_eq!((updated.kept, updated.derived, updated.refused.as_deref()), (false, Some(2), None), "{}", updated.line);
    as_fresh(&scanned, &root, &index);
}

#[test]
fn a_file_added_that_git_marks_generated_is_not_counted_and_equals_a_fresh_fold() {
    let (fixture, root, index) = indexed("part-generated");
    std::fs::write(fixture.0.join(".gitattributes"), "*.gen.ts linguist-generated\n").unwrap();
    git(&root, &["init", "-q"]);
    git(&root, &["add", "-A"]);
    carried(&crate::git_tree(root.clone()).unwrap(), &root, &index).unwrap().unwrap();
    let base = base(&index);
    let (scanned, made) = added(&fixture, &root, "packages/ui/ui1/src/made.gen.ts", "g1");

    update(&index, &base, &[made]);
    let updated = carried(&scanned, &root, &index).unwrap().unwrap();

    assert_eq!((updated.kept, updated.derived, updated.refused.as_deref()), (false, Some(0), None), "{}", updated.line);
    as_fresh(&scanned, &root, &index);
}

#[test]
fn a_file_added_that_git_marks_generated_but_does_not_track_yet_is_counted_as_a_fresh_fold_counts_it() {
    let (fixture, root, index) = indexed("part-generated-untracked");
    std::fs::write(fixture.0.join(".gitattributes"), "*.gen.ts linguist-generated\n").unwrap();
    git(&root, &["init", "-q"]);
    git(&root, &["add", "-A"]);
    carried(&crate::git_tree(root.clone()).unwrap(), &root, &index).unwrap().unwrap();
    let base = base(&index);
    // Written and not added: git lists it among the untracked files, and its index holds no attributes for it.
    let path = "packages/ui/ui1/src/made.gen.ts";
    std::fs::write(fixture.0.join(path), "export const more = 1;\n").unwrap();
    let scanned = crate::git_tree(root.clone()).unwrap();

    update(&index, &base, &[Put { path: path.to_owned(), ..member(0, "g1", 3) }]);
    let updated = carried(&scanned, &root, &index).unwrap().unwrap();

    assert_eq!((updated.kept, updated.derived, updated.refused.as_deref()), (false, Some(1), None), "{}", updated.line);
    as_fresh(&scanned, &root, &index);
}

#[test]
fn a_state_written_before_the_marked_files_were_kept_is_folded_once_then_updated_in_part() {
    let (fixture, root, index, _) = listed("part-upgrade");
    let base = base(&index);
    // What main's code wrote at format 9: its head names that format, and its
    // state ends at the tables, without the marked files (here none, one empty list).
    let head = format!("{index}.map.head");
    let older = std::fs::read_to_string(&head).unwrap().replacen(&format!("\"format\":{},", crate::orient_map::FORMAT), "\"format\":9,", 1);
    std::fs::write(&head, older).unwrap();
    let state = format!("{index}.map.state");
    let bytes = std::fs::read(&state).unwrap();
    assert_eq!(bytes[bytes.len() - 4..], [0, 0, 0, 0], "the fixture marks no file");
    std::fs::write(&state, &bytes[..bytes.len() - 4]).unwrap();
    let (scanned, more) = added(&fixture, &root, "packages/ui/ui1/src/more.ts", "m1");

    update(&index, &base, &[more]);
    let upgraded = carried(&scanned, &root, &index).unwrap().unwrap();
    assert_eq!((upgraded.kept, upgraded.derived, upgraded.refused.as_deref()), (false, None, None), "{}", upgraded.line);
    as_fresh(&scanned, &root, &index);

    let scanned = removed(&fixture, &root, "packages/ui/ui4/src/index.ts");
    layer(&index, &base, &[Put { path: "packages/ui/ui1/src/more.ts".to_owned(), ..member(0, "m1", 3) }], Vec::new(), &["packages/ui/ui4/src/index.ts"]);
    let updated = carried(&scanned, &root, &index).unwrap().unwrap();
    assert_eq!((updated.kept, updated.derived, updated.refused.as_deref()), (false, Some(1), None), "{}", updated.line);
    as_fresh(&scanned, &root, &index);
}

#[test]
fn a_file_added_outside_every_package_derives_none_and_keeps_the_count_a_fresh_fold_keeps() {
    let (fixture, root, index, _) = listed("part-unowned");
    // The root's manifest holds every file no nested one does.
    std::fs::remove_file(fixture.0.join("package.json")).unwrap();
    git(&root, &["add", "-A"]);
    carried(&crate::git_tree(root.clone()).unwrap(), &root, &index).unwrap().unwrap();
    let base = base(&index);
    std::fs::create_dir_all(fixture.0.join("scripts")).unwrap();
    let (scanned, tool) = added(&fixture, &root, "scripts/tool.ts", "t1");

    update(&index, &base, &[tool]);
    let updated = carried(&scanned, &root, &index).unwrap().unwrap();

    assert_eq!((updated.kept, updated.derived, updated.refused.as_deref()), (false, Some(0), None), "{}", updated.line);
    as_fresh(&scanned, &root, &index);
}

#[test]
fn a_file_added_to_a_package_whose_manifest_offers_a_file_resolves_its_entries_again_and_the_next_run_keeps_the_map() {
    let (fixture, root, index) = indexed("part-offered");
    std::fs::write(fixture.0.join("packages/ui/ui1/package.json"), r#"{"name": "@t/ui-1", "main": "src/index.ts"}"#).unwrap();
    git(&root, &["init", "-q"]);
    git(&root, &["add", "-A"]);
    carried(&crate::git_tree(root.clone()).unwrap(), &root, &index).unwrap().unwrap();
    let base = base(&index);
    let (scanned, more) = added(&fixture, &root, "packages/ui/ui1/src/more.ts", "m1");

    update(&index, &base, &[more]);
    let updated = carried(&scanned, &root, &index).unwrap().unwrap();

    assert_eq!((updated.kept, updated.derived, updated.refused.as_deref()), (false, Some(1), None), "{}", updated.line);
    let again = carried(&scanned, &root, &index).unwrap().unwrap();
    assert!(again.kept, "what the update resolved is noted, and nothing moved since: {}", again.line);
    as_fresh(&scanned, &root, &index);
}

#[test]
fn the_marks_asked_of_some_paths_are_the_ones_git_lists_of_every_file() {
    let (fixture, root, _, _) = listed("part-marks");
    let files = ["set.ts", "valued.ts", "unset.ts", "vendored.ts", "plain.ts", "untracked.ts"];
    let rules = "set.ts linguist-generated\nvalued.ts linguist-generated=true\nunset.ts -linguist-generated\nvendored.ts linguist-vendored\nuntracked.ts linguist-generated\n";
    std::fs::write(fixture.0.join(".gitattributes"), rules).unwrap();
    for file in &files[..5] {
        std::fs::write(fixture.0.join(file), "export {};\n").unwrap();
    }
    git(&root, &["add", "-A"]);
    std::fs::write(fixture.0.join("untracked.ts"), "export {};\n").unwrap();
    let split = |bytes: Vec<u8>| -> Vec<String> {
        let mut paths: Vec<String> = bytes.split(|&byte| byte == 0).filter(|path| !path.is_empty()).map(|path| String::from_utf8_lossy(path).into_owned()).collect();
        paths.sort();
        paths
    };

    let every = split(crate::orient_map::counted::marks(&root, None).unwrap());
    let asked = split(crate::orient_map::counted::marks(&root, Some(&files)).unwrap());

    assert_eq!(asked, ["set.ts", "vendored.ts"]);
    assert_eq!(asked, every, "asked of some paths, git marks what it marks of every file");
}
