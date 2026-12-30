//! One entry of the lexicon: what a specifier resolves to from its importer, and
//! the public names its declarations publish, or why it publishes none.
//!
//! An entry whose resolution and digested sources are where the last refresh left
//! them is carried whole; everything else is read again from the declaration graph.

// compass: variance-authority.reach.relations

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
use std::path::{Path, PathBuf};
use crate::harvest::SourceSymbol;
use crate::resolve::Resolvers;
use super::purposes::purpose;
use super::files::Files;
use super::looked::Looked;
use super::skilled::skills;
use super::{boundary, relative, Api, Identity, Name, Readme, Source};

fn identity(root: &Path, resolution: &oxc_resolver::Resolution, files: &Files) -> Option<Identity> {
    let path = resolution.package_json()?.path();
    let value = files.manifest(path)?;
    Some(Identity {
        name: value.get("name")?.as_str()?.to_owned(),
        version: value.get("version")?.as_str()?.to_owned(),
        manifest: relative(root, path),
    })
}

/// The README beside the runtime package's manifest — named by the resolver's answer, not found by a walk.
fn readme(root: &Path, runtime: &Option<Identity>, files: &Files) -> Option<Readme> {
    let manifest = root.join(&runtime.as_ref()?.manifest);
    let path = manifest.parent()?.join("README.md");
    if !path.exists() { return None; }
    let at = relative(root, &path);
    let lines = files.read(&path).map_err(|error| error.to_string()).and_then(|file| file.text().map(|text| text.lines().count() as u32).map_err(|error| error.to_string()));
    Some(match lines {
        Ok(lines) => Readme { at, lines: Some(lines), unreadable: None },
        Err(error) => Readme { at, lines: None, unreadable: Some(error) },
    })
}

fn unchanged(root: &Path, prior: &Api, runtime: &Option<Identity>, declarations: &Option<Identity>, at: &str, files: &Files) -> bool {
    prior.entrypoint.as_deref() == Some(at) && &prior.runtime == runtime && &prior.declarations == declarations
        && prior.sources.as_ref().is_some_and(|sources| sources.iter().all(|source|
            files.digest(&root.join(&source.at)).as_deref() == Some(source.digest.as_str())))
}

struct Reader<'a> {
    root: &'a Path, package: Option<PathBuf>,
    resolver: &'a Resolvers,
    files: &'a Files,
    cache: HashMap<PathBuf, Vec<Name>>,
    stack: HashSet<PathBuf>,
    sources: BTreeSet<PathBuf>,
    looked: Looked<'a>, within: Option<PathBuf>,
}

