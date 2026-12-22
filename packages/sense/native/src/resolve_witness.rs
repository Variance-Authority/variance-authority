//! Files whose appearance can change an ordinary or configured resolution.
// compass: variance-authority.reach.source-index

use super::{FileRequests, ResolutionKind, Resolvers};
use std::path::Path;
use oxc_resolver::PathUtil;

/// A repository-relative path git could list: a tracked `build/` file is
/// source, so a missing candidate there can appear as one.
fn listable(root: &Path, absolute: &Path) -> Option<String> {
    super::repo_path(root, absolute).map(|(file, _)| file)
}

impl Resolvers {
    /// The one way a request is asked of OXC. If a manifest points at an absent
    /// file, creating that file changes the answer even when the importer and its own directory do not move.
    /// A resolver with a project asks it as `resolve_file` does, so its
    /// `rootDirs` still answer and a project that fails to load governs nothing.
    /// `resolve_file` caches the governing project, and its absence, per importer
    /// across clones, so a resolver without a project must never populate that slot.
    pub(super) fn with_witnesses(&self, resolver: &super::Resolver, from: &Path, request: &str, root: &Path, paths: &mut Vec<String>) -> Result<oxc_resolver::Resolution, oxc_resolver::ResolveError> {
        let mut context = oxc_resolver::ResolveContext::default();
        let answer = match from.parent() {
            Some(directory) if resolver.options().tsconfig.is_none() => resolver.resolve_with_context(directory, request, None, &mut context),
            _ => resolver.resolve_file_with_context(from, request, &mut context),
        };
        let mut record = |path: &Path| {
            if let Some(file) = listable(root, path) {
                paths.push(file);
                return;
            }
            if !path.starts_with(root) || !path.components().any(|part| part.as_os_str() == "node_modules") { return; }
            // A workspace package may be installed under a link. The nearest
            // existing ancestor owns the real directory where a missing file can appear.
            let canonical = path.ancestors().skip(1).find_map(|parent| {
                let real = self.canonical_if_present(parent)?;
                Some(real.join(path.strip_prefix(parent).ok()?))
            });
            if let Some(file) = canonical.and_then(|real| listable(root, &real)) { paths.push(file); }
        };
        for path in context.missing_dependencies {
            if path.ends_with("package.json") { continue; }
            record(&path);
            self.emitted.visit_source_mirrors(&path, &mut record);
        }
        paths.sort_unstable();
        paths.dedup();
        answer
    }

    /// Missing targets matter too: adding one must invalidate the importing record.
    /// OXC owns inheritance, project references and longest-pattern matching.
    pub(crate) fn alias_candidates(
        &self,
        root: &Path,
        from: &Path,
        written: &str,
        requests: &FileRequests,
    ) -> Vec<String> {
        let Some(request) = crate::specifier::request_of(written) else { return Vec::new() };
        if (requests.kind() == ResolutionKind::Runtime && !matches!(self.options.tsconfig, Some(oxc_resolver::TsconfigDiscovery::Manual(_))))
            || crate::specifier::is_relative(request) || Path::new(request).is_absolute() {
            return Vec::new();
        }
        let governing = requests.governing(self, from);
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
