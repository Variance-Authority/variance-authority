//! The workspace manifests the standalone Help publisher joins to the index.

// compass: variance-authority.report.agent-surface

use std::path::Path;

use serde::Serialize;
use serde_json::{Map, Value};

use crate::emitted::Emitted;
use crate::help_names::HelpEntry;
use crate::help_publish::{PublishOpening, PublishPackage};
use crate::workspace_members::{members, named, Tracked};
use crate::workspace_offerings::{offerings, patterned, targets, Offering};

const OFFERED: [&str; 8] = ["type", "main", "types", "exports", "files", "bin", "engines", "sideEffects"];

pub(super) struct Manifests {
    pub(super) workspaces: bool,
    pub(super) packages: Vec<PublishPackage>,
    pub(super) entries: Vec<HelpEntry>,
    pub(super) targets: [Vec<String>; 3],
    pub(super) digest: String,
    pub(super) unreadable: Vec<String>,
    /// Each member's name and its directory spelled from the root, which the walk
    /// links beneath `node_modules`.
    pub(super) members: Vec<(String, String)>,
}

#[derive(Serialize)]
struct Shape<'a> {
    name: &'a str,
    declared: Map<String, Value>,
    entry: bool,
    openings: Vec<Opening<'a>>,
}

#[derive(Serialize)]
struct Opening<'a> {
    subpath: &'a str,
    source: &'a str,
}

/// The manifests the Help publisher joins, and the members the walk links,
/// read through the view the walk over `tree` resolves through: a config, a
/// target or a source the listing does not hold is not there.
pub(super) fn read(root: &Path, tree: &crate::GitTree) -> Option<Manifests> {
    let root = &crate::resolve::checkout_root(root);
    let checkout = Tracked::new(root);
    let listed = members(&checkout).ok()?;
    let members = named(checkout.root(), &listed);
    // The walk links the members beneath `node_modules`; held before the view asks there.
    tree.listing().hold_links(&members);
    let configs = Emitted::walked(root, tree.listing(), &tree.store).configs;
    // Workspace roots outside the source index need a scoped index of their own.
    // Every path here is resolved as the root is, the namespace the view asks in.
    if listed.manifests.iter().any(|(path, _)| !path.parent().is_some_and(|dir| crate::resolve::checkout_root(dir).starts_with(root))) {
        return None;
    }
    let workspaces = listed.workspaces;
    let targets = targets(&listed.manifests);
    // A pattern opens files the listing alone does not name, so the workspace is
    // handed back before anything is opened, and nothing is left to glob.
    if patterned(&listed.manifests, &configs) {
        return None;
    }
    let offered = offerings(&listed.manifests, &configs, &|_, _| Ok(Vec::new()));
    let mut packages = Vec::new();
    let mut declarations = Vec::new();
    let mut entries = Vec::new();
    let mut unreadable = Vec::new();
    for package in offered {
        let Offering { name, manifest, entry, .. } = package;
        unreadable.extend(package.unreadable.into_iter().map(|(what, why)| format!("{what} — {why}")));
        let mut openings = Vec::new();
        for (subpath, source) in package.openings {
            let read_from = crate::resolve::checkout_root(&source);
            entries.push(HelpEntry { key: format!("{name} {subpath}"), file: near(root, &read_from)? });
            let spec = format!("{name}{}", &subpath[1..]);
            openings.push(PublishOpening { subpath, source: near(root, &source)?, spec });
        }
        declarations
            .push(OFFERED.into_iter().filter_map(|key| Some((key.to_owned(), manifest.get(key)?.clone()))).collect());
        packages.push(PublishPackage { name, entry, openings });
    }
    let shape: Vec<_> = packages
        .iter()
        .zip(declarations)
        .map(|(package, declared)| Shape {
            name: &package.name,
            declared,
            entry: package.entry,
            openings: package
                .openings
                .iter()
                .map(|opening| Opening { subpath: &opening.subpath, source: &opening.source })
                .collect(),
        })
        .collect();
    let entered: Vec<_> = entries.iter().map(|entry| (&entry.key, &entry.file)).collect();
    let digest = crate::digest::of_string(&serde_json::to_string(&(shape, &targets, entered, &unreadable)).ok()?);
    Some(Manifests { workspaces, packages, entries, targets, digest, unreadable, members })
}

fn near(root: &Path, path: &Path) -> Option<String> {
    Some(path.strip_prefix(root).ok()?.to_str()?.replace(std::path::MAIN_SEPARATOR, "/"))
}

#[cfg(test)]
#[path = "cli_manifests_tests.rs"]
mod tests;
