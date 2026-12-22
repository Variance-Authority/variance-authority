//! Files whose appearance can change an ordinary or configured resolution.
// compass: variance-authority.reach.source-scan

use super::{Resolver, Resolvers};
use oxc_resolver::{PathUtil, Resolution, ResolveError, TsConfig};
use std::path::Path;
use std::sync::Arc;

/// A repository-relative path git could list: a tracked `build/` file is
/// source, so a missing candidate there can appear as one.
fn listable(root: &Path, absolute: &Path) -> Option<String> {
    super::repo_path(root, absolute).map(|(file, _)| file)
}

impl Resolvers {
    /// A resolver with a project asks it as `resolve_file` does, so its
    /// `rootDirs` still answer and a project that fails to load governs nothing.
    /// `resolve_file` caches the governing project, and its absence, per importer
    /// across clones, so a resolver without a project must never populate that slot.
    fn ask(resolver: &Resolver, from: &Path, request: &str) -> Result<Resolution, ResolveError> {
        match from.parent().filter(|_| resolver.options().tsconfig.is_none()) {
            Some(directory) => resolver.resolve(directory, request),
            None => resolver.resolve_file(from, request),
        }
    }

    /// What a package request passed over is written in its manifest, which is
    /// read once for every importer. A request that found nothing, one that names
    /// a path rather than a package, and a resolver that reads other entry fields
    /// are traced probe by probe.
    pub(super) fn with_entries(&self, resolver: &Resolver, from: &Path, request: &str, root: &Path, paths: Option<&mut Vec<String>>) -> Result<Resolution, ResolveError> {
        let Some(paths) = paths else { return Self::ask(resolver, from, request) };
        if !crate::specifier::is_relative(request) && resolver.options().main_fields == self.options.main_fields {
            match Self::ask(resolver, from, request) {
                Ok(found) if self.package_entries(root, request, &found, paths) => return Ok(found),
                Err(builtin @ ResolveError::Builtin { .. }) => return Err(builtin),
                _ => {}
            }
        }
        self.with_witnesses(resolver, from, request, root, Some(paths))
    }

    /// Every path OXC tried and missed for a request, found or not.
    pub(super) fn with_witnesses(&self, resolver: &Resolver, from: &Path, request: &str, root: &Path, paths: Option<&mut Vec<String>>) -> Result<Resolution, ResolveError> {
        let Some(paths) = paths else { return Self::ask(resolver, from, request) };
        let mut context = oxc_resolver::ResolveContext::default();
        let answer = match from.parent().filter(|_| resolver.options().tsconfig.is_none()) {
            Some(directory) => resolver.resolve_with_context(directory, request, None, &mut context),
            None => resolver.resolve_file_with_context(from, request, &mut context),
        };
        for path in context.missing_dependencies {
            if !path.ends_with("package.json") { self.missed(root, &path, paths); }
        }
        paths.sort_unstable();
        paths.dedup();
        answer
    }

    /// Records where a file could appear at a path that holds none.
    fn missed(&self, root: &Path, path: &Path, paths: &mut Vec<String>) {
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
        record(path);
        self.emitted.visit_source_mirrors(path, &mut record);
    }

    /// What a request passed over in the workspace package it landed in, or
    /// `false` when the manifest beside the landed file is not the one the
    /// request names, so it cannot say. An installed package is not the
    /// repository's to change. A package with `exports` never reads its entry
    /// fields, and an absent `exports` target fails the request.
    fn package_entries(&self, root: &Path, request: &str, found: &Resolution, paths: &mut Vec<String>) -> bool {
        if listable(root, found.path()).is_none() { return true; }
        let name = crate::help_usage::package_name(request);
        let Some(manifest) = found.package_json().filter(|manifest| manifest.name() == Some(name)) else { return false };
        if manifest.exports().is_none() {
            self.passed_over(root, &manifest.directory().join(request[name.len()..].trim_matches('/')), paths);
        }
        true
    }

    /// The path itself, then the entries its manifest declares up to the one
    /// that answers: a file appearing at any of them answers the import first.
    fn passed_over(&self, root: &Path, path: &Path, paths: &mut Vec<String>) {
        if let Some(known) = self.entries.get(path) {
            paths.extend(known.iter().cloned());
            return;
        }
        let known = self.entries.entry(path.to_owned()).or_insert_with(|| {
            let mut tried = Vec::new();
            self.missed(root, path, &mut tried);
            let manifest = self.runtime.resolve(path, "./package.json").ok();
            if let Some(manifest) = manifest.as_ref().and_then(Resolution::package_json) {
                for entry in manifest.main_fields(&self.options.main_fields) {
                    let entry = path.normalize_with(entry.trim_start_matches('/'));
                    self.missed(root, &entry, &mut tried);
                    self.missed(root, &entry.join("index"), &mut tried);
                    if self.runtime.resolve(path, &entry.to_string_lossy()).is_ok() { break; }
                }
            }
            tried.sort_unstable();
            tried.dedup();
            tried.into()
        });
        paths.extend(known.iter().cloned());
    }

    /// Where a project maps a request, present or not. OXC owns inheritance,
    /// project references and longest-pattern matching.
    pub(super) fn mapped(&self, root: &Path, tsconfig: Option<&Arc<TsConfig>>, request: &str, paths: &mut Vec<String>) {
        let Some(config) = tsconfig.filter(|_| super::package_request(request)) else { return };
        // Resolution also tries baseUrl after all matching paths fail.
        for path in config.resolve_path_alias_or_base_url(request).into_iter().chain(config.resolve_base_url(request)) {
            self.mapped_to(root, &path.normalize(), paths);
        }
    }

    /// One path a request is mapped to, as a file and as a directory.
    pub(super) fn mapped_to(&self, root: &Path, path: &Path, paths: &mut Vec<String>) {
        if path.starts_with(root) { self.passed_over(root, path, paths); }
    }
}
