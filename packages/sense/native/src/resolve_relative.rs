//! Relative requests settled by the scan's filesystem view before OXC expands candidates.
//!
//! Most requests a walk resolves name a file beside the one they are written
//! in. The module resolver finds it by asking for every candidate in turn, and
//! each ask builds a cached path, walks it and allocates; the listing holds
//! every candidate already, so the same order of candidates costs a hash
//! lookup each. A definitively absent parent can end a runtime lookup too;
//! built output, compiler mappings and uncertain metadata need the resolver.
//! A candidate git does not list is passed over: an
//! ignored file earlier in the order than a listed one is not the answer here,
//! where the resolver, reading the disk, would take it.

// compass: variance-authority.reach.source-scan

use std::collections::HashMap;
use std::path::Path;

use oxc_resolver::{FileSystem, TsconfigDiscovery};

use super::{is_declaration, to_repo_path, ResolutionKind, Resolvers, EXTENSION_ALIASES, MODULE_EXTENSIONS, STYLE_EXTENSIONS};
use crate::emitted::Entry;

/// What the scan's filesystem view settles for a relative request.
pub(super) enum Relative {
    /// The file the module resolver would find, spelled from the root.
    File(String),
    /// An absent parent cannot supply a relative runtime file.
    Missing,
    /// Nothing the scan can answer alone: the resolvers decide.
    Unsettled,
}

impl Resolvers {
    /// One relative settlement before OXC: a validated listed file, a proven
    /// absent parent, or a request whose resolver must decide.
    pub(super) fn relative(&self, root: &Path, from: &Path, request: &str, kind: ResolutionKind, known: Option<&HashMap<String, u32>>) -> Relative {
        let Some(path) = joined(root, from, request) else { return Relative::Unsettled };
        let absolute = root.join(&path);
        let can_list = !path.split('/').any(|part| part == "node_modules");
        let can_end = kind == ResolutionKind::Runtime && !matches!(self.options.tsconfig, Some(TsconfigDiscovery::Manual(_)))
            && request.starts_with("./") && !request.split(['/', '\\']).any(|part| part == "..");
        if (!can_list && !can_end) || self.emitted.emits(&absolute) { return Relative::Unsettled; }
        if can_list {
            if let Relative::File(file) = self.listed(&path) {
                if (kind == ResolutionKind::Type || !is_declaration(&file)) && known.is_some_and(|paths| paths.contains_key(&file))
                    && to_repo_path(root, &root.join(&file), known).as_ref() == Some(&file)
                {
                    return Relative::File(file);
                }
            }
        }
        if !can_end { return Relative::Unsettled; }
        let Some(parent) = absolute.parent() else { return Relative::Unsettled };
        let absent = match self.emitted.metadata(parent) {
            Ok(metadata) => !metadata.is_dir(),
            Err(error) => matches!(error.kind(), std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory),
        };
        if absent { Relative::Missing } else { Relative::Unsettled }
    }

    /// The file a relative `request` written in `from` names, read from the
    /// listing in the order the module resolver tries candidates: the
    /// extension a `.js` stands for, the path as written, the path with each
    /// extension, then the directory's `index` with each.
    fn listed(&self, path: &str) -> Relative {
        let name = path.rsplit_once('/').map_or(path, |(_, name)| name);
        // A name that only starts with a dot, such as `.js`, has no extension.
        let extension = name.rfind('.').filter(|&at| at > 0).map(|at| &name[at..]);
        let aliased = extension.and_then(|extension| EXTENSION_ALIASES.iter().find(|(written, _)| *written == extension));
        if let Some((written, aliased)) = aliased {
            let stem = &path[..path.len() - written.len()];
            if let Some(listed) = self.first(aliased.iter().map(|alias| format!("{stem}{alias}"))) {
                return listed;
            }
            // A written `.js` that is there and none of its aliases is an
            // error the resolver words, and the next resolver may answer.
            if self.emitted.spelled(&path) != Some(Entry::Unlisted) {
                return Relative::Unsettled;
            }
        }
        let files = std::iter::once(path.to_owned()).chain(extensions().map(|extension| format!("{path}{extension}")));
        if let Some(listed) = self.first(files) {
            return listed;
        }
        if self.emitted.spelled(&path) != Some(Entry::Directory) {
            return Relative::Unsettled;
        }
        let inside = |name: &str| if path.is_empty() { name.to_owned() } else { format!("{path}/{name}") };
        if self.emitted.spelled(&inside("package.json")) != Some(Entry::Unlisted) {
            return Relative::Unsettled;
        }
        self.first(extensions().map(|extension| inside(&format!("index{extension}")))).unwrap_or(Relative::Unsettled)
    }

