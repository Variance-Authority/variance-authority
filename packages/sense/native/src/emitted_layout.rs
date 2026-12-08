//! The layouts a package directory declares: each `tsconfig*.json` beside its
//! `package.json` that emits from a `rootDir` into an `outDir` inside it.
// compass: variance-authority.reach.source-scan

use std::ffi::{OsStr, OsString};
use std::path::{Component, Path, PathBuf};

use serde_json::Value;

use super::{Layout, Mirror};
use crate::conditions::{normalize, Configs};

/// Whether a directory holding `names` can declare a layout: it holds a
/// `package.json` and a `tsconfig*.json`.
pub(crate) fn declares_layout(names: &[OsString]) -> bool {
    names.iter().any(|name| name == "package.json") && names.iter().any(|name| is_config(name))
}

/// The layouts a package directory declares, from the names in it; `real` is
/// where it is, and `directory` how it was reached.
pub(super) fn declare(kept: &Configs, directory: &Path, real: &Path, names: &[OsString]) -> Vec<Layout> {
    if published(real) || !declares_layout(names) {
        return Vec::new();
    }
    // `is_config` admits only names that are UTF-8.
    let mut configs: Vec<&str> = names.iter().filter(|name| is_config(name)).filter_map(|name| name.to_str()).collect();
    configs.sort_by(|a, b| (*a != "tsconfig.json").cmp(&(*b != "tsconfig.json")).then_with(|| crate::order::code_unit(a, b)));
    let mut layouts: Vec<Layout> = Vec::new();
    for config in configs {
        let path = real.join(config);
        let set = |name: &str| matches!(kept.setting(&path, name).value, Some((Value::Bool(true), _)));
        if set("noEmit") {
            continue;
        }
        let option = |name: &str| path_option(kept, &path, real, name);
        let (Some(out), Some(source)) = (option("outDir"), option("rootDir")) else {
            continue;
        };
        let Ok(inside) = out.strip_prefix(real) else {
            continue;
        };
        if inside.as_os_str().is_empty() || source.starts_with(&out) {
            continue;
        }
        let (out, root, code) = (directory.join(inside), spelled(&source, real, directory), !set("emitDeclarationOnly"));
        let Some(layout) = layouts.iter_mut().find(|known| known.out == out) else {
            layouts.push(Layout { out, sources: vec![Mirror { root, code }] });
            continue;
        };
        match layout.sources.iter_mut().find(|known| known.root == root) {
            Some(known) => known.code |= code,
            None => layout.sources.push(Mirror { root, code }),
        }
    }
    layouts
}

/// Whether a real path is inside a package somebody installed.
pub(super) fn published(real: &Path) -> bool {
    real.components().any(|part| part == Component::Normal("node_modules".as_ref()))
}

pub(crate) fn is_config(name: &OsStr) -> bool {
    name.to_str().is_some_and(|name| name.starts_with("tsconfig") && name.ends_with(".json"))
}

/// A path under the real directory, spelled under the directory it was asked
/// through.
fn spelled(path: &Path, real: &Path, directory: &Path) -> PathBuf {
    path.strip_prefix(real).map_or_else(|_| path.to_owned(), |rest| directory.join(rest))
}

/// A path option, unset or cleared by `null` alike. A relative value is
/// relative to the config that wrote it, and `${configDir}` is the directory of
/// the config being built.
fn path_option(configs: &Configs, path: &Path, leaf: &Path, name: &str) -> Option<PathBuf> {
    let (value, directory) = configs.setting(path, name).value?;
    let value = value.as_str()?;
    Some(normalize(&match value.strip_prefix("${configDir}") {
        Some(rest) => {
            let mut placed = leaf.as_os_str().to_owned();
            placed.push(rest);
            PathBuf::from(placed)
        }
        None => directory.join(value),
    }))
}
