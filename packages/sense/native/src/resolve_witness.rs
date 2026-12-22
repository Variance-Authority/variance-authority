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

/// Everything the answer to a request that is neither relative nor `#` depends on.
/// Resolvers live as long as the [`Resolvers`] that holds this, so an address names one.
#[derive(PartialEq, Eq, Hash)]
pub(super) struct Lookup {
    resolver: usize,
    project: Option<PathBuf>,
    /// See [`Resolvers::place`].
    place: Option<Arc<Path>>,
    request: String,
}

/// What OXC answered, and every path it missed on the way.
pub(super) struct Held {
    answer: Result<Resolution, ResolveError>,
    missed: Vec<String>,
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
    /// A package's manifest offers every importer the same entries, so such a request
    /// is asked once for all the importers it is the same for. A relative or `#`
    /// request belongs to its importer.
    pub(super) fn with_witnesses(&self, resolver: &Resolver, from: &Path, request: &str, root: &Path, paths: Option<&mut Vec<String>>) -> Result<Resolution, ResolveError> {
        let Some(paths) = paths else { return Self::ask(resolver, from, request, None) };
        if crate::specifier::is_relative(request) || request.starts_with('#') {
            let held = self.traced(resolver, from, request, root);
            paths.extend(held.missed);
            return held.answer;
        }
        let project = resolver.options().tsconfig.as_ref().and_then(|_| resolver.find_tsconfig(from).ok().flatten());
        let lookup = Lookup {
            resolver: std::ptr::from_ref(resolver) as usize,
            project: project.map(|config| config.path().to_owned()),
            place: from.parent().and_then(|directory| self.place(directory)),
            request: request.to_owned(),
        };
        let held = self.asked.get(&lookup).map(|held| Arc::clone(&held));
        let held = held.unwrap_or_else(|| {
            let Held { answer, missed } = self.traced(resolver, from, request, root);
            let held = Arc::new(Held { answer, missed: without_extensions(missed) });
            Arc::clone(&self.asked.entry(lookup).or_insert(held))
        });
        paths.extend(held.missed.iter().cloned());
        held.answer.clone()
    }

    /// The nearest directory, `directory` included, that holds a `node_modules` or
    /// a `package.json`. Nothing below it installs a package or names one, so a
    /// package request reads the same from everywhere it is the nearest.
    fn place(&self, directory: &Path) -> Option<Arc<Path>> {
        if let Some(known) = self.places.get(directory) { return known.clone(); }
        let holds = |name| self.canonical_if_present(&directory.join(name)).is_some();
        let place = if holds("node_modules") || holds("package.json") {
            Some(Arc::from(directory))
        } else {
            directory.parent().and_then(|parent| self.place(parent))
        };
        self.places.insert(directory.to_owned(), place.clone());
        place
    }

    /// Every path OXC tried and missed, in the package's real directory.
    fn traced(&self, resolver: &Resolver, from: &Path, request: &str, root: &Path) -> Held {
        let mut missed = Vec::new();
        let mut context = ResolveContext::default();
        let answer = Self::ask(resolver, from, request, Some(&mut context));
        let mut record = |path: &Path| {
            if let Some(file) = listable(root, path) {
                missed.push(file);
                return;
            }
            if !path.starts_with(root) || !path.components().any(|part| part.as_os_str() == "node_modules") { return; }
            // A workspace package may be installed under a link. The nearest
            // existing ancestor owns the real directory where a missing file can appear.
            let canonical = path.ancestors().skip(1).find_map(|parent| {
                let real = self.canonical_if_present(parent)?;
                Some(real.join(path.strip_prefix(parent).ok()?))
            });
            if let Some(file) = canonical.and_then(|real| listable(root, &real)) { missed.push(file); }
        };
        for path in context.missing_dependencies {
            if path.ends_with("package.json") { continue; }
            record(&path);
            self.emitted.visit_source_mirrors(&path, &mut record);
        }
        missed.sort_unstable();
        missed.dedup();
        Held { answer, missed }
    }
}

/// `missed`, sorted, without each path that is another one with an extension added.
/// A record keeps the stem the two share ([`crate::tree::stem_key`]), and every
/// importer would otherwise carry and fold each extension OXC tried.
fn without_extensions(missed: Vec<String>) -> Vec<String> {
    let added = |path: &str| {
        let name = path.rfind('/').map_or(0, |slash| slash + 1);
        path[name..].match_indices('.').any(|(dot, _)| dot > 0 && missed.binary_search_by(|other| other.as_str().cmp(&path[..name + dot])).is_ok())
    };
    missed.iter().filter(|path| !added(path)).cloned().collect()
}
