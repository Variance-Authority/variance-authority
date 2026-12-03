//! What each (owner manifest, package) pair is asked for: declared, and the specifiers imported under it.

// compass: variance-authority.reach.relations

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
use std::path::Path;

use super::catalogue::Catalogue;
use super::sites::{sites, State};
use super::view::Owning;
use super::Owner;
use crate::package_owners::{is_manifest, parent, read_manifests, Manifest, NO_OWNER};
use crate::publication_inputs::State as Observed;

/// The `package.json` paths git tracks under `root`, in code-unit order. A manifest that is not yet added is
/// not listed: the walk for untracked files costs half a second on a checkout the size of Kibana, and a
/// workspace nobody has added is one the index does not hold either. It is read once `git add` names it.
pub(super) fn manifests(root: &str) -> Option<Vec<String>> {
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
    let mut owners: Vec<Owner> = read_manifests(root, paths, read);
    owners.sort_by(|a, b| a.manifest.cmp(&b.manifest));
    let names = internal(&owners);
    (owners, names)
}

/// The names the package owner reads in `owners`, in its order, which a manifest's directory sets.
pub(super) fn internal(owners: &[Owner]) -> Vec<String> {
    let mut named: Vec<(&str, &str)> = owners.iter().filter_map(|owner| Some((owner.directory.as_str(), owner.internal.as_deref()?))).collect();
    named.sort_unstable_by(|a, b| crate::order::code_unit(a.0, b.0));
    named.into_iter().map(|(_, name)| name.to_owned()).collect()
}

/// What each of `moved`, manifests git lists, was observed as when it read as the owner row `catalogue` holds
/// for it; none when one reads otherwise. Only they are read, each once by `reader`, so a stamp taken from the
/// answer vouches for the bytes compared and an edit landing after the comparison is a miss the next refresh sees.
pub(super) fn held(root: &Path, catalogue: &Catalogue, moved: &[&str], reader: impl Fn(&Path) -> std::io::Result<(Vec<u8>, Observed)>)
    -> Option<HashMap<String, Observed>> {
    moved.iter().map(|at| {
        let (bytes, observed) = match reader(&root.join(at)) {
            Ok((bytes, observed)) => (Some(bytes), observed),
            Err(_) => (None, crate::publication_inputs::observed(&root.join(at))),
        };
        let now = bytes.filter(|_| is_manifest(at)).and_then(|bytes| read(at, &bytes));
        (now == catalogue.owner_of(at)).then(|| ((*at).to_owned(), observed))
    }).collect()
}

/// A manifest's owner row; none when it is not JSON, where the package owner reads no name either.
fn read(manifest: &str, bytes: &[u8]) -> Option<Owner> {
    let value: serde_json::Value = serde_json::from_slice(bytes).ok()?;
    // A package in more than one field is reported under the strongest: what ships, then what a consumer must bring, then what only builds.
    let mut kinds = BTreeMap::<String, &'static str>::new();
    for (field, kind) in [("dependencies", "dependency"), ("optionalDependencies", "optional"), ("peerDependencies", "peer"), ("devDependencies", "dev")] {
        for package in value.get(field).and_then(serde_json::Value::as_object).into_iter().flat_map(|map| map.keys()) {
            kinds.entry(package.clone()).or_insert(kind);
        }
    }
    let declared = kinds.keys().cloned().collect();
    Some(Owner { manifest: manifest.to_owned(), directory: parent(manifest).to_owned(),
        name: value.get("name").and_then(serde_json::Value::as_str).unwrap_or("").to_owned(),
        internal: Manifest::named(bytes).map(|(name, _)| name), declared, kinds })
}

/// What a pair's readings are shared by: the installed manifest it resolved to, or the pair's own owner when nothing did.
pub(super) fn install_key(owner: &str, resolution: Option<&oxc_resolver::Resolution>) -> String {
    resolution.and_then(|answer| answer.package_json()).map(|manifest| manifest.path().to_string_lossy().into_owned())
        .unwrap_or_else(|| format!("{UNRESOLVED}{owner}"))
}

/// How an install key begins when nothing resolved the pair.
pub(super) const UNRESOLVED: &str = "unresolved:";
