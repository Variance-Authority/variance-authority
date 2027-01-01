//! A package added, deleted or renamed: the map takes the new packages from
//! the manifests that moved, derives the packages whose files or names moved,
//! and holds the bytes a fresh fold writes.

use super::*;

/// Write `text` at `path` under the fixture and list it with git.
fn wrote(fixture: &Fixture, root: &str, path: &str, text: &str) -> crate::GitTree {
    let file = fixture.0.join(path);
    std::fs::create_dir_all(file.parent().unwrap()).unwrap();
    std::fs::write(file, text).unwrap();
    git(root, &["add", "-A"]);
    crate::git_tree(root.to_owned()).unwrap()
}

/// Update the map over `scanned`, which must not fold it whole.
fn in_part(scanned: &crate::GitTree, root: &str, index: &str) -> crate::orient_map::OrientMapPrepared {
    let updated = carried(scanned, root, index).unwrap().unwrap();
    assert_eq!((updated.kept, updated.refused.as_deref()), (false, None), "{}", updated.line);
    assert!(updated.derived.is_some(), "{}", updated.line);
    updated
}

#[test]
fn a_package_added_updates_the_map_in_part_and_equals_a_fresh_fold() {
    let (fixture, root, index, _) = listed("pkg-added");
    let base = base(&index);
    wrote(&fixture, &root, "packages/ui/ui5/src/index.ts", "export const make = 1;\n");
    let scanned = wrote(&fixture, &root, "packages/ui/ui5/package.json", r#"{"name": "@t/ui-5"}"#);

    update(&index, &base, &[member(5, "n5", 10)]);
    let updated = in_part(&scanned, &root, &index);

    assert_eq!(updated.derived, Some(1), "{}", updated.line);
    as_fresh(&scanned, &root, &index);
}

/// The directories of the packages the kept map says offer code that leads to no file.
fn unfollowed(index: &str) -> Vec<String> {
    let (_, state) = crate::orient_map_state::kept(index).unwrap();
    assert_eq!(state.graph.unfollowed.len(), state.manifests.len());
    state.manifests.iter().zip(&state.graph.unfollowed).filter(|(_, unfollowed)| **unfollowed).map(|(package, _)| package.directory.clone()).collect()
}

#[test]
fn an_entry_that_leads_to_no_file_stays_with_its_package_when_one_is_added_before_it() {
    let (fixture, root, index, _) = listed("pkg-unfollowed");
    let base = base(&index);
    let scanned = wrote(&fixture, &root, "packages/ui/ui2/package.json", r#"{"name": "@t/ui-2", "exports": {".": "./src/index.ts", "./inner": "./dist/inner.js", "./*.css": "./dist/*.css"}}"#);
    in_part(&scanned, &root, &index);
    assert_eq!(unfollowed(&index), ["packages/ui/ui2"]);
    as_fresh(&scanned, &root, &index);

    wrote(&fixture, &root, "packages/ui/added/src/index.ts", "export const make = 1;\n");
    let scanned = wrote(&fixture, &root, "packages/ui/added/package.json", r#"{"name": "@t/added"}"#);
    update(&index, &base, &[Put { path: "packages/ui/added/src/index.ts".to_owned(), ..member(0, "n0", 10) }]);
    in_part(&scanned, &root, &index);
    assert_eq!(unfollowed(&index), ["packages/ui/ui2"]);
    as_fresh(&scanned, &root, &index);

    let scanned = wrote(&fixture, &root, "packages/ui/ui2/package.json", r#"{"name": "@t/ui-2", "exports": {".": "./src/index.ts", "./*.css": "./dist/*.css"}}"#);
    in_part(&scanned, &root, &index);
    assert_eq!(unfollowed(&index), Vec::<String>::new());
    as_fresh(&scanned, &root, &index);
}

#[test]
fn a_package_deleted_updates_the_map_in_part_and_equals_a_fresh_fold() {
    let (fixture, root, index, _) = listed("pkg-deleted");
    let base = base(&index);
    // Nothing imports the last interface member.
    std::fs::remove_dir_all(fixture.0.join("packages/ui/ui4")).unwrap();
    git(&root, &["add", "-A"]);
    let scanned = crate::git_tree(root.clone()).unwrap();

    layer(&index, &base, &[], Vec::new(), &["packages/ui/ui4/src/index.ts"]);
    in_part(&scanned, &root, &index);

    as_fresh(&scanned, &root, &index);
}

#[test]
fn a_package_renamed_that_others_import_updates_the_map_in_part_and_equals_a_fresh_fold() {
    let (fixture, root, index, _) = listed("pkg-renamed");
    let scanned = wrote(&fixture, &root, "packages/ui/ui1/package.json", r#"{"name": "@t/ui-one"}"#);

    let updated = in_part(&scanned, &root, &index);

    assert_eq!(updated.derived, Some(3), "the three members that request the old name: {}", updated.line);
    as_fresh(&scanned, &root, &index);
}

#[test]
fn a_package_added_inside_another_takes_its_files_and_the_one_deleted_gives_them_back() {
    let (fixture, root, index, _) = listed("pkg-nested");
    let before = payload(&index);
    // The member's own source becomes a package of its own, which the members after it import.
    let manifest = "packages/ui/ui1/src/package.json";
    let scanned = wrote(&fixture, &root, manifest, r#"{"name": "@t/ui-1-src"}"#);

    let added = in_part(&scanned, &root, &index);
    assert_eq!(added.derived, Some(5), "the two packages the file moved between and its three importers: {}", added.line);
    as_fresh(&scanned, &root, &index);

    std::fs::remove_file(fixture.0.join(manifest)).unwrap();
    git(&root, &["add", "-A"]);
    let scanned = crate::git_tree(root.clone()).unwrap();
    in_part(&scanned, &root, &index);
    assert_eq!(payload(&index), before);
    as_fresh(&scanned, &root, &index);
}

#[test]
fn a_package_added_under_a_name_a_file_requests_unresolved_moves_that_files_package() {
    let (fixture, root, index, _) = listed("pkg-named");
    let base = base(&index);
    // The first data member asks for a package no manifest named yet, and the index left it unresolved.
    let asking = Put { path: "packages/data/data1/src/index.ts".to_owned(), loose: &["@t/late"], ..member(0, "a1", 10) };
    update(&index, &base, &[asking]);
    carried(&crate::git_tree(root.clone()).unwrap(), &root, &index).unwrap().unwrap();
    as_fresh(&crate::git_tree(root.clone()).unwrap(), &root, &index);
    wrote(&fixture, &root, "packages/late/src/index.ts", "export const make = 1;\n");
    let scanned = wrote(&fixture, &root, "packages/late/package.json", r#"{"name": "@t/late"}"#);

    let asking = Put { path: "packages/data/data1/src/index.ts".to_owned(), loose: &["@t/late"], ..member(0, "a1", 10) };
    update(&index, &base, &[asking, Put { path: "packages/late/src/index.ts".to_owned(), ..member(0, "l1", 3) }]);
    let updated = in_part(&scanned, &root, &index);

    assert_eq!(updated.derived, Some(2), "the new package and the one whose file names it: {}", updated.line);
    as_fresh(&scanned, &root, &index);
}

#[test]
fn a_manifest_that_starts_offering_a_file_updates_the_map_in_part() {
    let (fixture, root, index, _) = listed("pkg-offers");
    let scanned = wrote(&fixture, &root, "packages/ui/ui1/package.json", r#"{"name": "@t/ui-1", "main": "src/index.ts"}"#);

    in_part(&scanned, &root, &index);

    as_fresh(&scanned, &root, &index);
}

#[test]
fn a_root_manifest_that_starts_naming_a_package_and_stops_updates_the_map_in_part() {
    let (fixture, root, index, _) = listed("pkg-root");
    // Every path sits under the root, so every file is asked its package again.
    let scanned = wrote(&fixture, &root, "package.json", r#"{"name": "@t/root"}"#);
    in_part(&scanned, &root, &index);
    as_fresh(&scanned, &root, &index);

    let scanned = wrote(&fixture, &root, "package.json", r#"{"private": true}"#);
    in_part(&scanned, &root, &index);
    as_fresh(&scanned, &root, &index);
}

#[test]
fn a_nested_manifest_that_loses_its_name_then_all_it_holds_updates_the_map_in_part() {
    let (fixture, root, index, _) = listed("pkg-unnamed");
    for (text, owner) in [(r#"{"scripts": {"dev": "vite"}}"#, "./packages/ui/ui1"), (r#"{"type": "module"}"#, "."), (r#"{"workspaces": ["apps/*"]}"#, "./packages/ui/ui1"), (r#"{"name": "@t/ui-1"}"#, "@t/ui-1")] {
        let scanned = wrote(&fixture, &root, "packages/ui/ui1/package.json", text);
        in_part(&scanned, &root, &index);
        let ownership = crate::package_owners::Ownership::of(crate::orient_map_state::packages(&index).expect("the packages, kept beside the map"));
        assert_eq!(ownership.package_of("packages/ui/ui1/src/index.ts"), owner, "{text}");
        as_fresh(&scanned, &root, &index);
    }
}

#[test]
fn a_package_deleted_whose_name_a_file_requests_moves_that_files_package_back() {
    let (fixture, root, index, _) = listed("pkg-named-deleted");
    let base = base(&index);
    let asking = || Put { path: "packages/data/data1/src/index.ts".to_owned(), loose: &["@t/late"], ..member(0, "a1", 10) };
    wrote(&fixture, &root, "packages/late/src/index.ts", "export const make = 1;\n");
    let scanned = wrote(&fixture, &root, "packages/late/package.json", r#"{"name": "@t/late"}"#);
    update(&index, &base, &[asking(), Put { path: "packages/late/src/index.ts".to_owned(), ..member(0, "l1", 3) }]);
    carried(&scanned, &root, &index).unwrap().unwrap();
    as_fresh(&scanned, &root, &index);

    // The manifest goes and its source stays: the file that names it is read again.
    std::fs::remove_file(fixture.0.join("packages/late/package.json")).unwrap();
    git(&root, &["add", "-A"]);
    let scanned = crate::git_tree(root.clone()).unwrap();
    in_part(&scanned, &root, &index);
    as_fresh(&scanned, &root, &index);
}

/// A checkout whose map was folded with `ui4`'s manifest naming its entry, so
/// the fold asked git's listing about that entry and the directories on its way.
fn listed_with_a_main(name: &str) -> (Fixture, String, String) {
    let (fixture, root, index, _) = listed(name);
    let scanned = wrote(&fixture, &root, "packages/ui/ui4/package.json", r#"{"name": "@t/ui-4", "main": "src/index.ts"}"#);
    fresh(&scanned, &root, &index);
    (fixture, root, index)
}

#[test]
fn a_package_naming_a_main_deleted_updates_the_map_in_part_and_equals_a_fresh_fold() {
    let (fixture, root, index) = listed_with_a_main("pkg-main-deleted");
    let base = base(&index);
    std::fs::remove_dir_all(fixture.0.join("packages/ui/ui4")).unwrap();
    git(&root, &["add", "-A"]);
    let scanned = crate::git_tree(root.clone()).unwrap();

    layer(&index, &base, &[], Vec::new(), &["packages/ui/ui4/src/index.ts"]);
    in_part(&scanned, &root, &index);

    let again = carried(&scanned, &root, &index).unwrap().unwrap();
    assert!(again.kept, "the update noted what the entries ask of git's listing now: {}", again.line);
    as_fresh(&scanned, &root, &index);
}

#[test]
fn a_main_deleted_while_its_manifest_stays_updates_the_map_in_part_and_equals_a_fresh_fold() {
    let (fixture, root, index) = listed_with_a_main("pkg-main-file-deleted");
    let base = base(&index);
    std::fs::remove_file(fixture.0.join("packages/ui/ui4/src/index.ts")).unwrap();
    git(&root, &["add", "-A"]);
    let scanned = crate::git_tree(root.clone()).unwrap();

    layer(&index, &base, &[], Vec::new(), &["packages/ui/ui4/src/index.ts"]);
    in_part(&scanned, &root, &index);

    let again = carried(&scanned, &root, &index).unwrap().unwrap();
    assert!(again.kept, "the update noted what the entries ask of git's listing now: {}", again.line);
    as_fresh(&scanned, &root, &index);
}

#[test]
fn a_file_the_entries_asked_git_for_and_git_lists_later_updates_the_map() {
    let (fixture, root, index, _) = listed("pkg-probe-listed");
    let scanned = wrote(&fixture, &root, "packages/ui/ui4/package.json", r#"{"name": "@t/ui-4", "main": "./src/index"}"#);
    fresh(&scanned, &root, &index);
    // The main is asked for as written before with an extension, and git did not list `src/index`.
    let scanned = wrote(&fixture, &root, "packages/ui/ui4/src/index", "\n");

    let updated = carried(&scanned, &root, &index).unwrap().unwrap();
    assert_eq!((updated.kept, updated.refused.as_deref()), (false, None), "git lists a file the entries asked for: {}", updated.line);
    // The entry resolves to `src/index` now, which is not counted: the package's manifest offers none of its files.
    as_fresh(&scanned, &root, &index);
}

#[test]
fn a_basis_written_before_unlisted_spellings_were_digests_is_folded_once() {
    let (fixture, root, index, _) = listed("pkg-probe-format");
    let scanned = wrote(&fixture, &root, "packages/ui/ui4/package.json", r#"{"name": "@t/ui-4", "main": "./src/index"}"#);
    fresh(&scanned, &root, &index);
    // Format 10 has no digests: the map is folded once, and a build of format 10 likewise folds what this one writes.
    let head = format!("{index}.map.head");
    let older = std::fs::read_to_string(&head).unwrap().replacen(&format!("\"format\":{},", crate::orient_map::FORMAT), "\"format\":10,", 1);
    std::fs::write(&head, older).unwrap();

    let upgraded = carried(&scanned, &root, &index).unwrap().unwrap();
    assert_eq!((upgraded.kept, upgraded.derived, upgraded.refused.as_deref()), (false, None, None), "{}", upgraded.line);
    as_fresh(&scanned, &root, &index);
}

#[test]
fn a_spelling_git_lists_nothing_at_is_kept_as_a_digest_and_not_as_a_row() {
    let (fixture, root, index, _) = listed("pkg-probe-digest");
    let scanned = wrote(&fixture, &root, "packages/ui/ui4/package.json", r#"{"name": "@t/ui-4", "main": "./src/index"}"#);
    fresh(&scanned, &root, &index);

    let inputs = reads(&index, "packages/ui/ui4");
    assert!(inputs.unlisted.holds("packages/ui/ui4/src/index"), "the main as written, which git does not list");
    let rows: Vec<_> = inputs.listed.iter().filter(|asked| asked.question == 's' && asked.answer == "Some(Unlisted)").map(|asked| &asked.path).collect();
    assert_eq!(rows, Vec::<&String>::new());
}

/// What the entries of the package at `directory` read, as the basis beside `index` holds it.
fn reads(index: &str, directory: &str) -> crate::orient_map_inputs::Reads {
    let head = crate::orient_map_head::read(index).unwrap().unwrap();
    let packages = crate::orient_map_head::basis(index, &head).unwrap().inputs.unwrap().packages.expect("each package's reads");
    packages.into_iter().find(|reads| reads.directory == directory).expect("a record of the package")
}

/// A package whose main names a file git does not list, beside one it does: the entries' resolve asks what git lists at it with each extension.
fn probing(name: &str) -> (Fixture, String, String, crate::GitTree) {
    let (fixture, root, index, _) = listed(name);
    let scanned = wrote(&fixture, &root, "packages/ui/ui4/package.json", r#"{"name": "@t/ui-4", "main": "./src/missing.ts"}"#);
    fresh(&scanned, &root, &index);
    (fixture, root, index, scanned)
}

#[test]
fn a_path_git_lists_nothing_at_or_above_is_kept_as_a_digest_and_not_as_a_row() {
    let (_fixture, _root, index, _) = probing("pkg-kind-digest");

    let inputs = reads(&index, "packages/ui/ui4");
    let rows: Vec<_> = inputs.listed.iter()
        .filter(|asked| asked.path.starts_with("packages/ui/ui4/src/missing") && [('k', "None"), ('v', "false")].contains(&(asked.question, asked.answer.as_str())))
        .map(|asked| (asked.question, &asked.path)).collect();
    assert_eq!(rows, Vec::<(char, &String)>::new());
    assert!(inputs.unlisted.holds("packages/ui/ui4/src/missing.ts.tsx"), "an extension tried after the main");
}

#[test]
fn a_file_git_lists_where_the_entries_asked_what_it_lists_updates_the_map_though_the_disk_lacks_it() {
    let (fixture, root, index, _) = probing("pkg-kind-listed");
    // Staged, then deleted from the disk: git lists it, and the directory the entries read holds what it held.
    let scanned = wrote(&fixture, &root, "packages/ui/ui4/src/missing.ts.tsx", "export const make = 1;\n");
    std::fs::remove_file(fixture.0.join("packages/ui/ui4/src/missing.ts.tsx")).unwrap();

    let updated = carried(&scanned, &root, &index).unwrap().unwrap();
    assert_eq!((updated.kept, updated.refused.as_deref()), (false, None), "git lists a file the entries asked about: {}", updated.line);
}

#[test]
fn an_update_resolves_again_the_entries_of_the_package_whose_reads_moved_and_keeps_the_others() {
    let (fixture, root, index, _) = probing("pkg-one-resolved");
    let scanned = wrote(&fixture, &root, "packages/ui/ui1/package.json", r#"{"name": "@t/ui-1", "main": "src/index.ts"}"#);
    fresh(&scanned, &root, &index);
    let first = reads(&index, "packages/ui/ui1");
    assert!(first.disk.is_empty() && !first.listed.is_empty(), "the resolve of ui1's main asked the listing alone");
    // Emptied by hand, so a record resolved again reads otherwise than one kept.
    let head = crate::orient_map_head::read(&index).unwrap().unwrap();
    let mut basis = crate::orient_map_head::basis(&index, &head).unwrap();
    let packages = basis.inputs.as_mut().unwrap().packages.as_mut().unwrap();
    let ui1 = packages.iter_mut().find(|reads| reads.directory == "packages/ui/ui1").unwrap();
    *ui1 = crate::orient_map_inputs::Reads { directory: ui1.directory.clone(), ..Default::default() };
    crate::orient_map_head::write_basis(&index, head.basis.as_deref().unwrap(), &basis).unwrap();
    // Git lists a file where ui4's main was asked for with an extension.
    let scanned = wrote(&fixture, &root, "packages/ui/ui4/src/missing.ts.tsx", "export const make = 1;\n");

    let updated = carried(&scanned, &root, &index).unwrap().unwrap();

    assert_eq!((updated.kept, updated.refused.as_deref()), (false, None), "{}", updated.line);
    assert!(reads(&index, "packages/ui/ui1").listed.is_empty(), "ui1's reads did not move, so its entries were kept");
    assert!(!reads(&index, "packages/ui/ui4").unlisted.holds("packages/ui/ui4/src/missing.ts.tsx"), "ui4's entries were resolved again");
    as_fresh(&scanned, &root, &index);
}

#[test]
fn a_package_deleted_inside_one_that_offers_a_pattern_gives_its_files_back_to_its_entries() {
    let (fixture, root, index, _) = listed("pkg-nested-pattern");
    wrote(&fixture, &root, "packages/ui/ui1/package.json", r#"{"name": "@t/ui-1", "exports": {"./*": "./src/*.ts"}}"#);
    // The member's source is a package of its own, so the pattern offers none of it.
    let manifest = "packages/ui/ui1/src/package.json";
    let scanned = wrote(&fixture, &root, manifest, r#"{"name": "@t/ui-1-src"}"#);
    fresh(&scanned, &root, &index);

    std::fs::remove_file(fixture.0.join(manifest)).unwrap();
    git(&root, &["add", "-A"]);
    let scanned = crate::git_tree(root.clone()).unwrap();
    in_part(&scanned, &root, &index);
    as_fresh(&scanned, &root, &index);

    let scanned = wrote(&fixture, &root, manifest, r#"{"name": "@t/ui-1-src"}"#);
    in_part(&scanned, &root, &index);
    as_fresh(&scanned, &root, &index);
}

#[test]
fn a_basis_that_did_not_note_each_packages_reads_is_folded_once() {
    let (fixture, root, index) = listed_with_a_main("pkg-reads-absent");
    let head = crate::orient_map_head::read(&index).unwrap().unwrap();
    let mut basis = crate::orient_map_head::basis(&index, &head).unwrap();
    basis.inputs.as_mut().unwrap().packages = None;
    crate::orient_map_head::write_basis(&index, head.basis.as_deref().unwrap(), &basis).unwrap();
    let scanned = wrote(&fixture, &root, "packages/ui/ui1/src/index.ts", "export const make = 2;\n");

    let upgraded = carried(&scanned, &root, &index).unwrap().unwrap();
    assert_eq!((upgraded.kept, upgraded.derived), (false, None), "{}", upgraded.line);
    assert!(upgraded.line.contains("each package's entries read"), "{}", upgraded.line);
    assert!(reads(&index, "packages/ui/ui4").disk.len() + reads(&index, "packages/ui/ui4").listed.len() > 0, "the fold noted ui4's reads");
}
