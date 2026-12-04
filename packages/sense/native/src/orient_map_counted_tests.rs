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
fn a_file_added_outside_every_package_derives_none_and_keeps_the_count_a_fresh_fold_keeps() {
    let (fixture, root, index, _) = listed("part-unowned");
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
