//! Files whose appearance can change an ordinary or configured resolution.
// compass: variance-authority.reach.source-index

use super::{Governing, Resolvers};
use std::path::Path;
use oxc_resolver::PathUtil;
use std::sync::OnceLock;

impl Resolvers {
    /// If a manifest points at an absent file, creating that file changes the
    /// runtime answer even when the importer and its own directory do not move.
    pub(super) fn missing_runtime(&self, root: &Path, from: &Path, request: &str, paths: &mut Vec<String>) {
        let Some(directory) = from.parent() else { return };
        let mut context = oxc_resolver::ResolveContext::default();
        let ordinary = self.runtime.resolve_with_context(directory, request, None, &mut context);
        if ordinary.is_ok_and(|answer| super::is_declaration(answer.path())) {
            for resolver in &self.implementations {
                let _ = resolver.resolve_with_context(directory, request, None, &mut context);
            }
        }
        // Package exports are probed under their installed link. Git tracks
        // changes to the workspace directory that link points at.
        let workspaces: Vec<_> = context.file_dependencies.iter()
            .filter(|file| file.ends_with("package.json") && file.components().any(|part| part.as_os_str() == "node_modules"))
            .filter_map(|file| {
                let package = file.parent()?;
                let real = self.canonical(package);
                (real != package && real.starts_with(root)).then_some((package, real))
            }).collect();
        for path in context.missing_dependencies {
            if path.ends_with("package.json") { continue; }
            let source = workspaces.iter().find_map(|(package, real)| path.strip_prefix(package).ok().map(|rest| real.join(rest)));
            if let Some(file) = super::to_repo_path(root, source.as_deref().unwrap_or(&path), None) { paths.push(file); }
        }
        paths.sort_unstable();
        paths.dedup();
    }

    /// Missing targets matter too: adding one must invalidate the importing record.
    /// OXC owns inheritance, project references and longest-pattern matching.
    pub(crate) fn alias_candidates(
        &self,
        root: &Path,
        from: &Path,
        written: &str,
        governing: &OnceLock<Governing>,
    ) -> Vec<String> {
        let Some(request) = crate::specifier::request_of(written) else { return Vec::new() };
        if crate::specifier::is_relative(request) || Path::new(request).is_absolute() {
            return Vec::new();
        }
        let governing = governing.get_or_init(|| self.governing(from));
        let Some(config) = &governing.tsconfig else { return Vec::new() };
        let mut paths = config.resolve_path_alias_or_base_url(request);
        // Resolution also tries baseUrl after all matching paths fail.
        if let Some(base) = config.resolve_base_url(request) {
            paths.push(base);
        }
        let mut candidates: Vec<String> = paths.into_iter().filter_map(|path| {
            let path = path.normalize();
            let relative = path.strip_prefix(root).ok()?;
            Some(relative.to_string_lossy().replace('\\', "/"))
        }).collect();
        candidates.sort_unstable();
        candidates.dedup();
        candidates
    }
}
