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

use std::path::Path;

use oxc_resolver::{FileSystem, TsconfigDiscovery};

use super::{ResolutionKind, Resolvers, EXTENSION_ALIASES, MODULE_EXTENSIONS, STYLE_EXTENSIONS};
use crate::emitted::Entry;

/// What the listing settled for a relative request.
pub(super) enum Listed {
    /// The file the module resolver would find, spelled from the root.
    File(String),
    /// Nothing the listing can answer alone: the resolvers decide.
    Unsettled,
}

impl Resolvers {
    /// An absent parent cannot supply a relative runtime file. Compiler paths,
    /// emitted output, parent traversal and unknown metadata stay with OXC.
    pub(super) fn missing_parent(&self, root: &Path, from: &Path, request: &str, kind: ResolutionKind) -> bool {
        if kind != ResolutionKind::Runtime || matches!(self.options.tsconfig, Some(TsconfigDiscovery::Manual(_)))
            || !request.starts_with("./") || request.split(['/', '\\']).any(|part| part == "..")
        {
            return false;
        }
        let Some(path) = joined(root, from, request).map(|path| root.join(path)) else { return false };
        if self.emitted.emits(&path) {
            return false;
        }
        let Some(parent) = path.parent() else { return false };
        match self.emitted.metadata(parent) {
            Ok(metadata) => !metadata.is_dir(),
            Err(error) => matches!(error.kind(), std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory),
        }
    }

    /// The file a relative `request` written in `from` names, read from the
    /// listing in the order the module resolver tries candidates: the
    /// extension a `.js` stands for, the path as written, the path with each
    /// extension, then the directory's `index` with each.
    pub(super) fn listed(&self, root: &Path, from: &Path, request: &str) -> Listed {
        let Some(path) = joined(root, from, request) else {
            return Listed::Unsettled;
        };
        if path.split('/').any(|part| part == "node_modules") || self.emitted.emits(&root.join(&path)) {
            return Listed::Unsettled;
        }
        let name = path.rsplit_once('/').map_or(path.as_str(), |(_, name)| name);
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
                return Listed::Unsettled;
            }
        }
        let files = std::iter::once(path.clone()).chain(extensions().map(|extension| format!("{path}{extension}")));
        if let Some(listed) = self.first(files) {
            return listed;
        }
        if self.emitted.spelled(&path) != Some(Entry::Directory) {
            return Listed::Unsettled;
        }
        let inside = |name: &str| if path.is_empty() { name.to_owned() } else { format!("{path}/{name}") };
        if self.emitted.spelled(&inside("package.json")) != Some(Entry::Unlisted) {
            return Listed::Unsettled;
        }
        self.first(extensions().map(|extension| inside(&format!("index{extension}")))).unwrap_or(Listed::Unsettled)
    }

    /// The first candidate the listing settles: a regular file is the
    /// answer, and a symbolic link stops the walk, since only the disk says
    /// what it names.
    fn first(&self, candidates: impl Iterator<Item = String>) -> Option<Listed> {
        for candidate in candidates {
            match self.emitted.spelled(&candidate) {
                Some(Entry::File) => return Some(Listed::File(candidate)),
                Some(Entry::Linked) | None => return Some(Listed::Unsettled),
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
    use super::{joined, Listed};
    use crate::emitted::{Emitted, Listing};
    use crate::resolve::{Resolvers, Tsconfig};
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
            let answer = match listed.listed(&root, &from, request) {
                Listed::File(file) => Some(file),
                Listed::Unsettled => None,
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
        std::fs::write(root.join("base.json"), r#"{"compilerOptions":{"rootDirs":["missing","src"]}}"#).unwrap();
        std::fs::write(root.join("tsconfig.json"), r#"{"extends":"./base.json","compilerOptions":{"rootDir":"src","outDir":"dist"}}"#).unwrap();
        std::os::unix::fs::symlink("src", root.join("linked")).unwrap();
        for project in [Tsconfig::Auto, Tsconfig::Off, Tsconfig::Named(root.join("tsconfig.json"))] {
            let mapped = matches!(project, Tsconfig::Named(_));
            let resolver = Resolvers::new(project, None);
            for (request, expected) in [
                ("./absent/deep/nope", None),
                ("./src/right.ts", Some("src/right.ts")),
                ("./dist/right.js", Some("src/right.ts")),
                ("./missing/right.ts", mapped.then_some("src/right.ts")),
                ("./linked/right.ts", Some("src/right.ts")),
                ("./src/Ω/café.ts", Some("src/Ω/café.ts")),
                ("./src/Ω/absent/nope", None),
                ("./src/../src/right.ts", Some("src/right.ts")),
                ("./bad\0dir/nope", None),
            ] {
                let expected = expected.map(|file| std::fs::canonicalize(root.join(file)).unwrap().strip_prefix(&root).unwrap().to_string_lossy().replace('\\', "/"));
                assert_eq!(resolver.resolve(&root, &root.join("from.ts"), request, None), expected, "{request}, named={mapped}");
            }
        }
    }
}
