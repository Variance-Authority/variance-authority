//! The rule, against a workspace on disk and against a listing git would give.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use super::{Emitted, Listing};
use crate::resolve::{Resolvers, Tsconfig};

fn write(root: &Path, files: &[(&str, &str)]) {
    for (path, text) in files {
        let at = root.join(path);
        std::fs::create_dir_all(at.parent().unwrap()).unwrap();
        std::fs::write(at, text).unwrap();
    }
}

fn workspace(name: &str) -> PathBuf {
    let root = std::env::temp_dir().join(format!("sense-emitted-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(&root).unwrap();
    let root = std::fs::canonicalize(root).unwrap();
    write(&root, &[
        ("package.json", r#"{ "private": true, "workspaces": ["packages/*"] }"#),
        ("tsconfig.base.json", r#"{ "compilerOptions": { "outDir": "${configDir}/dist" } }"#),
        ("packages/a/package.json", r#"{ "name": "@s/a" }"#),
        ("packages/a/src/x.ts", "import '@s/b';\n"),
        ("packages/b/package.json", r#"{ "name": "@s/b", "exports": {
            ".": "./dist/index.js", "./sub": "./dist/sub/index.js",
            "./data": "./dist/data.json", "./esm": "./dist/esm/index.js", "./*": "./dist/*.js" } }"#),
        ("packages/b/tsconfig.json", r#"{ "extends": "../../tsconfig.base.json",
            "compilerOptions": { "rootDir": "./src" } }"#),
        ("packages/b/tsconfig.esm.json", r#"{ "compilerOptions": { "outDir": "./dist/esm", "rootDir": "./src" } }"#),
        ("packages/b/src/index.ts", "export {};\n"),
        ("packages/b/src/sub/index.ts", "export {};\n"),
        ("packages/b/src/tool.tsx", "export {};\n"),
        ("packages/b/src/data.json", "{}\n"),
        ("packages/c/package.json", r#"{ "name": "@s/c", "exports": "./dist/index.js" }"#),
        ("packages/c/tsconfig.json", r#"{ "compilerOptions": { "outDir": "./dist" } }"#),
        ("packages/c/src/index.ts", "export {};\n"),
        ("tsconfig.check.json", r#"{ "extends": "./tsconfig.base.json", "compilerOptions": { "noEmit": true } }"#),
        ("packages/d/package.json", r#"{ "name": "@s/d", "exports": "./dist/index.js" }"#),
        ("packages/d/tsconfig.json", r#"{ "extends": "../../tsconfig.check.json",
            "compilerOptions": { "rootDir": "." } }"#),
        ("packages/d/tsconfig.build.json", r#"{ "extends": "../../tsconfig.check.json",
            "compilerOptions": { "noEmit": false, "rootDir": "./src" } }"#),
        ("packages/d/src/index.ts", "export {};\n"),
        ("node_modules/@p/lib/package.json", r#"{ "name": "@p/lib", "exports": "./dist/index.js" }"#),
        ("node_modules/@p/lib/tsconfig.json", r#"{ "compilerOptions": { "outDir": "./dist", "rootDir": "./src" } }"#),
        ("node_modules/@p/lib/dist/index.js", "export {};\n"),
    ]);
    for name in ["b", "c", "d"] {
        std::fs::create_dir_all(root.join("node_modules/@s")).unwrap();
        std::os::unix::fs::symlink(format!("../../packages/{name}"), root.join("node_modules/@s").join(name)).unwrap();
    }
    root
}

fn answers(root: &Path) -> Vec<Option<String>> {
    let resolvers = Resolvers::new(Tsconfig::Auto, None);
    let from = root.join("packages/a/src/x.ts");
    ["@s/b", "@s/b/sub", "@s/b/tool", "@s/b/data", "@s/b/esm", "@s/b/gone", "@s/c", "@s/d"]
        .into_iter()
        .map(|request| resolvers.resolve(root, &from, request, None))
        .collect()
}

#[test]
fn output_answers_from_its_source_built_or_not() {
    let root = workspace("disk");
    let expected: Vec<Option<String>> = [
        Some("packages/b/src/index.ts"),
        Some("packages/b/src/sub/index.ts"),
        Some("packages/b/src/tool.tsx"),
        Some("packages/b/src/data.json"),
        Some("packages/b/src/index.ts"),
        None,
        None,
        Some("packages/d/src/index.ts"),
    ]
    .into_iter()
    .map(|answer| answer.map(str::to_owned))
    .collect();
    assert_eq!(answers(&root), expected, "unbuilt");

    write(&root, &[
        ("packages/b/dist/index.js", "export {};\n"),
        ("packages/b/dist/sub/index.js", "export {};\n"),
        ("packages/b/dist/gone.js", "export {};\n"),
        ("packages/b/dist/package.json", r#"{ "type": "module" }"#),
        ("packages/c/dist/index.js", "export {};\n"),
        ("packages/d/dist/index.js", "export {};\n"),
    ]);
    let mut built = expected.clone();
    built[6] = None;
    assert_eq!(answers(&root), built, "built, with a stale file");

    let from = root.join("packages/a/src/x.ts");
    let published = Resolvers::new(Tsconfig::Auto, None).resolution(&root, &from, "@p/lib", None).map(|found| found.path().to_owned());
    assert_eq!(published, Some(root.join("node_modules/@p/lib/dist/index.js")));
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn a_directory_git_lists_is_read_from_the_listing() {
    let root = workspace("listed");
    // Git lists `packages/b` without its second config, and nothing under
    // `packages/d`, which is then not there, whatever the disk holds. A config
    // git could not hash leaves its directory to the disk.
    let paths = [
        "package.json",
        "tsconfig.base.json",
        "packages/a/package.json",
        "packages/a/src/x.ts",
        "packages/b/package.json",
        "packages/b/tsconfig.json",
        "packages/b/src/index.ts",
    ]
    .map(str::to_owned);
    let answers = |unhashed: &[String]| {
        let regular = vec![true; paths.len()];
        let files = paths.iter().cloned().zip(0..).collect();
        let listing = Listing::of(Arc::new(files), Arc::new(regular), unhashed);
        let resolvers = Resolvers::over(Tsconfig::Auto, None, Emitted::listed(&root, Some(Arc::new(listing))));
        let from = root.join("packages/a/src/x.ts");
        ["@s/b", "@s/b/esm", "@s/d"].map(|request| resolvers.resolve(&root, &from, request, None))
    };
    let b = Some("packages/b/src/index.ts".to_owned());
    assert_eq!(answers(&[]), [b.clone(), None, None]);
    assert_eq!(answers(&["packages/b/tsconfig.esm.json".to_owned()]), [b.clone(), b, None]);
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn a_file_git_does_not_list_is_not_there() {
    let root = workspace("unlisted");
    write(&root, &[("packages/b/src/newdir/index.ts", "export {};\n")]);
    // `tool.tsx` and `sub/index.ts` are on the disk, in a directory git lists,
    // and git lists neither, as it lists no ignored or generated file: the
    // index holds neither, so an import of them reaches nothing. A file git
    // named and could not hash yet is the disk's, and so is what is under it.
    let paths = ["package.json", "packages/b/package.json", "packages/b/src/index.ts"].map(str::to_owned);
    let answers = |unhashed: &[String]| {
        let files = paths.iter().cloned().zip(0..).collect();
        let listing = Listing::of(Arc::new(files), Arc::new(vec![true; paths.len()]), unhashed);
        let resolvers = Resolvers::over(Tsconfig::Auto, None, Emitted::listed(&root, Some(Arc::new(listing))));
        let from = root.join("packages/b/src/index.ts");
        ["./tool", "./sub", "./newdir", "./index", "./gone"].map(|request| resolvers.resolve(&root, &from, request, None))
    };
    let index = Some("packages/b/src/index.ts".to_owned());
    assert_eq!(answers(&[]), [None, None, None, index.clone(), None]);
    let unhashed = ["packages/b/src/tool.tsx".to_owned(), "packages/b/src/newdir/index.ts".to_owned()];
    let found = |path: &str| Some(format!("packages/b/src/{path}"));
    assert_eq!(answers(&unhashed), [found("tool.tsx"), None, found("newdir/index.ts"), index, None]);
    let _ = std::fs::remove_dir_all(&root);
}

/// Every file under `root` but those in `node_modules`, as git lists a
/// checkout that ignores it.
fn listed_without_installs(root: &Path) -> Arc<Listing> {
    fn walk(root: &Path, at: &Path, paths: &mut Vec<String>) {
        for entry in std::fs::read_dir(at).unwrap().map(Result::unwrap) {
            let path = entry.path();
            if entry.file_name() == "node_modules" {
                continue;
            }
            if entry.file_type().unwrap().is_dir() {
                walk(root, &path, paths);
            } else {
                paths.push(path.strip_prefix(root).unwrap().to_string_lossy().into_owned());
            }
        }
    }
    let mut paths = Vec::new();
    walk(root, root, &mut paths);
    let regular = vec![true; paths.len()];
    Arc::new(Listing::of(Arc::new(paths.into_iter().zip(0..).collect()), Arc::new(regular), &[]))
}

#[test]
fn a_member_is_reached_by_its_name_with_or_without_an_install() {
    let root = workspace("members");
    // A third-party tsconfig base is read from the install, which the index
    // does not hold, and the import still reaches the member.
    write(&root, &[
        ("node_modules/@p/base/tsconfig.json", r#"{ "compilerOptions": { "strict": true } }"#),
        ("packages/a/tsconfig.json", r#"{ "extends": "@p/base/tsconfig.json" }"#),
    ]);
    let listing = listed_without_installs(&root);
    let from = root.join("packages/a/src/x.ts");
    let answers = || {
        let seen = Arc::new(crate::publication_inputs::Seen::default());
        let view = Emitted::listed(&root, Some(Arc::clone(&listing))).seeing(Arc::clone(&seen));
        let resolvers = Resolvers::over(Tsconfig::Auto, None, view);
        let answers = ["@s/b", "@s/b/sub", "@s/d", "@p/lib", "@s/gone"].map(|request| resolvers.resolve(&root, &from, request, None));
        let (disk, asked) = seen.taken(&root);
        let lists: Vec<&str> = asked.iter().filter(|asked| asked.question == 'm').map(|asked| asked.path.as_str()).collect();
        assert_eq!(lists, ["", "packages/a"], "the root and the importer's own directory are each asked once");
        let installed: Vec<String> = disk.into_iter().map(|input| input.path)
            .filter(|path| path.contains("node_modules/@s") || path == "packages/c/package.json").collect();
        (answers, installed)
    };
    let found = |path: &str| Some(path.to_owned());
    let expected = [found("packages/b/src/index.ts"), found("packages/b/src/sub/index.ts"), found("packages/d/src/index.ts"), None, None];
    let (installed, read) = answers();
    std::fs::remove_dir_all(root.join("node_modules/@s")).unwrap();
    let (bare, _) = answers();
    let _ = std::fs::remove_dir_all(&root);
    assert_eq!(installed, expected, "installed");
    assert_eq!(read, Vec::<String>::new(), "the install's links are not read");
    assert_eq!(bare, expected, "not installed");
}

#[test]
fn a_member_is_linked_from_the_root_install_alone() {
    use oxc_resolver::FileSystem;
    let root = workspace("rooted");
    // Every importer's walk up its ancestors reaches the root's link, so they
    // share its answers rather than one link of their own each.
    write(&root, &[("packages/a/src/deep/y.ts", "export {};\n")]);
    let view = || Emitted::listed(&root, Some(listed_without_installs(&root)));
    let rooted = view().metadata(&root.join("node_modules/@s/b/package.json")).is_ok_and(|meta| meta.is_file());
    let nested = view().metadata(&root.join("packages/a/node_modules/@s/b")).is_ok();
    let answer = Resolvers::over(Tsconfig::Auto, None, view()).resolve(&root, &root.join("packages/a/src/deep/y.ts"), "@s/b", None);
    let _ = std::fs::remove_dir_all(&root);
    assert!(rooted, "the root's install links the member");
    assert!(!nested, "a member's directory links nothing");
    assert_eq!(answer, Some("packages/b/src/index.ts".to_owned()));
}

#[test]
fn a_workspace_beneath_the_root_links_its_members_beside_it_too() {
    use oxc_resolver::FileSystem;
    // A scan of a workspace whose member list reaches beside it is rooted at
    // the top of the checkout, which declares no workspace of its own.
    let root = std::env::temp_dir().join(format!("sense-emitted-beneath-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(&root).unwrap();
    let root = std::fs::canonicalize(root).unwrap();
    write(&root, &[
        ("app/package.json", r#"{ "private": true, "workspaces": ["packages/*", "../shared"] }"#),
        ("app/packages/a/package.json", r#"{ "name": "@t/a" }"#),
        ("app/packages/a/src/x.ts", "export {};\n"),
        ("app/packages/b/package.json", r#"{ "name": "@t/b" }"#),
        ("app/packages/b/index.ts", "export {};\n"),
        ("shared/package.json", r#"{ "name": "@t/shared" }"#),
        ("shared/index.ts", "export {};\n"),
    ]);
    let view = || Emitted::listed(&root, Some(listed_without_installs(&root)));
    let resolvers = Resolvers::over(Tsconfig::Auto, None, view());
    let answers = ["@t/b", "@t/shared"].map(|request| resolvers.resolve(&root, &root.join("app/packages/a/src/x.ts"), request, None));
    let member = view().metadata(&root.join("app/packages/a/node_modules/@t/b")).is_ok();
    let _ = std::fs::remove_dir_all(&root);
    assert_eq!(answers, [Some("app/packages/b/index.ts".to_owned()), Some("shared/index.ts".to_owned())]);
    assert!(!member, "a member's directory links nothing");
}

#[test]
fn a_config_extended_by_a_member_name_is_read_with_or_without_an_install() {
    let root = workspace("extends");
    // `@s/e` builds `lib` into `dist` only by the config it extends from
    // `@s/cfg`, and `~t` is an alias only by the root's, through a member to
    // a third-party base git does not list, which is not there: the disk
    // finds it, the index does not, installed or not.
    write(&root, &[
        ("tsconfig.json", r#"{ "extends": "@s/cfg/paths.json" }"#),
        ("packages/cfg/paths.json", r#"{ "extends": "@p/alias/tsconfig.json" }"#),
        ("node_modules/@p/alias/tsconfig.json", r#"{ "compilerOptions": { "paths": { "~t/*": ["${configDir}/packages/e/lib/*"] } } }"#),
        ("packages/cfg/package.json", r#"{ "name": "@s/cfg" }"#),
        ("packages/cfg/tsconfig.json", r#"{ "compilerOptions": { "outDir": "${configDir}/dist", "rootDir": "${configDir}/lib" } }"#),
        ("packages/e/package.json", r#"{ "name": "@s/e", "exports": "./dist/index.js" }"#),
        ("packages/e/tsconfig.json", r#"{ "extends": "@s/cfg/tsconfig.json" }"#),
        ("packages/e/lib/index.ts", "export {};\n"),
    ]);
    for name in ["cfg", "e"] {
        std::os::unix::fs::symlink(format!("../../packages/{name}"), root.join("node_modules/@s").join(name)).unwrap();
    }
    let listing = listed_without_installs(&root);
    let from = root.join("packages/a/src/x.ts");
    let disk = ["@s/e", "~t/index"].map(|request| Resolvers::new(Tsconfig::Auto, None).resolve(&root, &from, request, None));
    let answer = || {
        let resolvers = Resolvers::over(Tsconfig::Auto, None, Emitted::listed(&root, Some(Arc::clone(&listing))));
        ["@s/e", "~t/index"].map(|request| resolvers.resolve(&root, &from, request, None))
    };
    let installed = answer();
    std::fs::remove_dir_all(root.join("node_modules/@s")).unwrap();
    let bare = answer();
    let _ = std::fs::remove_dir_all(&root);
    let lib = Some("packages/e/lib/index.ts".to_owned());
    assert_eq!(disk, [lib.clone(), lib.clone()], "the disk, installed");
    let expected = [lib, None];
    assert_eq!(installed, expected, "installed");
    assert_eq!(bare, expected, "not installed");
}

/// APFS opens a name through any canonically equivalent spelling: a file git
/// does not list, stored decomposed, is found through the composed one, as the
/// disk finds it.
#[cfg(target_os = "macos")]
#[test]
fn a_name_the_disk_opens_through_another_unicode_spelling_is_found() {
    let root = workspace("unicode");
    write(&root, &[("packages/b/src/cafe\u{301}.ts", "export {};\n")]);
    let composed = root.join("packages/b/src/caf\u{e9}.ts");
    let paths = ["package.json", "packages/b/package.json", "packages/b/src/index.ts"].map(str::to_owned);
    let files = paths.iter().cloned().zip(0..).collect();
    let listing = Listing::of(Arc::new(files), Arc::new(vec![true; paths.len()]), &[]);
    let resolvers = Resolvers::over(Tsconfig::Auto, None, Emitted::listed(&root, Some(Arc::new(listing))));
    let answer = resolvers.resolve(&root, &root.join("packages/b/src/index.ts"), "./caf\u{e9}", None);
    let disk = std::fs::metadata(&composed).is_ok();
    let _ = std::fs::remove_dir_all(&root);
    assert!(disk, "the disk opens the composed spelling");
    assert!(answer.is_some(), "{answer:?}");
}

#[test]
fn a_path_git_vouches_is_a_file_holds_nothing() {
    let root = workspace("file");
    // A listing no checkout would produce, so the answer shows who gave it:
    // a regular file declares nothing without the disk being asked, and a
    // symbolic link, which git lists as a blob too, is asked of the disk.
    let answer = |regular: bool| {
        let files = HashMap::from([("packages/b".to_owned(), 0), ("tsconfig.base.json".to_owned(), 1)]);
        let listing = Listing::of(Arc::new(files), Arc::new(vec![regular, true]), &[]);
        let resolvers = Resolvers::over(Tsconfig::Auto, None, Emitted::listed(&root, Some(Arc::new(listing))));
        resolvers.resolve(&root, &root.join("packages/a/src/x.ts"), "../../b/dist/index.js", None)
    };
    assert_eq!(answer(true), None);
    assert_eq!(answer(false), Some("packages/b/src/index.ts".to_owned()));
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn an_out_dir_two_levels_inside_another_is_its_own() {
    let root = workspace("nested");
    // `dist/lib/esm` lies inside `dist`, but not directly, and `dist/lib`
    // declares nothing between them.
    write(&root, &[
        ("packages/e/package.json", r#"{ "name": "@s/e", "exports": "./dist/lib/esm/index.js" }"#),
        ("packages/e/tsconfig.json", r#"{ "compilerOptions": { "outDir": "./dist", "rootDir": "./src" } }"#),
        ("packages/e/tsconfig.esm.json", r#"{ "compilerOptions": { "outDir": "./dist/lib/esm", "rootDir": "./src" } }"#),
        ("packages/e/src/index.ts", "export {};\n"),
    ]);
    std::os::unix::fs::symlink("../../packages/e", root.join("node_modules/@s/e")).unwrap();
    let answer = Resolvers::new(Tsconfig::Auto, None).resolve(&root, &root.join("packages/a/src/x.ts"), "@s/e", None);
    assert_eq!(answer, Some("packages/e/src/index.ts".to_owned()));
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn configs_naming_one_out_dir_answer_in_turn() {
    let root = workspace("shared");
    // `f`'s first config mirrors the package root, where no source is, and the
    // one read after it mirrors `src`. `g`'s config writes declarations only,
    // so its code is a bundler's and is read from the disk.
    write(&root, &[
        ("packages/f/package.json", r#"{ "name": "@s/f", "exports": "./dist/index.js" }"#),
        ("packages/f/tsconfig.json", r#"{ "compilerOptions": { "outDir": "./dist", "rootDir": "." } }"#),
        ("packages/f/tsconfig.build.json", r#"{ "extends": "./tsconfig.json", "compilerOptions": { "rootDir": "./src" } }"#),
        ("packages/f/src/index.ts", "export {};\n"),
        ("packages/g/package.json", r#"{ "name": "@s/g", "exports": { ".": "./dist/index.js", "./types": "./dist/index.d.ts" } }"#),
        ("packages/g/tsconfig.json", r#"{ "compilerOptions": { "outDir": "./dist", "rootDir": "./src", "emitDeclarationOnly": true } }"#),
        ("packages/g/src/index.ts", "export {};\n"),
    ]);
    for name in ["f", "g"] {
        std::os::unix::fs::symlink(format!("../../packages/{name}"), root.join("node_modules/@s").join(name)).unwrap();
    }
    let answers = || {
        let from = root.join("packages/a/src/x.ts");
        ["@s/f", "@s/g", "@s/g/types"].map(|request| Resolvers::new(Tsconfig::Auto, None).resolve(&root, &from, request, None))
    };
    let expected = [Some("packages/f/src/index.ts".to_owned()), None, None];
    assert_eq!(answers(), expected, "unbuilt");
    write(&root, &[("packages/g/dist/index.js", "export {};\n")]);
    assert_eq!(answers(), expected, "bundled");
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn a_source_that_links_elsewhere_is_read_where_it_points() {
    let root = workspace("linked");
    // Git lists both paths, the link as a blob, and an import of the output
    // reaches the file an import of the link would.
    write(&root, &[
        ("packages/h/package.json", r#"{ "name": "@s/h", "exports": "./dist/index.js" }"#),
        ("packages/h/tsconfig.json", r#"{ "compilerOptions": { "outDir": "./dist", "rootDir": "./src" } }"#),
        ("shared/h.ts", "export {};\n"),
    ]);
    std::fs::create_dir_all(root.join("packages/h/src")).unwrap();
    std::os::unix::fs::symlink("../../../shared/h.ts", root.join("packages/h/src/index.ts")).unwrap();
    std::os::unix::fs::symlink("../../packages/h", root.join("node_modules/@s/h")).unwrap();
    let known = HashMap::from([("packages/h/src/index.ts".to_owned(), 0), ("shared/h.ts".to_owned(), 1)]);
    let from = root.join("packages/a/src/x.ts");
    let answers = ["@s/h", "../../h/src/index.ts"].map(|request| Resolvers::new(Tsconfig::Auto, None).resolve(&root, &from, request, Some(&known)));
    assert_eq!(answers, [Some("shared/h.ts".to_owned()), Some("shared/h.ts".to_owned())]);
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn a_base_two_packages_extend_is_read_once_in_a_scan() {
    let root = workspace("once");
    // `b` and `i` build through one base. Whoever asks first reads it, and a
    // scan that read it answers the second package from that reading, where a
    // second read would find the base no longer naming an `outDir`.
    write(&root, &[
        ("packages/i/package.json", r#"{ "name": "@s/i", "exports": "./dist/index.js" }"#),
        ("packages/i/tsconfig.json", r#"{ "extends": "../../tsconfig.base.json",
            "compilerOptions": { "rootDir": "./src" } }"#),
        ("packages/i/src/index.ts", "export {};\n"),
    ]);
    std::os::unix::fs::symlink("../../packages/i", root.join("node_modules/@s/i")).unwrap();
    let from = root.join("packages/a/src/x.ts");
    let scan = Resolvers::new(Tsconfig::Auto, None);
    assert_eq!(scan.resolve(&root, &from, "@s/b", None), Some("packages/b/src/index.ts".to_owned()));
    write(&root, &[("tsconfig.base.json", "{}")]);
    assert_eq!(scan.resolve(&root, &from, "@s/i", None), Some("packages/i/src/index.ts".to_owned()), "the same scan");
    let later = Resolvers::new(Tsconfig::Auto, None);
    assert_eq!(later.resolve(&root, &from, "@s/i", None), None, "a later scan reads the disk again");
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn a_path_git_lists_nothing_at_is_vouched_against_as_a_digest_and_any_other_answer_as_a_row() {
    let root = workspace("vouched");
    let paths = ["packages/b/package.json", "packages/b/src/index.ts"].map(str::to_owned);
    let files = paths.iter().cloned().zip(0..).collect();
    let listing = Listing::of(Arc::new(files), Arc::new(vec![true; paths.len()]), &[]);
    let seen = Arc::new(crate::publication_inputs::Seen::default());
    let view = Emitted::listed(&root, Some(Arc::new(listing))).seeing(Arc::clone(&seen));
    let vouched = ["packages/b/missing.ts", "packages/b/src", "packages/b/src/index.ts"].map(|path| view.vouched(&root.join(path)));
    let (_, asked) = seen.taken(&root);
    let rows: Vec<(char, &str, &str)> = asked.iter().map(|asked| (asked.question, asked.path.as_str(), asked.answer.as_str())).collect();
    let unlisted = seen.taken_unlisted();
    let _ = std::fs::remove_dir_all(&root);
    assert_eq!(vouched, [false, false, true]);
    assert_eq!(rows, [('v', "packages/b/src", "false"), ('v', "packages/b/src/index.ts", "true")]);
    assert!(unlisted.holds("packages/b/missing.ts"), "{unlisted:?}");
    assert!(!unlisted.holds("packages/b/src"), "{unlisted:?}");
}

#[test]
fn a_file_the_listing_hashed_is_read_from_its_blob() {
    use crate::git_fixture::{git, repository, write};
    let main = |file: &str| format!(r#"{{ "name": "b", "main": "{file}" }}"#);
    let committed = main("src/index.ts");
    let root = repository("emitted-blob", &[
        ("package.json", b"{}"),
        ("packages/b/package.json", committed.as_bytes()),
        ("packages/b/src/index.ts", b"export {};\n"),
        ("packages/b/src/other.ts", b"export {};\n"),
    ]);
    // The disk's manifest names another file than the blob the listing holds
    // for it, so the answer says which of the two the resolver read.
    write(&root, "packages/b/package.json", main("src/other.ts").as_bytes());
    let paths = ["package.json", "packages/b/package.json", "packages/b/src/index.ts", "packages/b/src/other.ts"];
    let oids = paths.map(|path| crate::git::parse_oid(git(&root, &["rev-parse", &format!("HEAD:{path}")]).as_bytes()).unwrap());
    let files = paths.map(str::to_owned).into_iter().zip(0..).collect();
    let listing = Arc::new(Listing::of(Arc::new(files), Arc::new(vec![true; paths.len()]), &[]).with_blobs(Arc::new(oids.to_vec())));
    let blobs = || {
        let rewrites = Arc::new(crate::git_store::Rewrites::asked(&root));
        crate::git_store::Objects::open(&root).map(|objects| Arc::new(super::Blobs::of(Arc::new(objects), rewrites)))
    };
    let resolved = |blobs| {
        let resolvers = Resolvers::over(Tsconfig::Auto, None, Emitted::listed(&root, Some(Arc::clone(&listing))).with_blobs(blobs));
        resolvers.resolve(&root, &root.join("package.json"), "./packages/b", None)
    };
    assert_eq!(resolved(blobs()), Some("packages/b/src/index.ts".to_owned()));
    assert_eq!(resolved(None), Some("packages/b/src/other.ts".to_owned()));
    // A file checkout may rewrite is read from the disk, as checkout wrote it.
    write(&root, ".gitattributes", b"packages/b/package.json ident\n");
    assert_eq!(resolved(blobs()), Some("packages/b/src/other.ts".to_owned()));
    let _ = std::fs::remove_dir_all(&root);
}
