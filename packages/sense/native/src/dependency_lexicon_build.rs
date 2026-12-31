//! A catalogue made from the owners, the requests the sites file holds now, and the resolver.
//!
//! A pair or an entry that read nothing that moved is carried from the last catalogue ([`super::carry`]). Every
//! other pair is resolved again, and its entry kept where its resolution and digested sources are as they were. Pairs
//! that resolve to one install share it, and its offers are every specifier its manifest opens and every one a pair
//! imports.

// compass: variance-authority.reach.relations

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::Arc;

use rayon::prelude::*;

use super::catalogue::{Catalogue, Made, MadeInstall, MadePair};
use super::finds;
use super::carry::Carry;
use super::codec::api as encoded;
use super::sites::State;
use super::{entry, files::Files, looked::Looked, relative, stamps, wanted, Api, Owner};
use crate::package_owners::is_manifest;
use crate::publication_inputs::{Seen, State as Observed};
use crate::read_any::{language_of, Language};
use crate::resolve::{Resolvers, Tsconfig};

/// The pairs of each install, in the order they come, installs in the order each first does. An install is read
/// by one thread from its first pair to its last, so its readings live only as long as that run: a walk never
/// leaves its package, and no other install's pair reads these declarations.
fn by_install(keys: &[String]) -> Vec<Vec<usize>> {
    let mut at = HashMap::<&str, usize>::new();
    let mut groups = Vec::<Vec<usize>>::new();
    for (pair, key) in keys.iter().enumerate() {
        let group = *at.entry(key.as_str()).or_insert_with(|| { groups.push(Vec::new()); groups.len() - 1 });
        groups[group].push(pair);
    }
    groups
}

fn targets(value: &serde_json::Value, into: &mut Vec<String>) {
    match value {
        serde_json::Value::String(value) => into.push(value.clone()),
        serde_json::Value::Array(values) => values.iter().for_each(|value| targets(value, into)),
        serde_json::Value::Object(values) => values.values().for_each(|value| targets(value, into)),
        _ => {}
    }
}

fn code_opening(opening: &str) -> bool {
    let last = opening.rsplit('/').next().unwrap_or("");
    let lower = last.to_ascii_lowercase();
    if lower == "package.json" || lower.starts_with("readme") || lower.starts_with("license") { return false; }
    let extension = last.rsplit_once('.').map_or("", |(_, extension)| extension);
    extension.is_empty() || language_of(last) == Some(Language::Module)
}

/// The subpaths an installed manifest names one by one. A pattern such as `./*` opens every file under it, which
/// is a permission and not an API surface, so it is never enumerated: a specifier through it is read when a
/// source file imports it, and not before.
fn openings(package: &str, manifest: &serde_json::Value) -> BTreeSet<String> {
    let Some(exports) = manifest.get("exports") else { return BTreeSet::from([package.to_owned()]) };
    let paths: Vec<(&str, &serde_json::Value)> = match exports.as_object() {
        Some(map) if map.keys().any(|key| key.starts_with('.')) =>
            map.iter().filter(|(key, _)| key.starts_with('.')).map(|(key, value)| (key.as_str(), value)).collect(),
        _ => vec![(".", exports)],
    };
    let mut specifiers = BTreeSet::new();
    for (opening, value) in paths {
        if opening.contains('*') || !code_opening(opening) { continue; }
        let mut offered = Vec::new();
        targets(value, &mut offered);
        if offered.is_empty() { continue; }
        specifiers.insert(if opening == "." { package.to_owned() } else { format!("{package}/{}", opening.trim_start_matches("./")) });
    }
    specifiers
}

