//! The TypeScript project and export conditions that govern one importing file.
// compass: variance-authority.reach.source-scan

use super::*;

impl Resolvers {
    /// The module resolver for a request written in `from`: the default
    /// conditions plus the `customConditions` of the `tsconfig` that governs
    /// `from` — the config `oxc_resolver` already picked for its `paths`.
    pub(super) fn modules_for(&self, from: &Path) -> Arc<Resolver> {
        self.governed_by(from).1
    }

    /// The `tsconfig` that governs `from`, when one is read, and the module
    /// resolver it selects.
    fn governed_by(&self, from: &Path) -> (Option<Arc<TsConfig>>, Arc<Resolver>) {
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
    pub(crate) fn governing(&self, from: &Path) -> Governing {
        let (tsconfig, modules) = self.governed_by(from);
        let directory = from.parent().unwrap_or(from).to_owned();
        let answers = Arc::clone(&self.answers.entry((tsconfig.as_ref().map(|config| config.path().to_owned()), directory)).or_default());
        Governing { modules, answers, tsconfig }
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