impl Reader<'_> {
    fn names(&mut self, file: &Path) -> &[Name] {
        if !self.cache.contains_key(file) {
            if !self.stack.insert(file.to_owned()) { return &[]; }
            let found = self.read(file);
            self.stack.remove(file);
            self.cache.insert(file.to_owned(), found);
        }
        &self.cache[file]
    }

    /// The export map orders names by spelling and then kind. A single spelling
    /// can publish both a type and a value.
    fn named(&mut self, file: &Path, spelling: &str) -> &[Name] {
        let names = self.names(file);
        let start = names.partition_point(|name| name.name.as_str() < spelling);
        let rest = &names[start..];
        &rest[..rest.partition_point(|name| name.name == spelling)]
    }

    fn read(&mut self, file: &Path) -> Vec<Name> {
        let Some(module) = self.files.module(file) else { return Vec::new() };
        self.sources.insert(file.to_owned());
        if module.unknown { return Vec::new(); }
        let utf16 = &module.utf16;
        let mut names = BTreeMap::<(String, String), Name>::new();
        for export in &module.exports {
            let Some(public) = &export.exported else {
                if let Some(from) = &export.from {
                    if let Some(target) = self.target(file, from) {
                        for name in self.names(&target).iter().filter(|name| name.name != "default") {
                            names.entry((name.name.clone(), name.kind.clone())).or_insert_with(|| name.clone());
                        }
                    }
                }
                continue;
            };
            if let Some(from) = &export.from {
                if export.imported.as_deref() == Some("*") {
                    let name = Name { name: public.clone(), kind: "namespace".to_owned(),
                        at: relative(self.root, file), line: export.line,
                        signature: crate::dependency_namespace::text(&utf16, export.signature.as_ref()),
                        doc: crate::dependency_namespace::doc(&utf16, export.doc.as_ref()) };
                    names.entry((name.name.clone(), name.kind.clone())).or_insert(name);
                    continue;
                }
                if let Some(target) = self.target(file, from) {
                    for mut name in self.named(&target, export.imported.as_deref().unwrap_or(public)).iter().cloned() {
                        name.name = public.clone();
                        names.entry((name.name.clone(), name.kind.clone())).or_insert(name);
                    }
                }
                continue;
            }
            let local = export.local.as_deref().unwrap_or(public);
            let matched = module.symbols_named(local);
            // A name is a spelling: a statement that declares what it exports
            // binds that declaration, and `export { Kind }` every one spelled so.
            let written = |symbol: &SourceSymbol| symbol.signature.as_ref().zip(export.signature.as_ref())
                .is_some_and(|(own, statement)| statement.start <= own.start && own.end <= statement.end);
            if !matched.is_empty() {
                let binds_declaration = matched.iter().any(written);
                for symbol in matched.iter().filter(|symbol| !binds_declaration || written(symbol)) {
                    let name = Name { name: public.clone(), kind: symbol.kind.to_owned(),
                        at: relative(self.root, file), line: symbol.line,
                        signature: crate::dependency_namespace::text(&utf16, symbol.signature.as_ref()),
                        doc: crate::dependency_namespace::doc(&utf16, symbol.doc.as_ref().or(export.doc.as_ref())) };
                    names.entry((name.name.clone(), name.kind.clone())).or_insert(name);
                }
            } else if let Some((request, imported)) = module.imports.get(local) {
                if let Some(target) = self.target(file, request) {
                    for mut name in self.named(&target, imported).iter().cloned() {
                        name.name = public.clone();
                        names.entry((name.name.clone(), name.kind.clone())).or_insert(name);
                    }
                }
            } else {
                let name = Name { name: public.clone(), kind: "export".to_owned(),
                    at: relative(self.root, file), line: export.line,
                    signature: crate::dependency_namespace::text(&utf16, export.signature.as_ref()),
                    doc: crate::dependency_namespace::doc(&utf16, export.doc.as_ref()) };
                names.entry((name.name.clone(), name.kind.clone())).or_insert(name);
            }
        }
        if names.is_empty() {
            // `export =` publishes what the module record does not hold, so the
            // tree the record was read from answers it, for both readings.
            for symbol in &module.namespace {
                let name = Name { name: symbol.name.clone(), kind: symbol.kind.clone(),
                    at: relative(self.root, file), line: symbol.line,
                    signature: symbol.signature.clone(), doc: symbol.doc.clone() };
                names.entry((name.name.clone(), name.kind.clone())).or_insert(name);
            }
            if names.is_empty() {
                for request in &module.forwarded {
                    if let Some(target) = self.target(file, &request) {
                        for name in self.names(&target) {
                            names.entry((name.name.clone(), name.kind.clone())).or_insert_with(|| name.clone());
                        }
                    }
                }
            }
        }
        names.into_values().collect()
    }

    fn target(&mut self, from: &Path, specifier: &str) -> Option<PathBuf> {
        let mut probed = Vec::new();
        let answer = self.resolver.declaration_resolution(from, specifier, Some(&mut probed));
        // An answer in another package is refused below, so only this package's directories can change it.
        if let Some(within) = &self.within { self.looked.probed(probed, Some(within)); }
        let answer = answer?;
        if !boundary::permits(self.resolver, self.package.as_deref(), answer.package_json().map(|manifest| manifest.path()), answer.path(), specifier) { return None; }
        if let Some(manifest) = answer.package_json() { self.sources.insert(manifest.path().to_owned()); }
        Some(answer.path().to_owned())
    }
}
pub(super) fn api(root: &Path, importer: &Path, specifier: &str, resolver: &Resolvers, files: &Files, previous: Option<&Api>) -> (Api, bool) {
    let (mut looked, mut probed) = (Looked::new(root, resolver), Vec::new());
    let runtime_resolution = resolver.resolution(root, importer, specifier, Some(&mut probed));
    let declaration_resolution = resolver.declaration_resolution(importer, specifier, Some(&mut probed));
    looked.probed(probed, None);
    let runtime = runtime_resolution.as_ref().and_then(|resolution| identity(root, resolution, files));
    let declarations = declaration_resolution.as_ref().and_then(|resolution| identity(root, resolution, files));
    let Some(declaration) = declaration_resolution else {
        let reason = if runtime_resolution.is_some() {
            format!("the project resolver found no declarations for `{specifier}` from {}", relative(root, importer))
        } else {
            format!("the project resolver could not resolve `{specifier}` from {}", relative(root, importer))
        };
        let readme = readme(root, &runtime, files);
        let skills = skills(root, &runtime, &declarations);
        let purpose = purpose(root, &runtime, &declarations, None, files);
        return (Api { runtime, declarations, entrypoint: None, names: None, sources: None, unavailable: Some(reason), readme, purpose, skills, looked: looked.held() }, false);
    };
    let entrypoint = relative(root, declaration.path());
    if let Some(prior) = previous.filter(|prior| unchanged(root, prior, &runtime, &declarations, &entrypoint, files)) {
        // A README is not among the digested sources, so an entry that publishes no names reads it again.
        let readme = prior.unavailable.is_some().then(|| readme(root, &runtime, files)).flatten();
        // Nor is it: the words a package says about itself are read again, so a README edit reaches the next refresh.
        // Nor are its skills: a `SKILL.md` is read again on every refresh.
        let skills = skills(root, &runtime, &declarations);
        let purpose = purpose(root, &runtime, &declarations, prior.names.as_deref(), files);
        // Its re-exports were looked up by the last reading, whose directories stand.
        let mut looked = [looked.held(), prior.looked.clone()].concat();
        looked.sort_unstable();
        looked.dedup();
        return (Api { readme, purpose, skills, looked, ..prior.clone() }, true);
    }
    let within = declaration.package_json().and_then(|manifest| Some(resolver.canonical_if_present(manifest.path())?.parent()?.to_owned()));
    let mut reader = Reader { root, package: declaration.package_json().map(|manifest| manifest.path().to_owned()), resolver, files, cache: HashMap::new(), stack: HashSet::new(), sources: BTreeSet::new(), looked, within };
    if let Some(resolution) = runtime_resolution.as_ref() {
        if let Some(manifest) = resolution.package_json() { reader.sources.insert(manifest.path().to_owned()); }
    }
    if let Some(manifest) = declaration.package_json() { reader.sources.insert(manifest.path().to_owned()); }
    let names = reader.names(declaration.path()).to_vec();
    let sources = reader.sources.iter().filter_map(|path|
        Some(Source { at: relative(root, path), digest: files.digest(path)? })).collect();
    let unavailable = names.is_empty().then(|| format!("the declarations for `{specifier}` publish no names this reader can enumerate"));
    let readme = unavailable.is_some().then(|| readme(root, &runtime, files)).flatten();
    let skills = skills(root, &runtime, &declarations);
    let purpose = purpose(root, &runtime, &declarations, Some(&names), files);
    (Api { runtime, declarations, entrypoint: Some(entrypoint), names: Some(names), sources: Some(sources), unavailable, readme, purpose, skills, looked: reader.looked.held() }, false)
}