/// The paths a reading used: what an entry names, what the build read itself, and what the resolver read. The
/// manifest beside a pair's importer is read by every resolution from it, as the scope a self-reference or a `#`
/// import answers from; a pair asks for neither, since an owner's name is internal, so that read alone takes nothing
/// past the owner row. A resolution that lands in a manifest's directory names it in its entry, but one that fails
/// there names nothing, and the recorder keeps one read per path, so `failed` holds what a resolver of its own read
/// for every resolution from an importer that failed: every manifest in it is used, an importer's own scope
/// included. A package reached through a link is read where the link leads, which can be a tracked manifest.
fn used(root: &Path, resolved: &Seen, failed: &Seen, scopes: &HashSet<&str>, seen: &HashMap<String, Observed>, apis: &[&Api]) -> HashSet<String> {
    let real_root = std::fs::canonicalize(root).unwrap_or_else(|_| root.to_owned());
    let mut used: HashSet<String> = seen.keys().cloned().collect();
    used.extend(apis.iter().flat_map(|api| stamps::read_by(api)));
    let mut read = |path: &Path, scoped: bool| {
        let at = relative(root, path);
        // The read names an installed manifest, which the package owner declines; where its link leads may be one it reads.
        if at.rsplit('/').next() == Some("package.json") && (!scoped || at.split('/').any(|part| part == "node_modules")) {
            let real = std::fs::canonicalize(path).ok().map(|real| relative(&real_root, &real));
            if let Some(real) = real.filter(|real| is_manifest(real)) { used.insert(real); }
        }
        if !scoped || !scopes.contains(at.as_str()) { used.insert(at); }
    };
    for path in resolved.read_whole() { read(&path, true); }
    for path in failed.read_whole() { read(&path, false); }
    used
}

/// The file an owner's packages are resolved from, which need not exist.
pub(super) fn importer(root: &Path, owner: &Owner) -> PathBuf {
    root.join(&owner.directory).join("__variance_dependency__.ts")
}

/// The conditions a pair is resolved under: its declarations first.
fn conditions() -> Vec<String> {
    vec!["types".to_owned(), "import".to_owned(), "default".to_owned()]
}

/// How an entry came from the last catalogue: not at all, by its bytes being what they were, or unread because
/// nothing it read moved.
#[derive(Clone, Copy, PartialEq)]
enum Carried { No, Settled, Whole }

/// One pair's reading: its install, issues, and each specifier with whether the install opens it, its entry
/// id, its reading and how that was carried.
type Read = (String, Vec<String>, Vec<(String, bool, String, Arc<Api>, Carried)>);