    /// The first candidate the listing settles: a regular file is the
    /// answer, and a symbolic link stops the walk, since only the disk says
    /// what it names.
    fn first(&self, candidates: impl Iterator<Item = String>) -> Option<Relative> {
        for candidate in candidates {
            match self.emitted.spelled(&candidate) {
                Some(Entry::File) => return Some(Relative::File(candidate)),
                Some(Entry::Linked) | None => return Some(Relative::Unsettled),
                Some(Entry::Directory | Entry::Unlisted) => {}
            }
        }
        None
    }
}

/// The module resolver's extensions, in the order it tries them.
pub(super) fn extensions() -> impl Iterator<Item = &'static str> {
    MODULE_EXTENSIONS.iter().chain(STYLE_EXTENSIONS).copied().chain(std::iter::once(".json"))
}

/// A relative request joined onto the directory of `from`, spelled from
/// `root` with `/` and no `.` or `..` parts, or `None` for a request the
/// listing does not answer: one naming a directory only, or leaving the root.
pub(super) fn joined(root: &Path, from: &Path, request: &str) -> Option<String> {
    if !(request.starts_with("./") || request.starts_with("../")) || request.ends_with('/') {
        return None;
    }
    let directory = from.parent()?.strip_prefix(root).ok()?.to_str()?;
    let mut parts: Vec<&str> = directory.split('/').filter(|part| !part.is_empty()).collect();
    for part in request.split('/') {
        match part {
            "" | "." => {}
            ".." => {
                parts.pop()?;
            }
            part => parts.push(part),
        }
    }
    Some(parts.join("/"))
}

#[cfg(test)]
mod tests {
    use super::{joined, Relative};
    use crate::emitted::{Emitted, Listing};
    use crate::resolve::{ResolutionKind, Resolvers, Tsconfig};
    use std::collections::HashMap;
    use std::path::Path;
    use std::sync::Arc;

    #[test]
    fn a_relative_request_is_spelled_from_the_root() {
        let root = Path::new("/repo");
        let from = Path::new("/repo/src/a/file.ts");
        assert_eq!(joined(root, from, "./b").as_deref(), Some("src/a/b"));
        assert_eq!(joined(root, from, "../c/./d.js").as_deref(), Some("src/c/d.js"));
        assert_eq!(joined(root, from, "../../../out"), None);
        assert_eq!(joined(root, from, "./dir/"), None);
        assert_eq!(joined(root, from, "pkg"), None);
    }

