//! The workspace manifests the standalone Help publisher joins to the index.

// compass: variance-authority.report.agent-surface

use std::collections::HashSet;
use std::path::{Path, PathBuf};

use serde::Serialize;
use serde_json::{Map, Value};

use crate::conditions::{normalize, Configs};
use crate::emitted::Emitted;
use crate::help_names::HelpEntry;
use crate::help_publish::{PublishOpening, PublishPackage};
use crate::help_usage::requested;
use crate::workspace_members::{members, named, Tracked};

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
    let mut packages = Vec::new();
    let mut declarations = Vec::new();
    let mut entries = Vec::new();
    let [mut published, mut unentered, mut declared] = std::array::from_fn(|_| HashSet::new());
    let mut unreadable = Vec::new();
    for (path, manifest) in listed.manifests {
        let Some(name) = manifest.get("name").and_then(Value::as_str) else { continue };
        let entry = ["exports", "main", "types", "typings"]
            .into_iter()
            .any(|key| manifest.get(key).is_some_and(|value| !value.is_null()));
        if !entry {
            unentered.insert(name.to_owned());
        }
        if manifest.get("private") == Some(&Value::Bool(true)) {
            continue;
        }
        published.insert(name.to_owned());
        let directory = path.parent()?;
        // A config held and not read is named, and read as adding no
        // conditions, as the TypeScript reading tolerates it.
        let custom = configs.custom_conditions(&directory.join("tsconfig.json")).read().unwrap_or_else(|why| {
            unreadable.push(format!("{name} — {why}"));
            None
        });
        let custom = custom.unwrap_or_default();
        let mut openings = Vec::new();
        match subpaths(&manifest) {
            Ok(subpaths) => {
                for (subpath, value) in subpaths {
                    let rest = subpath.strip_prefix('.')?;
                    let spec = format!("{name}{rest}");
                    if value.is_null() {
                        continue;
                    }
                    if !subpath.contains('*') {
                        declared.insert(requested(&spec).1);
                    }
                    let unread = |why: String, unreadable: &mut Vec<String>| unreadable.push(format!("{name} {subpath} — {why}"));
                    let condition = match followed(directory, value, &custom, &configs) {
                        Ok(Some(condition)) => condition,
                        Ok(None) => continue,
                        Err(why) => {
                            unread(why, &mut unreadable);
                            continue;
                        }
                    };
                    if rest.contains('*') || condition.as_str().is_some_and(|value| value.contains('*')) {
                        return None;
                    }
                    let authored = match beside(directory, condition, &configs) {
                        Ok(authored) => authored,
                        Err(why) => {
                            unread(why, &mut unreadable);
                            continue;
                        }
                    };
                    let source = if let Some(authored) = authored {
                        authored
                    } else if let Some(types) = declarations_of(condition) {
                        if types.contains('*') {
                            return None;
                        }
                        match source_of(directory, types, &configs) {
                            Ok(source) => source,
                            Err(why) => {
                                unread(why, &mut unreadable);
                                continue;
                            }
                        }
                    } else {
                        continue;
                    };
                    let source = normalize(&source);
                    let spelling = near(root, &source)?;
                    let read_from = crate::resolve::checkout_root(&source);
                    entries.push(HelpEntry { key: format!("{name} {subpath}"), file: near(root, &read_from)? });
                    openings.push(PublishOpening { subpath: subpath.to_owned(), source: spelling, spec });
                }
            }
            Err(conditions) => {
                let named = conditions.iter().map(|key| format!("`{key}`")).collect::<Vec<_>>().join(", ");
                unreadable.push(format!(
                    "{name} — {} mixes subpaths with the conditions {named} in `exports`, which Node refuses to load",
                    path.display()
                ));
            }
        }
        declarations
            .push(OFFERED.into_iter().filter_map(|key| Some((key.to_owned(), manifest.get(key)?.clone()))).collect());
        packages.push(PublishPackage { name: name.to_owned(), entry, openings });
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
    let targets: [Vec<String>; 3] = [published, unentered, declared].map(|set| {
        let mut names: Vec<_> = set.into_iter().collect();
        names.sort_unstable_by(|a, b| crate::order::code_unit(a, b));
        names
    });
    let entered: Vec<_> = entries.iter().map(|entry| (&entry.key, &entry.file)).collect();
    let digest = crate::digest::of_string(&serde_json::to_string(&(shape, &targets, entered, &unreadable)).ok()?);
    Some(Manifests { workspaces, packages, entries, targets, digest, unreadable, members })
}

fn near(root: &Path, path: &Path) -> Option<String> {
    Some(path.strip_prefix(root).ok()?.to_str()?.replace(std::path::MAIN_SEPARATOR, "/"))
}

fn subpaths(manifest: &Value) -> Result<Vec<(&str, &Value)>, Vec<&str>> {
    let Some(exports) = manifest.get("exports").filter(|value| !value.is_null()) else {
        let entry = ["types", "typings", "main"]
            .into_iter()
            .find_map(|key| manifest.get(key).filter(|value| value.is_string()));
        return Ok(entry.into_iter().map(|value| (".", value)).collect());
    };
    let Some(map) = exports.as_object() else { return Ok(vec![(".", exports)]) };
    let conditions: Vec<_> = map.keys().filter(|key| !key.starts_with('.')).map(String::as_str).collect();
    if conditions.is_empty() {
        Ok(map.iter().map(|(key, value)| (key.as_str(), value)).collect())
    } else if conditions.len() == map.len() {
        Ok(vec![(".", exports)])
    } else {
        Err(conditions)
    }
}

