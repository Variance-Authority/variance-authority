//! The TypeScript project and export conditions that govern one importing file.
// compass: variance-authority.reach.source-scan

use std::sync::OnceLock;

use oxc_resolver::PathUtil;

use super::*;

fn extend_conditions(names: &mut Vec<String>, custom: Vec<String>) {
    for name in custom {
        if !names.contains(&name) {
            names.push(name);
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Hash)]
pub(crate) enum ResolutionKind { Runtime, Type }

/// One importing file's requests of the same kind share a governing project and its answers.
pub(crate) struct FileRequests {
    kind: ResolutionKind,
    governing: OnceLock<Governing>,
}

impl ResolutionKind {
    pub(crate) fn for_file(self) -> FileRequests {
        FileRequests { kind: self, governing: OnceLock::new() }
    }
}

impl FileRequests {
    pub(super) fn kind(&self) -> ResolutionKind { self.kind }

    pub(super) fn governing(&self, resolvers: &Resolvers, from: &Path) -> &Governing {
        self.governing.get_or_init(|| resolvers.governing(from, self.kind))
    }
}

/// The request that types `request`: `@s/n` is typed by `@types/s__n`. None for one that is itself of that scope.
pub(crate) fn typed_by(request: &str) -> Option<String> {
    if request.starts_with("@types/") { return None; }
    Some(match request.strip_prefix('@') {
        Some(scoped) => { let (scope, name) = scoped.split_once('/')?; format!("@types/{scope}__{name}") }
        None => format!("@types/{request}"),
    })
}

impl Resolvers {
    /// Type requests and explicitly named projects use the importing file's compiler paths.
    pub(super) fn project_for(&self, from: &Path, kind: ResolutionKind) -> (Option<Arc<TsConfig>>, Arc<Resolver>) {
        if kind == ResolutionKind::Runtime && !matches!(self.options.tsconfig, Some(TsconfigDiscovery::Manual(_))) {
            return (None, Arc::clone(&self.runtime));
        }
        let found = self.modules.find_tsconfig(from);
        let Ok(Some(tsconfig)) = found else {
            return (None, Arc::clone(&self.modules));
        };
        let path = tsconfig.path();
        if !self.governs {
            return (Some(tsconfig), Arc::clone(&self.modules));
        }
        if let Some(found) = self.governed.read().ok().and_then(|held| held.get(path).cloned()) {
            return (Some(tsconfig), found);
        }
        let resolver = match self.emitted.configs.custom_conditions(path).value {
            Some(custom) if !custom.is_empty() => self.with_conditions(custom),
            _ => Arc::clone(&self.modules),
        };
        if let Ok(mut held) = self.governed.write() {
            held.insert(path.to_owned(), Arc::clone(&resolver));
        }
        (Some(tsconfig), resolver)
    }

    /// The projects whose `paths` and `baseUrl` a package request from `from` may be mapped through: its own, and
    /// the checkout root's, which runtime requests fall back to. None when its own does not read.
    pub(crate) fn projects_over(&self, root: &Path, from: &Path) -> Option<Vec<Arc<TsConfig>>> {
        let Some(discovery) = &self.options.tsconfig else { return Some(Vec::new()) };
        let own = self.modules.find_tsconfig(from).ok()?;
        let at_root = matches!(discovery, TsconfigDiscovery::Auto).then(|| self.exact.resolve_tsconfig(root).ok()).flatten();
        Some(own.into_iter().chain(at_root).collect())
    }

    /// What every request written in `from` resolves under, found once per file.
    fn governing(&self, from: &Path, kind: ResolutionKind) -> Governing {
        let (tsconfig, modules) = self.project_for(from, kind);
        let directory = from.parent().unwrap_or(from).to_owned();
        let project = tsconfig.map(|config| config.path().to_owned());
        let packages = Arc::clone(&self.answers.entry((project.clone(), self.package_scope(&directory), kind)).or_default());
        // The outer map already separates directories, and only neighbours share
        // these shards. A directory that is its own package scope keeps the table
        // made above, which the whole scope shares.
        let answers = Arc::clone(&self.answers.entry((project, directory, kind)).or_insert_with(|| {
            Arc::new(Answers::with_shard_amount(2))
        }));
        Governing { modules, answers, packages }
    }

    /// The nearest directory, `directory` included, that holds a `node_modules` or
    /// a `package.json`; empty when none does. Nothing below it installs a package
    /// or names one, so under one project a package request reads the same from
    /// everywhere in it.
    fn package_scope(&self, directory: &Path) -> PathBuf {
        if let Some(known) = self.package_scopes.get(directory) { return known.clone(); }
        let holds = |name| self.canonical_if_present(&directory.join(name)).is_some();
        let scope = if holds("node_modules") || holds("package.json") {
            directory.to_owned()
        } else {
            directory.parent().map_or_else(PathBuf::new, |parent| self.package_scope(parent))
        };
        self.package_scopes.insert(directory.to_owned(), scope.clone());
        scope
    }

    /// The same runtime order supplies both a landed repository path and the
    /// raw entry with its provider manifest. An ordinary file outside the scan
    /// is a settled answer in both cases.
    pub(super) fn runtime_target<T, W: Witness>(
        &self, root: &Path, from: &Path, request: &str, modules: &Resolver,
        mut candidates: Option<&mut W>, allow_root_paths: &mut bool, project: impl Fn(Spelling, Resolution) -> Target<T>,
    ) -> Option<T> {
        let package = package_request(request);
        let mut attempt = |resolver: &Resolver, conditions: &Resolver| {
            let target = match self.lookup(resolver, conditions, from, request, ResolutionKind::Runtime, (root, candidates.as_deref_mut()), None)? {
                Target::File(file) => project(Spelling::Request(request), file),
                Target::ConditionsOnly => Target::ConditionsOnly,
                Target::NoFile => Target::NoFile,
            };
            if !matches!(target, Target::File(_)) { *allow_root_paths = false; }
            Some(target)
        };
        match attempt(modules, modules) {
            Some(Target::File(file)) => return Some(file),
            Some(Target::NoFile) => return None,
            _ => {}
        }
        if !package || !matches!(self.options.tsconfig, Some(TsconfigDiscovery::Auto)) {
            return match attempt(&self.exact, modules) {
                Some(Target::File(file)) => Some(file),
                _ => None,
            };
        }
        let conditions = self.root_conditions(root);
        if let Some(resolver) = &conditions {
            match attempt(resolver, resolver) {
                Some(Target::File(file)) => return Some(file),
                Some(Target::NoFile) => return None,
                _ => {}
            }
        }
        if !*allow_root_paths { return None; }

        // Reading the checkout root in isolation keeps its project references
        // out of runtime paths and out of the importer's type-resolution cache.
        let paths = self.root_projects.entry(root.to_owned()).or_insert_with(|| {
            let config = Resolver::new_with_file_system(self.emitted.clone(), ResolveOptions::default()).resolve_tsconfig(root).ok()?;
            let emitted = self.emitted.exact_names(root);
            let options = conditions.as_deref().unwrap_or(modules).options().clone();
            let resolver = Resolver::new_with_file_system(emitted.clone(), options);
            Some(Arc::new(RootPaths { config, resolver, emitted }))
        }).clone()?;
        for path in paths.config.resolve_path_alias(request) {
            let path = path.normalize();
            let Some(mapped) = path.to_str() else { continue };
            match self.lookup(&paths.resolver, &paths.resolver, from, mapped, ResolutionKind::Runtime, (root, candidates.as_deref_mut()), Some(root)) {
                None => continue,
                Some(Target::File(file)) => {
                    if let Target::File(file) = project(Spelling::Mapped(&paths.emitted), file) { return Some(file); }
                }
                _ => {}
            }
            *allow_root_paths = false;
            break;
        }
        None
    }

    /// The export conditions the checkout root and its extends chain add.
    fn root_conditions(&self, root: &Path) -> Option<Arc<Resolver>> {
        if !self.governs { return None; }
        self.root_conditions.entry(root.to_owned()).or_insert_with(|| {
            let custom = self.emitted.configs.custom_conditions(&root.join("tsconfig.json")).value?;
            let mut options = self.runtime.options().clone();
            extend_conditions(&mut options.condition_names, custom);
            (options.condition_names != self.runtime.options().condition_names)
                .then(|| Arc::new(self.runtime.clone_with_options(options)))
        }).clone()
    }

    fn with_conditions(&self, custom: Vec<String>) -> Arc<Resolver> {
        let mut names = self.options.condition_names.clone();
        extend_conditions(&mut names, custom);
        let Ok(mut held) = self.conditioned.lock() else {
            return Arc::clone(&self.modules);
        };
        Arc::clone(held.entry(names.clone()).or_insert_with(|| {
            Arc::new(self.modules.clone_with_options(ResolveOptions {
                condition_names: names,
                ..self.options.clone()
            }))
        }))
    }

    /// The install's declaration answer for a request, including its provider manifest.
    pub fn declaration_resolution(&self, from: &Path, request: &str, mut probed: Option<&mut Vec<PathBuf>>) -> Option<oxc_resolver::Resolution> {
        let request = request_of(request)?;
        // Only project-selected conditions can change the declaration resolver.
        // A named project's declaration mappings are read by resolve_dts itself.
        let modules = if self.governs { self.project_for(from, ResolutionKind::Type).1 } else { Arc::clone(&self.modules) };
        let direct = self.declarations_probed(&modules, from, request, probed.as_deref_mut()).filter(|answer| {
            let path = answer.path().to_string_lossy();
            path.ends_with(".ts") || path.ends_with(".mts") || path.ends_with(".cts")
                || path.ends_with(".tsx")
        });
        if direct.is_some() || request.starts_with('.') { return direct; }
        let typed = typed_by(request)?;
        self.declarations_probed(&modules, from, &typed, probed).filter(|answer| {
            is_declaration(answer.path())
        })
    }

    /// The declaration resolver beside `modules`: its options, with `.d.ts` as
    /// the only extension and a nodenext `./context.js` read as
    /// `./context.d.ts`. `clone_with_options` shares the cache.
    pub(super) fn declarations_for(&self, modules: &Resolver) -> Arc<Resolver> {
        let options = modules.options();
        let build = || {
            Arc::new(modules.clone_with_options(ResolveOptions {
                extensions: vec![".d.ts".to_owned()],
                extension_alias: [(".js", ".d.ts"), (".mjs", ".d.mts"), (".cjs", ".d.cts")]
                    .map(|(from, to)| (from.to_owned(), vec![to.to_owned()]))
                    .to_vec(),
                ..options.clone()
            }))
        };
        if let Some(held) = self.declarations.get(&options.condition_names) {
            return Arc::clone(&held);
        }
        Arc::clone(&self.declarations.entry(options.condition_names.clone()).or_insert_with(build))
    }

}
