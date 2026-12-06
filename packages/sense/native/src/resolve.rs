//! Repository-local module resolution, matching the JavaScript oracle.
//!
//! The resolver reads the disk through `Emitted`, so an import that lands in a
//! workspace package's built output answers with the source it is built from.

use std::borrow::Cow;
use std::collections::HashMap;
use std::path::{Component, Path, PathBuf};
use std::sync::{Arc, Mutex, RwLock};

use dashmap::DashMap;
use oxc_resolver::{
    Resolution, ResolveError, ResolveOptions, ResolverGeneric, TsConfig, TsconfigDiscovery, TsconfigOptions, TsconfigReferences,
};

use napi::Either;
use variance_sense_instrument::native::declaration_stem;

use crate::emitted::{Emitted, Origin};

pub(crate) use project::{FileRequests, ResolutionKind};

type Resolver = ResolverGeneric<Emitted>;

/// A missing file can use a root path. A package that owns the request but
/// offers no runtime entry may only retry under additional export conditions.
enum Target<T = Resolution> {
    File(T),
    ConditionsOnly,
    NoFile,
}

impl Target {
    fn from_result(result: Result<Resolution, ResolveError>) -> Option<Self> {
        match result {
            Ok(file) => Some(Self::File(file)),
            Err(ResolveError::NotFound(_) | ResolveError::ExtensionAlias(..) | ResolveError::MatchedAliasNotFound(..)) => None,
            Err(ResolveError::PackageImportNotDefined(..) | ResolveError::PackagePathNotExported { .. }) => Some(Self::ConditionsOnly),
            Err(_) => Some(Self::NoFile),
        }
    }
}

fn package_request(request: &str) -> bool {
    !crate::specifier::is_relative(request) && !Path::new(request).is_absolute()
}

/// A directory's runtime or type answers under one project.
type Answers = DashMap<String, CachedAnswer>;

#[derive(Clone)]
enum CachedAnswer {
    Settled(Option<String>),
    Witnessed(Option<String>, Arc<[String]>),
}

impl CachedAnswer {
    fn target(&self, candidates: &mut Vec<String>) -> Option<String> {
        match self {
            Self::Settled(file) => file.clone(),
            Self::Witnessed(file, paths) => { candidates.extend(paths.iter().cloned()); file.clone() }
        }
    }
}

/// One file's runtime or type resolver and the answers its neighbours share.
struct Governing {
    modules: Arc<Resolver>,
    answers: Arc<Answers>,
    tsconfig: Option<Arc<TsConfig>>,
}

pub(crate) const MODULE_EXTENSIONS: &[&str] = &[".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"];
/// The extensions a written `.js`, `.mjs` or `.cjs` stands for, in the order
/// they are tried: the module resolver's `extension_alias`, and the listing's.
pub(crate) const EXTENSION_ALIASES: &[(&str, &[&str])] =
    &[(".js", &[".ts", ".tsx", ".js", ".jsx"]), (".mjs", &[".mts", ".mjs"]), (".cjs", &[".cts", ".cjs"])];
pub(crate) const STYLE_EXTENSIONS: &[&str] = &[".css", ".scss", ".sass", ".less"];
const DEFAULT_CONDITIONS: [&str; 4] = ["source", "import", "require", "default"];

/// The importing project used for paths and custom conditions, or no project.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Tsconfig {
    Auto,
    Named(PathBuf),
    Off,
}

impl Tsconfig {
    /// The setting as JavaScript passes it: absent or `"auto"`, a path, or `false`.
    pub fn from_js(value: Option<Either<String, bool>>) -> Self {
        match value {
            None | Some(Either::B(true)) => Self::Auto,
            Some(Either::B(false)) => Self::Off,
            Some(Either::A(path)) if path == "auto" => Self::Auto,
            Some(Either::A(path)) => Self::Named(PathBuf::from(path)),
        }
    }
}

struct RootPaths {
    config: Arc<TsConfig>,
    resolver: Resolver,
    emitted: Emitted,
}

