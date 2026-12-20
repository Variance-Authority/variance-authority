//! A bare name, resolved through the index, is answered from the member
//! lists, the nearest workspace's first: no path in a `node_modules` is
//! asked, member or not.

use std::collections::HashMap;
use std::io;
use std::path::{Component, Path, PathBuf};
use std::sync::{Arc, Mutex};

use oxc_resolver::{FileMetadata, FileSystem, ResolveError, ResolveOptions, ResolverGeneric};

use super::{Emitted, Listing};

/// The view, with every path the resolver asks it noted.
#[derive(Default)]
struct Asked {
    view: Emitted,
    paths: Arc<Mutex<Vec<PathBuf>>>,
}

impl Asked {
    fn note(&self, path: &Path) -> &Emitted {
        self.paths.lock().unwrap().push(path.to_owned());
        &self.view
    }
}

impl FileSystem for Asked {
    fn tsconfig_file_system(&self) -> Option<Arc<dyn FileSystem>> { self.view.tsconfig_file_system() }
    fn package_directories(&self, directory: &Path, name: &str) -> Option<Vec<PathBuf>> { FileSystem::package_directories(&self.view, directory, name) }
    fn new() -> Self { Self::default() }
    fn read(&self, path: &Path) -> io::Result<Vec<u8>> { self.note(path).read(path) }
    fn read_to_string(&self, path: &Path) -> io::Result<String> { self.note(path).read_to_string(path) }
    fn metadata(&self, path: &Path) -> io::Result<FileMetadata> { self.note(path).metadata(path) }
    fn symlink_metadata(&self, path: &Path) -> io::Result<FileMetadata> { self.note(path).symlink_metadata(path) }
    fn read_link(&self, path: &Path) -> Result<PathBuf, ResolveError> { self.note(path).read_link(path) }
    fn canonicalize(&self, path: &Path) -> io::Result<PathBuf> { self.note(path).canonicalize(path) }
}

