//! The TypeScript project and export conditions that govern one importing file.
// compass: variance-authority.reach.source-scan

use std::sync::OnceLock;

use super::*;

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

impl Resolvers {
    /// Compiler paths belong to type requests and explicitly named projects.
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
        let resolver = match self.emitted.configs.custom_conditions(path) {
            Some(custom) if !custom.is_empty() => self.with_conditions(custom),
            _ => Arc::clone(&self.modules),
        };
        if let Ok(mut held) = self.governed.write() {
            held.insert(path.to_owned(), Arc::clone(&resolver));
        }
        (Some(tsconfig), resolver)
    }

    /// What every request written in `from` resolves under, found once per file.
    fn governing(&self, from: &Path, kind: ResolutionKind) -> Governing {
        let (tsconfig, modules) = self.project_for(from, kind);
        let directory = from.parent().unwrap_or(from).to_owned();
        let project = tsconfig.as_ref().map(|config| config.path().to_owned());
        let answers = Arc::clone(&self.answers.entry((project, directory, kind)).or_default());
        Governing { modules, answers, tsconfig }
    }

    pub(super) fn automatic_package(&self, request: &str) -> bool {
        matches!(self.options.tsconfig, Some(TsconfigDiscovery::Auto))
            && !crate::specifier::is_relative(request) && !Path::new(request).is_absolute()
    }

    /// Only a package miss can use additional export conditions. The checkout
    /// root and its extends chain supply names, never compiler path mappings.
    pub(super) fn root_conditions(&self, root: &Path, request: &str) -> Option<Arc<Resolver>> {
        if !self.governs || !self.automatic_package(request) { return None; }
        self.root_conditions.entry(root.to_owned()).or_insert_with(|| {
            let custom = self.emitted.configs.custom_conditions(&root.join("tsconfig.json"))?;
            let mut options = self.runtime.options().clone();
            for name in custom {
                if !options.condition_names.contains(&name) { options.condition_names.push(name); }
            }
            (options.condition_names != self.runtime.options().condition_names)
                .then(|| Arc::new(self.runtime.clone_with_options(options)))
        }).clone()
    }

    fn with_conditions(&self, custom: Vec<String>) -> Arc<Resolver> {
        let mut names = self.options.condition_names.clone();
        for name in custom {
            if !names.contains(&name) {
                names.push(name);
            }
        }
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
    pub fn declaration_resolution(&self, from: &Path, request: &str) -> Option<oxc_resolver::Resolution> {
        let request = request_of(request)?;
        // Only project-selected conditions can change the declaration resolver.
        // A named project's declaration mappings are read by resolve_dts itself.
        let modules = if self.governs { self.project_for(from, ResolutionKind::Type).1 } else { Arc::clone(&self.modules) };
        let direct = modules.resolve_dts(from, request).ok().filter(|answer| {
            let path = answer.path().to_string_lossy();
            path.ends_with(".ts") || path.ends_with(".mts") || path.ends_with(".cts")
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
