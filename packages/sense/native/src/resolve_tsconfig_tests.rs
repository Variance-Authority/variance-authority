//! A `tsconfig.json` that fails to load, against a workspace on disk.

use std::collections::HashMap;

use super::{ResolutionKind, Resolvers, Tsconfig};

#[test]
fn a_tsconfig_that_fails_to_load_governs_no_request_from_its_first() {
    let root = std::env::temp_dir().join(format!("sense-failed-tsconfig-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in [
        ("tsconfig.json", r#"{ "extends": "./tsconfig.json" }"#),
        ("src/a.ts", "import './b';\n"),
        ("src/b.ts", "export {};\n"),
    ] {
        std::fs::create_dir_all(root.join(path).parent().unwrap()).unwrap();
        std::fs::write(root.join(path), text).unwrap();
    }
    let root = std::fs::canonicalize(root).unwrap();
    let from = root.join("src/a.ts");
    let listed = HashMap::from([("src/a.ts".to_owned(), 0), ("src/b.ts".to_owned(), 1)]);
    let resolvers = Resolvers::new(Tsconfig::Auto, None);
    let ask = || resolvers.resolve(&root, &from, "./b", Some(&listed));
    assert_eq!([ask(), ask()], [Some("src/b.ts".to_owned()), Some("src/b.ts".to_owned())]);
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn missed_mapped_paths_belong_to_the_importers_effective_configuration() {
    let root = std::env::temp_dir().join(format!("sense-scoped-aliases-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let write = |file: &str, text: &str| {
        std::fs::create_dir_all(root.join(file).parent().unwrap()).unwrap();
        std::fs::write(root.join(file), text).unwrap();
    };
    write("config/base.json", r#"{"compilerOptions":{"baseUrl":"..","paths":{"@app/*":["src/*"],"@app/deep/*":["special/*"]}}}"#);
    write("tsconfig.json", r#"{"extends":"./config/base.json"}"#);
    write("src/a.ts", "import '@app/missing';");
    write("src/b.ts", "import '@app/missing';");
    for index in 0..32 {
        write(&format!("unrelated-{index}/tsconfig.json"), r#"{"compilerOptions":{"baseUrl":".","paths":{"@app/*":["other/*"]}}}"#);
    }
    let root = std::fs::canonicalize(&root).unwrap();
    for mode in [Tsconfig::Auto, Tsconfig::Named(root.join("tsconfig.json")), Tsconfig::Off] {
        let resolvers = Resolvers::new(mode.clone(), Some(vec!["import".into()]));
        for file in ["src/a.ts", "src/b.ts"] {
            let from = root.join(file);
            let requests = ResolutionKind::Type.for_file();
            // Misses and shared answer-cache hits retain the same candidates.
            let tried = |request: &str| {
                let mut candidates = Vec::new();
                assert_eq!(resolvers.resolve_from(&root, &from, request, None, &requests, &mut candidates), None);
                let mut again = Vec::new();
                resolvers.resolve_from(&root, &from, request, None, &requests, &mut again);
                assert_eq!(again, candidates);
                candidates
            };
            let configured = mode != Tsconfig::Off;
            for (request, mapped) in [("@app/missing", "src/missing"), ("@app/missing", "@app/missing"), ("@app/deep/x", "special/x"), ("@app/deep/x", "@app/deep/x"), ("@app/../x", "x")] {
                let candidates = tried(request);
                assert_eq!(candidates.iter().any(|path| path.as_str() == mapped || path.starts_with(&format!("{mapped}."))), configured, "{file} {request} {mapped}: {candidates:?}");
                assert!(!candidates.iter().any(|path| path.starts_with("unrelated-") || path.starts_with("other/")), "{candidates:?}");
            }
        }
    }
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn a_tsconfig_that_fails_to_load_still_lets_a_directory_manifest_answer() {
    let root = std::env::temp_dir().join(format!("sense-failed-tsconfig-manifest-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in [
        ("tsconfig.json", r#"{ "extends": "./tsconfig.json" }"#),
        ("src/a.ts", "import './kit';\n"),
        ("src/kit/package.json", r#"{ "main": "entry" }"#),
        ("src/kit/entry.ts", "export {};\n"),
    ] {
        std::fs::create_dir_all(root.join(path).parent().unwrap()).unwrap();
        std::fs::write(root.join(path), text).unwrap();
    }
    let root = std::fs::canonicalize(root).unwrap();
    let from = root.join("src/a.ts");
    let listed = HashMap::from([("src/a.ts".to_owned(), 0), ("src/kit/package.json".to_owned(), 1), ("src/kit/entry.ts".to_owned(), 2)]);
    let resolvers = Resolvers::new(Tsconfig::Named(root.join("tsconfig.json")), None);
    let requests = ResolutionKind::Runtime.for_file();
    let answer = resolvers.resolve_from(&root, &from, "./kit", Some(&listed), &requests, &mut Vec::new());
    assert_eq!(answer, Some("src/kit/entry.ts".to_owned()));
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn a_relative_request_witnesses_a_root_dir_under_build_that_git_could_list() {
    let root = std::env::temp_dir().join(format!("sense-root-dirs-build-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in [
        ("tsconfig.json", r#"{ "compilerOptions": { "rootDirs": [".", "build", "fallback"] } }"#),
        ("a.ts", "import './thing';\n"),
        ("fallback/thing.ts", "export {};\n"),
    ] {
        std::fs::create_dir_all(root.join(path).parent().unwrap()).unwrap();
        std::fs::write(root.join(path), text).unwrap();
    }
    let root = std::fs::canonicalize(root).unwrap();
    let from = root.join("a.ts");
    let listed = HashMap::from([("a.ts".to_owned(), 0), ("fallback/thing.ts".to_owned(), 1), ("tsconfig.json".to_owned(), 2)]);
    let resolvers = Resolvers::new(Tsconfig::Named(root.join("tsconfig.json")), None);
    let requests = ResolutionKind::Runtime.for_file();
    let mut candidates = Vec::new();
    let answer = resolvers.resolve_from(&root, &from, "./thing", Some(&listed), &requests, &mut candidates);
    assert_eq!(answer, Some("fallback/thing.ts".to_owned()));
    assert!(candidates.iter().any(|path| path == "build/thing.ts"), "{candidates:?}");
    let _ = std::fs::remove_dir_all(&root);
}

/// Resolves `@app/util` and `@base/util` from `src/a.ts` as `kind` under `config`, with `more` files beside it.
fn aliased(name: &str, kind: ResolutionKind, config: &str, more: &[(&str, &str)]) -> [Option<String>; 2] {
    let root = std::env::temp_dir().join(format!("sense-absent-base-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let files = [("tsconfig.json", config), ("src/a.ts", ""), ("src/util.ts", ""), ("lib/util.ts", ""), ("config/lib/util.ts", "")];
    for (path, text) in files.iter().chain(more) {
        std::fs::create_dir_all(root.join(path).parent().unwrap()).unwrap();
        std::fs::write(root.join(path), text).unwrap();
    }
    let root = std::fs::canonicalize(root).unwrap();
    let listed = files.iter().chain(more).enumerate().map(|(at, (path, _))| ((*path).to_owned(), at as u32)).collect::<HashMap<_, _>>();
    let resolvers = Resolvers::new(Tsconfig::Auto, None);
    let answers = ["@app/util", "@base/util"].map(|request| resolvers.resolve_from(&root, &root.join("src/a.ts"), request, Some(&listed), &kind.for_file(), &mut Vec::new()));
    let _ = std::fs::remove_dir_all(&root);
    answers
}

const OWN: &str = r#""compilerOptions": { "paths": { "@app/*": ["./src/*"] } }"#;
const TRACKED: (&str, &str) = ("config/tracked.json", r#"{ "compilerOptions": { "paths": { "@base/*": ["./lib/*"] } } }"#);

#[test]
fn a_base_that_is_not_there_leaves_the_configs_own_paths() {
    for (name, extends) in [
        ("package", r#""@missing/base/tsconfig.json""#),
        ("relative", r#""./.generated/tsconfig.json""#),
        ("import", r##""#missing""##),
        ("list", r#"["./config/tracked.json", "@missing/base/tsconfig.json"]"#),
        ("nested", r#""./config/nested.json""#),
    ] {
        let nested = ("config/nested.json", r#"{ "extends": "@missing/base/tsconfig.json" }"#);
        let answers = aliased(name, ResolutionKind::Runtime, &format!(r#"{{ "extends": {extends}, {OWN} }}"#), &[TRACKED, nested]);
        assert_eq!(answers, [Some("src/util.ts".to_owned()), None], "{name}");
    }
}

#[test]
fn the_bases_beside_one_that_is_not_there_apply_in_their_order() {
    let later = ("config/later.json", r#"{ "compilerOptions": { "paths": { "@base/*": ["../lib/*"] } } }"#);
    for (name, extends, base) in [
        ("missing-last", r#"["./config/tracked.json", "@missing/base"]"#, "config/lib/util.ts"),
        ("missing-first", r#"["@missing/base", "./config/tracked.json"]"#, "config/lib/util.ts"),
        ("missing-between", r#"["./config/tracked.json", "@missing/base", "./config/later.json"]"#, "lib/util.ts"),
    ] {
        let answers = aliased(name, ResolutionKind::Runtime, &format!(r#"{{ "extends": {extends} }}"#), &[TRACKED, later]);
        assert_eq!(answers, [None, Some(base.to_owned())], "{name}");
    }
}

#[test]
fn a_project_reached_by_reference_keeps_its_own_paths_without_its_base() {
    let project = ("tsconfig.app.json", r#"{ "extends": "@missing/base", "include": ["src"], "compilerOptions": { "paths": { "@app/*": ["./src/*"] } } }"#);
    let answers = aliased("reference", ResolutionKind::Type, r#"{ "files": [], "references": [{ "path": "./tsconfig.app.json" }] }"#, &[project]);
    assert_eq!(answers, [Some("src/util.ts".to_owned()), None]);
}

#[test]
fn a_config_that_cannot_load_still_maps_nothing() {
    for (name, extends) in [
        ("circular", "./tsconfig.json"),
        ("circular-base", "./config/circular.json"),
        ("unparsable", "./config/broken.json"),
        ("empty", ""),
    ] {
        let more = [("config/circular.json", r#"{ "extends": "../tsconfig.json" }"#), ("config/broken.json", "{ nope")];
        let answers = aliased(name, ResolutionKind::Runtime, &format!(r#"{{ "extends": ["{extends}", "@missing/base"], {OWN} }}"#), &more);
        assert_eq!(answers, [None, None], "{name}");
    }
}

#[test]
fn a_target_that_needs_the_base_url_of_a_missing_base_reaches_no_file() {
    // Only a `baseUrl` gives `lib/*` a directory, and the missing base may set one: `lib/util.ts` is a guess.
    let config = |extends: &str, targets: &str| {
        format!(r#"{{ "extends": {extends}, "compilerOptions": {{ "paths": {{ "@app/*": {targets}, "*": ["./lib/*"] }} }} }}"#)
    };
    let based = ("config/based.json", r#"{ "compilerOptions": { "baseUrl": "." } }"#);
    for (name, extends, targets, app) in [
        ("bare", r#""@missing/base""#, r#"["lib/*"]"#, None),
        // The unknown target comes first, so the one after it may not be the answer.
        ("bare-first", r#""@missing/base""#, r#"["lib/*", "./src/*"]"#, None),
        ("bare-last", r#""@missing/base""#, r#"["./src/*", "lib/*"]"#, Some("src/util.ts")),
        ("known", r#"["@missing/base", "./config/based.json"]"#, r#"["lib/*"]"#, Some("config/lib/util.ts")),
        ("template", r#""@missing/base""#, r#"["${configDir}/src/*"]"#, Some("src/util.ts")),
        ("no-base", "[]", r#"["lib/*"]"#, Some("lib/util.ts")),
    ] {
        let answers = aliased(name, ResolutionKind::Runtime, &config(extends, targets), &[based]);
        assert_eq!(answers[0].as_deref(), app, "{name}");
    }
}