/// The catalogue, how many of its entries were carried, and how many resolved to no entrypoint. `moved`
/// is the paths where what the last catalogue saw no longer stood when the refresh began.
pub(super) fn made(root: &Path, owners: Vec<Owner>, manifests: Vec<String>, sites: Option<&State>,
    prior: Option<(&Catalogue, Vec<(String, String)>)>, moved: &[&str], tsconfig: Tsconfig) -> (Made, u32, u32) {
    let (prior, prior_inputs) = prior.unzip();
    let wanted = wanted::of(&owners, sites);
    let carry = prior.map(|prior| {
        let wanted = wanted.keys().map(|(manifest, package)| (manifest.as_str(), package.as_str())).collect();
        let mapping = Resolvers::over(tsconfig.clone(), Some(conditions()), crate::emitted::Emitted::default());
        Carry::of(root, prior, moved, &owners, &wanted, &mapping)
    });
    let owner_rows: HashMap<&str, u32> = owners.iter().enumerate().map(|(at, owner)| (owner.manifest.as_str(), at as u32)).collect();
    let owner_of = |manifest: &str| &owners[owner_rows[manifest] as usize];
    let (emitted, projects) = crate::emitted::Emitted::observing_projects(root);
    // What the resolver reads, a failed resolution's included, which no entry's reading names.
    let resolved = Arc::new(Seen::default());
    let emitted = emitted.seeing(Arc::clone(&resolved));
    let resolver = Resolvers::over(tsconfig.clone(), Some(conditions()), emitted);
    let importer_of = |manifest: &str| importer(root, owner_of(manifest));
    // A pair is resolved for its runtime first, then for its declarations, and whether the runtime failed is kept beside the answer.
    let resolve = |manifest: &str, package: &str, mut probed: Option<&mut Vec<PathBuf>>| {
        let importer = importer_of(manifest);
        let runtime = resolver.resolution(root, &importer, package, probed.as_deref_mut());
        let failed = runtime.is_none();
        (runtime.or_else(|| resolver.declaration_resolution(&importer, package, probed)), failed)
    };
    let pairs: Vec<_> = wanted.iter().collect();
    let (keys, (resolutions, pairs_looked)): (Vec<String>, (Vec<Option<bool>>, Vec<Vec<String>>)) = pairs.par_iter().map(|((manifest, package), _)| {
        if let Some((key, looked)) = carry.as_ref().and_then(|carry| carry.install(manifest, package)) {
            return (key.to_owned(), (None, looked.into_iter().map(str::to_owned).collect()));
        }
        let (mut looked, mut probed) = (Looked::new(root, &resolver), Vec::new());
        let (answer, failed) = resolve(manifest, package, Some(&mut probed));
        looked.probed(probed, None);
        (wanted::install_key(root, manifest, answer.as_ref()), (Some(failed), looked.held()))
    }).unzip();
    // Pairs that resolve to one install share a reading, and the one they share is read from the first of them in
    // key order, so which owner's neighbours (`@types/react` beside one, another copy beside the next) a reading
    // names does not depend on which thread got there first.
    let mut home = HashMap::<&str, &str>::new();
    for (((manifest, _), _), key) in pairs.iter().zip(&keys) { home.entry(key.as_str()).or_insert(manifest.as_str()); }
    let groups = by_install(&keys);
    let mut read: Vec<Option<Read>> = (0..pairs.len()).map(|_| None).collect();
    let done: Vec<(Vec<(usize, Read)>, Vec<(PathBuf, Observed)>, Vec<String>)> = groups.par_iter().map(|group| {
        let key = &keys[group[0]];
        let shared = importer_of(home[key.as_str()]);
        let files = Files::default();
        let mut carried_reads = Vec::new();
        let mut parsed = HashMap::<String, (Arc<Api>, Carried)>::new();
        let readings = group.iter().map(|&pair| {
            let ((manifest, package), imported) = pairs[pair];
            let mut issues = Vec::new();
            let stood = carry.as_ref().filter(|_| resolutions[pair].is_none()).and_then(|carry| carry.opened(manifest, package));
            let opened = if let Some((opened, held)) = stood { issues = held; opened } else {
                resolve(manifest, package, None).0.as_ref().and_then(|answer| answer.package_json())
                    .and_then(|package_json| files.manifest(package_json.path()))
                    .map(|value| openings(package, &value)).unwrap_or_else(|| {
                        issues.push(format!("the project resolver could not locate `{package}` from {}", relative(root, &importer_of(manifest))));
                        BTreeSet::from([package.clone()])
                    })
            };
            let offered: BTreeSet<&String> = opened.iter().chain(imported).collect();
            let offers = offered.into_iter().map(|specifier| {
                let (api, reused) = parsed.entry(specifier.clone()).or_insert_with(|| {
                    if let Some((api, read)) = carry.as_ref().and_then(|carry| carry.entry(root, key, home[key.as_str()], package, specifier)) {
                        carried_reads.extend(read);
                        return (api, Carried::Whole);
                    }
                    let held = carry.as_ref().and_then(|carry| carry.held(manifest, package, specifier));
                    let (api, reused) = entry::api(root, &shared, specifier, &resolver, &files, held.map(Arc::as_ref));
                    (Arc::new(api), if reused { Carried::Settled } else { Carried::No })
                }).clone();
                let id = format!("{}\0{}", api.runtime.as_ref().or(api.declarations.as_ref())
                    .map_or_else(|| format!("unresolved:{manifest}"), |identity| identity.manifest.clone()),
                    api.entrypoint.as_deref().unwrap_or(specifier));
                (specifier.clone(), opened.contains(specifier), id, api, reused)
            }).collect();
            issues.sort();
            issues.dedup();
            (pair, (key.clone(), issues, offers))
        }).collect::<Vec<_>>();
        (readings, files.observed(), carried_reads)
    }).collect();
    // What each read saw. Two installs that read one path and saw it differently leave it unknown, so the next
    // refresh reads it again.
    let mut seen = HashMap::<String, Observed>::new();
    for (path, state) in done.iter().flat_map(|(_, observed, _)| observed) {
        seen.entry(relative(root, path)).and_modify(|held| if held != state { *held = Observed::Unknown; }).or_insert_with(|| state.clone());
    }
    let mut carried_reads = Vec::new();
    for (readings, _, carried) in done {
        carried_reads.extend(carried);
        for (pair, reading) in readings { read[pair] = Some(reading); }
    }
    let read: Vec<Read> = read.into_iter().map(|reading| reading.expect("every pair is in one install")).collect();
    // Every resolution from an owner's importer that failed: a pair's, and an entry's either way.
    let mut asked = BTreeSet::<(PathBuf, String)>::new();
    for ((((manifest, package), _), (key, _, offers)), runtime_failed) in pairs.iter().zip(&read).zip(&resolutions) {
        if *runtime_failed == Some(true) { asked.insert((importer_of(manifest), package.clone())); }
        for (specifier, _, _, api, carried) in offers {
            if *carried != Carried::Whole && (api.runtime.is_none() || api.declarations.is_none()) { asked.insert((importer_of(home[key.as_str()]), specifier.clone())); }
        }
    }
    // Asked again by a resolver of its own: the one above read each importer's manifest as a scope first and answers
    // from its cache after, so what a failure read there is told apart only by a recorder that saw nothing else.
    let failed = Arc::new(Seen::default());
    let again = Resolvers::over(tsconfig, Some(conditions()), crate::emitted::Emitted::default().seeing(Arc::clone(&failed)));
    asked.par_iter().for_each(|(importer, specifier)| {
        let _ = again.resolution(root, importer, specifier, None);
        let _ = again.declaration_resolution(importer, specifier, None);
    });

    // Specifiers that resolve to one entrypoint share an id, and the first one's reading is kept.
    let mut entries = BTreeMap::<String, (Arc<Api>, Carried)>::new();
    let mut installs = BTreeMap::<&str, (&str, BTreeMap<String, (String, bool)>)>::new();
    for (((_, package), _), (key, _, offers)) in pairs.iter().zip(&read) {
        let install = installs.entry(key.as_str()).or_insert((package.as_str(), BTreeMap::new()));
        for (specifier, opened, id, api, reused) in offers {
            entries.entry(id.clone()).and_modify(|(kept, _)| {
                // What it was looked up from is every specifier's: a move that changes one of them is a move of the entry.
                let missing: Vec<String> = api.looked.iter().filter(|at| kept.looked.binary_search(at).is_err()).cloned().collect();
                if missing.is_empty() { return; }
                let kept = Arc::make_mut(kept);
                kept.looked.extend(missing);
                kept.looked.sort_unstable();
            }).or_insert_with(|| (api.clone(), *reused));
            install.1.entry(specifier.clone()).and_modify(|held| held.1 |= opened).or_insert((id.clone(), *opened));
        }
    }
    let entry_rows: HashMap<&str, u32> = entries.keys().enumerate().map(|(at, id)| (id.as_str(), at as u32)).collect();
    let install_rows: HashMap<&str, u32> = installs.keys().enumerate().map(|(at, key)| (*key, at as u32)).collect();
    let made_pairs: Vec<MadePair> = pairs.iter().zip(&read).zip(pairs_looked).map(|((((manifest, package), _), (key, issues, _)), looked)| MadePair {
        owner: owner_rows[manifest.as_str()], package: package.clone(), install: install_rows[key.as_str()], issues: issues.clone(), looked,
    }).collect();
    let made_installs: Vec<MadeInstall> = installs.iter().map(|(key, (package, offers))| MadeInstall {
        key: (*key).to_owned(), package: (*package).to_owned(),
        offers: offers.iter().map(|(specifier, (id, opened))| (specifier.clone(), entry_rows[id.as_str()], *opened)).collect(),
    }).collect();
    let apis: Vec<&Api> = entries.values().map(|(api, _)| api.as_ref()).collect();
    let scopes: HashSet<&str> = pairs.iter().map(|((manifest, _), _)| manifest.as_str()).collect();
    let mut used = used(root, &resolved, &failed, &scopes, &seen, &apis);
    used.extend(carried_reads);
    let looked: BTreeSet<&str> = made_pairs.iter().flat_map(|pair| &pair.looked).map(String::as_str).collect();
    used.extend(looked.iter().map(|at| (*at).to_owned()));
    let held = prior.map(|prior| stamps::standing(prior, moved)).unwrap_or_default();
    let stamps = stamps::of(root, &apis, &looked, &owners, &manifests, &seen, &held, &used);
    let reused = entries.values().filter(|(_, carried)| *carried != Carried::No).count() as u32;
    // A carried entry was read under the previous project's inputs, even if this resolver sees a later edit.
    let mut project_inputs = prior_inputs.filter(|_| reused > 0 || resolutions.contains(&None)).unwrap_or_default();
    project_inputs.extend(projects.iter().map(|path| (relative(root, path.key()), path.value().clone())));
    project_inputs.sort_unstable_by(|a, b| crate::order::code_unit(&a.0, &b.0).then_with(|| crate::order::code_unit(&a.1, &b.1)));
    // Two readings of the same bytes under the same name, stamped in two checkouts, are one reading.
    project_inputs.dedup_by(|later, kept| later.0 == kept.0 && crate::emitted::Emitted::same_project_reading(&later.1, &kept.1));
    let unresolved = apis.iter().filter(|api| api.entrypoint.is_none()).count() as u32;
    let issues = made_pairs.iter().map(|pair| pair.issues.len()).sum::<usize>() as u32;
    let summary = [made_pairs.len() as u32, entries.len() as u32, apis.iter().filter(|api| api.entrypoint.is_some()).count() as u32,
        apis.iter().filter(|api| api.unavailable.is_some()).count() as u32 + issues];
    let made = Made {
        entries: entries.iter().map(|(id, (api, _))| (id.clone(), encoded(api))).collect(),
        finds: finds::Made::of(apis.iter().copied().map(Some)),
        owners, manifests, pairs: made_pairs, installs: made_installs, stamps, project_inputs, summary,
    };
    (made, reused, unresolved)
}

