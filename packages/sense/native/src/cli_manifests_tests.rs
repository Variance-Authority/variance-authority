//! What the standalone publisher reads of a member's manifest and tsconfig.
use std::fs;
use std::path::Path;

#[test]
fn a_tsconfig_that_does_not_parse_is_named_unreadable_as_the_typescript_reading_names_it() {
    let temp = tempfile::tempdir().unwrap();
    let root = fs::canonicalize(temp.path()).unwrap();
    fs::write(root.join("package.json"), r#"{"name":"@fx/a","types":"./dist/index.d.ts"}"#).unwrap();
    fs::write(root.join("tsconfig.json"), r#"{ "compilerOptions": "#).unwrap();
    let config = root.join("tsconfig.json");

    let tree = crate::change_tree::disk_tree(root.to_str().unwrap().to_owned(), vec![".".to_owned()]);
    let read = super::read(Path::new(&root), &tree).unwrap();

    let named = |prefix: &str| read.unreadable.iter().any(|row| row.starts_with(&format!("{prefix} — {} is not readable JSON: ", config.display())));
    assert!(named("@fx/a"), "{:?}", read.unreadable);
    assert!(named("@fx/a ."), "{:?}", read.unreadable);
}

/// What the walk resolves a type import of `@fx/a` in `@fx/b` to, under the
/// project that owns it, and what `@fx/a .` is published as opening, where
/// `@fx/a` opens its source under a custom condition and otherwise a build
/// that is not there, and a base both members' configs extend sets that
/// condition, git listing the base or not.
fn walked_and_published(name: &str, base_listed: bool) -> (Option<String>, Vec<String>) {
    use crate::emitted::Emitted;
    use crate::git_fixture::{commit, repository, write};
    use crate::resolve::{ResolutionKind, Resolvers, Tsconfig};
    let ignore: &[u8] = if base_listed { b"" } else { b"/tsconfig.base.json\n" };
    let root = repository(name, &[
        ("package.json", br#"{ "private": true, "workspaces": ["packages/*"] }"#),
        (".gitignore", ignore),
        ("packages/a/package.json", br#"{ "name": "@fx/a", "exports": { ".": { "@fx/source": "./src/index.ts", "types": "./dist/index.d.ts", "default": "./dist/index.js" } } }"#),
        ("packages/a/tsconfig.json", br#"{ "extends": "../../tsconfig.base.json" }"#),
        ("packages/a/src/index.ts", b"export {};\n"),
        ("packages/b/package.json", br#"{ "name": "@fx/b", "private": true }"#),
        ("packages/b/tsconfig.json", br#"{ "extends": "../../tsconfig.base.json" }"#),
        ("packages/b/src/x.ts", b"import type {} from '@fx/a';\n"),
    ]);
    write(&root, "tsconfig.base.json", br#"{ "compilerOptions": { "customConditions": ["@fx/source"] } }"#);
    commit(&root);
    let tree = crate::git_tree::git_tree_for(root.to_str().unwrap().to_owned(), vec![".".to_owned()]).unwrap();
    let walk = Resolvers::over(Tsconfig::Auto, None, Emitted::walked(&root, tree.listing(), &tree.store));
    let walked = walk.resolve_from(&root, &root.join("packages/b/src/x.ts"), "@fx/a", None, &ResolutionKind::Type.for_file(), &mut Vec::new());

    let read = super::read(&root, &tree).unwrap();

    let a = read.packages.iter().find(|package| package.name == "@fx/a").unwrap();
    let published = a.openings.iter().map(|opening| opening.source.clone()).collect();
    let _ = fs::remove_dir_all(&root);
    (walked, published)
}

#[test]
fn a_member_whose_tsconfig_extends_a_base_git_does_not_list_publishes_what_the_walk_resolves() {
    let (walked, published) = walked_and_published("manifests-unlisted-base", false);

    assert_eq!(walked, None);
    assert_eq!(published, Vec::<String>::new());
}

#[test]
fn a_member_whose_tsconfig_extends_a_listed_base_publishes_the_condition_it_sets() {
    let (walked, published) = walked_and_published("manifests-listed-base", true);

    assert_eq!(walked.as_deref(), Some("packages/a/src/index.ts"));
    assert_eq!(published, ["packages/a/src/index.ts"]);
}

#[test]
fn a_sparse_checkout_publishes_from_the_configs_and_sources_it_leaves_out_as_a_full_checkout_does() {
    use crate::git_fixture::{git, repository};
    let root = repository("manifests-sparse", &[
        ("package.json", br#"{ "private": true, "workspaces": ["packages/*"] }"#),
        ("configs/tsconfig.base.json", br#"{ "compilerOptions": { "customConditions": ["@fx/source"] } }"#),
        ("packages/a/package.json", br#"{ "name": "@fx/a", "exports": { ".": { "@fx/source": "./src/index.ts", "types": "./dist/index.d.ts" } } }"#),
        ("packages/a/tsconfig.json", br#"{ "extends": "../../configs/tsconfig.base.json" }"#),
        ("packages/a/src/index.ts", b"export {};\n"),
        ("packages/b/package.json", br#"{ "name": "@fx/b", "private": true }"#),
    ]);
    let published = || {
        let tree = crate::git_tree::git_tree_for(root.to_str().unwrap().to_owned(), vec![".".to_owned()]).unwrap();
        let read = super::read(&root, &tree).unwrap();
        let a = read.packages.iter().find(|package| package.name == "@fx/a").unwrap();
        a.openings.iter().map(|opening| opening.source.clone()).collect::<Vec<_>>()
    };
    assert_eq!(published(), ["packages/a/src/index.ts"]);
    git(&root, &["sparse-checkout", "set", "--cone", "packages/b"]);
    assert!(!root.join("packages/a/src/index.ts").exists() && !root.join("configs/tsconfig.base.json").exists(), "the cone leaves them out");

    let sparse = published();

    let _ = fs::remove_dir_all(&root);
    assert_eq!(sparse, ["packages/a/src/index.ts"]);
}

#[test]
fn a_config_a_sparse_checkout_leaves_out_and_git_cannot_hand_back_is_named_unreadable() {
    use crate::git_fixture::{git, repository};
    let root = repository("manifests-sparse-rewritten", &[
        ("package.json", br#"{ "private": true, "workspaces": ["packages/*"] }"#),
        (".gitattributes", b"configs/*.json ident\n"),
        ("configs/tsconfig.base.json", br#"{ "compilerOptions": { "customConditions": ["@fx/source"] } }"#),
        ("packages/a/package.json", br#"{ "name": "@fx/a", "exports": { ".": { "@fx/source": "./src/index.ts", "types": "./dist/index.d.ts" } } }"#),
        ("packages/a/tsconfig.json", br#"{ "extends": "../../configs/tsconfig.base.json" }"#),
        ("packages/a/src/index.ts", b"export {};\n"),
    ]);
    git(&root, &["sparse-checkout", "set", "--cone", "packages"]);
    assert!(!root.join("configs/tsconfig.base.json").exists(), "the cone leaves the base out");
    let tree = crate::git_tree::git_tree_for(root.to_str().unwrap().to_owned(), vec![".".to_owned()]).unwrap();

    let read = super::read(&root, &tree).unwrap();

    let _ = fs::remove_dir_all(&root);
    let base = root.join("configs/tsconfig.base.json");
    assert!(read.unreadable.iter().any(|row| row.starts_with("@fx/a — ") && row.contains(&base.display().to_string()) && row.contains("ident")), "{:?}", read.unreadable);
}

/// What `@fx/a` opens in `root`, read through git's listing.
fn opened(root: &Path) -> Vec<String> {
    let tree = crate::git_tree::git_tree_for(root.to_str().unwrap().to_owned(), vec![".".to_owned()]).unwrap();
    let read = super::read(root, &tree).unwrap();
    let a = read.packages.iter().find(|package| package.name == "@fx/a").unwrap();
    a.openings.iter().map(|opening| opening.source.clone()).collect()
}

#[test]
fn a_root_dir_above_the_package_that_a_sparse_checkout_leaves_out_maps_to_its_source() {
    use crate::git_fixture::{git, repository};
    let root = repository("manifests-sparse-root-dir", &[
        ("package.json", br#"{ "private": true, "workspaces": ["packages/*"] }"#),
        ("packages/a/package.json", br#"{ "name": "@fx/a", "exports": { ".": { "types": "./dist/index.d.ts" } } }"#),
        ("packages/a/tsconfig.json", br#"{ "compilerOptions": { "outDir": "./dist", "rootDir": "../../shared" } }"#),
        ("shared/index.ts", b"export {};\n"),
    ]);
    assert_eq!(opened(&root), ["shared/index.ts"]);
    git(&root, &["sparse-checkout", "set", "--cone", "packages"]);
    assert!(!root.join("shared/index.ts").exists(), "the cone leaves the source out");

    let sparse = opened(&root);

    let _ = fs::remove_dir_all(&root);
    assert_eq!(sparse, ["shared/index.ts"]);
}

#[test]
fn a_bare_path_to_emitted_javascript_opens_the_source_it_is_compiled_from_built_or_not() {
    use crate::git_fixture::{repository, write};
    let root = repository("manifests-bare-emitted", &[
        ("package.json", br#"{ "private": true, "workspaces": ["packages/*"] }"#),
        (".gitignore", b"dist/\n"),
        ("packages/a/package.json", br#"{ "name": "@fx/a", "exports": { ".": "./dist/index.js", "./view": "./dist/view.js", "./esm": "./dist/esm.mjs", "./gone": "./dist/gone.js" } }"#),
        ("packages/a/tsconfig.json", br#"{ "compilerOptions": { "outDir": "./dist", "rootDir": "./src" } }"#),
        ("packages/a/src/index.ts", b"export {};\n"),
        ("packages/a/src/view.tsx", b"export {};\n"),
        ("packages/a/src/esm.mts", b"export {};\n"),
    ]);
    let unbuilt = opened(&root);
    for emitted in ["index.d.ts", "view.d.ts", "esm.d.mts", "gone.d.ts"] {
        write(&root, &format!("packages/a/dist/{emitted}"), b"export {};\n");
    }

    let built = opened(&root);

    let _ = fs::remove_dir_all(&root);
    let sources = ["packages/a/src/index.ts", "packages/a/src/view.tsx", "packages/a/src/esm.mts"];
    assert_eq!(unbuilt, sources);
    assert_eq!(built, sources);
}

/// Whether a workspace whose one member writes `exports` is handed back.
fn handed_back(name: &str, exports: &str) -> bool {
    use crate::git_fixture::{commit, repository};
    let manifest = format!(r#"{{ "name": "@fx/a", "exports": {exports} }}"#);
    let root = repository(name, &[
        ("package.json", br#"{ "private": true, "workspaces": ["packages/*"] }"#),
        ("packages/a/package.json", manifest.as_bytes()),
        ("packages/a/tsconfig.json", br#"{ "compilerOptions": { "outDir": "./dist", "rootDir": "./src" } }"#),
        ("packages/a/src/index.ts", b"export {};\n"),
    ]);
    commit(&root);
    let tree = crate::git_tree::git_tree_for(root.to_str().unwrap().to_owned(), vec![".".to_owned()]).unwrap();
    let back = super::read(&root, &tree).is_none();
    let _ = fs::remove_dir_all(&root);
    back
}

#[test]
fn a_member_that_opens_a_pattern_is_handed_back_whether_or_not_it_matches_source() {
    assert!(!handed_back("manifests-no-pattern", r#"{ ".": "./dist/index.js" }"#));
    for (name, exports) in [
        ("manifests-pattern-style", r#"{ "./*.css": "./dist/*.css" }"#),
        ("manifests-pattern-emitted", r#"{ "./*": "./dist/*.js" }"#),
        ("manifests-pattern-one-file", r#"{ "./*": "./src/index.ts" }"#),
        ("manifests-pattern-target", r#"{ "./all": "./src/*.ts" }"#),
        ("manifests-pattern-types", r#"{ "./all": { "types": "./dist/*.d.ts" } }"#),
    ] {
        assert!(handed_back(name, exports), "{exports}");
    }
}

/// The subpaths the index and an open workspace each open for the one package at
/// `root`, with the source behind each spelled from the root. `<root>` in a file
/// is that root's absolute path.
fn by_both_callers(name: &str, files: &[(&str, &[u8])]) -> [Vec<(String, String)>; 2] {
    let root = crate::git_fixture::repository(name, files);
    for (path, bytes) in files {
        let text = std::str::from_utf8(bytes).unwrap();
        if text.contains("<root>") {
            crate::git_fixture::write(&root, path, text.replace("<root>", root.to_str().unwrap()).as_bytes());
        }
    }
    let tree = crate::git_tree::git_tree_for(root.to_str().unwrap().to_owned(), vec![".".to_owned()]).unwrap();
    let index = super::read(&root, &tree).unwrap();
    let workspace = crate::workspace_members_napi::open_workspace(root.to_str().unwrap().to_owned(), None).offerings(Vec::new()).unwrap();
    let from_root = |source: &str| Path::new(source).strip_prefix(&root).unwrap().to_str().unwrap().to_owned();
    let indexed = index.packages[0].openings.iter().map(|opening| (opening.subpath.clone(), opening.source.clone())).collect();
    let opened = workspace[0].entrypoints.iter().map(|entry| (entry.subpath.clone(), from_root(&entry.source))).collect();
    let _ = fs::remove_dir_all(&root);
    [indexed, opened]
}

#[test]
fn the_index_and_an_open_workspace_name_the_same_source_behind_each_subpath() {
    let cases: [(&str, &[(&str, &[u8])], &[(&str, &str)]); 6] = [
        ("inherited", &[
            ("package.json", br#"{ "name": "@fx/a", "exports": {
                ".": "./dist/index.js",
                "./typed": { "types": "./dist/typed.d.ts" },
                "./custom": { "@fx/source": "./src/custom.ts", "types": "./dist/custom.d.ts" },
                "./gone": { "types": "./dist/gone.d.ts" }
            } }"#),
            ("tsconfig.json", br#"{ "extends": "./tsconfig.build.json" }"#),
            ("tsconfig.build.json", br#"{ "compilerOptions": { "outDir": "./dist", "rootDir": "./src", "customConditions": ["@fx/source"] } }"#),
            ("src/index.ts", b"export {};\n"),
            ("src/typed.ts", b"export {};\n"),
            ("src/custom.ts", b"export {};\n"),
        ], &[(".", "src/index.ts"), ("./typed", "src/typed.ts"), ("./custom", "src/custom.ts")]),
        ("slash-main", &[
            ("package.json", br#"{ "name": "@fx/a", "main": "/src/index.js" }"#),
            ("src/index.ts", b"export {};\n"),
        ], &[(".", "src/index.ts")]),
        ("slash-export", &[
            ("package.json", br#"{ "name": "@fx/a", "exports": { "./typed": { "types": "/src/typed.ts" } } }"#),
            ("src/typed.ts", b"export {};\n"),
        ], &[("./typed", "src/typed.ts")]),
        ("out-above", &[
            ("package.json", br#"{ "name": "@fx/a", "exports": "./dist/index.js" }"#),
            ("tsconfig.json", br#"{ "compilerOptions": { "outDir": "../dist", "rootDir": "./src" } }"#),
            ("dist/index.d.ts", b"export {};\n"),
            ("src/index.ts", b"export {};\n"),
        ], &[(".", "dist/index.d.ts")]),
        ("out-and-back", &[
            ("package.json", br#"{ "private": true, "workspaces": ["packages/*"] }"#),
            ("packages/a/package.json", br#"{ "name": "@fx/a", "exports": { "./typed": { "types": "./dist/typed.d.ts" } } }"#),
            ("packages/a/tsconfig.json", br#"{ "compilerOptions": { "outDir": "../a/dist", "rootDir": "./src" } }"#),
            ("packages/a/src/typed.ts", b"export {};\n"),
        ], &[("./typed", "packages/a/src/typed.ts")]),
        ("out-absolute", &[
            ("package.json", br#"{ "name": "@fx/a", "exports": { ".": "./dist/index.js", "./typed": { "types": "./dist/typed.d.ts" } } }"#),
            ("tsconfig.json", br#"{ "compilerOptions": { "outDir": "<root>/dist", "rootDir": "<root>/src" } }"#),
            ("src/index.ts", b"export {};\n"),
            ("src/typed.ts", b"export {};\n"),
        ], &[(".", "src/index.ts"), ("./typed", "src/typed.ts")]),
    ];
    for (name, files, expected) in cases {
        let [indexed, opened] = by_both_callers(&format!("manifests-two-callers-{name}"), files);
        let expected: Vec<_> = expected.iter().map(|(subpath, source)| ((*subpath).to_owned(), (*source).to_owned())).collect();
        assert_eq!(indexed, expected, "the index, {name}");
        assert_eq!(opened, expected, "an open workspace, {name}");
    }
}

#[test]
fn a_checkout_lists_its_members_once_for_every_question() {
    let root = crate::git_fixture::repository("manifests-one-listing", &[
        ("package.json", br#"{ "private": true, "workspaces": ["packages/*"] }"#),
        ("packages/a/package.json", br#"{ "name": "@fx/a" }"#),
    ]);
    let open = || crate::workspace_members_napi::open_workspace(root.to_str().unwrap().to_owned(), None);
    let checkout = open();
    assert_eq!(checkout.members().members.len(), 2);
    fs::create_dir_all(root.join("packages/b")).unwrap();
    fs::write(root.join("packages/b/package.json"), r#"{ "name": "@fx/b" }"#).unwrap();
    let names = |checkout: &crate::workspace_members_napi::WorkspaceCheckout| -> Vec<_> {
        checkout.offerings(Vec::new()).unwrap().into_iter().map(|package| package.name).collect()
    };
    assert_eq!(names(&checkout), ["@fx/a"]);
    assert_eq!(names(&open()), ["@fx/a", "@fx/b"]);
    let _ = fs::remove_dir_all(&root);
}
