//! Which package every tracked file belongs to, from the tree git already
//! listed.
//!
//! The rule is `ownership` in `packages/package/src/manifest.ts`: the nearest
//! directory above a file whose `package.json` has a string `name`, and no
//! package when nothing above it is named, the root included. That function
//! asks the file system per directory, which is right for a caller holding a
//! handful of files. The package graph holds every file in the repository, and
//! git has already said where every manifest is, so the manifests are read
//! once, in parallel, and every tracked directory is answered from its parent's
//! answer — one lookup per directory, never a walk per file.
//!
//! A package is identified by its directory, not its name. Two manifests
//! declaring one name are two packages, which is what a fixture workspace
//! nested in a test directory is, and merging them would charge one package
//! with the other's imports.

// compass: variance-authority.reach.relations

use std::collections::HashMap;

use rayon::prelude::*;
use serde::Deserialize;

/// The owner of a file no named manifest sits above.
pub(crate) const NO_OWNER: u32 = u32::MAX;

/// One named manifest: its directory, `''` at the root, its name, and the
/// names it declares it takes: `dependencies`, `peerDependencies` and
/// `optionalDependencies` in `depends`, `devDependencies` in `develops`.
pub(crate) struct Package {
    pub directory: String,
    pub name: String,
    pub depends: Vec<String>,
    pub develops: Vec<String>,
    /// The paths it offers a runtime, as written (`offered`).
    pub offers: Vec<String>,
}

pub(crate) struct Owners<'a> {
    pub packages: Vec<Package>,
    /// Every tracked file's package, as an index into `packages` or
    /// [`NO_OWNER`], and its position in the listing it came from.
    pub files: HashMap<&'a str, (u32, u32)>,
}

#[derive(Deserialize)]
pub(crate) struct Manifest {
    name: Option<serde_json::Value>,
    pub dependencies: Option<serde_json::Value>,
    #[serde(rename = "peerDependencies")]
    pub peer_dependencies: Option<serde_json::Value>,
    #[serde(rename = "optionalDependencies")]
    pub optional_dependencies: Option<serde_json::Value>,
    #[serde(rename = "devDependencies")]
    pub dev_dependencies: Option<serde_json::Value>,
    exports: Option<serde_json::Value>,
    main: Option<serde_json::Value>,
    module: Option<serde_json::Value>,
    bin: Option<serde_json::Value>,
}

impl Manifest {
    /// A named package and the fields it declares, using the package owner's manifest format.
    pub(crate) fn named(bytes: &[u8]) -> Option<(String, Self)> {
        let mut manifest: Self = serde_json::from_slice(bytes).ok()?;
        let serde_json::Value::String(name) = manifest.name.take()? else { return None };
        Some((name, manifest))
    }
}

/// The paths a manifest offers a runtime, as written: every target of
/// `exports` but one under a `types` condition, then `main`, `module` and
/// every `bin`. A declaration is not what a runtime loads. A subpath pattern's
/// target (`./src/*.ts`) is offered as written, `*` and all, and
/// `orient_map_entries.rs` expands it against the files the package holds.
fn offered(manifest: &Manifest) -> Vec<String> {
    fn targets(value: &serde_json::Value, into: &mut Vec<String>) {
        match value {
            serde_json::Value::String(target) => into.push(target.clone()),
            serde_json::Value::Array(values) => values.iter().for_each(|value| targets(value, into)),
            serde_json::Value::Object(map) => {
                for (key, value) in map {
                    if key != "types" && key != "typings" {
                        targets(value, into);
                    }
                }
            }
            _ => {}
        }
    }
    let mut offers = Vec::new();
    if let Some(exports) = &manifest.exports {
        targets(exports, &mut offers);
    }
    for field in [&manifest.main, &manifest.module] {
        if let Some(serde_json::Value::String(target)) = field {
            offers.push(target.clone());
        }
    }
    match &manifest.bin {
        Some(serde_json::Value::String(target)) => offers.push(target.clone()),
        Some(serde_json::Value::Object(map)) => offers.extend(map.values().filter_map(|value| value.as_str().map(str::to_owned))),
        _ => {}
    }
    offers
}

/// The keys of a dependency map; anything that is not a map declares nothing.
pub(crate) fn declared(field: &Option<serde_json::Value>) -> impl Iterator<Item = String> + '_ {
    field.as_ref().and_then(serde_json::Value::as_object).into_iter().flat_map(|map| map.keys().cloned())
}