#[cfg(test)]
mod tests {
    use super::by_install;

    #[test]
    fn carried_names_keep_the_project_inputs_from_both_readings() {
        use super::{made, stamps, wanted, Catalogue, Tsconfig};
        use std::fs;

        let directory = tempfile::tempdir().unwrap();
        let root = fs::canonicalize(directory.path()).unwrap();
        fs::create_dir_all(root.join("node_modules/kit")).unwrap();
        let mapped = |name| format!(r#"{{"compilerOptions":{{"paths":{{"kit-alias":["./node_modules/kit/{name}.d.ts"]}}}}}}"#);
        for (path, text) in [
            ("package.json", r#"{"name":"consumer","dependencies":{"kit":"1"}}"#),
            ("named.json", r#"{"extends":"./shared.json"}"#),
            ("node_modules/kit/package.json", r#"{"name":"kit","version":"1","main":"index.js","types":"entry.d.ts"}"#),
            ("node_modules/kit/index.js", "export {};"),
            ("node_modules/kit/entry.d.ts", "export * from 'kit-alias';"),
            ("node_modules/kit/alpha.d.ts", "export declare const alpha: true;"),
            ("node_modules/kit/beta.d.ts", "export declare const beta: true;"),
        ] { fs::write(root.join(path), text).unwrap(); }
        let shared = root.join("shared.json");
        fs::write(&shared, mapped("alpha")).unwrap();
        let build = |previous, moved: &[&str]| {
            let manifests = vec!["package.json".to_owned()];
            let (owners, _) = wanted::owners(&root, &manifests);
            made(&root, owners, manifests, None, previous, moved, Tsconfig::Named(root.join("named.json")))
        };
        let project = "file:named.json";
        let (first, _, _) = build(None, &[]);
        let bytes = first.encode(project);
        let catalogue = Catalogue::open(&bytes).unwrap();
        let inputs = stamps::matching_project(&root, project, catalogue.project).unwrap();
        let (stable, reused, _) = build(Some((&catalogue, inputs.clone())), &[]);
        assert_eq!(reused, 1);
        assert_eq!(stable.project_inputs, first.project_inputs);

        let stamp = || ("shared.json".to_owned(), crate::emitted::Emitted::default().project_stamp(&root, &shared));
        let before = stamp();
        fs::write(&shared, mapped("beta")).unwrap();
        let after = stamp();
        let (mixed, reused, _) = build(Some((&catalogue, inputs)), &["node_modules/kit/entry.d.ts"]);
        assert_eq!(reused, 1);
        assert_ne!(before, after);
        assert!(mixed.project_inputs.contains(&before));
        assert!(mixed.project_inputs.contains(&after));
        let bytes = mixed.encode(project);
        assert!(stamps::matching_project(&root, project, Catalogue::open(&bytes).unwrap().project).is_none());
    }

    #[test]
    fn a_project_input_of_the_same_bytes_holds_in_another_checkout_and_stamps_there_as_the_same_reading() {
        use std::{fs, path::Path};
        use crate::emitted::Emitted;

        let directory = tempfile::tempdir().unwrap();
        let base = fs::canonicalize(directory.path()).unwrap();
        let (one, two) = (base.join("one"), base.join("two"));
        for root in [&one, &two] {
            fs::create_dir_all(root).unwrap();
            fs::write(root.join("tsconfig.json"), "{}").unwrap();
        }
        let (view, path) = (Emitted::default(), Path::new("tsconfig.json"));
        let (held, there) = (view.project_stamp(&one, path), view.project_stamp(&two, path));

        assert_ne!(held, there, "each file is stamped where it was written");
        assert!(Emitted::same_project_reading(&held, &there));
        assert!(view.project_holds(&two, path, &held));
        fs::write(two.join("tsconfig.json"), r#"{"compilerOptions":{}}"#).unwrap();
        assert!(!view.project_holds(&two, path, &held));
        assert!(!Emitted::same_project_reading(&held, &view.project_stamp(&two, path)));
    }

    #[test]
    fn project_stamps_describe_the_inputs_the_resolver_read() {
        use std::{fs, path::Path};
        use crate::emitted::Emitted;
        use oxc_resolver::{ResolveOptions, ResolverGeneric};

        let directory = tempfile::tempdir().unwrap();
        let root = fs::canonicalize(directory.path()).unwrap();
        fs::create_dir_all(root.join("node_modules/base")).unwrap();
        let named = root.join("named.json");
        let manifest = root.join("node_modules/base/package.json");
        let shared = root.join("node_modules/base/shared.json");
        let previous = root.join("node_modules/base/previous.json");
        fs::write(&named, r#"{"extends":"base"}"#).unwrap();
        fs::write(&previous, "{}").unwrap();
        fs::write(&manifest, r#"{"name":"base","exports":"./previous.json"}"#).unwrap();

        let (emitted, inputs) = Emitted::observing_projects(&root);
        let resolver = ResolverGeneric::new_with_file_system(emitted, ResolveOptions::default());
        assert_eq!(resolver.resolve(&root, "base").unwrap().path(), previous);

        fs::write(&manifest, r#"{"name":"base","exports":"./shared.json"}"#).unwrap();
        fs::write(&shared, r#"{"compilerOptions":{"strict":true}}"#).unwrap();
        let view = Emitted::default();
        let before = |path: &Path| view.project_stamp(&root, path);
        let expected = [before(&manifest), before(&shared)];
        let project = resolver.resolve_tsconfig(&named).unwrap();
        fs::write(&manifest, r#"{"name":"base","exports":"./another.json"}"#).unwrap();
        fs::write(&shared, "{}").unwrap();
        let actual = [&manifest, &shared].map(|path| inputs.get(path).map(|row| row.value().clone()));

        assert_eq!(project.compiler_options.strict, Some(true));
        assert_eq!(actual, expected.map(Some));
    }

    #[test]
    fn an_installs_pairs_are_read_together_wherever_its_owners_sort() {
        let keys = ["react", "lodash", "react", "zod", "lodash", "react"].map(String::from);
        assert_eq!(by_install(&keys), vec![vec![0, 2, 5], vec![1, 4], vec![3]]);
    }
}
