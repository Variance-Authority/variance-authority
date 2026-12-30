//! Which package every tracked file belongs to, from the tree git already
//! listed.
//!
//! A file belongs to the nearest directory above it that declares a package,
//! and to none when no directory does, the root included. A `package.json` or
//! `package.yaml` with a string `name` declares one. So does one with no name, called by its
//! folder (`unnamed`): npm asks for a name only to publish, so an application
//! may have none. The root of a workspace that gives no name lists its members
//! and is no package itself, so a file outside them belongs to none. A Maven `pom.xml` does too, named by its own `artifactId`,
//! where no npm manifest beside it names the directory first.
//!
//! The package graph holds every file in the repository, and git has already
//! said where every manifest is, so the manifests are read once, in parallel,
//! and every tracked directory is answered from its parent's answer — one
//! lookup per directory, never a walk per file.
//!
//! A package is identified by its directory, not its name. Two manifests
//! declaring one name are two packages, which is what a fixture workspace
//! nested in a test directory is, and merging them would charge one package
//! with the other's imports.

// compass: variance-authority.reach.relations

use std::collections::HashMap;

use napi::bindgen_prelude::{Buffer, Int32Array, Uint32Array};
use napi_derive::napi;
use rayon::prelude::*;
use serde::Deserialize;

/// The owner of a file no package's manifest sits above.
pub(crate) const NO_OWNER: u32 = u32::MAX;

/// One package: its directory, `''` at the root, its name (its folder, as
/// `./apps/web`, when its manifest gives none), and the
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

/// Whether `name` is a package's folder, its manifest giving none (`Manifest::unnamed`).
pub(crate) fn by_folder(name: &str) -> bool {
    name == "." || name.starts_with("./")
}

pub(crate) struct Owners<'a> {
    pub packages: Vec<Package>,
    /// Every tracked file's package, as an index into `packages` or
    /// [`NO_OWNER`], and its position in the listing it came from.
    pub files: HashMap<&'a str, (u32, u32)>,
}

/// An npm manifest, parsed once: every reader of one takes its name and its fields here.
/// A field written twice holds what was written last, as `JSON.parse` reads it.
#[derive(Deserialize)]
#[serde(transparent)]
pub(crate) struct Manifest(serde_json::Map<String, serde_json::Value>);

impl Manifest {
    /// The manifest written in `bytes`; `None` when they are not a JSON object.
    pub(crate) fn read(bytes: &[u8]) -> Option<Self> {
        serde_json::from_slice(bytes).ok()
    }

    /// The fields of a JSON or pnpm YAML package manifest.
    fn read_at(path: &str, bytes: &[u8]) -> Option<Self> {
        if path.rsplit('/').next() != Some("package.yaml") {
            return Self::read(bytes);
        }
        match crate::workspace_members::yaml(bytes).ok()? {
            serde_json::Value::Object(fields) => Some(Self(fields)),
            _ => None,
        }
    }

    /// The name it declares. An empty one, or one that is no string, names nothing.
    pub(crate) fn name(&self) -> Option<&str> {
        self.0.get("name")?.as_str().filter(|name| !name.is_empty())
    }

    /// The keys of a dependency map; anything that is not a map declares nothing.
    pub(crate) fn declared(&self, field: &str) -> impl Iterator<Item = String> + '_ {
        self.0.get(field).and_then(serde_json::Value::as_object).into_iter().flat_map(|map| map.keys().cloned())
    }

    /// The name of a package whose manifest gives none: its folder, as
    /// `./apps/web`, and `.` at the root, which no npm name is and no bare
    /// specifier asks for. A root that lists workspaces, npm's or pnpm's, only
    /// says where its packages are, so it is none. A manifest under another directory that neither
    /// runs a script, depends on anything nor holds workspaces only says how
    /// the files beside it load (`{"type": "module"}`), so it is no package.
    fn unnamed(&self, root: &std::path::Path, directory: &str) -> Option<String> {
        if directory.is_empty() {
            let listed = crate::workspace_members::declares(&crate::workspace_members::Tracked::new(root));
            return (!listed).then(|| ".".to_owned());
        }
        let holds = |field: &serde_json::Value| match field {
            serde_json::Value::Object(map) => !map.is_empty(),
            serde_json::Value::Array(values) => !values.is_empty(),
            _ => false,
        };
        ["scripts", "workspaces", "dependencies", "devDependencies", "peerDependencies", "optionalDependencies"]
            .iter()
            .any(|field| self.0.get(*field).is_some_and(holds))
            .then(|| format!("./{directory}"))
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
    if let Some(exports) = manifest.0.get("exports") {
        targets(exports, &mut offers);
    }
    for field in ["main", "module"] {
        if let Some(serde_json::Value::String(target)) = manifest.0.get(field) {
            offers.push(target.clone());
        }
    }
    match manifest.0.get("bin") {
        Some(serde_json::Value::String(target)) => offers.push(target.clone()),
        Some(serde_json::Value::Object(map)) => offers.extend(map.values().filter_map(|value| value.as_str().map(str::to_owned))),
        _ => {}
    }
    offers
}

