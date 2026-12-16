//! A manifest that gives no name: an application's, which is a package at its
//! folder, and a stub's, which belongs to the package above it.

use super::*;
use crate::package_owners::Ownership;

/// A git checkout holding `manifests` and `files`, none importing another, with its index published.
pub(super) fn checkout(name: &str, manifests: &[(&str, &str)], files: &[&str]) -> (Fixture, String, String) {
    let root = std::env::temp_dir().join(format!("sense-orient-unnamed-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in manifests.iter().copied().chain(files.iter().map(|path| (*path, "export {};\n"))) {
        let file = root.join(path);
        std::fs::create_dir_all(file.parent().unwrap()).unwrap();
        std::fs::write(file, text).unwrap();
    }
    let index = root.join("source-index.bin").to_string_lossy().into_owned();
    let records: Vec<String> = files.iter().map(|file| format!(r#"["{file}", {{"record": {{"file": "{file}", "digest": "{file}"}}, "witnesses": [], "targets": []}}]"#)).collect();
    let document = format!(r#"{{"records": [{}], "parses": [], "deletedRecords": [], "deletedParses": []}}"#, records.join(", "));
    crate::log::publish(&index, &[], &[&merged(&[], &Delta::of(vec![document]).unwrap())], &[]).unwrap();
    let at = root.to_string_lossy().into_owned();
    for arguments in [&["init", "-q"][..], &["add", "-A"]] {
        assert!(std::process::Command::new("git").arg("-C").arg(&at).args(arguments).status().unwrap().success());
    }
    prepare_orient_map(&at, &index, None, false, crate::resolve::Tsconfig::Auto, &[]).unwrap().expect("an index");
    (Fixture(root), at, index)
}

/// The package each of `files` belongs to, as the kept map says.
fn owners(index: &str, files: &[&str]) -> Vec<String> {
    let ownership = Ownership::of(crate::orient_map_state::packages(index).expect("the packages, kept beside the map"));
    files.iter().map(|file| ownership.package_of(file).to_owned()).collect()
}

#[test]
fn a_checkout_whose_only_manifest_has_no_name_has_every_file_sorted() {
    for manifest in [r#"{"private": true, "dependencies": {"next": "15"}}"#, "{}"] {
        let (_fixture, _, index) = checkout("root", &[("package.json", manifest)], &["app/page.tsx", "app/page.test.tsx"]);
        let roles = crate::orient_map_roles_ask::orient_roles(String::new(), index, None, None, 10, None).unwrap().expect("roles, kept beside the map");
        let counts: Vec<(&str, u32)> = roles.counts.iter().map(|count| (count.role.as_str(), count.files)).collect();
        assert_eq!((roles.files, counts), (2, vec![("production", 1), ("test", 1), ("support", 0), ("loose end", 0)]), "{manifest}");
        assert_eq!(roles.roots.iter().map(|root| root.name.as_str()).collect::<Vec<_>>(), ["."]);
    }
}

#[test]
fn two_applications_with_no_name_are_two_packages_each_called_by_its_folder() {
    let manifests = [
        ("package.json", r#"{"name": "shop", "private": true}"#),
        ("apps/web/package.json", r#"{"dependencies": {"next": "15"}}"#),
        ("apps/admin/package.json", r#"{"name": "", "scripts": {"dev": "vite"}}"#),
    ];
    let files = ["apps/web/page.tsx", "apps/admin/main.ts", "tools/release.ts"];
    let (_fixture, _, index) = checkout("two", &manifests, &files);
    assert_eq!(owners(&index, &files), ["./apps/web", "./apps/admin", "shop"]);
    let listed = crate::orient_map_layers::orient_layers(index).unwrap().unwrap().packages.expect("a folded map");
    assert_eq!(listed.iter().map(|package| package.package.as_str()).filter(|name| name.starts_with('.')).collect::<Vec<_>>(), ["./apps/admin", "./apps/web"]);
}

#[test]
fn a_manifest_that_only_marks_a_folder_belongs_to_the_package_above_it() {
    let manifests = [
        ("packages/kit/package.json", r#"{"name": "@t/kit"}"#),
        ("packages/kit/src/esm/package.json", r#"{"type": "module", "sideEffects": false}"#),
        ("packages/kit/src/cjs/package.json", r#"{"type": "commonjs", "main": "index.js", "dependencies": {}}"#),
    ];
    let files = ["packages/kit/src/esm/index.ts", "packages/kit/src/cjs/index.ts"];
    let (_fixture, _, index) = checkout("stub", &manifests, &files);
    assert_eq!(owners(&index, &files), ["@t/kit", "@t/kit"]);
}

#[test]
fn a_module_a_pom_names_keeps_its_name_beside_a_manifest_that_gives_none() {
    let manifests = [
        ("app/package.json", r#"{"devDependencies": {"vite": "7"}}"#),
        ("app/pom.xml", "<project><artifactId>orders</artifactId></project>"),
    ];
    let files = ["app/src/index.ts"];
    let (_fixture, _, index) = checkout("pom", &manifests, &files);
    assert_eq!(owners(&index, &files), ["orders"]);
}

#[test]
fn a_manifest_that_writes_its_scripts_twice_is_read_as_npm_reads_it() {
    let manifests = [("kit/package.json", r#"{"name": "@t/kit", "scripts": {}, "scripts": {"dev": "vite"}}"#), ("app/package.json", r#"{"scripts": {}, "scripts": {"dev": "vite"}}"#)];
    let files = ["kit/index.ts", "app/index.ts"];
    let (_fixture, _, index) = checkout("twice", &manifests, &files);
    assert_eq!(owners(&index, &files), ["@t/kit", "./app"]);
}

#[test]
fn a_workspace_root_with_no_name_lists_its_packages_and_is_none_itself() {
    let listed = r#"{"private": true, "workspaces": ["packages/*"], "scripts": {"build": "tsc"}}"#;
    let pnpm = [("package.json", r#"{"private": true, "scripts": {"build": "tsc"}}"#), ("pnpm-workspace.yaml", "packages:\n  - packages/*\n")];
    let kit = ("packages/kit/package.json", r#"{"name": "@t/kit"}"#);
    let files = ["packages/kit/index.ts", "tools/release.ts"];
    for (name, manifests) in [("npm", vec![("package.json", listed), kit]), ("pnpm", vec![pnpm[0], pnpm[1], kit])] {
        let (_fixture, _, index) = checkout(name, &manifests, &files);
        assert_eq!(owners(&index, &files), ["@t/kit", ""], "{name}");
    }
    // A pnpm file of settings alone lists nothing.
    let (_fixture, _, index) = checkout("pnpm-settings", &[pnpm[0], ("pnpm-workspace.yaml", "nodeLinker: hoisted\n")], &["page.ts"]);
    assert_eq!(owners(&index, &["page.ts"]), ["."]);
}

#[test]
fn a_manifest_that_writes_a_field_twice_is_still_its_package() {
    let manifests = [("package.json", r#"{"name": "shop"}"#), ("apps/web/package.json", r#"{"name": "web", "dependencies": {}, "dependencies": {"next": "15"}}"#)];
    let files = ["apps/web/page.tsx", "main.ts"];
    let (_fixture, _, index) = checkout("dependencies-twice", &manifests, &files);
    assert_eq!(owners(&index, &files), ["web", "shop"]);
}
