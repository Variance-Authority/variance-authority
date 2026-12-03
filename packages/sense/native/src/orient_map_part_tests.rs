//! An index whose working layer or manifests moved: the map is kept when
//! nothing it reads moved, updated from what moved otherwise, and either way
//! it holds the bytes a fresh fold of the same index writes.

use super::*;

fn git(root: &str, arguments: &[&str]) {
    let status = std::process::Command::new("git").arg("-C").arg(root).args(arguments).status().unwrap();
    assert!(status.success(), "git {arguments:?}");
}

fn inode(path: &str) -> u64 {
    std::os::unix::fs::MetadataExt::ino(&std::fs::metadata(path).unwrap())
}

/// The bytes of the map, of the shipped list and of the state kept beside
/// `index`, each after the stamp it opens with: what a reader takes from them.
fn payload(index: &str) -> (Vec<u8>, Vec<u8>, Vec<u8>) {
    let after = |path: String| {
        let bytes = std::fs::read(path).unwrap();
        let at = bytes.windows(2).position(|pair| pair == b"\",").expect("a stamped payload");
        bytes[at..].to_vec()
    };
    let state = std::fs::read(format!("{index}.map.state")).unwrap();
    let stamp = u32::from_le_bytes(state[..4].try_into().unwrap()) as usize;
    (after(map_path(index)), after(format!("{index}.shipped")), state[4 + stamp..].to_vec())
}

/// The files an update wrote again, by the names the line gives them.
fn rewritten(names: &[&str]) -> Option<String> {
    Some(names.join(", "))
}

/// The base the fixture published, as a later update keeps it.
fn base(index: &str) -> Vec<crate::log::LogSegment> {
    let (references, working) = crate::index_chain::manifest_references_of(&std::fs::read(index).unwrap()).unwrap();
    let at = references.len() - working;
    references.into_iter().take(at).map(|reference| crate::log::LogSegment { digest: reference.digest, length: reference.length as i64 }).collect()
}

/// One file a working layer puts: `path`, under `digest`, `lines` long,
/// taking each name of `names` from each `(target, specifier)` of `takes`.
struct Put {
    path: String,
    digest: &'static str,
    lines: u32,
    takes: Vec<(String, String)>,
    names: &'static [&'static str],
    /// Relative requests the index left unresolved: each is a leaf of the walk.
    loose: &'static [&'static str],
}

/// Member `n` of the interface family, taking `make` from every member before it, as the fixture has it.
fn member(n: usize, digest: &'static str, lines: u32) -> Put {
    let takes = (0..n).map(|m| (format!("packages/ui/ui{m}/src/index.ts"), format!("@t/ui-{m}"))).collect();
    Put { path: format!("packages/ui/ui{n}/src/index.ts"), digest, lines, takes, names: &["make"], loose: &[] }
}

