//! A `tsconfig.json` that fails to load, against a workspace on disk.

use std::collections::HashMap;

use super::{ResolutionKind, Resolvers, Tsconfig};

#[test]
fn a_tsconfig_that_fails_to_load_governs_no_request_from_its_first() {
    let root = std::env::temp_dir().join(format!("sense-failed-tsconfig-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in [
        ("tsconfig.json", r#"{ "extends": "@missing/tsconfig-base/tsconfig.json" }"#),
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
fn alias_candidates_belong_to_the_importers_effective_configuration() {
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
            assert_eq!(resolvers.resolve_from(&root, &from, "@app/missing", None, &requests, &mut Vec::new()), None);
            let mut candidates = resolvers.alias_candidates(&root, &from, "@app/missing", &requests);
            candidates.sort();
            assert_eq!(candidates, if mode == Tsconfig::Off { vec![] } else { vec!["@app/missing", "src/missing"] });
            let mut deep = resolvers.alias_candidates(&root, &from, "@app/deep/x", &requests);
            deep.sort();
            assert_eq!(deep, if mode == Tsconfig::Off { vec![] } else { vec!["@app/deep/x", "special/x"] });
            let mut parent = resolvers.alias_candidates(&root, &from, "@app/../x", &requests);
            parent.sort();
            assert_eq!(parent, if mode == Tsconfig::Off { vec![] } else { vec!["x"] });
            assert!(resolvers.alias_candidates(&root, &from, "./relative", &requests).is_empty());
            assert!(resolvers.alias_candidates(&root, &from, "node:fs", &requests).is_empty());
        }
    }
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn a_tsconfig_that_fails_to_load_still_lets_a_directory_manifest_answer() {
    let root = std::env::temp_dir().join(format!("sense-failed-tsconfig-manifest-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in [
        ("tsconfig.json", r#"{ "extends": "@missing/tsconfig-base/tsconfig.json" }"#),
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
