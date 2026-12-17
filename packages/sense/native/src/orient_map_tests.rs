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
    let read = read(&root.0.to_string_lossy(), &layers, Some(&paths), &crate::orient_map_inputs::Notes::new(&root.0, false, None, crate::resolve::Tsconfig::Auto), HashSet::new, &[]);
    let (made, pages, placed) = fold(&read, false).ok().expect("named packages to fold");
    let digest = super::manifest_digest(&index).unwrap();
    let stored = super::Stored { index: digest, unmarked: false, made: Some(made), unmade: None, pages, placed };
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
    std::fs::write(map_path(&index), crate::orient_map_head::payload(Some(super::FORMAT), &stored.index, &stored).unwrap()).unwrap();
    let top = orient_map_page(index.clone(), None).unwrap().expect("a kept map");
    assert!(top.current);
    assert_eq!(top.page.expect("the top page").rows.len(), 4);
    assert!(orient_map_page(index.clone(), Some("1".to_owned())).unwrap().unwrap().page.is_some());
    assert!(orient_map_page(index.clone(), Some("9.9".to_owned())).unwrap().unwrap().page.is_none());
    // A map of another format is no map, whatever the rest of it holds.
    std::fs::write(map_path(&index), br#"{"format": 1, "pages": {}}"#).unwrap();
    assert!(orient_map_page(index.clone(), None).unwrap().is_none());
    std::fs::write(map_path(&index), crate::orient_map_head::payload(Some(super::FORMAT), &stored.index, &stored).unwrap()).unwrap();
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

#[test]
fn outside_git_the_map_is_folded_from_the_indexed_files_and_the_manifests_beside_them() {
    let (_root, root, index) = indexed("walked");
    // A scan that could not list with git: the map asks git nothing either.
    let prepared = prepare_orient_map(&root, &index, Some(true), false, crate::resolve::Tsconfig::Auto, &[]).unwrap().expect("an index");
    assert!(prepared.walked && !prepared.unmarked && !prepared.relisted && prepared.unmade.is_none());
    let map = prepared.map.expect("a folded map");
    assert_eq!((map.packages, map.areas, map.levels, map.layers, map.unread), (20, 4, 1, 6, 0));
    assert!(orient_map_page(index, None).unwrap().expect("a kept map").current);
}

#[test]
fn every_package_reads_back_with_its_layer_and_what_it_takes() {
    let (_root, root, index) = indexed("placed");
    prepare_orient_map(&root, &index, Some(true), false, crate::resolve::Tsconfig::Auto, &[]).unwrap().expect("an index");
    let answer = crate::orient_map_layers::orient_layers(index.clone()).unwrap().expect("a kept map");
    assert!(answer.current && answer.unmade.is_none());
    assert_eq!(answer.index_digest, super::manifest_digest(&index).unwrap());
    let (packages, areas) = (answer.packages.expect("a folded map"), answer.areas);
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
    // Each area reads back with the layers its row on the top page gives.
    let top = orient_map_page(index.clone(), None).unwrap().unwrap().page.unwrap();
    assert_eq!(
        areas.iter().map(|area| (&area.id, &area.name, area.packages, area.low, area.high, area.median)).collect::<Vec<_>>(),
        top.rows.iter().map(|row| (&row.id, &row.name, row.packages, row.low, row.high, row.median)).collect::<Vec<_>>(),
    );
    assert_eq!(areas.len(), 4);
    let page = orient_map_page(index, Some(area("@t/data-0").0)).unwrap().unwrap().page.unwrap();
    assert!(page.list.contains(&"@t/data-0".to_owned()));
}

#[test]
fn every_package_reads_back_with_the_lines_its_shipped_files_pull_in() {
    let (_root, root, index) = indexed("closures");
    prepare_orient_map(&root, &index, Some(true), false, crate::resolve::Tsconfig::Auto, &[]).unwrap().expect("an index");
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
    assert!(prepare_orient_map(&root, &index, None, false, crate::resolve::Tsconfig::Auto, &[]).unwrap().unwrap().map.is_some());
    for (directory, _) in packages() {
        std::fs::write(fixture.0.join(directory).join("package.json"), "{}").unwrap();
    }
    std::fs::write(fixture.0.join("package.json"), r#"{"name": "@t/root"}"#).unwrap();
    let prepared = prepare_orient_map(&root, &index, None, false, crate::resolve::Tsconfig::Auto, &[]).unwrap().unwrap();
    assert_eq!((prepared.map.is_none(), prepared.unmade.as_deref()), (true, Some("the root is the only package")));
    let answer = orient_map_page(index.clone(), None).unwrap().expect("the reason, kept beside the index");
    assert_eq!((answer.page.is_none(), answer.layers, answer.unmade.as_deref()), (true, None, Some("the root is the only package")));
    std::fs::remove_file(fixture.0.join("package.json")).unwrap();
    let prepared = prepare_orient_map(&root, &index, None, false, crate::resolve::Tsconfig::Auto, &[]).unwrap().unwrap();
    assert_eq!(prepared.unmade.as_deref(), Some("no manifest names a package"));
}

#[test]
fn the_roles_read_back_with_the_roots_the_config_declares_and_a_changed_declaration_folds_again() {
    let (_root, root, index) = indexed("roles");
    // Only a checkout git lists keeps the state the roles are read from.
    for arguments in [&["init", "-q"][..], &["add", "-A"]] {
        assert!(std::process::Command::new("git").arg("-C").arg(&root).args(arguments).status().unwrap().success());
    }
    let read = |files: &[&str]| crate::orient_map_roles_ask::orient_roles(String::new(), index.clone(), Some("packages/tools".to_owned()), Some(files.iter().map(|file| (*file).to_owned()).collect()), 10, None).unwrap().expect("roles, kept beside the map");
    prepare_orient_map(&root, &index, None, false, crate::resolve::Tsconfig::Auto, &[]).unwrap().expect("an index");
    let answer = read(&["packages/tools/tools2/src/index.ts"]);
    assert!(answer.current);
    assert_eq!((answer.files, answer.loose), (5, 0));
    assert_eq!(answer.asked[0].role.as_deref(), Some("production"));
    // Its own package's computed root, and each member after it, which imports it.
    assert_eq!(answer.asked[0].roots, ["@t/tools-2", "@t/tools-3", "@t/tools-4"]);
    assert!(answer.roots.iter().all(|root| root.from == "graph"));
    // Declared, the root is the config's, and a fold under the old setting is not kept.
    let declared = [crate::entrypoints::Entrypoint { directory: "packages/tools/tools2".to_owned(), patterns: vec!["src/*.ts".to_owned(), "src/*.tsx".to_owned()] }];
    let prepared = prepare_orient_map(&root, &index, None, false, crate::resolve::Tsconfig::Auto, &declared).unwrap().expect("an index");
    assert!(!prepared.kept && prepared.map.is_some());
    let answer = read(&["packages/tools/tools2/src/index.ts", "packages/tools/nowhere.ts"]);
    assert_eq!(answer.asked[0].roots, ["packages/tools/tools2: src/*.ts", "@t/tools-3", "@t/tools-4"]);
    assert_eq!(answer.asked[1].role, None);
    let root = answer.roots.iter().find(|root| root.name == "packages/tools/tools2: src/*.ts").expect("the declared root");
    assert_eq!((root.from.as_str(), root.starts), ("config", 1));
    // A pattern that starts at no file is named, so a mistyped declaration shows.
    let unmatched = answer.roots.iter().find(|root| root.name == "packages/tools/tools2: src/*.tsx").expect("the unmatched pattern");
    assert_eq!((unmatched.starts, unmatched.files), (0, 0));
    // Counted by package, each file is its own package's once, and the sum is the checkout's.
    let packages = crate::orient_map_folders::orient_package_folders(index.clone()).expect("roles, kept beside the map");
    let whole = crate::orient_map_roles_ask::orient_roles(String::new(), index.clone(), None, None, 0, None).unwrap().unwrap();
    for (at, count) in whole.counts.iter().enumerate() {
        assert_eq!(packages.iter().flat_map(|package| &package.folders).map(|folder| folder.counts[at].files).sum::<u32>(), count.files, "{}", count.role);
    }
    let tools = packages.iter().find(|package| package.package == "@t/tools-2").unwrap();
    assert_eq!((tools.folders[0].counts[0].role.as_str(), tools.folders.iter().map(|folder| folder.counts[0].files).sum::<u32>()), ("production", 1));
}

#[path = "orient_map_keep_tests.rs"]
mod keep;

#[path = "orient_map_part_tests.rs"]
mod part;

#[path = "orient_map_maven_tests.rs"]
mod maven;

#[path = "orient_map_unnamed_tests.rs"]
mod unnamed;

#[path = "orient_map_routes_tests.rs"]
mod routes_tests;
