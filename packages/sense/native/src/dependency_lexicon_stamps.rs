//! What a catalogue was read from on disk, and whether that still holds.
//!
//! The catalogue is a function of the checkout's manifests and of the installed packages. A refresh that finds
//! every path it read where it left it, and the source index where the sites file left it, has nothing to do,
//! so it reads none of them: not a manifest, not the git tree, and not a package.
//!
//! Each path is held as the source publications hold what they read: a file by its bytes, a directory by its
//! names, and a path with nothing there as missing, each with the stamp taken before it was read. A stamp that
//! moved is settled by the bytes or the names, so a file touched with its bytes unchanged keeps the catalogue.
//! The `node_modules` directories an owner resolves through are held too, because a package added, removed or
//! relinked changes what a specifier means without touching a file the catalogue read. They are held by the names
//! a bare specifier can reach, which never begin with `.`: a tool's cache or a package manager's state file there
//! moves nothing, and a `node_modules` holding no package is held as no directory at all.

// compass: variance-authority.reach.relations

use std::collections::{BTreeSet, HashMap, HashSet};
use std::fs;
use std::path::Path;

use rayon::prelude::*;

use super::{Api, Owner};
use crate::publication_inputs::{listing_where, observed, probed, stands, Kind, State};

/// The `node_modules` directories an owner's specifiers resolve through: its own and each ancestor's up to
/// the root, and the scope directories inside them.
fn directories(root: &Path, owners: &[Owner]) -> BTreeSet<String> {
    let mut found = BTreeSet::new();
    for owner in owners {
        let mut directory = Path::new(&owner.directory);
        loop {
            let modules = directory.join("node_modules");
            if found.insert(modules.to_string_lossy().into_owned()) {
                if let Ok(listing) = fs::read_dir(root.join(&modules)) {
                    for child in listing.flatten() {
                        if child.file_name().to_string_lossy().starts_with('@') {
                            found.insert(modules.join(child.file_name()).to_string_lossy().into_owned());
                        }
                    }
                }
            }
            match directory.parent() {
                Some(parent) if directory != Path::new("") => directory = parent,
                _ => break,
            }
        }
    }
    found
}

/// Whether `at` is one of the [`directories`]: a `node_modules`, or a scope directory inside one.
fn is_modules(at: &str) -> bool {
    let path = Path::new(at);
    let named = |path: &Path, name: &str| path.file_name().is_some_and(|found| found == name);
    named(path, "node_modules")
        || path.file_name().is_some_and(|name| name.to_string_lossy().starts_with('@')) && path.parent().is_some_and(|parent| named(parent, "node_modules"))
}

/// What a specifier can reach in the `node_modules` or scope directory at `path`: its names that do not begin with
/// `.`, as a listing of them vouches for, or missing when there is none.
fn reachable(path: &Path) -> State {
    match probed(path, true) {
        State::Kind(Kind::Directory) => {
            let stamp = crate::file_stamp::stamp(path);
            match (listing_where(path, |name| !name.as_encoded_bytes().starts_with(b".")), stamp) {
                (Ok((names, _)), _) if names.is_empty() => State::Missing,
                (Ok((_, digest)), Some(stamp)) => State::Names { stamp, digest },
                _ => State::Unknown,
            }
        }
        other => other,
    }
}

/// Whether `state`, seen at the `node_modules` or scope directory at `path` by [`reachable`], still stands.
fn reaches(path: &Path, state: &State) -> bool {
    match state {
        State::Names { stamp, digest } => crate::file_stamp::stamp(path).as_ref() == Some(stamp)
            || matches!(reachable(path), State::Names { digest: now, .. } if now == *digest),
        state => reachable(path) == *state,
    }
}

/// The `skills/` directories beside the manifests one entry was read from.
fn skill_homes(api: &Api) -> impl Iterator<Item = std::path::PathBuf> + '_ {
    [&api.runtime, &api.declarations].into_iter().flatten()
        .filter_map(|identity| Path::new(&identity.manifest).parent().map(|parent| parent.join("skills")))
}

