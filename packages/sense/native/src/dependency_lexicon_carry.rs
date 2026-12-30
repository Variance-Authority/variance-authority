//! What the last catalogue still answers after the paths in `moved` did.
//!
//! A pair stands when nothing its resolution read moved, and an entry when nothing its reading read did, so an edit
//! costs the packages it touched. Whatever this cannot vouch for is resolved and read as if there were no last
//! catalogue: a pair nothing resolved, a package linked to a directory of the checkout, and a specifier the
//! project's `paths` or `baseUrl` lead to one, since those read files no stamp names.
//!
//! A file that appears in an installed package, or goes from it, moves a directory the entry's lookups chose from
//! ([`super::looked`]), so the entry, and the pair that opens the package by it, are read again.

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
use crate::emitted::published;
use crate::resolve::Resolvers;

const MODULES: &str = "node_modules";

/// The package a name under `node_modules/@types` declares: `s__n` is `@s/n`.
fn declared(name: &str) -> String {
    name.split_once("__").map_or_else(|| name.to_owned(), |(scope, name)| format!("@{scope}/{name}"))
}

/// What a package installed as `name` in `scope` is asked for by: its own name, and the package it types.
fn names(scope: Option<&str>, name: &str) -> Vec<String> {
    let own = scope.map_or_else(|| name.to_owned(), |scope| format!("{scope}/{name}"));
    if scope == Some("@types") { vec![own, declared(name)] } else { vec![own] }
}

/// The names of the package installed at `at`, a path under a `node_modules`, by the last one in it.
fn installed(at: &str) -> Vec<String> {
    let mut parts = at.rsplit_once("node_modules/").map_or("", |(_, after)| after).split('/');
    match (parts.next().unwrap_or_default(), parts.next()) {
        (scope, Some(name)) if scope.starts_with('@') => names(Some(scope), name),
        (name, _) => names(None, name),
    }
}

/// The wanted packages that a link in one of `directories` leads out of every `node_modules`.
fn linked(root: &Path, directories: &BTreeSet<String>, wanted: &HashSet<&str>) -> HashSet<String> {
    directories.par_iter().flat_map_iter(|at| {
        let directory = root.join(at);
        let outside = fs::canonicalize(&directory).is_ok_and(|real| !published(&real));
        let scope = at.rsplit('/').next().filter(|last| last.starts_with('@'));
        fs::read_dir(&directory).into_iter().flatten().flatten().flat_map(move |child| {
            let mut names = names(scope, &child.file_name().to_string_lossy());
            names.retain(|name| wanted.contains(name.as_str()));
            let leads_out = !names.is_empty() && (outside || child.file_type().is_ok_and(|kind| kind.is_symlink())
                && !fs::canonicalize(child.path()).is_ok_and(|real| published(&real)));
            if leads_out { names } else { Vec::new() }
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
        unsure.extend(moved.iter().filter(|at| at.ends_with("/package.json")).flat_map(|at| installed(at)));
        let moved: HashSet<String> = moved.iter().map(|at| (*at).to_owned()).collect();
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
        let api = self.apis[*entry as usize].as_ref()?;
        let stands = published(Path::new(key)) && !self.moved.contains(key) && !self.chose_from_moved(api);
        (stands && api.runtime.as_ref()?.manifest == key && !self.moved_for(manifest, package, package)).then_some(key)
    }

    /// What the install of a standing pair opens for `package`, and the pair's issues.
    pub(super) fn opened(&self, manifest: &str, package: &str) -> Option<(BTreeSet<String>, Vec<String>)> {
        let (at, install) = self.pair(manifest, package)?;
        let opens = |specifier: &str| specifier.strip_prefix(package).is_some_and(|rest| rest.is_empty() || rest.starts_with('/'));
        Some((self.offers[install].iter().filter(|(specifier, (_, opened))| *opened && opens(specifier)).map(|(specifier, _)| (*specifier).to_owned()).collect(),
            self.prior.issues(at).into_iter().map(str::to_owned).collect()))
    }

    /// Whether a directory one of the entry's lookups chose from moved.
    fn chose_from_moved(&self, api: &Api) -> bool { api.looked.iter().any(|at| self.moved.contains(at)) }

    /// The last reading of `specifier` for an owner, to be settled by its bytes: none where a lookup may now answer
    /// otherwise, which no digest shows, or where another specifier's lookups are held with its own.
    pub(super) fn held(&self, manifest: &str, package: &str, specifier: &str) -> Option<&Arc<Api>> {
        let (_, install) = self.pair(manifest, package)?;
        let entry = self.offers[install].get(specifier)?.0 as usize;
        self.apis[entry].as_ref().filter(|api| self.alone[entry] && !self.chose_from_moved(api))
    }

    /// The reading of `specifier` in the install at `key`, when the owner it is read from is the one it was and
    /// nothing it read moved; and the paths it read, but those the last catalogue says no reading used.
    pub(super) fn entry(&self, root: &Path, key: &str, home: &str, package: &str, specifier: &str) -> Option<(Arc<Api>, Vec<String>)> {
        let (install, owner) = *self.installs.get(key)?;
        let (entry, _) = *self.offers[install].get(specifier)?;
        if self.owners.get(home) != Some(&owner) || !self.alone[entry as usize] { return None; }
        let api = self.apis[entry as usize].as_ref()?;
        if self.moved_for(home, package, specifier) { return None; }
        let mut read = stamps::reading(root, api);
        if read.iter().any(|at| self.moved.contains(at)) { return None; }
        if api.runtime.is_none() || api.declarations.is_none() {
            // A lookup that failed asked each `node_modules` above `home` for the package, and found the manifest over each.
            read.extend(Path::new(home).ancestors().skip(1).map(|at| at.join("package.json").to_string_lossy().into_owned()));
        }
        read.retain(|at| self.prior.read(at) != Some(false));
        Some((Arc::clone(api), read))
    }
}
