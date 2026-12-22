//! Where a stylesheet's specifier lands. Each form [`style_requests`] spells is
//! asked of the
//! stylesheet resolver first and the importer's module resolver after, and a
//! stylesheet never falls back to a declaration.

// compass: variance-authority.reach.source-scan

use std::collections::HashMap;
use std::path::Path;

use super::{request_of, Landing, ResolutionKind, Resolvers, Target};
use crate::style::style_requests;

impl Resolvers {
    /// The repository file a stylesheet's specifier names, or nothing.
    pub(crate) fn resolve_style(&self, root: &Path, from: &Path, written: &str, known: Option<&HashMap<String, u32>>, candidates: &mut Vec<String>) -> Option<String> {
        let request = request_of(written)?;
        let attempts = style_requests(request);
        let (tsconfig, modules) = self.project_for(from, ResolutionKind::Runtime);
        for attempt in &attempts { self.mapped(root, tsconfig.as_ref(), attempt, candidates); }
        for attempt in &attempts {
            let answer = match self.lookup(&self.styles, &modules, from, attempt, ResolutionKind::Runtime, (root, Some(&mut *candidates)), None) {
                Some(Target::File(file)) => file,
                Some(Target::NoFile) => return None,
                _ => continue,
            };
            match self.land(root, super::Spelling::Request(attempt), answer.path(), known) {
                Landing::File(file) if !super::is_declaration(&file) => return Some(file),
                Landing::Elsewhere => return None,
                _ => {}
            }
        }
        // A package refusal bars root mappings for later Sass spellings of the same request.
        let mut allow_root_paths = true;
        attempts.iter().find_map(|attempt| self.answer(root, from, attempt, known, &modules, ResolutionKind::Runtime, Some(&mut *candidates), &mut allow_root_paths))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::resolve::Tsconfig;

    /// A checkout of `files`, canonical so a resolved path strips its root.
    fn checkout(name: &str, files: &[(&str, &str)]) -> std::path::PathBuf {
        let root = std::env::temp_dir().join(format!("sense-style-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        for (path, text) in files {
            std::fs::create_dir_all(root.join(path).parent().unwrap()).unwrap();
            std::fs::write(root.join(path), text).unwrap();
        }
        std::fs::canonicalize(root).unwrap()
    }

    fn listed(files: &[&str]) -> HashMap<String, u32> {
        files.iter().zip(0..).map(|(file, at)| ((*file).to_owned(), at)).collect()
    }

    /// `sense.test.ts`: a stylesheet's `@import` lands on its sibling, and
    /// one whose sibling is missing lands nowhere.
    #[test]
    fn an_import_lands_on_the_sheet_beside_it() {
        let root = checkout("import", &[("design/tokens.css", ":root {}"), ("design/button.css", "@import './tokens.css';")]);
        let resolvers = Resolvers::new(Tsconfig::Auto, None);
        let from = root.join("design/button.css");
        assert_eq!(resolvers.resolve_style(&root, &from, "./tokens.css", None, &mut Vec::new()), Some("design/tokens.css".to_owned()));
        assert_eq!(resolvers.resolve_style(&root, &from, "./missing.css", None, &mut Vec::new()), None);
        let _ = std::fs::remove_dir_all(&root);
    }

    /// `scan-tracked-build.test.ts`: `@use './build/d'` lands on the partial
    /// `_d.scss`, under a `build/` Git lists.
    #[test]
    fn a_use_lands_on_its_partial_under_a_listed_build() {
        let root = checkout("partial", &[("src/c.scss", "@use './build/d';\n"), ("src/build/_d.scss", "a {}\n")]);
        let resolvers = Resolvers::new(Tsconfig::Auto, None);
        let from = root.join("src/c.scss");
        let known = listed(&["src/c.scss", "src/build/_d.scss"]);
        assert_eq!(resolvers.resolve_style(&root, &from, "./build/d", Some(&known), &mut Vec::new()), Some("src/build/_d.scss".to_owned()));
        assert_eq!(resolvers.resolve_style(&root, &from, "./build/d", None, &mut Vec::new()), None);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn a_root_mapped_sass_partial_requires_a_genuine_package_miss() {
        let root = checkout("mapped-partial", &[
            ("src/theme.scss", "@use 'missing'; @use 'forbidden';"),
            ("node_modules/forbidden/package.json", r#"{ "name": "forbidden", "exports": { ".": null } }"#),
            ("tsconfig.json", r#"{ "compilerOptions": { "paths": { "*": ["./styles/*"] } } }"#),
            ("styles/_missing.scss", "a {}"),
            ("styles/_forbidden.scss", "b {}"),
        ]);
        let resolvers = Resolvers::new(Tsconfig::Auto, None);
        let from = root.join("src/theme.scss");
        let resolve = |request| resolvers.resolve_style(&root, &from, request, None, &mut Vec::new());
        assert_eq!(resolve("missing").as_deref(), Some("styles/_missing.scss"));
        assert_eq!(resolve("forbidden"), None);
        let _ = std::fs::remove_dir_all(&root);
    }

    /// The `~` of the webpack era is dropped first, and an extension the
    /// stylesheet resolver does not try is the module resolver's to find.
    #[test]
    fn a_tilde_and_a_module_extension_still_land() {
        let root = checkout("tilde", &[("a/b.scss", ""), ("a/theme.scss", ""), ("a/vars.json", "{}")]);
        let resolvers = Resolvers::new(Tsconfig::Auto, None);
        let from = root.join("a/b.scss");
        assert_eq!(resolvers.resolve_style(&root, &from, "~./theme", None, &mut Vec::new()), Some("a/theme.scss".to_owned()));
        assert_eq!(resolvers.resolve_style(&root, &from, "./vars", None, &mut Vec::new()), Some("a/vars.json".to_owned()));
        let _ = std::fs::remove_dir_all(&root);
    }
}
