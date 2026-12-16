//! A Maven multi-module build: each `pom.xml` naming an `artifactId` of its
//! own is a package at its directory, as a named `package.json` is.

use super::*;
use crate::package_owners::{package, Ownership};

const PARENT: &str = "<parent><groupId>org.example</groupId><artifactId>shop</artifactId><version>1</version></parent>";
const LIB: &str = "lib/src/main/java/org/example/lib/Pricing.java";
const APP: &str = "app/src/main/java/org/example/app/OrderHandler.java";

fn pom(own: &str) -> String {
    format!("<?xml version=\"1.0\"?>\n<project xmlns=\"http://maven.apache.org/POM/4.0.0\">\n  {PARENT}\n  <!-- <artifactId>commented</artifactId> -->\n  <artifactId>{own}</artifactId>\n  <dependencies><dependency><artifactId>lib</artifactId></dependency></dependencies>\n</project>\n")
}

/// The aggregator at the root, a module per directory, and a Java file in
/// each, `OrderHandler` importing `Pricing`; its index published beside it.
fn modules(name: &str) -> (Fixture, String, String) {
    reaching(name, "imports")
}

/// The two modules, where the index stored `app`'s edge to `lib`'s class as `kind`.
fn reaching(name: &str, kind: &str) -> (Fixture, String, String) {
    let root = std::env::temp_dir().join(format!("sense-orient-maven-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let write = |path: &str, text: &str| {
        let file = root.join(path);
        std::fs::create_dir_all(file.parent().unwrap()).unwrap();
        std::fs::write(file, text).unwrap();
    };
    write("pom.xml", "<project><groupId>org.example</groupId><artifactId>shop</artifactId><packaging>pom</packaging><modules><module>lib</module><module>app</module></modules></project>\n");
    write("lib/pom.xml", &pom("lib"));
    write("app/pom.xml", &pom("app"));
    write(LIB, "package org.example.lib;\npublic class Pricing {}\n");
    write(APP, "package org.example.app;\nimport org.example.lib.Pricing;\nclass OrderHandler { Pricing pricing; }\n");
    let index = root.join("source-index.bin").to_string_lossy().into_owned();
    let records = [
        format!(r#"["{LIB}", {{"record": {{"file": "{LIB}", "digest": "lib"}}, "witnesses": [], "targets": []}}]"#),
        format!(r#"["{APP}", {{"record": {{"file": "{APP}", "digest": "app", "edges": [{{"to": "{LIB}", "kind": "{kind}"}}]}}, "witnesses": [], "targets": ["{LIB}"]}}]"#),
    ];
    let parses = [
        r#"["lib\u0000.java\u0000+", {"requests": [], "size": {"bytes": 50, "lines": 2}}]"#.to_owned(),
        r#"["app\u0000.java\u0000+", {"requests": [{"value": "org.example.lib.Pricing", "kind": "imports", "line": 2, "bindings": [{"imported": "Pricing", "local": "Pricing", "type": false, "line": 2}]}], "size": {"bytes": 90, "lines": 3}}]"#.to_owned(),
    ];
    let document = format!(r#"{{"records": [{}], "parses": [{}], "deletedRecords": [], "deletedParses": []}}"#, records.join(", "), parses.join(", "));
    let segment = merged(&[], &Delta::of(vec![document]).unwrap());
    crate::log::publish(&index, &[], &[&segment], &[]).unwrap();
    let at = root.to_string_lossy().into_owned();
    (Fixture(root), at, index)
}

/// The checkout listed by git, as `variance index` lists it.
fn listed(root: &str) -> crate::GitTree {
    for arguments in [&["init", "-q"][..], &["add", "-A"]] {
        assert!(std::process::Command::new("git").arg("-C").arg(root).args(arguments).status().unwrap().success());
    }
    crate::git_tree(root.to_owned()).unwrap()
}

/// A file beside the aggregator, in no module.
const ROOT: &str = "tools/Release.java";

/// Each package the map read, `(directory, name)`, and the package of each Java file.
fn read_back(index: &str) -> (Vec<(String, String)>, [String; 3]) {
    let packages = crate::orient_map_state::packages(index).expect("the packages, kept beside the map");
    let mut named: Vec<(String, String)> = packages.iter().map(|package| (package.directory.clone(), package.name.clone())).collect();
    named.sort();
    let ownership = Ownership::of(packages);
    (named, [LIB, APP, ROOT].map(|path| ownership.package_of(path).to_owned()))
}

fn pairs(rows: &[(&str, &str)]) -> Vec<(String, String)> {
    rows.iter().map(|(directory, name)| ((*directory).to_owned(), (*name).to_owned())).collect()
}

#[test]
fn each_module_a_pom_names_is_a_package_at_its_directory_and_holds_its_files() {
    let (_fixture, root, index) = modules("folded");
    let prepared = carried(&listed(&root), &root, &index).unwrap().unwrap();
    assert_eq!(prepared.unmade, None);
    assert!(prepared.map.is_some());
    let (packages, owners) = read_back(&index);
    // The aggregator builds no code of its own, so it names no package.
    assert_eq!(packages, pairs(&[("app", "app"), ("lib", "lib")]));
    assert_eq!(owners, ["lib", "app", ""]);
}

#[test]
fn a_module_importing_another_modules_class_is_layered_above_it() {
    let (_fixture, root, index) = modules("layered");
    let prepared = carried(&listed(&root), &root, &index).unwrap().unwrap();
    assert_eq!(prepared.map.expect("a folded map").layers, 2);
    let packages = crate::orient_map_layers::orient_layers(index.clone()).unwrap().unwrap().packages.unwrap();
    let placed: Vec<(&str, u32, &[String])> = packages.iter().map(|package| (package.package.as_str(), package.layer, package.takes.as_slice())).collect();
    // `OrderHandler` imports `Pricing`, so `app` takes `lib` and stands above it.
    assert_eq!(placed, [("app", 2, &["lib".to_owned()][..]), ("lib", 1, &[][..])]);
    // And `lib` is taken for the class a Java file of `app` imports.
    let chain = read_chain(&index).unwrap().expect("a published chain");
    let layers: Vec<Layer> = chain.segments.iter().map(|bytes| Layer::open(bytes).unwrap()).collect();
    let notes = crate::orient_map_inputs::Notes::new(std::path::Path::new(&root), false, None, crate::resolve::Tsconfig::Auto);
    let read = read(&root, &layers, None, &notes, HashSet::new, &[]);
    let lib = read.packages.iter().position(|package| package.name == "lib").expect("lib is read");
    assert_eq!(read.head[lib], ["Pricing"]);
}

#[test]
fn an_edge_the_index_stored_as_an_asset_takes_no_package() {
    // As the index stores a stylesheet's edge (`kind_for`): code reaches it and does not take it.
    let (_fixture, root, index) = reaching("asset", "asset");
    let prepared = carried(&listed(&root), &root, &index).unwrap().unwrap();
    assert_eq!(prepared.map.expect("a folded map").layers, 1);
}

#[test]
fn a_row_moves_when_the_index_stores_its_edge_as_another_kind() {
    // An update that only reclassifies an edge folds the file again, as a full fold would read it.
    let row = |kind: &str| {
        let (_fixture, _root, index) = reaching(&format!("row-{kind}"), kind);
        let chain = read_chain(&index).unwrap().expect("a published chain");
        let layers: Vec<Layer> = chain.segments.iter().map(|bytes| Layer::open(bytes).unwrap()).collect();
        crate::orient_map_rows::row(&layers, APP, true)
    };
    assert_ne!(row("imports"), row("asset"));
}

#[test]
fn outside_git_the_poms_beside_the_indexed_files_are_read() {
    let (_fixture, root, index) = modules("walked");
    let prepared = prepare_orient_map(&root, &index, Some(true), false, crate::resolve::Tsconfig::Auto, &[]).unwrap().unwrap();
    assert!(prepared.walked && prepared.unmade.is_none());
    // The two modules that hold an indexed file; the aggregator holds none.
    assert_eq!(prepared.map.expect("a folded map").packages, 2);
}

#[test]
fn an_artifact_id_edited_moves_the_map_to_the_new_name() {
    let (fixture, root, index) = modules("renamed");
    carried(&listed(&root), &root, &index).unwrap().unwrap();
    std::fs::write(fixture.0.join("app/pom.xml"), pom("storefront")).unwrap();
    let updated = carried(&listed(&root), &root, &index).unwrap().unwrap();
    assert!(!updated.kept);
    assert_eq!(read_back(&index), (pairs(&[("app", "storefront"), ("lib", "lib")]), ["lib".to_owned(), "storefront".to_owned(), String::new()]));
}

#[test]
fn a_pom_is_named_by_its_own_artifact_id_alone() {
    let root = std::path::Path::new("");
    let named = package(root, "app/pom.xml", pom("app").as_bytes()).expect("a named module");
    assert_eq!((named.directory.as_str(), named.name.as_str()), ("app", "app"));
    assert!(named.depends.is_empty() && named.develops.is_empty() && named.offers.is_empty());
    // A parent's, a dependency's or a plugin's artifactId names no package.
    let inherited = format!("<project>{PARENT}<build><plugins><plugin><artifactId>x</artifactId></plugin></plugins></build></project>");
    assert!(package(root, "app/pom.xml", inherited.as_bytes()).is_none());
    // A name the build fills in from a property is not one the file states.
    assert!(package(root, "app/pom.xml", b"<project><artifactId>${name}</artifactId></project>").is_none());
    assert!(package(root, "app/pom.xml", b"<project><artifactId>unclosed").is_none());
    // An aggregator or a parent builds no code, so it names no package.
    assert!(package(root, "pom.xml", b"<project><artifactId>shop</artifactId><packaging>pom</packaging></project>").is_none());
    // A document type declaration does not hide the name.
    let typed = package(root, "app/pom.xml", b"<?xml version=\"1.0\"?>\n<!DOCTYPE project>\n<project><artifactId>app</artifactId></project>");
    assert_eq!(typed.map(|module| module.name), Some("app".to_owned()));
    // A comment inside the element does not cut the name, nor hide a `pom` packaging.
    let commented = package(root, "app/pom.xml", b"<project><artifactId>store<!-- x -->front</artifactId></project>");
    assert_eq!(commented.map(|module| module.name), Some("storefront".to_owned()));
    assert!(package(root, "pom.xml", b"<project><artifactId>shop</artifactId><packaging><!-- x -->pom</packaging></project>").is_none());
}

#[test]
fn a_package_json_that_names_a_package_keeps_its_directory_from_the_pom_beside_it() {
    let root = std::env::temp_dir().join(format!("sense-orient-maven-{}-beside", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in [("ui/package.json", r#"{"name": "@t/ui"}"#), ("ui/pom.xml", "<project><artifactId>ui-module</artifactId></project>"),
        ("build/package.json", r#"{"private": true}"#), ("build/pom.xml", "<project><artifactId>build</artifactId></project>")] {
        std::fs::create_dir_all(root.join(path).parent().unwrap()).unwrap();
        std::fs::write(root.join(path), text).unwrap();
    }
    let _fixture = Fixture(root.clone());
    let paths: Vec<String> = ["build/package.json", "build/pom.xml", "build/x.java", "ui/package.json", "ui/pom.xml", "ui/x.ts"].map(str::to_owned).into();
    let owners = crate::package_owners::owners(&root.to_string_lossy(), &paths);
    let named: Vec<(&str, &str)> = owners.packages.iter().map(|package| (package.directory.as_str(), package.name.as_str())).collect();
    // An unnamed package.json leaves its directory to the pom beside it.
    assert_eq!(named, [("build", "build"), ("ui", "@t/ui")]);
}
