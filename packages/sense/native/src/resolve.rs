//! Repository-local module resolution, matching the JavaScript oracle.
//!
//! The resolver reads the disk through `Emitted`, so an import that lands in a
//! workspace package's built output answers with the source it is built from.

use std::borrow::Cow;
use std::collections::HashMap;
use std::path::{Component, Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock, RwLock};

use dashmap::DashMap;
use oxc_resolver::{
    ResolveOptions, ResolverGeneric, TsConfig, TsconfigDiscovery, TsconfigOptions, TsconfigReferences,
};

use napi::Either;

use crate::emitted::{Emitted, Origin};

type Resolver = ResolverGeneric<Emitted>;

/// Request → the repository file it lands on, for the files one `tsconfig`
/// governs in one directory.
#[derive(Default)]
struct Answers {
    runtime: DashMap<String, CachedAnswer>,
    types: DashMap<String, CachedAnswer>,
}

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
pub(crate) struct Governing {
    modules: Arc<Resolver>,
    answers: Arc<Answers>,
    tsconfig: Option<Arc<TsConfig>>,
}

pub(crate) const MODULE_EXTENSIONS: &[&str] = &[".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"];
/// The extensions a written `.js`, `.mjs` or `.cjs` stands for, in the order
/// they are tried: the module resolver's `extension_alias`, and the listing's.
pub(crate) const EXTENSION_ALIASES: &[(&str, &[&str])] =
    &[(".js", &[".ts", ".tsx", ".js", ".jsx"]), (".mjs", &[".mts", ".mjs"]), (".cjs", &[".cts", ".cjs"])];
/// What a declaration file ends in, which is also where its stem ends:
/// `context.d.ts` is `context`, as a request names it.
const DECLARATION_SUFFIXES: [&str; 3] = [".d.ts", ".d.mts", ".d.cts"];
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

pub struct Resolvers {
    /// An executable package entry can sit behind a configured declaration.
    implementations: DashMap<Vec<String>, Arc<Resolver>>,
    runtime: Arc<Resolver>,
    root_conditions: DashMap<PathBuf, Option<Arc<Resolver>>>,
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
    /// Path → where its links lead. Both maps are asked on nearly every
    /// request from every resolving thread, so they are sharded rather than
    /// held under one lock: on Kibana that lock was the read's second-largest
    /// wait.
    canonical: DashMap<PathBuf, PathBuf>,
    /// Governing `tsconfig` and directory → request → its answer. A request
    /// resolves from the directory it is written in, under the config that owns
    /// the file, so the files sharing both share every answer: on Kibana most
    /// requests repeat a neighbour's, above all the packages no resolver finds.
    answers: DashMap<(Option<PathBuf>, PathBuf), Arc<Answers>>,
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
        let runtime = Arc::new(modules.clone_with_options(ResolveOptions { tsconfig: None, ..options.clone() }));
        let modules = Arc::new(modules);
        let conditioned = HashMap::from([(options.condition_names.clone(), Arc::clone(&modules))]);
        Self {
            implementations: DashMap::new(),
            runtime,
            root_conditions: DashMap::new(),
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
        self.answer(root, from, request, known, &self.project_for(from, false).1, false, None)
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
        governing: &OnceLock<Governing>,
        typed: bool,
        candidates: &mut Vec<String>,
    ) -> Option<String> {
        let request = request_of(written)?;
        let governing = governing.get_or_init(|| self.governing(from, typed));
        let answers = if typed { &governing.answers.types } else { &governing.answers.runtime };
        if let Some(answer) = answers.get(request) {
            return answer.target(candidates);
        }
        let mut missing = Vec::new();
        let file = self.answer(root, from, request, known, &governing.modules, typed, Some(&mut missing));
        let answer = if missing.is_empty() { CachedAnswer::Settled(file) } else { CachedAnswer::Witnessed(file, missing.into()) };
        let file = answer.target(candidates);
        answers.insert(request.to_owned(), answer);
        file
    }

    fn answer(
        &self,
        root: &Path,
        from: &Path,
        request: &str,
        known: Option<&HashMap<String, u32>>,
        modules: &Arc<Resolver>,
        typed: bool,
        mut candidates: Option<&mut Vec<String>>,
    ) -> Option<String> {
        if let relative::Listed::File(file) = self.listed(root, from, request) {
            if (typed || !is_declaration(&file)) && known.is_some_and(|paths| paths.contains_key(&file))
                && to_repo_path(root, &root.join(&file), known).as_ref() == Some(&file)
            {
                return Some(file);
            }
        }
        let mut elsewhere = false;
        let mut attempt = |resolver: &Resolver, project: &Resolver| {
            let witnesses = candidates.as_deref_mut().map(|paths| (root, paths));
            let answer = self.lookup(resolver, project, from, request, typed, witnesses)?;
            match self.land(root, request, answer.path(), known) {
                Landing::File(file) if typed || !is_declaration(&file) => Some(Some(file)),
                Landing::Elsewhere if !typed => Some(None),
                Landing::Elsewhere => { elsewhere = true; None }
                _ => None,
            }
        };
        if let Some(file) = attempt(modules, modules).or_else(|| attempt(&self.exact, modules)) { return file; }
        if !typed {
            let fallback = self.root_conditions(root, request)?;
            let target = attempt(&fallback, &fallback).flatten();
            if let Some(paths) = candidates {
                let directory = from.parent()?;
                self.runtime_with_witnesses(&self.runtime, directory, request, root, paths);
                if target.is_none() { self.runtime_with_witnesses(&fallback, directory, request, root, paths); }
            }
            return target;
        }
        if elsewhere { return None; }
        let answer = self.declarations_for(modules).resolve_file(from, request).ok()?;
        let path = answer.path();
        if !is_declaration(path) || !matches!(self.emitted.origin(path), Origin::Disk) {
            return None;
        }
        match self.land(root, request, path, known) {
            Landing::File(file) => Some(file),
            Landing::Elsewhere | Landing::Folded => None,
        }
    }

