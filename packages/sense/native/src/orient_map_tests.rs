//! The code map folded from a chain published the way the scan publishes one:
//! four families of packages that import inside the family, and one road from
//! the server family into the interface family's core.

use std::collections::HashSet;
use std::path::PathBuf;

use super::{carried, fold, map_path, orient_map_page, uncarried as prepare_orient_map};
use crate::compact::Layer;
use crate::generation::Delta;
use crate::graph_index::merged;
use crate::index_chain::read_chain;
use crate::orient_map_read::read;

/// No part may take more than a third of what it splits, so four families of five.
const FAMILIES: [&str; 4] = ["ui", "server", "data", "tools"];
const MEMBERS: usize = 5;

struct Fixture(PathBuf);

impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

/// `packages/<family>/<family>N`, named `@t/<family>-N`; member 0 is the core.
fn packages() -> Vec<(String, String)> {
    FAMILIES
        .iter()
        .flat_map(|family| (0..MEMBERS).map(move |n| (format!("packages/{family}/{family}{n}"), format!("@t/{family}-{n}"))))
        .collect()
}

fn fixture(name: &str) -> (Fixture, Vec<String>) {
    let root = std::env::temp_dir().join(format!("sense-orient-map-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let mut paths = vec!["package.json".to_owned()];
    let mut write = |path: &str, text: &str| {
        let file = root.join(path);
        std::fs::create_dir_all(file.parent().unwrap()).unwrap();
        std::fs::write(file, text).unwrap();
    };
    write("package.json", r#"{"private": true}"#);
    for (directory, name) in packages() {
        write(&format!("{directory}/package.json"), &format!(r#"{{"name": "{name}"}}"#));
        write(&format!("{directory}/src/index.ts"), "export const make = 1;\n");
        paths.push(format!("{directory}/package.json"));
        paths.push(format!("{directory}/src/index.ts"));
    }
    paths.sort_by(|a, b| crate::order::code_unit(a, b));
    (Fixture(root), paths)
}

fn publish(index: &str) {
    let (mut records, mut parses) = (Vec::new(), Vec::new());
    for (at, (directory, _)) in packages().iter().enumerate() {
        let family = FAMILIES[at / MEMBERS];
        let n = at % MEMBERS;
        let file = format!("{directory}/src/index.ts");
        let digest = format!("d{at}");
        // Each member takes every member before it; the server core takes the interface core.
        let mut takes: Vec<(String, String)> = Vec::new();
        for m in 0..n {
            takes.push((format!("packages/{family}/{family}{m}/src/index.ts"), format!("@t/{family}-{m}")));
        }
        if family == "server" && n == 0 {
            takes.push(("packages/ui/ui0/src/index.ts".to_owned(), "@t/ui-0".to_owned()));
        }
        let targets: Vec<String> = takes.iter().map(|(target, _)| format!("\"{target}\"")).collect();
        records.push(format!(
            r#"["{file}", {{"record": {{"file": "{file}", "digest": "{digest}"}}, "witnesses": [], "targets": [{}]}}]"#,
            targets.join(", ")
        ));
        let requests: Vec<String> = takes
            .iter()
            .map(|(_, value)| {
                format!(r#"{{"value": "{value}", "kind": "imports", "line": 1, "bindings": [{{"imported": "make", "local": "make", "type": false, "line": 1}}]}}"#)
            })
            .collect();
        // Every file holds ten lines of code but the tools family's, whose parses stored no size.
        let size = if family == "tools" { String::new() } else { r#", "size": {"bytes": 200, "lines": 10}"#.to_owned() };
        parses.push(format!(r#"["{digest}\u0000.ts\u0000+", {{"requests": [{}]{size}}}]"#, requests.join(", ")));
    }
    let document = format!(r#"{{"records": [{}], "parses": [{}], "deletedRecords": [], "deletedParses": []}}"#, records.join(", "), parses.join(", "));
    let segment = merged(&[], &Delta::of(vec![document]).unwrap());
    crate::log::publish(index, &[], &[&segment], &[]).unwrap();
}

fn stored(name: &str) -> (Fixture, String, super::Stored) {
    let (root, paths) = fixture(name);
    let index = root.0.join("source-index.bin").to_string_lossy().into_owned();
    publish(&index);
    let chain = read_chain(&index).unwrap().expect("a published chain");
    let layers: Vec<Layer> = chain.segments.iter().map(|bytes| Layer::open(bytes).unwrap()).collect();
    let read = read(&root.0.to_string_lossy(), &layers, Some(&paths), &crate::resolve::Resolvers::new(crate::resolve::Tsconfig::Auto, None), HashSet::new);
    let (made, pages, placed) = fold(&read, false).ok().expect("named packages to fold");
    let digest = super::manifest_digest(&index).unwrap();
    let stored = super::Stored { format: super::FORMAT, index: digest, content: crate::index_chain::content_identity(chain.published()), inputs: None, listed: None, workspaces: false, unmarked: false, made: Some(made), unmade: None, pages, placed };
    (root, index, stored)
}

#[test]
fn four_families_fold_into_four_areas_and_the_road_between_them() {
    let (_root, _, stored) = stored("families");
    let top = &stored.pages[0];
    assert_eq!((top.id.as_str(), top.packages, top.files, top.alone), ("", 20, 20, 0));
    // Each member takes every member before it, and the server core takes the interface core.
    assert_eq!((stored.made.unwrap().layers, top.low, top.high), (6, 1, 6));
    let rows: Vec<(&str, &str, u32)> = top.rows.iter().map(|row| (row.id.as_str(), row.name.as_str(), row.packages)).collect();
    assert_eq!(
        rows,
        [("1", "packages/data/ data", 5), ("2", "packages/server/ server", 5), ("3", "packages/tools/ tools", 5), ("4", "packages/ui/ ui", 5)]
    );
    // Inside a family nothing crosses a line; the one road lands on the interface core.
    let (server, ui) = (&top.rows[1], &top.rows[3]);
    assert_eq!((server.outgoing, &server.uses[..]), (1, &[("4".to_owned(), 1)][..]));
    assert_eq!((ui.incoming, &ui.front[..], ui.more), (1, &[("@t/ui-0".to_owned(), 1)][..], 0));
    assert_eq!((server.low, server.high, server.median), (2, 6, 4));
    // An area with no areas inside it lists its packages.
    let leaf = stored.pages.iter().find(|page| page.id == "4").unwrap();
    assert!(leaf.rows.is_empty());
    assert_eq!(leaf.list, ["@t/ui-0", "@t/ui-1", "@t/ui-2", "@t/ui-3", "@t/ui-4"]);
}

#[test]
fn the_same_index_folds_into_the_same_bytes() {
    let (_a, _, first) = stored("again-a");
    let (_b, _, second) = stored("again-b");
    let (mut first, mut second) = (first, second);
    first.index.clear();
    second.index.clear();
    assert_eq!(serde_json::to_string(&first).unwrap(), serde_json::to_string(&second).unwrap());
}

#[test]
fn a_page_reads_back_and_says_when_the_index_has_moved() {
    let (_root, index, stored) = stored("pages");
    assert!(orient_map_page(index.clone(), None).unwrap().is_none(), "no map is kept before one is written");
    std::fs::write(map_path(&index), serde_json::to_vec(&stored).unwrap()).unwrap();
    let top = orient_map_page(index.clone(), None).unwrap().expect("a kept map");
    assert!(top.current);
    assert_eq!(top.page.expect("the top page").rows.len(), 4);
    assert!(orient_map_page(index.clone(), Some("1".to_owned())).unwrap().unwrap().page.is_some());
    assert!(orient_map_page(index.clone(), Some("9.9".to_owned())).unwrap().unwrap().page.is_none());
    // A map of another format is no map, whatever the rest of it holds.
    std::fs::write(map_path(&index), br#"{"format": 1, "pages": {}}"#).unwrap();
    assert!(orient_map_page(index.clone(), None).unwrap().is_none());
    std::fs::write(map_path(&index), serde_json::to_vec(&stored).unwrap()).unwrap();
    // Republishing writes a new manifest; the map kept beside it is now older than it.
    std::fs::write(&index, b"moved").unwrap();
    assert!(!orient_map_page(index, None).unwrap().unwrap().current);
}

/// A fixture with its source index published beside it.
fn indexed(name: &str) -> (Fixture, String, String) {
    let (root, _) = fixture(name);
    let index = root.0.join("source-index.bin").to_string_lossy().into_owned();
    publish(&index);
    let at = root.0.to_string_lossy().into_owned();
    (root, at, index)
}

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
fn outside_git_the_map_is_folded_from_the_indexed_files_and_the_manifests_beside_them() {
    let (_root, root, index) = indexed("walked");
    // A scan that could not list with git: the map asks git nothing either.
    let prepared = prepare_orient_map(&root, &index, Some(true), false, crate::resolve::Tsconfig::Auto).unwrap().expect("an index");
    assert!(prepared.walked && !prepared.unmarked && !prepared.relisted && prepared.unmade.is_none());
    let map = prepared.map.expect("a folded map");
    assert_eq!((map.packages, map.areas, map.levels, map.layers, map.unread), (20, 4, 1, 6, 0));
    assert!(orient_map_page(index, None).unwrap().expect("a kept map").current);
}

#[test]
fn every_package_reads_back_with_its_layer_and_what_it_takes() {
    let (_root, root, index) = indexed("placed");
    prepare_orient_map(&root, &index, Some(true), false, crate::resolve::Tsconfig::Auto).unwrap().expect("an index");
    let answer = crate::orient_map_layers::orient_layers(index.clone()).unwrap().expect("a kept map");
    assert!(answer.current && answer.unmade.is_none());
    assert_eq!(answer.index_digest, super::manifest_digest(&index).unwrap());
    let packages = answer.packages.expect("a folded map");
    let layer = |name: &str| packages.iter().find(|package| package.package == name).unwrap();
    // A package that takes nothing is layer 1; each member takes every member before it.
    assert_eq!((layer("@t/data-0").layer, layer("@t/data-0").takes.len()), (1, 0));
    assert_eq!((layer("@t/data-4").layer, layer("@t/data-4").takes.len()), (5, 4));
    // The server core also takes the interface core, whose own layer is 1.
    assert_eq!(layer("@t/server-0").takes, ["@t/ui-0"]);
    assert_eq!(layer("@t/server-0").layer, 2);
    assert_eq!(packages.iter().map(|package| package.layer).max(), Some(6));
    // Each package reads back with the innermost area whose page lists it.
    let area = |name: &str| layer(name).area.as_ref().map(|area| (area.id.clone(), area.name.clone())).expect("an area");
    assert_eq!(area("@t/data-0"), area("@t/data-4"));
    assert_ne!(area("@t/data-0"), area("@t/server-0"));
    let page = orient_map_page(index, Some(area("@t/data-0").0)).unwrap().unwrap().page.unwrap();
    assert!(page.list.contains(&"@t/data-0".to_owned()));
}

#[test]
fn every_package_reads_back_with_the_lines_its_shipped_files_pull_in() {
    let (_root, root, index) = indexed("closures");
    prepare_orient_map(&root, &index, Some(true), false, crate::resolve::Tsconfig::Auto).unwrap().expect("an index");
    let packages = crate::orient_map_layers::orient_layers(index.clone()).unwrap().unwrap().packages.unwrap();
    let size = |name: &str| {
        let package = packages.iter().find(|package| package.package == name).unwrap();
        (package.lines, package.own, package.files, package.unsized_files)
    };
    assert_eq!(size("@t/data-0"), (10.0, 10.0, 1, 0));
    // Each member takes every member before it, so the last pulls in the family.
    assert_eq!(size("@t/data-4"), (50.0, 10.0, 5, 0));
    assert_eq!(size("@t/server-1"), (30.0, 10.0, 3, 0));
    // A file with no stored size is counted as unsized, never as empty.
    assert_eq!(size("@t/tools-2"), (0.0, 0.0, 0, 3));
    let shipped = crate::orient_map_shipped::orient_shipped(index).unwrap().expect("the shipped list, kept beside the map");
    assert!(shipped.current);
    assert_eq!(shipped.files.len(), 20);
}

#[test]
fn a_checkout_with_nothing_to_fold_says_why_and_keeps_no_map() {
    let (fixture, root, index) = indexed("unmade");
    assert!(prepare_orient_map(&root, &index, None, false, crate::resolve::Tsconfig::Auto).unwrap().unwrap().map.is_some());
    for (directory, _) in packages() {
        std::fs::write(fixture.0.join(directory).join("package.json"), "{}").unwrap();
    }
    std::fs::write(fixture.0.join("package.json"), r#"{"name": "@t/root"}"#).unwrap();
    let prepared = prepare_orient_map(&root, &index, None, false, crate::resolve::Tsconfig::Auto).unwrap().unwrap();
    assert_eq!((prepared.map.is_none(), prepared.unmade.as_deref()), (true, Some("the root's is the only named manifest")));
    let answer = orient_map_page(index.clone(), None).unwrap().expect("the reason, kept beside the index");
    assert_eq!((answer.page.is_none(), answer.layers, answer.unmade.as_deref()), (true, None, Some("the root's is the only named manifest")));
    std::fs::write(fixture.0.join("package.json"), "{}").unwrap();
    let prepared = prepare_orient_map(&root, &index, None, false, crate::resolve::Tsconfig::Auto).unwrap().unwrap();
    assert_eq!(prepared.unmade.as_deref(), Some("no manifest names a package"));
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
    let folded = inode(&map_path(&index));
    // Reuse reads the path table to verify actual entry-resolution inputs,
    // while skipping request decoding and runtime closure computation.
    let again = carried(&scanned, &root, &index).unwrap().unwrap();
    assert_eq!(inode(&map_path(&index)), folded, "nothing moved, so nothing was written");
    assert!(again.kept);
    assert_eq!(again.map.map(|map| (map.packages, map.areas)), Some((20, 4)));
    // With no scan to carry, git lists the checkout for the map, and says so.
    let alone = prepare_orient_map(&root, &index, None, false, crate::resolve::Tsconfig::Auto).unwrap().unwrap();
    assert!(alone.relisted && !alone.walked && alone.kept);
    assert_eq!(inode(&map_path(&index)), folded);
    // A manifest git holds a new blob for folds the map again.
    std::fs::write(fixture.0.join("packages/ui/ui1/package.json"), r#"{"name": "@t/ui-1", "private": true}"#).unwrap();
    git(&root, &["add", "-A"]);
    assert!(!carried(&crate::git_tree(root.clone()).unwrap(), &root, &index).unwrap().unwrap().kept);
    let refolded = inode(&map_path(&index));
    assert_ne!(refolded, folded);
    // So does a new answer to whether the root declares workspaces, with nothing
    // git lists changed: the file that says so may be one git ignores.
    prepare_orient_map(&root, &index, None, true, crate::resolve::Tsconfig::Auto).unwrap().unwrap();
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
    list["index"] = serde_json::Value::String(super::manifest_digest(&index).unwrap());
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

    let read = read(&root.to_string_lossy(), &layers, Some(&paths), &crate::resolve::Resolvers::new(crate::resolve::Tsconfig::Auto, None), HashSet::new);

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

    let read = read(&root.to_string_lossy(), &layers, Some(&paths), &crate::resolve::Resolvers::new(crate::resolve::Tsconfig::Auto, None), HashSet::new);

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
    assert!(!carried(&scanned, &root, &index).unwrap().unwrap().kept);
    let after: serde_json::Value = serde_json::from_slice(&std::fs::read(map_path(&index)).unwrap()).unwrap();
    assert_ne!(before["placed"], after["placed"], "new generated marks change the map's counted files");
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
fn a_config_base_git_ignores_folds_the_map_again_when_it_changes_and_keeps_it_when_only_touched() {
    let (fixture, root, index) = indexed("ignored-base");
    let package = fixture.0.join("packages/ui/ui0");
    // `@t/ui-0` offers its build output; its listed config takes the layout from a base git ignores.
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
    // The same bytes written again keep the map.
    std::fs::write(&base, r#"{"compilerOptions": {"rootDir": "src"}}"#).unwrap();
    assert!(carried(&scanned, &root, &index).unwrap().unwrap().kept, "the base's bytes did not change");
    std::fs::write(&base, r#"{"compilerOptions": {"rootDir": "src", "outDir": "dist"}}"#).unwrap();
    assert!(!carried(&scanned, &root, &index).unwrap().unwrap().kept, "the base now maps the output to the source");
    assert!(!undeclared(&index));
    let folded = payload(&index);
    std::fs::remove_file(map_path(&index)).unwrap();
    carried(&scanned, &root, &index).unwrap().unwrap();
    assert_eq!(payload(&index), folded, "the map folded again is the one a fresh fold makes");
}