/// The branch of `condition` TypeScript takes under the `custom` conditions;
/// why not, where the package's tsconfig is held and not read.
fn followed<'a>(
    dir: &Path,
    condition: &'a Value,
    custom: &[String],
    configs: &Configs,
) -> Result<Option<&'a Value>, String> {
    match condition {
        Value::Array(entries) => {
            for entry in entries {
                let Some(entry) = followed(dir, entry, custom, configs)? else { continue };
                if beside(dir, entry, configs)?.is_some() || declarations_of(entry).is_some() {
                    return Ok(Some(entry));
                }
            }
            Ok(None)
        }
        Value::Object(map) => {
            for (key, value) in map {
                if key == "types" {
                    break;
                }
                if custom.contains(key) {
                    return followed(dir, value, custom, configs);
                }
            }
            Ok(Some(condition))
        }
        _ => Ok(Some(condition)),
    }
}

fn declarations_of(condition: &Value) -> Option<&str> {
    if let Some(target) = condition.as_str() {
        return [".ts", ".tsx", ".mts", ".cts"].into_iter().any(|ext| target.ends_with(ext)).then_some(target);
    }
    let map = condition.as_object()?;
    map.get("types").and_then(Value::as_str).or_else(|| map.values().find_map(declarations_of))
}

fn own_setting(configs: &Configs, config: &Path, key: &str) -> Result<Option<String>, String> {
    let Some((value, directory)) = configs.setting(config, key).read()? else { return Ok(None) };
    Ok((Some(directory.as_path()) == config.parent()).then(|| value.as_str().map(str::to_owned)).flatten())
}

/// The path under `source` that a `target` under `out` is compiled from, or
/// `None` for a target outside it. The inner `None` is a tsconfig that declares
/// an `outDir` and no `rootDir`.
fn compiled_from(target: &str, out: &str, source: Option<&str>) -> Option<Option<PathBuf>> {
    let (target, out) = (normalize(Path::new(target)), normalize(Path::new(out)));
    if out.as_os_str().is_empty() {
        return None;
    }
    let relative = target.strip_prefix(out).ok().filter(|rest| !rest.as_os_str().is_empty())?;
    Some(source.map(|source| Path::new(source).join(relative)))
}

/// The source a bare path to JavaScript opens: the declaration or source beside
/// it, or, under the package's `outDir`, the source under `rootDir` it is
/// compiled from. What the build emitted beside it is never read, so the answer
/// does not change with whether somebody had built.
fn beside(dir: &Path, condition: &Value, configs: &Configs) -> Result<Option<PathBuf>, String> {
    let Some((stem, suffix)) = condition.as_str().and_then(|target| target.rsplit_once('.')) else { return Ok(None) };
    let (declaration, sources): (&str, &[&str]) = match suffix {
        "js" => ("d.ts", &["ts", "tsx"]),
        "mjs" => ("d.mts", &["mts"]),
        "cjs" => ("d.cts", &["cts"]),
        _ => return Ok(None),
    };
    let held = |stem: &Path, extensions: &[&str]| {
        extensions.iter().map(|ext| PathBuf::from(format!("{}.{ext}", stem.display()))).find(|path| configs.is_file(path))
    };
    let config = dir.join("tsconfig.json");
    if let Some(out) = own_setting(configs, &config, "outDir")? {
        let source = own_setting(configs, &config, "rootDir")?;
        if let Some(compiled) = compiled_from(stem, &out, source.as_deref()) {
            return Ok(compiled.and_then(|compiled| held(&dir.join(compiled), sources)));
        }
    }
    let authored = dir.join(stem);
    Ok(held(&authored, &[declaration]).or_else(|| held(&authored, sources)))
}

fn source_of(dir: &Path, types: &str, configs: &Configs) -> Result<PathBuf, String> {
    let emitted = dir.join(types);
    if !types.ends_with(".d.ts") && configs.is_file(&emitted) {
        return Ok(emitted);
    }
    let config = dir.join("tsconfig.json");
    if !configs.is_file(&config) {
        return Err(format!(
            "`{types}` is not a source file, and `{}` is not there to say what produced it",
            config.display()
        ));
    }
    let over_emitted = |why| if configs.is_file(&emitted) { Ok(emitted.clone()) } else { Err(why) };
    let (Some(out), Some(source)) = (own_setting(configs, &config, "outDir")?, own_setting(configs, &config, "rootDir")?)
    else {
        return over_emitted(format!(
            "`{}` declares no `rootDir`/`outDir` pair, so `{types}` cannot be mapped back",
            config.display()
        ));
    };
    let Some(compiled) = compiled_from(types, &out, Some(&source)).flatten() else {
        return over_emitted(format!("`{types}` is not under this package's outDir `{out}`"));
    };
    let compiled = compiled.to_string_lossy();
    let stem = dir.join(compiled.strip_suffix(".d.ts").unwrap_or(&compiled));
    let typed = PathBuf::from(format!("{}.ts", stem.display()));
    for path in [typed.clone(), PathBuf::from(format!("{}.tsx", stem.display()))] {
        if configs.is_file(&path) {
            return Ok(path);
        }
    }
    over_emitted(format!("`{types}` maps to `{}`, which is not there", typed.display()))
}

#[cfg(test)]
#[path = "cli_manifests_tests.rs"]
mod tests;