/// The directory a repository-relative path sits in, `''` at the root.
pub(crate) fn parent(path: &str) -> &str {
    path.rfind('/').map_or("", |at| &path[..at])
}

/// Read each eligible tracked manifest once, in parallel. Each projection receives its results in
/// package-directory order, including the root directory first. A manifest a
/// sparse checkout leaves out of the disk is its committed blob.
pub(crate) fn read_manifests<T: Send>(root: &std::path::Path, paths: &[String], project: impl Fn(&str, &[u8]) -> Option<T> + Sync) -> Vec<T> {
    let manifests: Vec<_> = paths.iter().map(String::as_str).filter(|path| is_manifest(path)).collect();
    #[cfg(test)]
    looked::add(&root.to_string_lossy(), manifests.len());
    let left_out = crate::git_store::LeftOutLazily::new(root);
    let mut rows: Vec<_> = manifests.into_par_iter().filter_map(|path| {
        let bytes = left_out.bytes(&root.join(path)).ok()?;
        let row = project(path, &bytes)?;
        Some((parent(path), row))
    }).collect();
    rows.sort_unstable_by(|a, b| crate::order::code_unit(a.0, b.0));
    rows.into_iter().map(|(_, row)| row).collect()
}

/// The package the manifest at `manifest` names, read from its `bytes`;
/// `None` when it names none.
pub(crate) fn package(manifest: &str, bytes: &[u8]) -> Option<Package> {
    let (name, parsed) = Manifest::named(bytes)?;
    let offers = offered(&parsed);
    let depends = [&parsed.dependencies, &parsed.peer_dependencies, &parsed.optional_dependencies]
        .into_iter().flat_map(declared).collect();
    let develops = declared(&parsed.dev_dependencies).collect();
    Some(Package { directory: parent(manifest).to_owned(), name, depends, develops, offers })
}

/// Every path in `paths` given its package, reading each tracked
/// `package.json` under `root` once. A manifest under a directory the index
/// scan declines even where git lists it (`crate::path::excluded_when_listed`)
/// is a copy or an output, not a package, and names nothing.
pub(crate) fn owners<'a>(root: &str, paths: &'a [String]) -> Owners<'a> {
    // An unreadable or unnamed manifest defers to the nearest named parent.
    let named = read_manifests(std::path::Path::new(root), paths, package);
    let by_directory: HashMap<&str, u32> =
        named.iter().enumerate().map(|(at, package)| (package.directory.as_str(), at as u32)).collect();

    let mut directories: HashMap<&'a str, u32> = HashMap::new();
    let mut files = HashMap::with_capacity(paths.len());
    for (at, path) in paths.iter().enumerate() {
        let owner = directory_owner(parent(path), &by_directory, &mut directories);
        files.insert(path.as_str(), (owner, at as u32));
    }
    Owners { packages: named, files }
}

/// Which package owns any path, from packages already read: its nearest named
/// directory, as [`owners`] answers a listed file. A question takes the
/// packages the index's code map read (`orient_map_state::packages`), so it
/// reads no manifest and stats no directory, and builds this once for every
/// reader it calls.
pub(crate) struct Ownership {
    packages: Vec<Package>,
    directories: HashMap<String, u32>,
}

impl Ownership {
    pub(crate) fn of(packages: Vec<Package>) -> Self {
        let directories = packages.iter().enumerate().map(|(at, package)| (package.directory.clone(), at as u32)).collect();
        Self { packages, directories }
    }

    /// The packages the code map beside the index at `index` read; `None`
    /// when no map answers for that index, and the question is refused with
    /// [`unmapped`]: a question reads no manifest.
    pub(crate) fn indexed(index: &str) -> Option<Self> {
        crate::orient_map_state::packages(index).map(Self::of)
    }

    /// Under test, the manifests above every file `layers` hold, read from
    /// the checkout at `root` as the map's fold reads them: a reader's own
    /// test owns its fixture without folding a map.
    #[cfg(test)]
    pub(crate) fn read(root: &str, layers: &[crate::compact::Layer]) -> Self {
        let paths = crate::orient_map_read::beside(root, crate::chain_lookup::fold(layers).keys().copied());
        Self::of(owners(root, &paths).packages)
    }