/// Publish a working layer over `base` that puts `files`, and `parses` beside theirs.
fn layer(index: &str, base: &[crate::log::LogSegment], files: &[Put], mut parses: Vec<String>) {
    let mut records = Vec::new();
    for put in files {
        let targets: Vec<String> =
            put.takes.iter().map(|(target, _)| format!("\"{target}\"")).chain(put.loose.iter().map(|_| "null".to_owned())).collect();
        records.push(format!(
            r#"["{0}", {{"record": {{"file": "{0}", "digest": "{1}"}}, "witnesses": [], "targets": [{2}]}}]"#,
            put.path,
            put.digest,
            targets.join(", ")
        ));
        let bindings: Vec<String> =
            put.names.iter().map(|name| format!(r#"{{"imported": "{name}", "local": "{name}", "type": false, "line": 1}}"#)).collect();
        let requests: Vec<String> = put
            .takes
            .iter()
            .map(|(_, value)| value.as_str())
            .chain(put.loose.iter().copied())
            .map(|value| format!(r#"{{"value": "{value}", "kind": "imports", "line": 1, "bindings": [{}]}}"#, bindings.join(", ")))
            .collect();
        parses.push(format!(r#"["{}\u0000.ts\u0000+", {{"requests": [{}], "size": {{"bytes": 200, "lines": {}}}}}]"#, put.digest, requests.join(", "), put.lines));
    }
    let document = format!(r#"{{"records": [{}], "parses": [{}], "deletedRecords": [], "deletedParses": []}}"#, records.join(", "), parses.join(", "));
    let segment = merged(&[], &Delta::of(vec![document]).unwrap());
    assert!(crate::log::written(index, crate::log::Over::Anything, base, &[&segment], &[], 1).unwrap());
}

fn update(index: &str, base: &[crate::log::LogSegment], files: &[Put]) {
    layer(index, base, files, Vec::new());
}

/// The payload a fold of the index as it stands writes from nothing kept.
fn fresh(scanned: &crate::GitTree, root: &str, index: &str) -> (Vec<u8>, Vec<u8>, Vec<u8>) {
    for kept in [map_path(index), format!("{index}.shipped"), format!("{index}.map.head"), format!("{index}.map.state"), format!("{index}.map.basis")] {
        std::fs::remove_file(kept).unwrap();
    }
    assert!(!carried(scanned, root, index).unwrap().unwrap().kept);
    payload(index)
}

/// The payload kept beside `index` is the one a fresh fold writes: read
/// before the fold, which writes over it.
fn as_fresh(scanned: &crate::GitTree, root: &str, index: &str) {
    let kept = payload(index);
    assert_eq!(fresh(scanned, root, index), kept);
}

/// A checkout git lists, with its map folded.
fn listed(name: &str) -> (Fixture, String, String, crate::GitTree) {
    let (fixture, root, index) = indexed(name);
    git(&root, &["init", "-q"]);
    git(&root, &["add", "-A"]);
    let scanned = crate::git_tree(root.clone()).unwrap();
    let folded = carried(&scanned, &root, &index).unwrap().unwrap();
    assert_eq!((folded.kept, folded.derived), (false, None), "a fold derives every table, and counts none");
    (fixture, root, index, scanned)
}

#[test]
fn an_edit_that_moves_nothing_the_map_reads_keeps_the_map_a_fresh_fold_makes() {
    let (_fixture, root, index, scanned) = listed("part-kept");
    let base = base(&index);
    let folded = (inode(&map_path(&index)), inode(&format!("{index}.shipped")));
    // A body edit: the file's bytes and digest moved, its lines and imports did not.
    update(&index, &base, &[member(1, "e1", 10)]);
    assert!(carried(&scanned, &root, &index).unwrap().unwrap().kept, "nothing the map reads of the edited file moved");
    assert_eq!((inode(&map_path(&index)), inode(&format!("{index}.shipped"))), folded, "no page was written");
    assert!(orient_map_page(index.clone(), None).unwrap().unwrap().current);
    // The next update rewrites the working layer: the first file reads from the base again, a second one moves.
    update(&index, &base, &[member(2, "e2", 10)]);
    assert!(carried(&scanned, &root, &index).unwrap().unwrap().kept, "both files read as the fold read them");
    assert_eq!((inode(&map_path(&index)), inode(&format!("{index}.shipped"))), folded);
    let kept = payload(&index);

    assert_eq!(fresh(&scanned, &root, &index), kept);
}

#[test]
fn a_body_edit_that_adds_lines_derives_its_package_alone_and_writes_no_page() {
    let (_fixture, root, index, scanned) = listed("part-lines");
    let (base, before) = (base(&index), payload(&index));
    let shipped = inode(&format!("{index}.shipped"));

    update(&index, &base, &[member(1, "e1", 11)]);
    let updated = carried(&scanned, &root, &index).unwrap().unwrap();

    // Its package's table holds no line, so it stops there: the closures that load it are sized again, and no page moves.
    assert_eq!((updated.kept, updated.derived, updated.changed), (false, Some(1), Some(0)));
    assert_eq!(updated.rewritten, rewritten(&["map", "state", "basis", "head"]), "the closures are in the map's one file");
    assert!(updated.line.ends_with("updated from what moved: packages derived again: 1, pages changed: 0, files rewritten: map, state, basis, head"), "{}", updated.line);
    assert_eq!(inode(&format!("{index}.shipped")), shipped, "the shipped list did not move");
    let updated = payload(&index);
    assert_ne!(updated, before);
    assert!(orient_map_page(index.clone(), None).unwrap().unwrap().current);
    assert_eq!(fresh(&scanned, &root, &index), updated);
}

#[test]
fn a_name_taken_moves_its_package_and_the_steps_over_packages_run_over_the_tables() {
    let (_fixture, root, index, scanned) = listed("part-name");
    let base = base(&index);

    update(&index, &base, &[Put { names: &["make", "other"], ..member(2, "e2", 10) }]);
    let updated = carried(&scanned, &root, &index).unwrap().unwrap();

    assert_eq!((updated.kept, updated.derived), (false, Some(1)));
    as_fresh(&scanned, &root, &index);
}

#[test]
fn an_import_of_another_package_added_then_removed_moves_one_table_and_equals_a_fresh_fold() {
    let (_fixture, root, index, scanned) = listed("part-import");
    let (base, before) = (base(&index), payload(&index));
    let mut across = member(1, "e1", 10);
    across.takes.push(("packages/server/server0/src/index.ts".to_owned(), "@t/server-0".to_owned()));

    update(&index, &base, &[across]);
    let added = carried(&scanned, &root, &index).unwrap().unwrap();

    assert_eq!((added.kept, added.derived), (false, Some(1)));
    assert!(added.changed.unwrap() > 0, "an edge moved, so a page that draws it moved");
    let added = payload(&index);
    assert_ne!(added, before);
    assert_eq!(fresh(&scanned, &root, &index), added);

    // The import removed again: the file reads from the base.
    update(&index, &base, &[]);
    let removed = carried(&scanned, &root, &index).unwrap().unwrap();
    assert_eq!((removed.kept, removed.derived), (false, Some(1)));
    assert_eq!(payload(&index), before);
    assert_eq!(fresh(&scanned, &root, &index), before);
}

#[test]
fn a_dependency_a_manifest_adds_runs_the_steps_over_packages_and_derives_no_table() {
    let (fixture, root, index, _) = listed("part-dependency");
    std::fs::write(fixture.0.join("packages/ui/ui1/package.json"), r#"{"name": "@t/ui-1", "dependencies": {"@t/server-0": "1"}}"#).unwrap();
    git(&root, &["add", "-A"]);
    let scanned = crate::git_tree(root.clone()).unwrap();

    let updated = carried(&scanned, &root, &index).unwrap().unwrap();

    assert_eq!((updated.kept, updated.derived), (false, Some(0)));
    as_fresh(&scanned, &root, &index);
}

#[test]
fn a_file_the_last_fold_did_not_count_folds_the_map_a_fresh_fold_makes() {
    let (fixture, root, index, _) = listed("part-added");
    let base = base(&index);
    std::fs::write(fixture.0.join("packages/ui/ui1/src/more.ts"), "export const more = 1;\n").unwrap();
    git(&root, &["add", "-A"]);
    let scanned = crate::git_tree(root.clone()).unwrap();

    update(&index, &base, &[Put { path: "packages/ui/ui1/src/more.ts".to_owned(), ..member(0, "m1", 3) }]);
    let folded = carried(&scanned, &root, &index).unwrap().unwrap();

    assert_eq!((folded.kept, folded.derived), (false, None), "an added file is not carried, so the map is folded");
    assert!(folded.line.ends_with("; folded whole, because a file was added or is no longer counted"), "{}", folded.line);
    as_fresh(&scanned, &root, &index);
}

#[test]
fn a_layer_that_parses_a_base_file_again_moves_that_file_and_the_next_edit_updates_too() {
    let (_fixture, root, index, scanned) = listed("part-reparsed");
    let base = base(&index);
    // A layer that puts no record moves a file of the base all the same when
    // it parses that file's digest again: the file reads the newer parse.
    let parse = r#"["d3\u0000.ts\u0000+", {"requests": [], "size": {"bytes": 200, "lines": 10}}]"#.to_owned();
    layer(&index, &base, &[], vec![parse.clone()]);
    let reparsed = carried(&scanned, &root, &index).unwrap().unwrap();
    assert_eq!((reparsed.kept, reparsed.derived), (false, Some(1)), "a file outside the layer reads a parse it holds, and is updated");
    let updated = payload(&index);
    assert_eq!(fresh(&scanned, &root, &index), updated);
    // An edit after it, with the parse still in the layer, is an update too.
    layer(&index, &base, &[member(1, "e1", 11)], vec![parse]);
    let edited = carried(&scanned, &root, &index).unwrap().unwrap();
    assert_eq!((edited.kept, edited.derived), (false, Some(1)));
    as_fresh(&scanned, &root, &index);
}

#[test]
fn a_parse_no_record_holds_moves_nothing_the_map_reads() {
    let (_fixture, root, index, scanned) = listed("part-pruned");
    let base = base(&index);
    let folded = inode(&map_path(&index));
    // What an update leaves after a file changed and changed back: the parse of its passing bytes, which no record holds.
    let parse = r#"["gone\u0000.ts\u0000+", {"requests": [], "size": {"bytes": 1, "lines": 1}}]"#.to_owned();
    layer(&index, &base, &[], vec![parse]);
    assert!(carried(&scanned, &root, &index).unwrap().unwrap().kept);
    assert_eq!(inode(&map_path(&index)), folded);
    let kept = payload(&index);
    assert_eq!(fresh(&scanned, &root, &index), kept);
}

#[test]
fn pages_their_head_does_not_name_are_folded_again_and_answer_for_the_index_they_were_folded_under() {
    let (_fixture, root, index, scanned) = listed("part-headless");
    let base = base(&index);
    update(&index, &base, &[member(1, "e1", 10)]);
    assert!(carried(&scanned, &root, &index).unwrap().unwrap().kept);
    // The head names a newer manifest than the pages were folded under; without it they answer only for their own.
    std::fs::remove_file(format!("{index}.map.head")).unwrap();
    assert!(!orient_map_page(index.clone(), None).unwrap().unwrap().current);
    assert!(!crate::orient_map_layers::orient_layers(index.clone()).unwrap().unwrap().current);
    assert!(!carried(&scanned, &root, &index).unwrap().unwrap().kept, "no head, so nothing vouches the pages");
    assert!(orient_map_page(index.clone(), None).unwrap().unwrap().current);
    let folded = payload(&index);
    assert_eq!(fresh(&scanned, &root, &index), folded);
}

#[test]
fn a_run_stopped_before_its_head_leaves_payloads_no_update_reads() {
    let (_fixture, root, index, scanned) = listed("part-stopped");
    let base = base(&index);
    let head = std::fs::read(format!("{index}.map.head")).unwrap();
    update(&index, &base, &[member(1, "e1", 11)]);
    carried(&scanned, &root, &index).unwrap().unwrap();
    // The payloads were written and the head was not: they are stamped with a manifest it does not name.
    std::fs::write(format!("{index}.map.head"), head).unwrap();
    update(&index, &base, &[member(1, "e2", 12)]);
    let again = carried(&scanned, &root, &index).unwrap().unwrap();
    assert_eq!(again.derived, None, "the pages are not the ones the head names, so the map is folded");
    as_fresh(&scanned, &root, &index);
}

#[test]
fn a_file_that_moves_between_the_tests_side_and_the_shipped_side_rewrites_the_shipped_list() {
    let (fixture, root, index, _) = listed("part-sides");
    let base = base(&index);
    // A helper only a test imports, in a package whose manifest offers its index: the helper is the tests' side.
    std::fs::write(fixture.0.join("packages/ui/ui1/package.json"), r#"{"name": "@t/ui-1", "main": "src/index.ts"}"#).unwrap();
    std::fs::write(fixture.0.join("packages/ui/ui1/src/helper.ts"), "export const make = 1;\n").unwrap();
    std::fs::write(fixture.0.join("packages/ui/ui1/src/index.test.ts"), "import { make } from './helper';\n").unwrap();
    git(&root, &["add", "-A"]);
    let scanned = crate::git_tree(root.clone()).unwrap();
    let helper = || Put { path: "packages/ui/ui1/src/helper.ts".to_owned(), ..member(0, "h1", 3) };
    let test = || Put {
        takes: vec![("packages/ui/ui1/src/helper.ts".to_owned(), "./helper".to_owned())],
        path: "packages/ui/ui1/src/index.test.ts".to_owned(),
        ..member(0, "t1", 3)
    };
    update(&index, &base, &[helper(), test()]);
    assert_eq!(carried(&scanned, &root, &index).unwrap().unwrap().derived, None, "added files fold");
    let tests_side = payload(&index);
    let shipped = |index: &str| crate::orient_map_shipped::orient_shipped(index.to_owned()).unwrap().unwrap().files;
    assert!(!shipped(&index).contains(&"packages/ui/ui1/src/helper.ts".to_owned()));

    // The package's index imports the helper: it ships.
    let mut index_file = member(1, "e1", 10);
    index_file.takes.push(("packages/ui/ui1/src/helper.ts".to_owned(), "./helper".to_owned()));
    update(&index, &base, &[helper(), test(), index_file]);
    let flipped = carried(&scanned, &root, &index).unwrap().unwrap();
    assert_eq!((flipped.kept, flipped.derived), (false, Some(1)));
    assert!(flipped.rewritten.unwrap().contains("shipped list"));
    assert!(shipped(&index).contains(&"packages/ui/ui1/src/helper.ts".to_owned()));
    as_fresh(&scanned, &root, &index);

    // The import removed again: the helper is the tests' side again.
    update(&index, &base, &[helper(), test()]);
    let back = carried(&scanned, &root, &index).unwrap().unwrap();
    assert_eq!((back.kept, back.derived), (false, Some(1)));
    assert_eq!(payload(&index), tests_side);
    assert_eq!(fresh(&scanned, &root, &index), tests_side);
}

#[test]
fn a_request_left_unresolved_and_dropped_again_leaves_the_state_a_fresh_fold_writes() {
    let (_fixture, root, index, scanned) = listed("part-leaves");
    let base = base(&index);
    // Two requests no file answers: each is a leaf the closures reach and cannot size.
    update(&index, &base, &[Put { loose: &["./gone", "./lost"], ..member(1, "e1", 10) }]);
    assert_eq!(carried(&scanned, &root, &index).unwrap().unwrap().derived, Some(1));
    as_fresh(&scanned, &root, &index);
    // One is dropped: a fold numbers only the leaf still reached.
    update(&index, &base, &[Put { loose: &["./lost"], ..member(1, "e2", 10) }]);
    assert_eq!(carried(&scanned, &root, &index).unwrap().unwrap().derived, Some(1));
    as_fresh(&scanned, &root, &index);
}

#[test]
fn the_head_a_question_reads_names_no_file_however_many_moved() {
    let (_fixture, root, index, scanned) = listed("part-head");
    let base = base(&index);
    update(&index, &base, &[member(1, "e1", 11), member(2, "e2", 11), member(3, "e3", 11)]);
    assert_eq!(carried(&scanned, &root, &index).unwrap().unwrap().derived, Some(3));
    // A question reads the head beside the page it asks for: it holds stamps, never a list as long as the repository.
    let head = std::fs::read_to_string(format!("{index}.map.head")).unwrap();
    assert!(!head.contains("package.json") && !head.contains("src/index.ts"), "{head}");
    assert!(orient_map_page(index.clone(), None).unwrap().unwrap().current);
}

#[test]
fn an_area_a_merge_drops_is_a_page_changed() {
    let (_fixture, _, stored) = stored("part-dropped");
    let mut merged: Vec<crate::orient_map_pages::Page> = serde_json::from_slice(&serde_json::to_vec(&stored.pages).unwrap()).unwrap();
    merged.retain(|page| page.id != "4");
    assert_eq!(crate::orient_map::part::pages_changed(&stored.pages, &merged), 1, "the dropped page is gone from the map");
}

#[test]
fn pages_that_carry_the_shipped_lists_stamp_do_not_answer_for_the_head() {
    let (_fixture, root, index, scanned) = listed("part-kinds");
    let base = base(&index);
    let folded = std::fs::read(map_path(&index)).unwrap();
    update(&index, &base, &[member(1, "e1", 11)]);
    let updated = carried(&scanned, &root, &index).unwrap().unwrap();
    assert!(!updated.rewritten.unwrap().contains("shipped list"), "the shipped list keeps the fold's stamp");
    // The fold's pages again: their stamp is the shipped list's, never the pages' the head names.
    std::fs::write(map_path(&index), folded).unwrap();
    assert!(!orient_map_page(index.clone(), None).unwrap().unwrap().current);
    assert!(!crate::orient_map_layers::orient_layers(index).unwrap().unwrap().current);
}

#[test]
fn a_workspace_glob_edited_in_a_root_that_names_no_package_moves_nothing_the_map_reads() {
    let (fixture, root, index) = indexed("part-glob");
    let manifest = fixture.0.join("package.json");
    std::fs::write(&manifest, r#"{"private": true, "workspaces": ["packages/*/*"]}"#).unwrap();
    git(&root, &["init", "-q"]);
    git(&root, &["add", "-A"]);
    let prepare = || prepare_orient_map(&root, &index, None, true, crate::resolve::Tsconfig::Auto).unwrap().unwrap();
    prepare();
    std::fs::write(&manifest, r#"{"private": true, "workspaces": ["packages/ui/*", "packages/server/*", "packages/data/*", "packages/tools/*"]}"#).unwrap();
    git(&root, &["add", "-A"]);

    let updated = prepare();

    // The map reads no glob, and the root names no package before or after.
    assert_eq!((updated.kept, updated.derived, updated.refused), (false, Some(0), None), "{}", updated.line);
    assert_eq!(updated.rewritten.as_deref(), Some("basis, head"));
    let kept = payload(&index);
    for file in [map_path(&index), format!("{index}.shipped"), format!("{index}.map.head"), format!("{index}.map.state"), format!("{index}.map.basis")] {
        std::fs::remove_file(file).unwrap();
    }
    prepare();
    assert_eq!(payload(&index), kept);
}

#[test]
fn a_run_stopped_after_its_map_then_a_manifest_reverted_folds_the_map_a_fresh_fold_makes() {
    let (fixture, root, index, _) = listed("part-reverted");
    let manifest = fixture.0.join("packages/ui/ui1/package.json");
    let before = std::fs::read(&manifest).unwrap();
    let kept = |name: &str| std::fs::read(format!("{index}.map.{name}")).unwrap();
    let (head, basis) = (kept("head"), kept("basis"));
    // A manifest edit moves the map and not the source index's manifest.
    std::fs::write(&manifest, r#"{"name": "@t/ui-1", "dependencies": {"@t/server-0": "1"}}"#).unwrap();
    git(&root, &["add", "-A"]);
    let edited = carried(&crate::git_tree(root.clone()).unwrap(), &root, &index).unwrap().unwrap();
    assert_eq!(edited.derived, Some(0));
    // The run stopped after its map, before its basis and head.
    std::fs::write(format!("{index}.map.head"), head).unwrap();
    std::fs::write(format!("{index}.map.basis"), basis).unwrap();
    std::fs::write(&manifest, before).unwrap();
    git(&root, &["add", "-A"]);
    let scanned = crate::git_tree(root.clone()).unwrap();

    let again = carried(&scanned, &root, &index).unwrap().unwrap();

    assert!(!again.kept, "the map is not the one the head names");
    as_fresh(&scanned, &root, &index);
}

#[test]
fn a_working_layer_readied_into_the_base_folds_the_map_and_says_so() {
    let (_fixture, root, index, scanned) = listed("part-readied");
    update(&index, &base(&index), &[member(1, "e1", 11), member(2, "e2", 11), member(3, "e3", 11)]);
    assert!(crate::ready_index::readied(&index).unwrap(), "three files are a tenth of the fixture's base");

    let readied = carried(&scanned, &root, &index).unwrap().unwrap();

    assert_eq!(readied.refused.as_deref(), Some("the index's working layer was folded into its base"));
    as_fresh(&scanned, &root, &index);
}

/// The fixture's first interface member, which git stops listing and lists again.
const MEMBER: &str = "packages/ui/ui1/src/index.ts";

/// Git stops listing `MEMBER`, which stays on disk and in the index.
fn unlist(fixture: &Fixture, root: &str) -> crate::GitTree {
    std::fs::write(fixture.0.join(".gitignore"), format!("{MEMBER}\n")).unwrap();
    git(root, &["add", ".gitignore"]);
    git(root, &["rm", "-q", "--cached", MEMBER]);
    crate::git_tree(root.to_owned()).unwrap()
}

#[test]
fn a_file_git_stops_listing_leaves_the_map_a_fresh_fold_makes() {
    let (fixture, root, index, _) = listed("part-unlisted");
    let scanned = unlist(&fixture, &root);

    let again = carried(&scanned, &root, &index).unwrap().unwrap();

    assert_eq!(again.refused.as_deref(), Some("git started or stopped listing a file the index holds"), "the map counted a file git no longer lists");
    as_fresh(&scanned, &root, &index);
}

#[test]
fn a_file_git_lists_that_the_index_does_not_hold_keeps_the_map() {
    let (fixture, root, index, _) = listed("part-notes");
    let folded = inode(&map_path(&index));
    std::fs::write(fixture.0.join("notes.md"), "notes\n").unwrap();
    let scanned = crate::git_tree(root.clone()).unwrap();

    let again = carried(&scanned, &root, &index).unwrap().unwrap();

    assert!(again.kept, "{}", again.line);
    assert_eq!(inode(&map_path(&index)), folded);
    as_fresh(&scanned, &root, &index);
}

#[test]
fn a_file_git_starts_listing_leaves_the_map_a_fresh_fold_makes() {
    let (fixture, root, index, _) = listed("part-relisted");
    let unlisted = unlist(&fixture, &root);
    fresh(&unlisted, &root, &index);
    git(&root, &["add", "-f", MEMBER]);
    let scanned = crate::git_tree(root.clone()).unwrap();

    let again = carried(&scanned, &root, &index).unwrap().unwrap();

    assert_eq!(again.refused.as_deref(), Some("git started or stopped listing a file the index holds"), "the map left out a file git lists now");
    as_fresh(&scanned, &root, &index);
}