#[cfg(test)]
mod tests {
    use super::api;
    use crate::resolve::{Resolvers, Tsconfig};

    #[test]
    fn a_local_export_keeps_the_declaration_its_statement_binds() {
        let root = std::env::temp_dir().join(format!("sense-local-export-{}", std::process::id()));
        let kit = root.join("node_modules/kit");
        std::fs::create_dir_all(&kit).unwrap();
        std::fs::write(kit.join("package.json"), r#"{"name":"kit","types":"index.d.ts","main":"index.js"}"#).unwrap();
        std::fs::write(kit.join("index.js"), "").unwrap();
        std::fs::write(kit.join("index.d.ts"), "export interface Shared {}\ndeclare const Shared: true;\nexport { Shared as Alias };\n").unwrap();
        let resolver = Resolvers::new(Tsconfig::Auto, None);
        let (entry, _) = api(&root, &root.join("app.ts"), "kit", &resolver, &super::Files::default(), None);
        let names = entry.names.unwrap();
        let lines = |spelling: &str| {
            let mut lines: Vec<_> = names.iter().filter(|name| name.name == spelling).map(|name| name.line).collect();
            lines.sort_unstable();
            lines
        };
        assert_eq!(lines("Shared"), [1]);
        assert_eq!(lines("Alias"), [1, 2]);
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn shared_declarations_keep_each_entrys_cycles_aliases_and_package_boundary() {
        let root = std::env::temp_dir().join(format!("sense-shared-declarations-{}", std::process::id()));
        let files = [
            ("package.json", r#"{"name":"app"}"#),
            ("node_modules/kit/package.json", r#"{"name":"kit","version":"1","exports":{"./a":"./a.d.ts","./b":"./b.d.ts"}}"#),
            ("node_modules/kit/a.d.ts", "export * from './shared'; export * from './cycle-a'; export * from 'other';"),
            ("node_modules/kit/b.d.ts", "import { shared } from './shared'; export { shared as local }; export { shared as renamed } from './shared'; export * from './cycle-b';"),
            ("node_modules/kit/shared.d.ts", "export interface shared {} export declare const shared: true;"),
            ("node_modules/kit/cycle-a.d.ts", "export * from './cycle-b'; export declare const a: true;"),
            ("node_modules/kit/cycle-b.d.ts", "export * from './cycle-a'; export declare const b: true;"),
            ("node_modules/other/package.json", r#"{"name":"other","version":"1","types":"index.d.ts"}"#),
            ("node_modules/other/index.d.ts", "export declare const foreign: true;"),
        ];
        for (path, text) in files {
            let path = root.join(path);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(path, text).unwrap();
        }
        let resolver = Resolvers::new(Tsconfig::Auto, None);
        let importer = root.join("app.ts");
        let files = super::Files::default();
        for (specifier, expected) in [
            ("kit/a", vec!["a", "b", "shared", "shared"]),
            ("kit/b", vec!["a", "b", "local", "local", "renamed", "renamed"]),
        ] {
            let (value, reused) = api(&root, &importer, specifier, &resolver, &files, None);
            assert!(!reused);
            assert_eq!(value.names.unwrap().iter().map(|name| name.name.as_str()).collect::<Vec<_>>(), expected);
            assert!(value.sources.unwrap().iter().all(|source| !source.at.contains("/other/")));
        }
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    #[cfg(unix)]
    fn declaration_walk_keeps_physical_boundaries_and_new_refreshes_see_retargeted_links() {
        let directory = tempfile::tempdir().unwrap();
        let root = std::fs::canonicalize(directory.path()).unwrap();
        let kit = root.join("node_modules/kit");
        for (file, text) in [
            ("package.json", r#"{"name":"consumer"}"#),
            ("node_modules/kit/package.json", r#"{"name":"kit","version":"1","types":"index.d.ts","main":"index.js"}"#),
            ("node_modules/kit/index.js", "export {};"),
            ("node_modules/kit/index.d.ts", "export * from './inside'; export * from './outside'; export * from './node_modules/nested'; export * from './missing';"),
            ("node_modules/kit/allowed.d.ts", "export declare const inside: true;"),
            ("node_modules/kit/changed.d.ts", "export declare const changed: true;"),
            ("node_modules/kit/node_modules/nested.d.ts", "export declare const nested: true;"),
            ("node_modules/away/package.json", r#"{"name":"away","version":"1"}"#),
            ("node_modules/away/away.d.ts", "export declare const escaped: true;"),
        ] {
            let path = root.join(file);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(path, text).unwrap();
        }
        std::os::unix::fs::symlink("allowed.d.ts", kit.join("inside.d.ts")).unwrap();
        std::os::unix::fs::symlink("../away/away.d.ts", kit.join("outside.d.ts")).unwrap();
        let read = || {
            let resolver = Resolvers::new(Tsconfig::Auto, None);
            let (value, reused) = api(&root, &root.join("app.ts"), "kit", &resolver, &super::Files::default(), None);
            assert!(!reused);
            value
        };
        let first = read();
        assert_eq!(first.names.unwrap().iter().map(|name| name.name.as_str()).collect::<Vec<_>>(), ["inside"]);
        assert!(first.sources.unwrap().iter().all(|source| !source.at.contains("/away/") && !source.at.contains("/node_modules/nested")));
        std::fs::remove_file(kit.join("inside.d.ts")).unwrap();
        std::os::unix::fs::symlink("changed.d.ts", kit.join("inside.d.ts")).unwrap();
        assert_eq!(read().names.unwrap().iter().map(|name| name.name.as_str()).collect::<Vec<_>>(), ["changed"]);
    }

}