    /// The name of the package `path` belongs to, or `""` when none holds it.
    pub(crate) fn package_of(&self, path: &str) -> &str {
        nearest(&self.directories, path).map_or("", |owner| self.packages[owner as usize].name.as_str())
    }
}

/// Why a name question over the index at `index` is refused when no code map
/// answers for it: the packages it names come from the map alone.
pub(crate) fn unmapped(index: &str) -> String {
    format!("the code map beside the source index at {index} does not answer for it, so no file here has a package yet; run `variance index` and ask again once it has finished\n")
}

/// Under test, how many manifests each checkout has had read or looked for
/// on disk: what a question must leave as it found it.
#[cfg(test)]
pub(crate) mod looked {
    static LOOKED: std::sync::Mutex<Vec<(String, usize)>> = std::sync::Mutex::new(Vec::new());

    pub(crate) fn add(root: &str, count: usize) {
        let mut looked = LOOKED.lock().unwrap();
        match looked.iter_mut().find(|(at, _)| at == root) {
            Some((_, seen)) => *seen += count,
            None => looked.push((root.to_owned(), count)),
        }
    }

    pub(crate) fn at(root: &str) -> usize {
        LOOKED.lock().unwrap().iter().find(|(at, _)| at == root).map_or(0, |(_, seen)| *seen)
    }
}

/// Whether `path` is a `package.json` that may name a package, by its path
/// alone: what is read to learn its name.
pub(crate) fn is_manifest(path: &str) -> bool {
    path.rsplit('/').next() == Some("package.json") && is_package(path)
}

/// Whether a `package.json` at `path` may name a package: no directory above
/// it is one the index scan declines.
pub(crate) fn is_package(path: &str) -> bool {
    !parent(path).split('/').any(crate::path::excluded_when_listed)
}

/// A directory's package: its own manifest's, or its parent's answer.
pub(crate) fn directory_owner<'a>(directory: &'a str, named: &HashMap<&str, u32>, known: &mut HashMap<&'a str, u32>) -> u32 {
    if let Some(&owner) = known.get(directory) {
        return owner;
    }
    let owner = match named.get(directory) {
        Some(&owner) => owner,
        None if directory.is_empty() => NO_OWNER,
        None => directory_owner(parent(directory), named, known),
    };
    known.insert(directory, owner);
    owner
}

/// The packages shallowest first, then in code-unit order of directory: the
/// order in which the first to declare a name keeps it.
pub(crate) fn shallowest_first(packages: &[Package]) -> Vec<u32> {
    let mut order: Vec<u32> = (0..packages.len() as u32).collect();
    let depth = |at: u32| packages[at as usize].directory.split('/').filter(|part| !part.is_empty()).count();
    order.sort_by(|&a, &b| depth(a).cmp(&depth(b)).then_with(|| crate::order::code_unit(&packages[a as usize].directory, &packages[b as usize].directory)));
    order
}

/// Each package's name as a reader is shown it, and the packages shallowest
/// first. The shallowest manifest keeps a name two declare; a deeper one is
/// shown with its directory.
pub(crate) fn shown(packages: &[Package]) -> (Vec<u32>, Vec<String>) {
    let order = shallowest_first(packages);
    let mut claimed: std::collections::HashSet<&str> = std::collections::HashSet::new();
    let mut shown: Vec<String> = vec![String::new(); packages.len()];
    for &at in &order {
        let package = &packages[at as usize];
        shown[at as usize] = if claimed.insert(&package.name) { package.name.clone() } else { format!("{} ({})", package.name, package.directory) };
    }
    (order, shown)
}

/// Any path's package, tracked or not: the listing's answer, else its nearest
/// named directory. `directories` maps each package's directory to it.
pub(crate) fn owner_of(owners: &Owners, directories: &HashMap<&str, u32>, path: &str) -> Option<u32> {
    if let Some(&(owner, _)) = owners.files.get(path) {
        return (owner != NO_OWNER).then_some(owner);
    }
    nearest(directories, path)
}

/// The package of `path`'s nearest named directory, walked up from it.
/// `directories` maps each package's directory to it.
pub(crate) fn nearest<K: std::borrow::Borrow<str> + std::hash::Hash + Eq>(directories: &HashMap<K, u32>, path: &str) -> Option<u32> {
    let mut directory = parent(path);
    loop {
        if let Some(&owner) = directories.get(directory) {
            return Some(owner);
        }
        if directory.is_empty() {
            return None;
        }
        directory = parent(directory);
    }
}
