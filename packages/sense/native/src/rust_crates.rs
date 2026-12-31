//! The crates a repository's Cargo manifests declare, by the name a path starts with.

// compass: variance-authority.reach.source-scan

use std::collections::HashMap;
use std::sync::LazyLock;

use rayon::prelude::*;
use regex::Regex;

use crate::resolve_rust::name_of;
use crate::world::World;

/// Every Cargo manifest's directory, by the crate name a `use` spells: the
/// `[package]` name when the manifest can be read, its directory's otherwise,
/// a hyphen an underscore either way.
pub(crate) fn crates(world: &World) -> HashMap<String, String> {
    let manifests: Vec<&str> = world.below("").par_iter().copied().filter(|path| *path == "Cargo.toml" || path.ends_with("/Cargo.toml")).collect();
    let named: Vec<(String, &str)> = manifests
        .par_iter()
        .map(|path| {
            let directory = &path[..path.len().saturating_sub("/Cargo.toml".len())];
            let text = world.text(path);
            (text.as_deref().and_then(manifest_name).unwrap_or_else(|| name_of(directory)).replace('-', "_"), directory)
        })
        .collect();
    // In path order, so a name two manifests give goes to the later one.
    let mut by_name = HashMap::new();
    for (name, directory) in named {
        if !name.is_empty() {
            by_name.insert(name, directory.to_owned());
        }
    }
    by_name
}

static PACKAGE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?m)^\s*\[package\]\s*$").expect("a valid pattern"));
static TABLE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?m)^\s*\[").expect("a valid pattern"));
static NAME: LazyLock<Regex> = LazyLock::new(|| Regex::new(r#"(?m)^\s*name\s*=\s*["']([^"']+)["']"#).expect("a valid pattern"));

/// The `name` of a manifest's `[package]` table; a `[workspace]` has none, and
/// one under `[dependencies]` or `[[bin]]` is not this crate's.
pub(crate) fn manifest_name(text: &str) -> Option<&str> {
    let table = PACKAGE.find(text)?;
    let after = &text[table.end()..];
    let body = TABLE.find(after).map_or(after, |next| &after[..next.start()]);
    NAME.captures(body).and_then(|found| found.get(1)).map(|name| name.as_str())
}
