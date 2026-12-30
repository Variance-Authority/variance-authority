//! What the last catalogue still answers after the paths in `moved` did.
//!
//! A pair stands when nothing its resolution looked at moved, and an entry when nothing its reading read did, so an
//! edit costs the packages it touched. Each holds its own list of that ([`super::looked`]), a pair for the owner it is
//! resolved from and an entry for the one it is read from. Whatever this cannot vouch for is resolved and read as if
//! there were no last catalogue: a pair whose runtime nothing resolved, a package linked to a directory of the checkout,
//! and a specifier the project's `paths` or `baseUrl` lead to one, since those read files no stamp names.
//!
//! What no list shows is the walk up the `node_modules` directories, which their names and links answer: it is made
//! again over [`places`], nearest first, and ends where the last answer was found, so a package installed farther up
//! than that is not asked about.

// compass: variance-authority.reach.relations

use std::collections::{BTreeSet, HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use oxc_resolver::TsConfig;
use rayon::prelude::*;

use super::catalogue::Catalogue;
use super::codec::read_api;
use super::{relative, stamps, Api, Owner};
use crate::emitted::published;
use crate::resolve::{typed_by, Resolvers};

const MODULES: &str = "node_modules";

/// Where each wanted package, or the one that types it, is installed: `<node_modules>/<package>` → its real directory,
/// or None where it leads out of every `node_modules`, or nowhere.
fn places(root: &Path, directories: &BTreeSet<String>, wanted: &HashSet<&str>) -> HashMap<String, Option<String>> {
    let types: HashSet<String> = wanted.iter().filter_map(|package| typed_by(package)).collect();
    directories.par_iter().flat_map_iter(|at| {
        let directory = root.join(at);
        let real = fs::canonicalize(&directory).ok();
        let scope = Path::new(at).file_name().filter(|name| stamps::is_scope(name)).map(|name| name.to_string_lossy().into_owned());
        let types = &types;
        fs::read_dir(&directory).into_iter().flatten().flatten().filter_map(move |child| {
            let name = child.file_name().to_string_lossy().into_owned();
            let package = scope.as_ref().map_or_else(|| name.clone(), |scope| format!("{scope}/{name}"));
            if !wanted.contains(package.as_str()) && !types.contains(&package) { return None; }
            let linked = child.file_type().is_ok_and(|kind| kind.is_symlink());
            let leads = if linked { fs::canonicalize(child.path()).ok() } else { real.as_ref().map(|real| real.join(&name)) };
            Some((format!("{at}/{name}"), leads.filter(|leads| published(leads)).map(|leads| relative(root, &leads))))
        })
    }).collect()
}

/// Whether `file` is in the directory `at`.
fn under(file: &str, at: &str) -> bool { file.strip_prefix(at).is_some_and(|rest| rest.starts_with('/')) }

/// What a lookup answered, and whether it looked at a path.
struct Answered<'l> { runtime: Option<&'l str>, declarations: Option<&'l str>, looked: &'l dyn Fn(&str) -> bool }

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
    places: HashMap<String, Option<String>>,
    /// The `node_modules` directories over the checkout, which no stamp names and a lookup that fails in it asks.
    above: Vec<PathBuf>,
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
        let places = places(root, &stamps::directories(root, owners), &packages);
        let moved: HashSet<String> = moved.iter().map(|at| (*at).to_owned()).collect();
        let above = root.ancestors().skip(1).map(|at| at.join(MODULES)).filter(|at| at.is_dir()).collect();
        let importing: HashSet<&str> = wanted.iter().map(|(manifest, _)| *manifest).collect();
        let mappings = owners.par_iter().filter(|owner| importing.contains(owner.manifest.as_str()))
            .map(|owner| (owner.manifest.clone(), Mapping::of(resolvers, root, &super::build::importer(root, owner)))).collect();
        Self { prior, alone: reached.into_iter().map(|count| count == 1).collect(), apis, owners: held, pairs, offers, installs, moved, places, above, mappings }
    }

    /// Whether a lookup of `specifier`, of `package`, from the owner at `manifest` still finds what it `answered`: for
    /// its runtime, and for its declarations where `typed`.
    fn stands(&self, manifest: &str, package: &str, specifier: &str, typed: bool, answered: &Answered) -> bool {
        if self.moved.contains(manifest) { return false; }
        // Declarations are asked for by the name that types the specifier too, and a project maps that one by itself.
        let asked = [Some(specifier.to_owned()), typed_by(specifier).filter(|_| typed)];
        if self.mappings.get(manifest).is_none_or(|mapping| asked.iter().flatten().any(|asked| mapping.leads(asked))) { return false; }
        let types = typed_by(package).filter(|_| typed);
        let scope = package.split_once('/').map(|(scope, _)| scope);
        let (mut runtime, mut declarations) = (false, !typed);
        for at in Path::new(manifest).ancestors().skip(1) {
            let modules = at.join(MODULES).to_string_lossy().into_owned();
            let stood = |name: &str| !self.moved.contains(&format!("{modules}/{name}"));
            if self.moved.contains(&modules) || !scope.is_none_or(stood) { return false; }
            // None where the package there is not what the lookup saw, else whether each answer is in it.
            let found = |package: &str| {
                let place = format!("{modules}/{package}");
                let Some(leads) = self.places.get(&place) else { return Some((false, false)) };
                let real = leads.as_deref().filter(|real| (answered.looked)(real))?;
                let holds = |file: Option<&str>| file.is_some_and(|file| under(file, &place) || under(file, real));
                Some((holds(answered.runtime), holds(answered.declarations)))
            };
            let Some(here) = found(package) else { return false };
            runtime |= here.0;
            declarations |= here.1;
            if let Some(types) = types.as_deref().filter(|_| !declarations) {
                if !stood("@types") { return false; }
                let Some(here) = found(types) else { return false };
                declarations |= here.1;
            }
            if runtime && declarations { return true; }
        }
        // Asked for all the way up: a failure stands where nothing over the checkout answers it either, and an answer no
        // place holds came from where nothing here looks.
        let answers = |at: &PathBuf| at.join(package).exists() || types.as_deref().is_some_and(|types| at.join(types).exists());
        if self.above.iter().any(answers) { return false; }
        (runtime || answered.runtime.is_none()) && (declarations || answered.declarations.is_none())
    }

    fn pair(&self, manifest: &str, package: &str) -> Option<(usize, usize)> {
        // The key borrows for as long as the lookup does.
        let owner = *self.owners.get(manifest)?;
        let at = *self.pairs.get(&(owner, package))?;
        Some((at, self.prior.pair(at).2 as usize))
    }

    /// The install a pair still resolves to, and what its resolution looked at. A pair whose runtime failed is asked
    /// again, for what the failure read.
    pub(super) fn install(&self, manifest: &str, package: &str) -> Option<(&'a str, Vec<&'a str>)> {
        let (at, install) = self.pair(manifest, package)?;
        let key = self.prior.install_key(install);
        let (entry, _) = self.offers[install].get(package)?;
        if !published(Path::new(key)) || self.apis[*entry as usize].as_ref()?.runtime.as_ref()?.manifest != key { return None; }
        let looked = self.prior.pair_looked(at)?;
        if self.moved.contains(key) || looked.iter().any(|at| self.moved.contains(*at)) { return None; }
        let answered = Answered { runtime: Some(key), declarations: None, looked: &|at| looked.contains(&at) };
        self.stands(manifest, package, package, false, &answered).then_some((key, looked))
    }

    /// What the install of a standing pair opens for `package`, and the pair's issues.
    pub(super) fn opened(&self, manifest: &str, package: &str) -> Option<(BTreeSet<String>, Vec<String>)> {
        let (at, install) = self.pair(manifest, package)?;
        let opens = |specifier: &str| specifier.strip_prefix(package).is_some_and(|rest| rest.is_empty() || rest.starts_with('/'));
        Some((self.offers[install].iter().filter(|(specifier, (_, opened))| *opened && opens(specifier)).map(|(specifier, _)| (*specifier).to_owned()).collect(),
            self.prior.issues(at).into_iter().map(str::to_owned).collect()))
    }

    /// Whether a directory or a manifest one of the entry's lookups chose from moved.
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
        let answered = Answered { runtime: api.runtime.as_ref().map(|identity| identity.manifest.as_str()), declarations: api.entrypoint.as_deref(),
            looked: &|at| api.looked.binary_search_by(|held| held.as_str().cmp(at)).is_ok() };
        if !self.stands(home, package, specifier, true, &answered) { return None; }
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
