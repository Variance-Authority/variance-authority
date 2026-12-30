//! What the last catalogue still answers after the paths in `moved` did.
//!
//! A pair stands when nothing its resolution read moved, and an entry when nothing its reading read did, so an edit
//! costs the packages it touched. Whatever this cannot vouch for is resolved and read as if there were no last
//! catalogue: a pair nothing resolved, a package linked to a directory of the checkout, and a specifier the
//! project's `paths` or `baseUrl` lead to one, since those read files no stamp names.
//!
//! A file that appears in an installed package with neither its manifest nor its directory moving is stamped
//! nowhere: an entry that failed for want of it stays failed, as it does for the refresh that finds nothing moved.

// compass: variance-authority.reach.relations

use std::collections::{BTreeSet, HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use oxc_resolver::TsConfig;
use rayon::prelude::*;

use super::catalogue::Catalogue;
use super::codec::read_api;
use super::{stamps, Api, Owner};
use crate::resolve::Resolvers;

const MODULES: &str = "node_modules";

/// The package a name under `node_modules/@types` declares: `s__n` is `@s/n`.
fn declared(name: &str) -> String {
    name.split_once("__").map_or_else(|| name.to_owned(), |(scope, name)| format!("@{scope}/{name}"))
}

/// The package installed at `at`, a path under a `node_modules`, by the last one in it.
fn installed(at: &str) -> Option<String> {
    let parts: Vec<&str> = at.split('/').collect();
    let last = parts.iter().rposition(|part| *part == MODULES)?;
    let (first, second) = (parts.get(last + 1)?, parts.get(last + 2));
    Some(match second {
        Some(second) if *first == "@types" => declared(second),
        Some(second) if first.starts_with('@') => format!("{first}/{second}"),
        _ => (*first).to_owned(),
    })
}

fn in_modules(path: &Path) -> bool { path.components().any(|part| part.as_os_str() == MODULES) }

/// The wanted packages that a link in one of `directories` leads out of every `node_modules`.
fn linked(root: &Path, directories: &BTreeSet<String>, wanted: &HashSet<&str>) -> HashSet<String> {
    directories.par_iter().flat_map_iter(|at| {
        let directory = root.join(at);
        let outside = fs::canonicalize(&directory).is_ok_and(|real| !in_modules(&real));
        let scope = at.rsplit('/').next().filter(|last| last.starts_with('@'));
        fs::read_dir(&directory).into_iter().flatten().flatten().filter_map(move |child| {
            let name = child.file_name().to_string_lossy().into_owned();
            let package = match scope {
                Some("@types") => declared(&name),
                Some(scope) => format!("{scope}/{name}"),
                None => name,
            };
            (wanted.contains(package.as_str())
                && (outside || child.file_type().is_ok_and(|kind| kind.is_symlink())
                    && !fs::canonicalize(child.path()).is_ok_and(|real| in_modules(&real)))).then_some(package)
        })
    }).collect()
}

/// The compiler paths over one importer: None when its project does not read, which vouches for nothing.
struct Mapping { projects: Option<Vec<Arc<TsConfig>>>, bases: Vec<HashSet<String>> }

impl Mapping {
    fn of(resolvers: &Resolvers, root: &Path, importer: &Path) -> Self {
        let projects = resolvers.projects_over(root, importer);
        // A name under a `baseUrl` is found with an extension too, so each is held by every stem of it.
        let bases = projects.iter().flatten().filter_map(|project| project.resolve_base_url(".")).map(|base| {
            fs::read_dir(base).into_iter().flatten().flatten().flat_map(|child| {
                let name = child.file_name().to_string_lossy().into_owned();
                let stems: Vec<String> = name.match_indices('.').map(|(at, _)| name[..at].to_owned()).collect();
                stems.into_iter().chain([name])
            }).collect()
        }).collect();
        Self { projects, bases }
    }

    fn leads(&self, specifier: &str) -> bool {
        let Some(projects) = &self.projects else { return true };
        let first = specifier.split('/').next().unwrap_or(specifier);
        projects.iter().any(|project| !project.resolve_path_alias(specifier).is_empty()) || self.bases.iter().any(|names| names.contains(first))
    }
}

pub(super) struct Carry<'a> {
    prior: &'a Catalogue<'a>,
    /// Every entry of the last catalogue by its row, None where one does not decode.
    apis: Vec<Option<Arc<Api>>>,
    /// Entries that one specifier of one install reaches: a shared one holds the first specifier's reading.
    alone: Vec<bool>,
    owners: HashMap<String, u32>,
    pairs: HashMap<(u32, &'a str), usize>,
    offers: Vec<HashMap<&'a str, (u32, bool)>>,
    /// Install key → its row and the owner it was read from.
    installs: HashMap<&'a str, (usize, u32)>,
    moved: HashSet<String>,
    /// Packages whose installed manifest moved, or that a link leads into the checkout.
    unsure: HashSet<String>,
    mappings: HashMap<String, Mapping>,
}

impl<'a> Carry<'a> {
    /// `resolvers` is asked for the projects alone, so what it reads belongs to no recorder.
    pub(super) fn of(root: &Path, prior: &'a Catalogue<'a>, moved: &[&str], owners: &[Owner], wanted: &HashSet<(&str, &str)>, resolvers: &Resolvers) -> Self {
        let apis: Vec<_> = (0..prior.entries()).into_par_iter().map(|row| read_api(prior.entry_blob(row)).map(Arc::new)).collect();
        let held: HashMap<String, u32> = prior.owners().into_iter().enumerate().map(|(at, owner)| (owner.manifest, at as u32)).collect();
        let mut pairs = HashMap::new();
        let mut offers = Vec::<HashMap<&str, (u32, bool)>>::new();
        let mut installs = HashMap::new();
        for at in 0..prior.pairs() {
            let (owner, package, install) = prior.pair(at);
            let install = install as usize;
            pairs.insert((owner, package), at);
            installs.entry(prior.install_key(install)).or_insert((install, owner));
            if offers.len() <= install { offers.resize_with(install + 1, HashMap::new); }
            if offers[install].is_empty() {
                offers[install] = prior.offers(install).into_iter().map(|(specifier, entry, opened)| (specifier, (entry, opened))).collect();
            }
        }
        let mut reached = vec![0_u32; apis.len()];
        for (entry, _) in offers.iter().flat_map(HashMap::values) { reached[*entry as usize] += 1; }
        let packages: HashSet<&str> = wanted.iter().map(|(_, package)| *package).collect();
        let mut unsure = linked(root, &stamps::directories(root, owners), &packages);
        unsure.extend(moved.iter().filter(|at| at.ends_with("/package.json")).filter_map(|at| installed(at)));
        let mut moved: HashSet<String> = moved.iter().map(|at| (*at).to_owned()).collect();
        // A skill's file that appears was read by nobody; the entry it belongs to read the directory above.
        let homes: Vec<String> = moved.iter().filter_map(|at| at.strip_suffix("/SKILL.md")?.rsplit_once('/').map(|(home, _)| home.to_owned())).collect();
        moved.extend(homes);
        let importing: HashSet<&str> = wanted.iter().map(|(manifest, _)| *manifest).collect();
        let mappings = owners.par_iter().filter(|owner| importing.contains(owner.manifest.as_str()))
            .map(|owner| (owner.manifest.clone(), Mapping::of(resolvers, root, &super::build::importer(root, owner)))).collect();
        Self { prior, alone: reached.into_iter().map(|count| count == 1).collect(), apis, owners: held, pairs, offers, installs, moved, unsure, mappings }
    }

    /// Whether what a resolution of `specifier`, of `package`, from the owner at `manifest` read may have moved.
    fn moved_for(&self, manifest: &str, package: &str, specifier: &str) -> bool {
        if self.moved.contains(manifest) || self.unsure.contains(package) { return true; }
        if self.mappings.get(manifest).is_none_or(|mapping| mapping.leads(specifier)) { return true; }
        let scope = package.split('/').next().filter(|scope| scope.starts_with('@'));
        let mut directory = Path::new(manifest).parent();
        while let Some(at) = directory {
            let modules = at.join(MODULES);
            let hit = |path: PathBuf| self.moved.contains(path.to_string_lossy().as_ref());
            if hit(modules.join("@types")) || scope.is_some_and(|scope| hit(modules.join(scope))) || hit(modules) { return true; }
            directory = at.parent();
        }
        false
    }

    fn pair(&self, manifest: &str, package: &str) -> Option<(usize, usize)> {
        // The key borrows for as long as the lookup does.
        let owner = *self.owners.get(manifest)?;
        let at = *self.pairs.get(&(owner, package))?;
        Some((at, self.prior.pair(at).2 as usize))
    }

    /// The install a pair still resolves to. A pair whose runtime failed is asked again, for what the failure read.
    pub(super) fn install(&self, manifest: &str, package: &str) -> Option<&'a str> {
        let (_, install) = self.pair(manifest, package)?;
        let key = self.prior.install_key(install);
        let (entry, _) = self.offers[install].get(package)?;
        let runtime = self.apis[*entry as usize].as_ref()?.runtime.as_ref()?;
        (runtime.manifest == key && in_modules(Path::new(key)) && !self.moved_for(manifest, package, package)).then_some(key)
    }

    /// What the install of a standing pair opens for `package`, and the pair's issues.
    pub(super) fn opened(&self, manifest: &str, package: &str) -> Option<(BTreeSet<String>, Vec<String>)> {
        let (at, install) = self.pair(manifest, package)?;
        let opens = |specifier: &str| specifier.strip_prefix(package).is_some_and(|rest| rest.is_empty() || rest.starts_with('/'));
        Some((self.offers[install].iter().filter(|(specifier, (_, opened))| *opened && opens(specifier)).map(|(specifier, _)| (*specifier).to_owned()).collect(),
            self.prior.issues(at).into_iter().map(str::to_owned).collect()))
    }

    /// The last reading of `specifier` for an owner, to be settled by its bytes.
    pub(super) fn held(&self, manifest: &str, package: &str, specifier: &str) -> Option<&Arc<Api>> {
        let (_, install) = self.pair(manifest, package)?;
        self.apis[self.offers[install].get(specifier)?.0 as usize].as_ref()
    }

    /// The reading of `specifier` in the install at `key`, when the owner it is read from is the one it was and
    /// nothing it read moved.
    pub(super) fn entry(&self, key: &str, home: &str, package: &str, specifier: &str) -> Option<Arc<Api>> {
        let (install, owner) = *self.installs.get(key)?;
        let (entry, _) = *self.offers[install].get(specifier)?;
        if self.owners.get(home) != Some(&owner) || !self.alone[entry as usize] { return None; }
        let api = self.apis[entry as usize].as_ref()?;
        (!self.moved_for(home, package, specifier) && !stamps::read_by(api).iter().any(|at| self.moved.contains(at))).then(|| Arc::clone(api))
    }

    /// The paths beyond [`stamps::read_by`] that a carried entry's reading used, but those the last catalogue says none did.
    /// A lookup that failed asked each `node_modules` above `home` for the package, and found the manifest over each.
    pub(super) fn used(&self, root: &Path, home: &str, api: &Api, failed: bool) -> Vec<String> {
        let above = Path::new(home).ancestors().skip(1).filter(|_| failed).map(|at| at.join("package.json").to_string_lossy().into_owned());
        stamps::skill_files(root, api).into_iter().chain(above).filter(|at| self.prior.read(at) != Some(false)).collect()
    }
}