    #[test]
    fn the_listing_answers_a_relative_request_as_the_resolver_does() {
        let root = std::env::temp_dir().join(format!("sense-listed-relative-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let paths = [
            "src/from.ts",
            "src/alias.ts",
            "src/alias.js",
            "src/plain.js",
            "src/module.mts",
            "src/view.tsx",
            "src/exact.ts",
            "src/both.ts",
            "src/both/index.ts",
            "src/folder/index.js",
            "src/folder/index.ts",
            "src/package/package.json",
            "src/package/main.ts",
            "src/package/index.ts",
            "src/data.json",
            "src/data/index.ts",
            "src/linked.ts",
            "src/linked.js",
            "src/.ts",
            "src/.js",
            "up/sibling.ts",
        ];
        for path in paths {
            std::fs::create_dir_all(root.join(path).parent().unwrap()).unwrap();
            let text = if path.ends_with("package.json") { r#"{"main":"main.ts"}"# } else { "export {};\n" };
            std::fs::write(root.join(path), text).unwrap();
        }
        let root = std::fs::canonicalize(root).unwrap();
        let from = root.join("src/from.ts");
        let files: Arc<HashMap<String, u32>> = Arc::new(paths.iter().map(|path| (*path).to_owned()).zip(0..).collect());
        // `src/linked.ts` is listed as a symbolic link, which only the disk reads.
        let regular = paths.iter().map(|path| *path != "src/linked.ts").collect();
        let listing = Listing::of(Arc::clone(&files), Arc::new(regular), &[]);
        let listed = Resolvers::over(Tsconfig::Auto, None, Emitted::listed(&root, Some(Arc::new(listing))));
        let disk = Resolvers::over(Tsconfig::Auto, None, Emitted::listed(&root, None));
        let requests = [
            ("./alias.js", Some("src/alias.ts")),
            ("./plain.js", Some("src/plain.js")),
            ("./module.mjs", Some("src/module.mts")),
            ("./view", Some("src/view.tsx")),
            ("./exact.ts", Some("src/exact.ts")),
            ("./both", Some("src/both.ts")),
            ("./folder", Some("src/folder/index.ts")),
            ("./package", None),
            ("./data", Some("src/data.json")),
            ("./.js", Some("src/.js")),
            ("./linked", None),
            ("../up/sibling", Some("up/sibling.ts")),
            ("./missing", None),
        ];
        for (request, settled) in requests {
            let answer = match listed.relative(&root, &from, request, ResolutionKind::Runtime, Some(&files)) {
                Relative::File(file) => Some(file),
                Relative::Missing | Relative::Unsettled => None,
            };
            assert_eq!(answer.as_deref(), settled, "{request} from the listing");
            if let Some(file) = settled {
                let resolved = disk.resolve(&root, &from, request, Some(&files));
                assert_eq!(resolved.as_deref(), Some(file), "{request} from the resolver");
            }
        }
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    #[cfg(unix)]
    fn relative_requests_keep_emitted_project_linked_and_unicode_targets() {
        use crate::resolve::Tsconfig;
        let directory = tempfile::tempdir().unwrap();
        let root = std::fs::canonicalize(directory.path()).unwrap();
        std::fs::write(root.join("package.json"), r#"{"name":"relative-targets"}"#).unwrap();
        std::fs::create_dir_all(root.join("src/Ω")).unwrap();
        std::fs::write(root.join("src/right.ts"), "export {};").unwrap();
        std::fs::write(root.join("src/Ω/café.ts"), "export {};").unwrap();
        std::fs::write(root.join(".gitignore"), "generated/\n").unwrap();
        std::fs::create_dir(root.join("generated")).unwrap();
        std::fs::write(root.join("generated/unlisted.ts"), "export {};").unwrap();
        std::fs::write(root.join("base.json"), r#"{"compilerOptions":{"rootDirs":["missing","src"]}}"#).unwrap();
        std::fs::write(root.join("tsconfig.json"), r#"{"extends":"./base.json","compilerOptions":{"rootDir":"src","outDir":"dist"}}"#).unwrap();
        std::os::unix::fs::symlink("src", root.join("linked")).unwrap();
        let files = Arc::new(["package.json", "base.json", "tsconfig.json", "src/right.ts", "src/Ω/café.ts"].into_iter().map(str::to_owned).zip(0..).collect());
        // The scan's listing excludes the ignored generated directory; the
        // filesystem must still decide a request into that existing directory.
        let listing = Arc::new(Listing::of(files, Arc::new(vec![true; 5]), &[]));
        for project in [Tsconfig::Auto, Tsconfig::Off, Tsconfig::Named(root.join("tsconfig.json"))] {
            let mapped = matches!(project, Tsconfig::Named(_));
            let resolver = Resolvers::over(project.clone(), None, Emitted::listed(&root, Some(Arc::clone(&listing))));
            let oracle = Resolvers::over(project, None, Emitted::listed(&root, Some(Arc::clone(&listing))));
            let from = root.join("from.ts");
            assert_eq!(oracle.project_for(&from, ResolutionKind::Runtime).1.options().tsconfig.is_some(), mapped);
            for (request, expected) in [
                ("./absent/deep/nope", None),
                ("./src/right.ts", Some("src/right.ts")),
                ("./dist/right.js", Some("src/right.ts")),
                ("./missing/right.ts", mapped.then_some("src/right.ts")),
                ("./linked/right.ts", Some("src/right.ts")),
                ("./src/Ω/café.ts", Some("src/Ω/café.ts")),
                ("./src/Ω/absent/nope", None),
                ("./src/../src/right.ts", Some("src/right.ts")),
                ("./src/RIGHT.ts", None),
                ("./linked/../src/right.ts", Some("src/right.ts")),
                ("./linked/../absent/nope", None),
                ("./generated/unlisted.ts", Some("generated/unlisted.ts")),
                ("./bad\0dir/nope", None),
            ] {
                let expected = expected.map(|file| std::fs::canonicalize(root.join(file)).unwrap().strip_prefix(&root).unwrap().to_string_lossy().replace('\\', "/"));
                // resolution() enters the shared runtime resolver directly, without
                // relative(), then land() applies the same source/case boundary.
                let ordinary = oracle.resolution(&root, &from, request).and_then(|answer| {
                    match oracle.land(&root, super::super::Spelling::Request(request), answer.path(), None) {
                        super::super::Landing::File(file) => Some(file),
                        _ => None,
                    }
                });
                assert_eq!(ordinary, expected, "ordinary resolver: {request}, named={mapped}");
                assert_eq!(resolver.resolve(&root, &from, request, None), ordinary, "shortcut: {request}, named={mapped}");
                if matches!(resolver.relative(&root, &from, request, ResolutionKind::Runtime, None), Relative::Missing) {
                    assert!(ordinary.is_none(), "shortcut must not discard {request}");
                }
                if request.contains("/../") {
                    assert!(matches!(resolver.relative(&root, &from, request, ResolutionKind::Runtime, None), Relative::Unsettled));
                }
            }
        }
    }
}