/// The directory a repository-relative path sits in, `''` at the root.
pub(crate) fn parent(path: &str) -> &str {
    path.rfind('/').map_or("", |at| &path[..at])
}

/// The file names a package is declared in, in the order a directory's
/// package is read from them: the first that names one names it.
pub(crate) const MANIFESTS: [&str; 3] = ["package.json", "package.yaml", "pom.xml"];

/// Each path a manifest of `directory` would be at, in [`MANIFESTS`] order.
pub(crate) fn manifests_in(directory: &str) -> impl Iterator<Item = String> + '_ {
    MANIFESTS.into_iter().map(move |name| if directory.is_empty() { name.to_owned() } else { format!("{directory}/{name}") })
}

/// Read each eligible tracked manifest once, in parallel. Each projection receives its results in
/// package-directory order, including the root directory first, and a directory's in [`MANIFESTS`]
/// order. A manifest a sparse checkout leaves out of the disk is its committed blob.
pub(crate) fn read_manifests<T: Send>(root: &std::path::Path, paths: &[String], project: impl Fn(&str, &[u8]) -> Option<T> + Sync) -> Vec<T> {
    let manifests: Vec<_> = paths.iter().map(String::as_str).filter(|path| is_manifest(path)).collect();
    #[cfg(test)]
    looked::add(&root.to_string_lossy(), manifests.len());
    let left_out = crate::git_store::LeftOutLazily::new(root);
    let mut rows: Vec<_> = manifests.into_par_iter().filter_map(|path| {
        let bytes = left_out.bytes(&root.join(path)).ok()?;
        let row = project(path, &bytes)?;
        Some((parent(path), rank(path), row))
    }).collect();
    rows.sort_unstable_by(|a, b| crate::order::code_unit(a.0, b.0).then(a.1.cmp(&b.1)));
    rows.into_iter().map(|(_, _, row)| row).collect()
}

/// The package each directory names, from `named` in [`read_manifests`]
/// order: the first of a directory's manifests that names one names it, and
/// one called by its folder gives way to one with a name.
pub(crate) fn per_directory(mut named: Vec<Package>) -> Vec<Package> {
    named.dedup_by(|later, first| {
        let same = later.directory == first.directory;
        if same && by_folder(&first.name) && !by_folder(&later.name) {
            std::mem::swap(later, first);
        }
        same
    });
    named
}

/// Where a manifest's file name stands in [`MANIFESTS`].
fn rank(path: &str) -> usize {
    MANIFESTS.iter().position(|name| path.rsplit('/').next() == Some(name)).unwrap_or(MANIFESTS.len())
}

/// The package the manifest at `manifest`, spelled from `root`, declares, read
/// from its `bytes`; `None` when it declares none.
pub(crate) fn package(root: &std::path::Path, manifest: &str, bytes: &[u8]) -> Option<Package> {
    if manifest.rsplit('/').next() == Some("pom.xml") {
        return module(manifest, bytes);
    }
    let parsed = Manifest::read_at(manifest, bytes)?;
    let name = parsed.name().map(str::to_owned).or_else(|| parsed.unnamed(root, parent(manifest)))?;
    let offers = offered(&parsed);
    let depends = ["dependencies", "peerDependencies", "optionalDependencies"]
        .into_iter().flat_map(|field| parsed.declared(field)).collect();
    let develops = parsed.declared("devDependencies").collect();
    Some(Package { directory: parent(manifest).to_owned(), name, depends, develops, offers })
}

/// A Maven module, named by the `artifactId` its `<project>` states itself:
/// a parent's, a dependency's or a plugin's is another module's name, and
/// one a property fills in is the build's to resolve. A `pom` packaging is an
/// aggregator or a parent, which builds no code of its own, so it names none.
/// It declares no npm dependency and offers no runtime an entry.
fn module(manifest: &str, bytes: &[u8]) -> Option<Package> {
    let options = roxmltree::ParsingOptions { allow_dtd: true, ..roxmltree::ParsingOptions::default() };
    let document = roxmltree::Document::parse_with_options(std::str::from_utf8(bytes).ok()?, options).ok()?;
    // A tag name alone matches the element in any namespace, Maven's or none.
    let project = Some(document.root_element()).filter(|project| project.has_tag_name("project"))?;
    // Every text node of the element, so a comment inside it does not cut the name.
    let own = |tag: &str| project.children().find(|node| node.has_tag_name(tag))
        .map(|node| node.children().filter_map(|text| text.is_text().then(|| text.text()).flatten()).collect::<String>().trim().to_owned());
    let name = own("artifactId")?;
    if name.is_empty() || name.contains("${") || own("packaging").as_deref() == Some("pom") {
        return None;
    }
    Some(Package { directory: parent(manifest).to_owned(), name, depends: Vec::new(), develops: Vec::new(), offers: Vec::new() })
}

