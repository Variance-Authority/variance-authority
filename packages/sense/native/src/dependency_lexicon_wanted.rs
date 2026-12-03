//! What each (owner manifest, package) pair is asked for: declared, and the specifiers imported under it.

// compass: variance-authority.reach.relations

use std::collections::{BTreeMap, BTreeSet, HashSet};
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use super::sites::{sites, State};
use super::view::Owning;
use super::Owner;
use crate::package_owners::{parent, read_manifests, Manifest, NO_OWNER};

/// When git's listing of the manifests still stands: its index file as it was before git was asked, and the
/// variables that say which index it reads, the same. An index replaced while git listed it is stamped as it was
/// before, so the next refresh asks again rather than keep a listing of the older one.
#[derive(Serialize, Deserialize)]
struct Tracked { root: String, index: PathBuf, stamp: crate::file_stamp::Stamp, env: String, listed: String }

/// The manifests git tracked under `root` when `held` recorded them, as the catalogue lists them, while that record
/// still stands: asked of nothing but the index file's stamp. `None` asks git.
pub(super) fn still_tracked(root: &str, held: &str, manifests: Vec<&str>) -> Option<Vec<String>> {
    let held: Tracked = serde_json::from_str(held).ok()?;
    let stands = held.root == root && held.listed == listing_digest(&manifests) && held.env == crate::publication_inputs::env()
        && crate::file_stamp::stamp(&held.index).is_some_and(|stamp| stamp == held.stamp);
    stands.then(|| manifests.into_iter().map(str::to_owned).collect())
}

/// The manifests git tracks under `root`, and the record that says when the listing still stands; `None` for the
/// record when git's index file could not be stamped, which leaves the next refresh to ask again.
pub(super) fn tracked(root: &str) -> Option<(Vec<String>, Option<String>)> {
    let env = crate::publication_inputs::env();
    let index = crate::git_store::checkout(Path::new(root)).map(|checkout| checkout.index);
    let stamp = index.as_deref().and_then(crate::file_stamp::stamp);
    let listed = manifests(root)?;
    let record = index.zip(stamp).map(|(index, stamp)| {
        let listed = listing_digest(&listed.iter().map(String::as_str).collect::<Vec<_>>());
        serde_json::to_string(&Tracked { root: root.to_owned(), index, stamp, env, listed }).expect("a listing record serializes")
    });
    Some((listed, record))
}

fn listing_digest(listed: &[&str]) -> String {
    let joined: Vec<u8> = listed.iter().flat_map(|path| path.bytes().chain([0])).collect();
    crate::help_store::graph_digest(&joined)
}

/// The `package.json` paths git tracks under `root`, in code-unit order. A manifest that is not yet added is
/// not listed: the walk for untracked files costs half a second on a checkout the size of Kibana, and a
/// workspace nobody has added is one the index does not hold either. It is read once `git add` names it.
fn manifests(root: &str) -> Option<Vec<String>> {
    let output = std::process::Command::new("git").arg("-C").arg(root)
        .args(["ls-files", "-z", "--cached", "--", "package.json", "*/package.json"])
        .output().ok().filter(|output| output.status.success())?;
    let mut listed: Vec<String> = output.stdout.split(|byte| *byte == 0).filter(|path| !path.is_empty())
        .map(|path| String::from_utf8_lossy(path).into_owned()).collect();
    listed.sort_unstable_by(|a, b| crate::order::code_unit(a, b));
    listed.dedup();
    Some(listed)
}

/// The pairs a lexicon is asked about, every declared external package and every package a source imports, each
/// with the specifiers a source under its owner imports.
pub(super) fn of(owners: &[Owner], state: Option<&State>) -> BTreeMap<(String, String), BTreeSet<String>> {
    let internal: HashSet<&str> = owners.iter().map(|owner| owner.name.as_str()).collect();
    let mut wanted = BTreeMap::<(String, String), BTreeSet<String>>::new();
    for owner in owners {
        for package in owner.declared.iter().filter(|package| !internal.contains(package.as_str())) {
            wanted.insert((owner.manifest.clone(), package.clone()), BTreeSet::new());
        }
    }
    let Some(state) = state else { return wanted };
    let mut owning = Owning::new(owners);
    for (file, rows) in state.files() {
        let owner = match owning.file(file) { NO_OWNER => continue, owner => &owners[owner as usize] };
        for site in sites(rows).filter(|site| !internal.contains(site.package)) {
            wanted.entry((owner.manifest.clone(), site.package.to_owned())).or_default().insert(site.specifier.to_owned());
        }
    }
    wanted
}

/// Every tracked manifest can declare dependencies, including an unnamed one. The package owner decides
/// which of the same files name internal packages. Both readers see the same bytes.
pub(super) fn owners(root: &Path, paths: &[String]) -> (Vec<Owner>, Vec<String>) {
    let readings = read_manifests(root, paths, |path, bytes| {
        let owner = serde_json::from_slice(bytes).ok().map(|value| owner(path, value));
        let name = Manifest::named(bytes).map(|(name, _)| name);
        Some((owner, name))
    });
    let mut owners: Vec<Owner> = Vec::new();
    let mut names = Vec::new();
    for (owner, name) in readings {
        owners.extend(owner);
        names.extend(name);
    }
    owners.sort_by(|a, b| a.manifest.cmp(&b.manifest));
    (owners, names)
}

fn owner(manifest: &str, value: serde_json::Value) -> Owner {
    // A package in more than one field is reported under the strongest: what ships, then what a consumer must bring, then what only builds.
    let mut kinds = BTreeMap::<String, &'static str>::new();
    for (field, kind) in [("dependencies", "dependency"), ("optionalDependencies", "optional"), ("peerDependencies", "peer"), ("devDependencies", "dev")] {
        for package in value.get(field).and_then(serde_json::Value::as_object).into_iter().flat_map(|map| map.keys()) {
            kinds.entry(package.clone()).or_insert(kind);
        }
    }
    let declared = kinds.keys().cloned().collect();
    Owner { manifest: manifest.to_owned(), directory: parent(manifest).to_owned(),
        name: value.get("name").and_then(serde_json::Value::as_str).unwrap_or("").to_owned(), declared, kinds }
}

/// What a pair's readings are shared by: the installed manifest it resolved to, or the pair's own owner when nothing did.
pub(super) fn install_key(owner: &str, resolution: Option<&oxc_resolver::Resolution>) -> String {
    resolution.and_then(|answer| answer.package_json()).map(|manifest| manifest.path().to_string_lossy().into_owned())
        .unwrap_or_else(|| format!("unresolved:{owner}"))
}