/// What one entry read: its digested sources, the manifests and README its purpose came from, and its skills.
pub(super) fn read_by(api: &Api) -> Vec<String> {
    let mut paths: Vec<String> = api.sources.iter().flatten().map(|source| source.at.clone()).collect();
    for identity in [&api.runtime, &api.declarations].into_iter().flatten() {
        paths.push(identity.manifest.clone());
        if let Some(parent) = Path::new(&identity.manifest).parent() {
            paths.push(parent.join("README.md").to_string_lossy().into_owned());
        }
    }
    // The directory's names change when a skill folder is added or removed; each file's bytes when one is edited.
    paths.extend(skill_homes(api).map(|home| home.to_string_lossy().into_owned()));
    paths.extend(api.skills.iter().flatten().map(|skill| skill.at.clone()));
    paths
}

/// A `SKILL.md` for every folder under the entry's `skills/`, read or not: one written into a folder that
/// held none is no longer missing, which the names of the folder above it do not show.
fn skill_files(root: &Path, api: &Api) -> Vec<String> {
    skill_homes(api).flat_map(|home| {
        fs::read_dir(root.join(&home)).into_iter().flatten().flatten()
            .filter(|child| child.file_type().is_ok_and(|kind| kind.is_dir() || kind.is_symlink()))
            .map(move |child| home.join(child.file_name()).join("SKILL.md").to_string_lossy().into_owned())
    }).collect()
}

/// Every path a catalogue over `apis` and `owners` was read from, each with what was seen there, in code-unit
/// order: what the refresh's own read saw, or else what the last catalogue saw where that still stood when the
/// refresh began, or else what is there now; and whether it is among `used`, the paths a reading used.
pub(super) fn of(root: &Path, apis: &[&Api], owners: &[Owner], manifests: &[String], read: &HashMap<String, State>, held: &HashMap<&str, &str>, used: &HashSet<String>) -> Vec<(String, String, bool)> {
    let mut paths: BTreeSet<String> = apis.iter().flat_map(|api| read_by(api)).collect();
    paths.extend(apis.par_iter().flat_map_iter(|api| skill_files(root, api)).collect::<Vec<_>>());
    paths.extend(directories(root, owners));
    paths.extend(manifests.iter().cloned());
    // The root manifest names the workspaces, whether git tracks it or not.
    paths.insert("package.json".to_owned());
    let mut paths: Vec<String> = paths.into_iter().collect();
    paths.sort_unstable_by(|a, b| crate::order::code_unit(a, b));
    held_as(root, paths, read, held).into_iter().map(|(at, seen)| { let used = used.contains(&at); (at, seen, used) }).collect()
}

/// Each of `paths` with what was seen there: what the refresh's own read saw, or else what `held` says still
/// stands, or else what is there now.
pub(super) fn held_as(root: &Path, paths: Vec<String>, read: &HashMap<String, State>, held: &HashMap<&str, &str>) -> Vec<(String, String)> {
    paths.into_par_iter().map(|at| {
        let seen = match (read.get(&at), held.get(at.as_str())) {
            (Some(state), _) => encoded(state),
            (None, Some(held)) => (*held).to_owned(),
            (None, None) if is_modules(&at) => encoded(&reachable(&root.join(&at))),
            (None, None) => encoded(&observed(&root.join(&at))),
        };
        (at, seen)
    }).collect()
}

fn encoded(state: &State) -> String {
    serde_json::to_string(state).expect("an observation serializes")
}

/// A project edit can redirect a re-export inside an otherwise unchanged installed entry.
/// Return the resolver's inputs if they still hold, so the entries carried from it keep their prerequisites.
pub(super) fn matching_project(root: &Path, selected: &str, stored: &[u8]) -> Option<Vec<(String, String)>> {
    let (project, inputs) = serde_json::from_slice::<(String, Vec<(String, String)>)>(stored).ok()?;
    // Two rows for one path retain incompatible readings of it. No single checkout can satisfy both.
    if project != selected || inputs.windows(2).any(|pair| pair[0].0 == pair[1].0) { return None; }
    if inputs.is_empty() { return Some(inputs); }
    let emitted = crate::emitted::Emitted::default();
    inputs.par_iter().all(|(path, held)| emitted.project_holds(root, Path::new(path), held)).then_some(inputs)
}

/// The held paths where what was seen no longer stands.
pub(super) fn moved<'a>(root: &Path, stamps: &[(&'a str, &'a str)]) -> Vec<&'a str> {
    stamps.par_iter().filter(|(at, held)| !serde_json::from_str(held).is_ok_and(|state| {
        if is_modules(at) { reaches(&root.join(at), &state) } else { stands(&root.join(at), &state) }
    }))
        .map(|(at, _)| *at).collect()
}