/// Every path in `paths` given its package, reading each tracked manifest
/// under `root` once. A directory holding two is named by the first that
/// names a package, in [`MANIFESTS`] order. A manifest under a directory the index
/// scan declines even where git lists it (`crate::path::excluded_when_listed`)
/// is a copy or an output, not a package, and names nothing.
pub(crate) fn owners<'a>(root: &str, paths: &'a [String]) -> Owners<'a> {
    // A manifest that does not read, or declares no package, defers to the nearest above it.
    let root = std::path::Path::new(root);
    let named = per_directory(read_manifests(root, paths, |manifest, bytes| package(root, manifest, bytes)));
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

/// Named packages above recorded files, read once from their ancestor directories.
pub(crate) fn packages_above<'a>(root: &str, paths: impl Iterator<Item = &'a str>) -> Vec<Package> {
    let paths = crate::orient_map_read::beside(root, paths);
    owners(root, &paths).packages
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

    /// The packages the code map beside the index at `index` read, when it
    /// answers for that index. Failing that, the manifests above every file
    /// `layers` hold, read once from the checkout at `root`.
    pub(crate) fn indexed(root: &str, index: &str, layers: &[crate::compact::Layer]) -> Self {
        crate::orient_map_state::packages(index).map_or_else(|| Self::read(root, layers), Self::of)
    }

    /// The manifests above every file `layers` hold, read once from the
    /// checkout at `root`: what a question falls back on with no code map.
    pub(crate) fn read(root: &str, layers: &[crate::compact::Layer]) -> Self {
        Self::of(packages_above(root, crate::chain_lookup::fold(layers).keys().copied()))
    }

    /// The name of the package `path` belongs to, or `""` when none holds it.
    pub(crate) fn package_of(&self, path: &str) -> &str {
        nearest(&self.directories, path).map_or("", |owner| self.packages[owner as usize].name.as_str())
    }

    /// The package `path` belongs to, or [`NO_OWNER`]; [`Self::directory`] says where it is.
    pub(crate) fn owner(&self, path: &str) -> u32 {
        nearest(&self.directories, path).unwrap_or(NO_OWNER)
    }

    pub(crate) fn directory(&self, owner: u32) -> &str {
        &self.packages[owner as usize].directory
    }

    /// Which directory is which package, sorted: two layouts that are equal give every path one owner.
    pub(crate) fn layout(&self) -> Vec<(&str, &str)> {
        let mut held: Vec<(&str, &str)> = self.packages.iter().map(|package| (package.directory.as_str(), package.name.as_str())).collect();
        held.sort_unstable();
        held
    }

    /// The packages that hold one of `paths`, each once.
    pub(crate) fn holding<'a>(&self, paths: impl Iterator<Item = &'a str>) -> Vec<&Package> {
        let held: std::collections::BTreeSet<u32> = paths.filter_map(|path| nearest(&self.directories, path)).collect();
        held.into_iter().map(|at| &self.packages[at as usize]).collect()
    }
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

/// Whether `path` is a manifest that may name a package, by its path alone:
/// what is read to learn its name.
pub(crate) fn is_manifest(path: &str) -> bool {
    rank(path) < MANIFESTS.len() && is_package(path)
}

/// Whether a manifest at `path` may name a package: no directory above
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
/// package directory. `directories` maps each package's directory to it.
pub(crate) fn owner_of(owners: &Owners, directories: &HashMap<&str, u32>, path: &str) -> Option<u32> {
    if let Some(&(owner, _)) = owners.files.get(path) {
        return (owner != NO_OWNER).then_some(owner);
    }
    nearest(directories, path)
}

/// The package of `path`'s nearest package directory, walked up from it.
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

/// Each directory's position, for `nearest`. The root is `''` or `.`.
pub(crate) fn by_directory<'a>(directories: impl Iterator<Item = &'a str>) -> HashMap<&'a str, u32> {
    directories.zip(0..).map(|(directory, at)| (if directory == "." { "" } else { directory }, at)).collect()
}

/// Which of `directories` each path is under, by position, `-1` for a path under
/// none. The paths are the ids `paths` of the strings `blob` and `offsets` hold,
/// as a record stores them. The root is `''` or `.`.
/// bound: one number for each path the caller names
#[napi]
pub fn nearest_directories(directories: Vec<String>, blob: Buffer, offsets: Uint32Array, paths: Uint32Array) -> napi::Result<Int32Array> {
    let at = by_directory(directories.iter().map(String::as_str));
    let under = |id: &u32| -> Result<i32, String> {
        let bounds = offsets.get(*id as usize..).and_then(|rest| rest.get(..2)).ok_or_else(|| format!("the strings hold no string {id}"))?;
        let bytes = blob.get(bounds[0] as usize..bounds[1] as usize).ok_or_else(|| format!("string {id} is outside the strings"))?;
        let path = std::str::from_utf8(bytes).map_err(|_| format!("string {id} is not UTF-8"))?;
        Ok(nearest(&at, path).map_or(-1, |found| found as i32))
    };
    paths.iter().map(under).collect::<Result<Vec<i32>, String>>().map(Int32Array::new).map_err(napi::Error::from_reason)
}

