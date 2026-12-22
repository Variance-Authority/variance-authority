//! Files whose appearance can change an ordinary or configured resolution.
// compass: variance-authority.reach.source-scan

use super::{Resolver, Resolvers};
use oxc_resolver::{ResolveContext, ResolveError, Resolution};
use std::path::{Path, PathBuf};
use std::sync::Arc;

/// A repository-relative path git could list: a tracked `build/` file is
/// source, so a missing candidate there can appear as one.
fn listable(root: &Path, absolute: &Path) -> Option<String> {
    super::repo_path(root, absolute).map(|(file, _)| file)
}

/// Everything a request that is not relative depends on: the resolver and its
/// project, the install the importer reads, and where the request landed.
/// Resolvers live as long as the [`Resolvers`] that holds this, so an address names one.
#[derive(PartialEq, Eq, Hash)]
pub(super) struct Lookup {
    resolver: usize,
    project: Option<PathBuf>,
    install: Option<PathBuf>,
    landed: PathBuf,
    request: String,
}

impl Resolvers {
    /// A resolver with a project asks it as `resolve_file` does, so its
    /// `rootDirs` still answer and a project that fails to load governs nothing.
    /// `resolve_file` caches the governing project, and its absence, per importer
    /// across clones, so a resolver without a project must never populate that slot.
    fn ask(resolver: &Resolver, from: &Path, request: &str, context: Option<&mut ResolveContext>) -> Result<Resolution, ResolveError> {
        match (from.parent().filter(|_| resolver.options().tsconfig.is_none()), context) {
            (Some(directory), Some(context)) => resolver.resolve_with_context(directory, request, None, context),
            (Some(directory), None) => resolver.resolve(directory, request),
            (None, Some(context)) => resolver.resolve_file_with_context(from, request, context),
            (None, None) => resolver.resolve_file(from, request),
        }
    }

    /// The one way an index edge is asked of OXC. If a manifest points at an absent
    /// file, creating that file changes the answer even when the importer and its own directory do not move.
    /// A package's manifest offers every importer the same entries, so what OXC
    /// passed over in it is collected once and shared. A relative or `#` request
    /// belongs to its importer, and so does a request nothing answered.
    pub(super) fn with_witnesses(&self, resolver: &Resolver, from: &Path, request: &str, root: &Path, paths: Option<&mut Vec<String>>) -> Result<Resolution, ResolveError> {
        let Some(paths) = paths else { return Self::ask(resolver, from, request, None) };
        if !crate::specifier::is_relative(request) && !request.starts_with('#') {
            if let Ok(found) = Self::ask(resolver, from, request, None) {
                let lookup = self.lookup_of(resolver, from, request, found.path());
                let held = self.passed_over.get(&lookup).map(|held| Arc::clone(&held));
                let passed = held.unwrap_or_else(|| {
                    let mut passed = Vec::new();
                    let _ = self.traced(resolver, from, request, root, &mut passed);
                    Arc::clone(&self.passed_over.entry(lookup).or_insert_with(|| passed.into()))
                });
                paths.extend(passed.iter().cloned());
                return Ok(found);
            }
        }
        self.traced(resolver, from, request, root, paths)
    }

    fn lookup_of(&self, resolver: &Resolver, from: &Path, request: &str, landed: &Path) -> Lookup {
        let project = resolver.options().tsconfig.as_ref().and_then(|_| resolver.find_tsconfig(from).ok().flatten());
        // Directories below the nearest `node_modules` have none to miss in.
        let install = from.ancestors().skip(1).find(|directory| self.canonical_if_present(&directory.join("node_modules")).is_some());
        Lookup {
            resolver: std::ptr::from_ref(resolver) as usize,
            project: project.map(|config| config.path().to_owned()),
            install: install.map(Path::to_owned),
            landed: landed.to_owned(),
            request: request.to_owned(),
        }
    }

    /// Every path OXC tried and missed, in the package's real directory.
    fn traced(&self, resolver: &Resolver, from: &Path, request: &str, root: &Path, paths: &mut Vec<String>) -> Result<Resolution, ResolveError> {
        let mut context = ResolveContext::default();
        let answer = Self::ask(resolver, from, request, Some(&mut context));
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
}