#[test]
fn a_bare_name_asks_nothing_in_a_node_modules() {
    let dir = tempfile::tempdir().unwrap();
    let root = std::fs::canonicalize(dir.path()).unwrap();
    let files = [
        ("package.json", r#"{ "private": true, "workspaces": ["packages/*", "app"] }"#),
        ("packages/a/package.json", r#"{ "name": "@s/a" }"#),
        ("packages/a/src/deep/x.ts", "export {};\n"),
        ("packages/b/package.json", r#"{ "name": "@s/b", "exports": { ".": "./src/index.ts", "./sub": "./src/sub.ts" } }"#),
        ("packages/b/src/index.ts", "export {};\n"),
        ("packages/b/src/sub.ts", "export {};\n"),
        ("packages/m/package.json", r#"{ "name": "m", "main": "./lib/main.ts" }"#),
        ("packages/m/lib/main.ts", "export {};\n"),
        ("packages/m/lib/other.ts", "export {};\n"),
        ("app/package.json", r#"{ "name": "app", "private": true, "workspaces": ["packages/*", "../shared"] }"#),
        ("app/packages/c/package.json", r#"{ "name": "@t/c", "exports": { "./sub": "./src/y.ts" } }"#),
        ("app/packages/c/src/y.ts", "export {};\n"),
        ("app/src/x.ts", "export {};\n"),
        ("app/packages/dup/package.json", r#"{ "name": "@s/dup" }"#),
        ("app/packages/dup/index.ts", "export {};\n"),
        ("packages/dup/package.json", r#"{ "name": "@s/dup" }"#),
        ("packages/dup/index.ts", "export {};\n"),
        ("shared/package.json", r#"{ "name": "@t/shared" }"#),
        ("shared/index.ts", "export {};\n"),
    ];
    for (path, text) in files {
        std::fs::create_dir_all(root.join(path).parent().unwrap()).unwrap();
        std::fs::write(root.join(path), text).unwrap();
    }
    let paths: HashMap<String, u32> = files.iter().map(|(path, _)| (*path).to_owned()).zip(0..).collect();
    let listing = Arc::new(Listing::of(Arc::new(paths), Arc::new(vec![true; files.len()]), &[]));
    let asked = Asked { view: Emitted::listed(&root, Some(listing)), ..Asked::default() };
    let paths = Arc::clone(&asked.paths);
    let options = ResolveOptions { extensions: vec![".ts".into()], symlinks: true, ..ResolveOptions::default() };
    let resolver = ResolverGeneric::new_with_file_system(asked, options);
    let answer = |from: &str, request: &str| {
        let found = resolver.resolve(root.join(from), request).ok()?;
        Some(found.path().strip_prefix(&root).unwrap().to_string_lossy().into_owned())
    };
    let answers = [
        answer("packages/a/src/deep", "@s/b"),
        answer("packages/a/src/deep", "@s/b/sub"),
        answer("packages/a/src/deep", "m"),
        answer("packages/a/src/deep", "m/lib/other"),
        answer("app/src", "@t/c/sub"),
        answer("app/packages/c/src", "@t/shared"),
        answer("app/packages/c/src", "@s/b"),
        answer("app/packages/c/src", "@s/dup"),
        answer("packages/a/src/deep", "@s/dup"),
        answer("packages/a/src/deep", "@t/shared"),
        answer("packages/a/src/deep", "@s/gone"),
        answer("packages/a/src/deep", "left-pad"),
    ];
    let found = |path: &str| Some(path.to_owned());
    assert_eq!(answers, [
        found("packages/b/src/index.ts"),
        found("packages/b/src/sub.ts"),
        found("packages/m/lib/main.ts"),
        found("packages/m/lib/other.ts"),
        found("app/packages/c/src/y.ts"),
        found("shared/index.ts"),
        found("packages/b/src/index.ts"),
        found("app/packages/dup/index.ts"),
        found("packages/dup/index.ts"),
        None,
        None,
        None,
    ]);
    let installed: Vec<PathBuf> = paths.lock().unwrap().iter()
        .filter(|path| path.components().any(|part| part == Component::Normal("node_modules".as_ref())))
        .cloned().collect();
    assert_eq!(installed, Vec::<PathBuf>::new(), "no path in a node_modules is asked");
}

#[test]
fn a_nested_workspace_whose_manifest_is_edited_keeps_its_members() {
    let dir = tempfile::tempdir().unwrap();
    let root = std::fs::canonicalize(dir.path()).unwrap();
    let files = [
        ("package.json", r#"{ "private": true, "workspaces": ["packages/*"] }"#),
        ("app/package.json", r#"{ "private": true, "version": "2.0.0", "workspaces": ["packages/*"] }"#),
        ("app/packages/c/package.json", r#"{ "name": "@t/c" }"#),
        ("app/packages/c/src/y.ts", "export {};\n"),
        ("app/packages/d/package.json", r#"{ "name": "@t/d" }"#),
        ("app/packages/d/index.ts", "export {};\n"),
    ];
    for (path, text) in files {
        std::fs::create_dir_all(root.join(path).parent().unwrap()).unwrap();
        std::fs::write(root.join(path), text).unwrap();
    }
    let paths: HashMap<String, u32> = files.iter().map(|(path, _)| (*path).to_owned()).zip(0..).collect();
    // Git lists an edited file without vouching what it is now, as it lists a symbolic link.
    let regular = files.iter().map(|(path, _)| *path != "app/package.json").collect();
    let listing = Arc::new(Listing::of(Arc::new(paths), Arc::new(regular), &[]));
    let options = ResolveOptions { extensions: vec![".ts".into()], ..ResolveOptions::default() };
    let resolver = ResolverGeneric::new_with_file_system(Asked { view: Emitted::listed(&root, Some(listing)), ..Asked::default() }, options);
    let found = resolver.resolve(root.join("app/packages/c/src"), "@t/d").ok();
    assert_eq!(found.map(|found| found.path().strip_prefix(&root).unwrap().to_string_lossy().into_owned()), Some("app/packages/d/index.ts".to_owned()));
}
