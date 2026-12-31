//! Files whose appearance can change an ordinary or configured resolution.
// compass: variance-authority.reach.source-scan

use super::Resolvers;
use crate::repo_path::{from_root, only_listed};
use std::path::{Path, PathBuf};

/// A repository-relative path git could list: a tracked `build/` file is
/// source, so a missing candidate there can appear as one.
fn listable(root: &Path, absolute: &Path) -> Option<String> {
    from_root(root, absolute).filter(|file| only_listed(file).is_some())
}

/// What keeps the paths a resolution probed.
pub(super) trait Witness {
    fn keep(&mut self, resolvers: &Resolvers, root: &Path, context: oxc_resolver::ResolveContext);
}

/// Every path as it was probed, found or not, and every manifest that was read. A manifest that was not there is left
/// out: the resolver names it only on its first look at a directory, so which lookup reports it depends on which came
/// first.
impl Witness for Vec<PathBuf> {
    fn keep(&mut self, _: &Resolvers, _: &Path, context: oxc_resolver::ResolveContext) {
        self.extend(context.file_dependencies);
        self.extend(context.missing_dependencies.into_iter().filter(|path| !path.ends_with("package.json")));
    }
}

/// The missing paths git could list, sorted.
impl Witness for Vec<String> {
    fn keep(&mut self, resolvers: &Resolvers, root: &Path, context: oxc_resolver::ResolveContext) {
        let mut record = |path: &Path| {
            if let Some(file) = listable(root, path) {
                self.push(file);
                return;
            }
            if !path.starts_with(root) || !path.components().any(|part| part.as_os_str() == "node_modules") { return; }
            // A workspace package may be installed under a link. The nearest
            // existing ancestor owns the real directory where a missing file can appear.
            let canonical = path.ancestors().skip(1).find_map(|parent| {
                let real = resolvers.canonical_if_present(parent)?;
                Some(real.join(path.strip_prefix(parent).ok()?))
            });
            if let Some(file) = canonical.and_then(|real| listable(root, &real)) { self.push(file); }
        };
        for path in context.missing_dependencies {
            if path.ends_with("package.json") { continue; }
            record(&path);
            resolvers.emitted.visit_source_mirrors(&path, &mut record);
        }
        self.sort_unstable();
        self.dedup();
    }
}

impl Resolvers {
    /// The one way an index edge is asked of OXC. If a manifest points at an absent
    /// file, creating that file changes the answer even when the importer and its own directory do not move.
    /// A resolver with a project asks it as `resolve_file` does, so its
    /// `rootDirs` still answer and a project that fails to load governs nothing.
    /// `resolve_file` caches the governing project, and its absence, per importer
    /// across clones, so a resolver without a project must never populate that slot.
    pub(super) fn with_witnesses<W: Witness>(&self, resolver: &super::Resolver, from: &Path, request: &str, root: &Path, paths: Option<&mut W>) -> Result<oxc_resolver::Resolution, oxc_resolver::ResolveError> {
        let bare = from.parent().filter(|_| resolver.options().tsconfig.is_none());
        let Some(paths) = paths else {
            return match bare {
                Some(directory) => resolver.resolve(directory, request),
                None => resolver.resolve_file(from, request),
            };
        };
        let mut context = oxc_resolver::ResolveContext::default();
        let answer = match bare {
            Some(directory) => resolver.resolve_with_context(directory, request, None, &mut context),
            None => resolver.resolve_file_with_context(from, request, &mut context),
        };
        paths.keep(self, root, context);
        answer
    }

    /// The one way an install's declarations are asked of OXC.
    pub(super) fn declarations_probed(&self, resolver: &super::Resolver, from: &Path, request: &str, probed: Option<&mut Vec<PathBuf>>) -> Option<oxc_resolver::Resolution> {
        let Some(probed) = probed else { return resolver.resolve_dts(from, request).ok() };
        let mut context = oxc_resolver::ResolveContext::default();
        let answer = resolver.resolve_dts_with_context(from, request, &mut context);
        // Paths are kept as probed, so the root this asks for is never read.
        probed.keep(self, from, context);
        answer.ok()
    }
}
