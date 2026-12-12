//! Manifest entries and the source files their closures retain.
use std::path::PathBuf;

use crate::compact::Layer;
use crate::generation::Delta;
use crate::graph_index::merged;
use crate::index_chain::read_chain;
use crate::orient_map_read::{read, Read};

struct Fixture(PathBuf);

impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

/// Each file with its text, and the files its requests resolved to.
const FILES: &[(&str, &str, &[&str])] = &[
    ("package.json", r#"{"private": true}"#, &[]),
    // Offered through its build's output, which is read as the source it is emitted from.
    ("packages/built/package.json", r#"{"name": "@t/built", "exports": {".": {"types": "./dist/index.d.ts", "default": "./dist/index.js"}}}"#, &[]),
    ("packages/built/tsconfig.json", r#"{"compilerOptions": {"outDir": "./dist", "rootDir": "./src"}}"#, &[]),
    ("packages/built/src/index.ts", "export const make = 1;\n", &[]),
    ("packages/built/src/index.test.ts", "import { make } from './index.ts';\n", &["packages/built/src/index.ts"]),
    // Offers nothing, so its entries are the files its own code never imports.
    ("packages/bare/package.json", r#"{"name": "@t/bare"}"#, &[]),
    ("packages/bare/src/index.ts", "export const make = 1;\n", &[]),
    ("packages/bare/src/index.test.ts", "import { make } from './index.ts';\n", &["packages/bare/src/index.ts"]),
    // A package named for Storybook, holding a directory of its stories' helpers.
    ("packages/storybook/package.json", r#"{"name": "@t/storybook", "main": "src/index.ts", "bin": {"sb": "./src/index.test.ts"}}"#, &[]),
    ("packages/storybook/src/index.ts", "export const make = 1;\n", &[]),
    ("packages/storybook/src/index.test.ts", "import { make } from './index.ts';\n", &["packages/storybook/src/index.ts"]),
    ("packages/storybook/storybook/decorator.ts", "import { make } from '../src/index.ts';\n", &["packages/storybook/src/index.ts"]),
    // A subpath pattern over source: each directory's index is an entry, and a file no entry loads is not in the closure.
    ("packages/patterned/package.json", r#"{"name": "@t/patterned", "exports": {"./*": "./src/*/index.ts"}}"#, &[]),
    ("packages/patterned/src/Foo/helper.ts", "export const make = 1;\n", &[]),
    ("packages/patterned/src/Foo/index.ts", "import { make } from './helper.ts';\n", &["packages/patterned/src/Foo/helper.ts"]),
    ("packages/patterned/src/orphan.ts", "export const make = 1;\n", &[]),
    // A subpath pattern over the build's output, read as the source it is emitted from.
    ("packages/emitted/package.json", r#"{"name": "@t/emitted", "exports": {"./*": {"types": "./dist/*.d.ts", "default": "./dist/*.js"}}}"#, &[]),
    ("packages/emitted/tsconfig.json", r#"{"compilerOptions": {"outDir": "./dist", "rootDir": "./src"}}"#, &[]),
    ("packages/emitted/src/a/b.ts", "export const make = 1;\n", &[]),
    // Offers files a runner's name is on, and what they load ships with them.
    ("packages/runner/package.json", r#"{"name": "@t/runner", "exports": {"./jest": "./src/jest.ts"}}"#, &[]),
    ("packages/runner/src/jest.ts", "import { make } from './jest-environment.ts';\n", &["packages/runner/src/jest-environment.ts"]),
    ("packages/runner/src/jest-environment.ts", "export const make = 1;\n", &[]),
    ("packages/runner/src/jest.test.ts", "import { make } from './jest.ts';\n", &["packages/runner/src/jest.ts"]),
    // A package inside a test's fixtures offers its file to the test, not to a consumer.
    ("packages/runner/src/__fixtures__/pkg/package.json", r#"{"name": "@t/fixture", "main": "./index.ts"}"#, &[]),
    ("packages/runner/src/__fixtures__/pkg/index.ts", "export const make = 1;\n", &[]),
    ("packages/shadow/package.json", r#"{"name":"@t/shadow","exports":{"./*":"./src/*/unit.js"}}"#, &[]),
    ("packages/shadow/src/orphan.ts", "import './x/unit.js';\n", &["packages/shadow/src/x/unit.ts"]),
    ("packages/shadow/src/x/unit.js", "export const make = 1;\n", &[]),
    ("packages/shadow/src/x/unit.ts", "export const make = 1;\n", &[]),
];

fn publish(index: &str) {
    let (mut records, mut parses) = (Vec::new(), Vec::new());
    for (at, (file, _, targets)) in FILES.iter().enumerate().filter(|(_, (file, _, _))| file.ends_with(".ts") || file.ends_with(".js")) {
        let digest = format!("d{at}");
        let quoted: Vec<String> = targets.iter().map(|target| format!("\"{target}\"")).collect();
        records.push(format!(
            r#"["{file}", {{"record": {{"file": "{file}", "digest": "{digest}"}}, "witnesses": [], "targets": [{}]}}]"#,
            quoted.join(", ")
        ));
        let requests: Vec<String> = targets
            .iter()
            .map(|_| r#"{"value": "./index.ts", "kind": "imports", "line": 1, "bindings": [{"imported": "make", "local": "make", "type": false, "line": 1}]}"#.to_owned())
            .collect();
        // Keyed the way the scan keys a parse, which a test file's name changes.
        let way = crate::index::way(file).replace('\0', "\\u0000");
        parses.push(format!(r#"["{digest}\u0000{way}", {{"requests": [{}], "size": {{"bytes": 30, "lines": 1}}}}]"#, requests.join(", ")));
    }
    let document = format!(r#"{{"records": [{}], "parses": [{}], "deletedRecords": [], "deletedParses": []}}"#, records.join(", "), parses.join(", "));
    let segment = merged(&[], &Delta::of(vec![document]).unwrap());
    crate::log::publish(index, &[], &[&segment], &[]).unwrap();
}

fn folded(name: &str) -> (Fixture, Read) {
    folded_marked(name, &[])
}

fn folded_marked(name: &str, marks: &[&str]) -> (Fixture, Read) {
    let root = std::env::temp_dir().join(format!("sense-orient-entries-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    for (path, text, _) in FILES {
        let file = root.join(path);
        std::fs::create_dir_all(file.parent().unwrap()).unwrap();
        std::fs::write(file, text).unwrap();
    }
    let index = root.join("source-index.bin").to_string_lossy().into_owned();
    publish(&index);
    let chain = read_chain(&index).unwrap().expect("a published chain");
    let layers: Vec<Layer> = chain.segments.iter().map(|bytes| Layer::open(bytes).unwrap()).collect();
    let mut paths: Vec<String> = FILES.iter().map(|(path, _, _)| (*path).to_owned()).collect();
    paths.sort_by(|a, b| crate::order::code_unit(a, b));
    let read = read(&root.to_string_lossy(), &layers, Some(&paths), &crate::orient_map_inputs::Notes::new(&root, false, None, crate::resolve::Tsconfig::Auto), || {
        marks.iter().map(|path| (*path).to_owned()).collect()
    }, &[]);
    (Fixture(root), read)
}

/// A package's closure lines and files, whether its manifest offered nothing,
/// and the files of it read as shipped.
fn package(read: &Read, name: &str) -> (u64, u32, bool, Vec<String>) {
    let at = read.packages.iter().position(|package| package.name == name).unwrap();
    let directory = format!("{}/", read.packages[at].directory);
    let shipped = read.shipped.iter().filter(|file| file.starts_with(&directory)).cloned().collect();
    (read.closures[at].lines, read.closures[at].files, read.undeclared[at], shipped)
}

#[test]
fn a_file_its_manifest_offers_is_shipped_though_its_own_test_imports_it() {
    let (_root, read) = folded("offered");
    assert_eq!(package(&read, "@t/built"), (1, 1, false, vec!["packages/built/src/index.ts".to_owned()]));
}

#[test]
fn a_manifest_that_offers_nothing_starts_at_the_files_nothing_of_its_own_ships_imports_and_says_so() {
    let (_root, read) = folded("undeclared");
    // Its own test importing the file is the file under test, not a reason it is no entry.
    assert_eq!(package(&read, "@t/bare"), (1, 1, true, vec!["packages/bare/src/index.ts".to_owned()]));
}

#[test]
fn a_package_named_storybook_ships_and_its_own_storybook_directory_does_not() {
    let (_root, read) = folded("storybook");
    // A file its manifest offers as a `bin` ships whatever its name says.
    let shipped = ["packages/storybook/src/index.test.ts", "packages/storybook/src/index.ts"];
    assert_eq!(package(&read, "@t/storybook"), (2, 2, false, shipped.map(str::to_owned).to_vec()));
}

#[test]
fn a_file_its_manifest_offers_ships_with_what_it_loads_though_a_runner_is_named_on_both() {
    let (_root, read) = folded("runner");
    let shipped = ["packages/runner/src/jest-environment.ts", "packages/runner/src/jest.ts"];
    assert_eq!(package(&read, "@t/runner"), (2, 2, false, shipped.map(str::to_owned).to_vec()));
}

#[test]
fn a_package_inside_a_tests_fixtures_ships_nothing_its_manifest_offers() {
    let (_root, read) = folded("fixture");
    assert_eq!(package(&read, "@t/fixture"), (0, 0, true, Vec::new()));
}

#[test]
fn a_subpath_pattern_offers_every_file_a_substitution_reaches() {
    let (_root, read) = folded("patterned");
    let shipped = ["packages/patterned/src/Foo/helper.ts", "packages/patterned/src/Foo/index.ts", "packages/patterned/src/orphan.ts"];
    // The closure starts at the one index and loads its helper; the file nothing loads is left out of it.
    assert_eq!(package(&read, "@t/patterned"), (2, 2, false, shipped.map(str::to_owned).to_vec()));
    assert_eq!(package(&read, "@t/emitted"), (1, 1, false, vec!["packages/emitted/src/a/b.ts".to_owned()]));
}

#[test]
fn generated_entries_keep_filtered_positions_extension_precedence_and_fallback_roots() {
    let marked = [
        "packages/bare/src/index.ts",
        "packages/built/src/index.ts",
        "packages/emitted/src/a/b.ts",
        "packages/patterned/src/Foo/helper.ts",
        "packages/shadow/src/x/unit.ts",
    ];
    let (_root, read) = folded_marked("generated", &marked);
    for name in ["@t/bare", "@t/built", "@t/emitted"] {
        assert_eq!(package(&read, name), (0, 0, true, Vec::new()), "{name}");
    }
    let patterned = ["packages/patterned/src/Foo/index.ts", "packages/patterned/src/orphan.ts"];
    assert_eq!(package(&read, "@t/patterned"), (1, 1, false, patterned.map(str::to_owned).to_vec()));
    let shadow = ["packages/shadow/src/orphan.ts", "packages/shadow/src/x/unit.js"];
    assert_eq!(package(&read, "@t/shadow"), (2, 2, true, shadow.map(str::to_owned).to_vec()));
    for name in ["@t/patterned", "@t/shadow"] {
        let at = read.packages.iter().position(|package| package.name == name).unwrap();
        assert_eq!(read.closures[at].unsized_files, 1, "{name}");
    }
    assert!(read.shipped.iter().all(|path| !marked.contains(&path.as_str())));
}

#[test]
fn a_wildcard_through_a_directory_symlink_keeps_the_counted_source_entry() {
    let root = std::env::temp_dir().join(format!("sense-orient-linked-pattern-{}", std::process::id()));
    std::fs::create_dir_all(root.join("src")).unwrap();
    let fixture = Fixture(root.clone());
    std::fs::write(root.join("package.json"), r#"{"name":"linked"}"#).unwrap();
    std::fs::write(root.join("src/entry.ts"), "export const value = 1;").unwrap();
    std::os::unix::fs::symlink("src", root.join("linked")).unwrap();
    let package = crate::package_owners::Package { directory: String::new(), name: "linked".to_owned(), depends: Vec::new(), develops: Vec::new(), offers: vec!["./linked/*.ts".to_owned()] };
    let counted = std::collections::HashMap::from([("src/entry.ts", 0)]);
    let notes = crate::orient_map_inputs::Notes::new(&fixture.0, false, None, crate::resolve::Tsconfig::Auto);
    let declared = super::declared(&fixture.0.to_string_lossy(), &[&package], &counted, &[0], &notes, |_| true);
    assert_eq!(declared.into_iter().map(|declared| declared.unwrap().entries).collect::<Vec<_>>(), vec![vec![0]]);
}

#[test]
fn a_wildcard_keeps_a_directory_symlink_inside_its_substitution() {
    let root = std::env::temp_dir().join(format!("sense-orient-inner-link-{}", std::process::id()));
    std::fs::create_dir_all(root.join("src")).unwrap();
    std::fs::create_dir_all(root.join("links")).unwrap();
    let fixture = Fixture(root.clone());
    std::fs::write(root.join("package.json"), r#"{"name":"linked"}"#).unwrap();
    std::fs::write(root.join("src/entry.ts"), "export const value = 1;").unwrap();
    std::os::unix::fs::symlink("../src", root.join("links/src")).unwrap();
    let package = crate::package_owners::Package { directory: String::new(), name: "linked".to_owned(), depends: Vec::new(), develops: Vec::new(), offers: vec!["./links/*/entry.ts".to_owned()] };
    let counted = std::collections::HashMap::from([("src/entry.ts", 0)]);
    let notes = crate::orient_map_inputs::Notes::new(&fixture.0, false, None, crate::resolve::Tsconfig::Auto);
    let declared = super::declared(&fixture.0.to_string_lossy(), &[&package], &counted, &[0], &notes, |_| true);
    assert_eq!(declared.into_iter().map(|declared| declared.unwrap().entries).collect::<Vec<_>>(), vec![vec![0]]);
}

#[test]
fn a_wildcard_keeps_output_declared_above_its_package() {
    let root = std::env::temp_dir().join(format!("sense-orient-ancestor-output-{}", std::process::id()));
    std::fs::create_dir_all(root.join("packages/a/src")).unwrap();
    let fixture = Fixture(root.clone());
    std::fs::write(root.join("package.json"), r#"{"private":true}"#).unwrap();
    std::fs::write(root.join("tsconfig.json"), r#"{"compilerOptions":{"rootDir":"./packages/a/src","outDir":"./packages/a/dist"}}"#).unwrap();
    std::fs::write(root.join("packages/a/package.json"), r#"{"name":"a"}"#).unwrap();
    std::fs::write(root.join("packages/a/src/foo.ts"), "export const value = 1;").unwrap();
    let package = crate::package_owners::Package { directory: "packages/a".to_owned(), name: "a".to_owned(), depends: Vec::new(), develops: Vec::new(), offers: vec!["./dist/*.js".to_owned()] };
    let counted = std::collections::HashMap::from([("packages/a/src/foo.ts", 0)]);
    let notes = crate::orient_map_inputs::Notes::new(&fixture.0, false, None, crate::resolve::Tsconfig::Auto);
    let declared = super::declared(&fixture.0.to_string_lossy(), &[&package], &counted, &[0], &notes, |_| true);
    assert_eq!(declared.into_iter().map(|declared| declared.unwrap().entries).collect::<Vec<_>>(), vec![vec![0]]);
}

#[test]
fn a_wildcard_keeps_a_root_dirs_redirect_through_a_missing_parent() {
    let root = std::env::temp_dir().join(format!("sense-orient-root-dirs-{}", std::process::id()));
    std::fs::create_dir_all(root.join("src")).unwrap();
    let fixture = Fixture(root.clone());
    std::fs::write(root.join("package.json"), r#"{"name":"redirected"}"#).unwrap();
    std::fs::write(root.join("tsconfig.json"), r#"{"compilerOptions":{"rootDirs":["missing","src"]}}"#).unwrap();
    std::fs::write(root.join("src/foo.ts"), "export const value = 1;").unwrap();
    let package = crate::package_owners::Package { directory: String::new(), name: "redirected".to_owned(), depends: Vec::new(), develops: Vec::new(), offers: vec!["./missing/*.ts".to_owned()] };
    let counted = std::collections::HashMap::from([("src/foo.ts", 0)]);
    let notes = crate::orient_map_inputs::Notes::new(&fixture.0, false, None, crate::resolve::Tsconfig::Named(root.join("tsconfig.json")));
    let declared = super::declared(&fixture.0.to_string_lossy(), &[&package], &counted, &[0], &notes, |_| true);
    assert_eq!(declared.into_iter().map(|declared| declared.unwrap().entries).collect::<Vec<_>>(), vec![vec![0]]);
}

#[test]
fn metadata_only_map_reuse_checks_actual_emitted_entries() {
    let (root, _) = folded("entry-config-reuse");
    let checkout = root.0.to_string_lossy().into_owned();
    let index = root.0.join("source-index.bin").to_string_lossy().into_owned();
    let git = |args: &[&str]| assert!(std::process::Command::new("git").args(args).current_dir(&root.0).status().unwrap().success());
    git(&["init", "-q"]);
    git(&["add", "-A"]);
    let prepare = || crate::orient_map::uncarried(&checkout, &index, None, false, crate::resolve::Tsconfig::Auto, &[]).unwrap().unwrap();
    prepare();
    assert!(prepare().kept);
    let before: serde_json::Value = serde_json::from_slice(&std::fs::read(crate::orient_map::map_path(&index)).unwrap()).unwrap();
    let published = std::fs::read(&index).unwrap();
    let (references, working) = crate::index_chain::manifest_references_of(&published).unwrap();
    let kept: Vec<_> = references.into_iter().map(|reference| crate::log::LogSegment { digest: reference.digest, length: reference.length as i64 }).collect();
    assert!(crate::log::written_same_content(&index, &published, &kept, &[], &[], working).unwrap());
    // Tracked manifests and source facts are identical; this non-source input
    // changes which source file a package's dist entry names.
    std::fs::write(root.0.join("packages/built/tsconfig.json"), r#"{"compilerOptions":{"outDir":"./elsewhere","rootDir":"./src"}}"#).unwrap();
    assert!(!prepare().kept);
    let after: serde_json::Value = serde_json::from_slice(&std::fs::read(crate::orient_map::map_path(&index)).unwrap()).unwrap();
    assert_ne!(before["placed"], after["placed"], "changed entry resolution changes the package's undeclared status");
}