    /// Where a path a resolver found lands: a repository file, somewhere a scan
    /// records nothing, or a file that only matched because the disk ignores case.
    fn land(&self, root: &Path, request: &str, path: &Path, known: Option<&HashMap<String, u32>>) -> Landing {
        let resolved = match self.emitted.origin(path) {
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
                return if case_folded(request, resolved) { Landing::Folded } else { Landing::File(file) };
            }
        }
        let canonical = self.canonical(resolved);
        if case_folded(request, &canonical) {
            return Landing::Folded;
        }
        to_repo_path(root, &canonical, known).map_or(Landing::Elsewhere, Landing::File)
    }

    /// A declaration chosen by a source condition or main field may sit
    /// beside an executable package entry. Ask for the implementation under
    /// the runtime conditions before accepting the declaration-only miss.
    fn lookup(&self, resolver: &Resolver, project: &Resolver, from: &Path, request: &str, typed: bool, witnesses: Option<(&Path, &mut Vec<String>)>) -> Option<oxc_resolver::Resolution> {
        let directory = from.parent()?;
        // resolve_file caches the governing project (including its absence) per
        // importer across clones. An ordinary request must never populate that slot.
        let answer = if resolver.options().tsconfig.is_some() {
            resolver.resolve_file(from, request)
        } else {
            resolver.resolve(directory, request)
        }.ok()?;
        if typed || !is_declaration(answer.path()) { return Some(answer); }
        let implementation = self.implementations.entry(project.options().condition_names.clone()).or_insert_with(|| {
            Arc::new(self.modules.clone_with_options(ResolveOptions {
                tsconfig: None,
                condition_names: project.options().condition_names.clone(),
                available_package_targets: true,
                restrictions: vec![oxc_resolver::Restriction::Fn(Arc::new(|path| !is_declaration(path)))],
                ..self.options.clone()
            }))
        });
        let answer = match witnesses.filter(|_| !crate::specifier::is_relative(request)) {
            Some((root, paths)) => self.runtime_with_witnesses(&implementation, directory, request, root, paths),
            None => implementation.resolve(directory, request).ok(),
        }?;
        (!is_declaration(answer.path())).then_some(answer)
    }

    /// The runtime entry and its provider manifest, including installed packages.
    pub fn resolution(&self, root: &Path, from: &Path, request: &str) -> Option<oxc_resolver::Resolution> {
        if is_declaration(from) { return None; }
        let request = request_of(request)?;
        let modules = self.project_for(from, false).1;
        let answer = [modules.as_ref(), &self.exact].into_iter()
            .find_map(|resolver| self.lookup(resolver, &modules, from, request, false, None));
        answer.or_else(|| {
            let fallback = self.root_conditions(root, request)?;
            self.lookup(&fallback, &fallback, from, request, false, None)
        })
    }

    /// The install's declaration answer for a request, including its provider manifest.
    pub fn declaration_resolution(&self, from: &Path, request: &str) -> Option<oxc_resolver::Resolution> {
        let request = request_of(request)?;
        let modules = self.project_for(from, true).1;
        let direct = modules.resolve_dts(from, request).ok().filter(|answer| {
            let path = answer.path().to_string_lossy();
            path.ends_with(".d.ts") || path.ends_with(".d.mts") || path.ends_with(".d.cts")
                || path.ends_with(".ts") || path.ends_with(".mts") || path.ends_with(".cts")
                || path.ends_with(".tsx")
        });
        if direct.is_some() || request.starts_with('.') || request.starts_with("@types/") { return direct; }
        let typed = if let Some(scoped) = request.strip_prefix('@') {
            let mut parts = scoped.splitn(3, '/');
            let scope = parts.next()?;
            let name = parts.next()?;
            let rest = parts.next().map_or(String::new(), |rest| format!("/{rest}"));
            format!("@types/{scope}__{name}{rest}")
        } else {
            format!("@types/{request}")
        };
        modules.resolve_dts(from, &typed).ok().filter(|answer| {
            let path = answer.path().to_string_lossy();
            path.ends_with(".d.ts") || path.ends_with(".d.mts") || path.ends_with(".d.cts")
        })
    }

    fn canonical(&self, path: &Path) -> PathBuf {
        if let Some(known) = self.canonical.get(path) {
            return known.clone();
        }
        let answer = std::fs::canonicalize(path).unwrap_or_else(|_| path.to_owned());
        self.canonical.insert(path.to_owned(), answer.clone());
        answer
    }
}

pub(crate) fn is_declaration(path: impl AsRef<Path>) -> bool {
    path.as_ref().file_name().and_then(|name| name.to_str()).is_some_and(|name| {
        DECLARATION_SUFFIXES.iter().any(|suffix| name.len() > suffix.len() && name.ends_with(suffix))
    })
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
    let declared = DECLARATION_SUFFIXES.iter().find_map(|suffix| name.strip_suffix(suffix));
    if let Some(stem) = declared.filter(|stem| !stem.is_empty()) {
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
    let file = parts.join("/");
    (!only_listed || known.is_some_and(|paths| paths.contains_key(&file))).then_some(file)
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