enum Spelling<'a> {
    Request(&'a str),
    Mapped(&'a Emitted),
}

pub struct Resolvers {
    /// An executable package entry can sit behind a configured declaration.
    implementations: DashMap<(Vec<String>, Option<PathBuf>), Arc<Resolver>>,
    runtime: Arc<Resolver>,
    root_conditions: DashMap<PathBuf, Option<Arc<Resolver>>>,
    root_projects: DashMap<PathBuf, Option<Arc<RootPaths>>>,
    modules: Arc<Resolver>,
    exact: Resolver,
    /// The stylesheet resolver: OXC's defaults and the stylesheet extensions,
    /// as `cloneWithOptions` in `resolve.ts` builds it.
    styles: Resolver,
    /// The options `modules` was built with, which a condition set is cloned from:
    /// `clone_with_options` replaces options rather than merging them.
    options: ResolveOptions,
    /// Whether a `tsconfig` adds conditions: not when the caller named them,
    /// since named conditions are the answer, and not when no config is read.
    governs: bool,
    /// Governing `tsconfig` → the module resolver its `customConditions` select.
    governed: RwLock<HashMap<PathBuf, Arc<Resolver>>>,
    /// Condition set → its resolver, so configs that agree share one.
    conditioned: Mutex<HashMap<Vec<String>, Arc<Resolver>>>,
    /// Condition set → the resolver that finds only declarations under it.
    declarations: DashMap<Vec<String>, Arc<Resolver>>,
    /// Path → where its links lead, or None when it could not be canonicalized.
    /// Both maps are asked on nearly every
    /// request from every resolving thread, so they are sharded rather than
    /// held under one lock: on Kibana that lock was the read's second-largest
    /// wait.
    canonical: DashMap<PathBuf, Option<PathBuf>>,
    /// Files in one directory share answers for the same project and request kind.
    answers: DashMap<(Option<PathBuf>, PathBuf, ResolutionKind), Arc<Answers>>,
    /// The file system every resolver here reads, shared so an answer is
    /// mapped by the layouts that produced it.
    emitted: Emitted,
}

impl Resolvers {
    pub fn new(tsconfig: Tsconfig, condition_names: Option<Vec<String>>) -> Self {
        Self::over(tsconfig, condition_names, Emitted::default())
    }

    /// Resolvers that read the disk through `emitted`.
    pub fn over(tsconfig: Tsconfig, condition_names: Option<Vec<String>>, emitted: Emitted) -> Self {
        let options = ResolveOptions {
            extensions: relative::extensions().map(str::to_owned).collect(),
            condition_names: condition_names
                .clone()
                .unwrap_or_else(|| DEFAULT_CONDITIONS.map(str::to_owned).to_vec()),
            main_fields: ["source", "module", "main"].map(str::to_owned).to_vec(),
            extension_alias: EXTENSION_ALIASES
                .iter()
                .map(|(written, aliases)| ((*written).to_owned(), aliases.iter().map(|alias| (*alias).to_owned()).collect()))
                .collect(),
            tsconfig: match &tsconfig {
                Tsconfig::Auto => Some(TsconfigDiscovery::Auto),
                Tsconfig::Named(path) => Some(TsconfigDiscovery::Manual(TsconfigOptions {
                    config_file: path.clone(),
                    references: TsconfigReferences::Auto,
                })),
                Tsconfig::Off => None,
            },
            symlinks: true,
            builtin_modules: true,
            ..ResolveOptions::default()
        };

        let modules = Resolver::new_with_file_system(emitted.clone(), options.clone());
        // `cloneWithOptions` normalizes against OXC defaults; it does not merge
        // with the factory's current settings. The oracle supplies only an empty
        // extension alias, so the exact resolver intentionally has no tsconfig.
        let exact = modules.clone_with_options(ResolveOptions::default());
        let styles = modules.clone_with_options(ResolveOptions {
            extensions: STYLE_EXTENSIONS.iter().copied().map(str::to_owned).collect(),
            ..ResolveOptions::default()
        });
        let runtime = Arc::new(modules.clone_with_options(ResolveOptions {
            tsconfig: None, report_blocked_package_targets: tsconfig == Tsconfig::Auto, ..options.clone()
        }));
        let modules = Arc::new(modules);
        let conditioned = HashMap::from([(options.condition_names.clone(), Arc::clone(&modules))]);
        Self {
            implementations: DashMap::new(),
            runtime,
            root_conditions: DashMap::new(),
            root_projects: DashMap::new(),
            modules,
            exact,
            styles,
            options,
            governs: condition_names.is_none() && tsconfig != Tsconfig::Off,
            governed: RwLock::new(HashMap::new()),
            conditioned: Mutex::new(conditioned),
            declarations: DashMap::new(),
            canonical: DashMap::new(),
            answers: DashMap::new(),
            emitted,
        }
    }

    /// The repository implementation a runtime request reaches, including the
    /// tracked source of an executable build output.
    pub fn resolve(
        &self,
        root: &Path,
        from: &Path,
        written: &str,
        known: Option<&HashMap<String, u32>>,
    ) -> Option<String> {
        if is_declaration(from) { return None; }
        let request = request_of(written)?;
        self.answer(root, from, request, known, &self.project_for(from, ResolutionKind::Runtime).1, ResolutionKind::Runtime, None, &mut true)
    }

    /// [`Self::resolve`] for one of the requests `from` holds, during one walk
    /// that lands every request against the same `known`: `governing` is found
    /// once for all of them, and an answer a file in the same directory under
    /// the same `tsconfig` already found is not resolved again.
    pub(crate) fn resolve_from(
        &self,
        root: &Path,
        from: &Path,
        written: &str,
        known: Option<&HashMap<String, u32>>,
        requests: &FileRequests,
        candidates: &mut Vec<String>,
    ) -> Option<String> {
        let request = request_of(written)?;
        let governing = requests.governing(self, from);
        if let Some(answer) = governing.answers.get(request) {
            return answer.target(candidates);
        }
        let mut missing = Vec::new();
        let file = self.answer(root, from, request, known, &governing.modules, requests.kind(), Some(&mut missing), &mut true);
        let answer = if missing.is_empty() { CachedAnswer::Settled(file) } else { CachedAnswer::Witnessed(file, missing.into()) };
        let file = answer.target(candidates);
        governing.answers.insert(request.to_owned(), answer);
        file
    }

    fn answer(
        &self,
        root: &Path,
        from: &Path,
        request: &str,
        known: Option<&HashMap<String, u32>>,
        modules: &Arc<Resolver>,
        kind: ResolutionKind,
        candidates: Option<&mut Vec<String>>,
        allow_root_paths: &mut bool,
    ) -> Option<String> {
        match self.relative(root, from, request, kind, known) {
            relative::Relative::File(file) => return Some(file),
            relative::Relative::Missing => return None,
            relative::Relative::Unsettled => {}
        }
        if kind == ResolutionKind::Runtime {
            return self.runtime_target(root, from, request, modules, candidates, allow_root_paths, |spelling, answer| {
                match self.land(root, spelling, answer.path(), known) {
                    Landing::File(file) if !is_declaration(&file) => Target::File(file),
                    Landing::Elsewhere => Target::NoFile,
                    _ => Target::ConditionsOnly,
                }
            });
        }
        let mut elsewhere = false;
        for resolver in [modules.as_ref(), &self.exact] {
            if let Some(Target::File(answer)) = self.lookup(resolver, modules, from, request, kind, None, None) {
                match self.land(root, Spelling::Request(request), answer.path(), known) {
                    Landing::File(file) => return Some(file),
                    Landing::Elsewhere => elsewhere = true,
                    Landing::Folded => {}
                }
            }
        }
        if elsewhere { return None; }
        let answer = self.declarations_for(modules).resolve_file(from, request).ok()?;
        let path = answer.path();
        if !is_declaration(path) || !matches!(self.emitted.origin(path), Origin::Disk) {
            return None;
        }
        match self.land(root, Spelling::Request(request), path, known) {
            Landing::File(file) => Some(file),
            Landing::Elsewhere | Landing::Folded => None,
        }
    }

    /// Where a path a resolver found lands: a repository file, somewhere a scan
    /// records nothing, or a file that only matched because the disk ignores case.
    /// A mapped result has already verified the full spelling of its route.
    fn land(&self, root: &Path, spelling: Spelling, path: &Path, known: Option<&HashMap<String, u32>>) -> Landing {
        let (unchecked, emitted) = match spelling {
            Spelling::Request(request) => (Some(request), &self.emitted),
            Spelling::Mapped(emitted) => (None, emitted),
        };
        let resolved = match emitted.origin(path) {
            Origin::Source(source) if self.emitted.vouched(&source) => Cow::Owned(source),
            // The resolver never saw the source, so a link there is read
            // where it points, as an import of it would be.
            Origin::Source(source) => Cow::Owned(self.canonical(&source)),
            Origin::Nowhere => return Landing::Elsewhere,
            Origin::Disk | Origin::Directory => Cow::Borrowed(path),
        };
        let resolved = resolved.as_ref();
        if let Some(file) = to_repo_path(root, resolved, known) {
            if known.is_some_and(|paths| paths.contains_key(&file)) {
                return if unchecked.is_some_and(|request| case_folded(request, resolved)) { Landing::Folded } else { Landing::File(file) };
            }
        }
        let canonical = self.canonical(resolved);
        if unchecked.is_some_and(|request| case_folded(request, &canonical)) {
            return Landing::Folded;
        }
        to_repo_path(root, &canonical, known).map_or(Landing::Elsewhere, Landing::File)
    }

    /// A declaration chosen by a source condition or main field may sit
    /// beside an executable package entry. Ask for the implementation under
    /// the runtime conditions before accepting the declaration-only miss.
    fn lookup(&self, resolver: &Resolver, project: &Resolver, from: &Path, request: &str, kind: ResolutionKind, mut witnesses: Option<(&Path, &mut Vec<String>)>, mapped_root: Option<&Path>) -> Option<Target> {
        let directory = from.parent()?;
        // resolve_file caches the governing project (including its absence) per
        // importer across clones. An ordinary request must never populate that slot.
        // A relative request has its witnesses collected under a project too:
        // a manifest below it can send the lookup anywhere there.
        let relative = crate::specifier::is_relative(request);
        let answer = Target::from_result(match witnesses.as_mut() {
            Some((root, paths)) if relative || resolver.options().tsconfig.is_none() => self.runtime_with_witnesses(resolver, from, request, root, paths),
            _ if resolver.options().tsconfig.is_some() => resolver.resolve_file(from, request),
            _ => resolver.resolve(directory, request),
        })?;
        let Target::File(file) = &answer else { return Some(answer); };
        if kind == ResolutionKind::Type || !is_declaration(file.path()) { return Some(answer); }
        let implementation = self.implementations.entry((project.options().condition_names.clone(), mapped_root.map(Path::to_owned))).or_insert_with(|| {
            Arc::new(project.clone_with_options(ResolveOptions {
                tsconfig: None,
                condition_names: project.options().condition_names.clone(),
                report_blocked_package_targets: project.options().report_blocked_package_targets,
                restrictions: vec![oxc_resolver::Restriction::AvailablePackageTarget(Arc::new(|path| !is_declaration(path)))],
                ..self.options.clone()
            }))
        });
        let answer = Target::from_result(match witnesses {
            Some((root, paths)) => self.runtime_with_witnesses(&implementation, from, request, root, paths),
            None => implementation.resolve(directory, request),
        });
        match answer {
            Some(Target::File(file)) if is_declaration(file.path()) => Some(Target::ConditionsOnly),
            None => Some(Target::ConditionsOnly),
            _ => answer,
        }
    }

    /// The runtime entry and its provider manifest, including installed packages.
    pub fn resolution(&self, root: &Path, from: &Path, request: &str) -> Option<oxc_resolver::Resolution> {
        if is_declaration(from) { return None; }
        let request = request_of(request)?;
        let modules = self.project_for(from, ResolutionKind::Runtime).1;
        self.runtime_target(root, from, request, &modules, None, &mut true, |_, file| Target::File(file))
    }

    fn canonical(&self, path: &Path) -> PathBuf {
        self.canonical_if_present(path).unwrap_or_else(|| path.to_owned())
    }

    pub(crate) fn canonical_if_present(&self, path: &Path) -> Option<PathBuf> {
        if let Some(known) = self.canonical.get(path) {
            return known.clone();
        }
        self.canonical.entry(path.to_owned()).or_insert_with(|| {
            self.emitted.see(path, crate::publication_inputs::Look::Canonical);
            std::fs::canonicalize(path).ok()
        }).clone()
    }
}

pub(crate) fn is_declaration(path: impl AsRef<Path>) -> bool {
    path.as_ref().file_name().and_then(|name| name.to_str()).and_then(declaration_stem).is_some()
}

/// A specifier as a resolvable request, cut at a build tool's `?` or `#`
/// suffix. A leading `#` is a subpath import the `imports` field maps, not a
/// fragment, and `specifier.ts` `requestOf` draws the same line.
pub fn request_of(value: &str) -> Option<&str> {
    let trimmed = value.trim();
    if trimmed.is_empty() || trimmed.starts_with("data:") || trimmed.starts_with("node:") {
        return None;
    }
    let fragment = trimmed.char_indices().skip(1).find(|&(_, c)| c == '#').map(|(at, _)| at);
    let cut = [trimmed.find('?'), fragment]
        .into_iter()
        .flatten()
        .min()
        .unwrap_or(trimmed.len());
    (cut > 0).then(|| &trimmed[..cut])
}

#[path = "resolve_relative.rs"]
mod relative;
#[path = "resolve_style.rs"]
mod style;

/// Where a found path lands.
enum Landing {
    File(String),
    /// Outside the repository, under an excluded directory, or built output
    /// with no source: found, and not a file a scan records.
    Elsewhere,
    /// A different name that matched only because the disk ignores case.
    Folded,
}

fn case_folded(request: &str, resolved: &Path) -> bool {
    let asked = Path::new(request)
        .file_name()
        .and_then(|name| name.to_str())
        .map(stem)
        .unwrap_or(request);
    let found = resolved
        .file_name()
        .and_then(|name| name.to_str())
        .map(stem)
        .unwrap_or_default();
    asked != found && asked.eq_ignore_ascii_case(found)
}

fn stem(name: &str) -> &str {
    if let Some(stem) = declaration_stem(name) {
        return stem;
    }
    match name.rfind('.') {
        Some(0) | None => name,
        Some(at) => &name[..at],
    }
}

/// Where `absolute` sits in the repository, or nothing when it is outside the
/// checkout or under a directory the scan declines. A `build/` is declined
/// unless `known`, Git's listing, holds the file: the evidence the seeder
/// reads, so an import lands on every file a scan would read and on nothing
/// the disk alone put there.
fn to_repo_path(root: &Path, absolute: &Path, known: Option<&HashMap<String, u32>>) -> Option<String> {
    let (file, only_listed) = repo_path(root, absolute)?;
    (!only_listed || known.is_some_and(|paths| paths.contains_key(&file))).then_some(file)
}

/// A repository-relative path git could list: a tracked `build/` file is
/// source, so a missing candidate there can appear as one.
fn listable_repo_path(root: &Path, absolute: &Path) -> Option<String> {
    repo_path(root, absolute).map(|(file, _)| file)
}

/// The path from the root, and whether only a listing can admit it.
fn repo_path(root: &Path, absolute: &Path) -> Option<(String, bool)> {
    let relative = absolute.strip_prefix(root).ok()?;
    if relative.as_os_str().is_empty() {
        return None;
    }
    let mut parts = Vec::new();
    let mut only_listed = false;
    for component in relative.components() {
        let Component::Normal(part) = component else {
            return None;
        };
        let part = part.to_str()?;
        if crate::path::excluded_when_listed(part) {
            return None;
        }
        only_listed |= crate::path::excluded(part);
        parts.push(part);
    }
    Some((parts.join("/"), only_listed))
}

#[cfg(test)]
#[path = "resolve_tsconfig_tests.rs"]
mod tsconfig_tests;

#[cfg(test)]
#[path = "resolve_tests.rs"]
mod tests;

#[path = "resolve_project.rs"]
mod project;

#[path = "resolve_witness.rs"]
mod witness;

/// The root a scan resolves from: the resolver follows links and answers with
/// canonical paths, so a repository path is cut from the canonical root, and
/// every importer is spelled from it. An entry that takes a root calls this
/// once; a root that cannot be read stays as given.
pub(crate) fn checkout_root(root: &Path) -> PathBuf {
    std::fs::canonicalize(root).unwrap_or_else(|_| root.to_owned())
}
