//! What each member of a workspace publishes, read from its manifest: the
//! subpaths it opens, the source behind each, and what could not be read.

// compass: variance-authority.acquisition.value-subject

use std::collections::HashSet;
use std::path::{Path, PathBuf};

use serde_json::Value;

use crate::conditions::{normalize, Configs};
use crate::help_usage::requested;

/// One published member.
pub(crate) struct Offering<'a> {
    pub(crate) name: String,
    pub(crate) dir: PathBuf,
    pub(crate) manifest: &'a Value,
    /// Whether the manifest writes any field a package is entered through.
    pub(crate) entry: bool,
    /// Each subpath opened, and the source behind it.
    pub(crate) openings: Vec<(String, PathBuf)>,
    /// What was not read, as `name` or `name subpath`, and why.
    pub(crate) unreadable: Vec<(String, String)>,
}

/// The files beneath a directory that match a pattern, spelled from it.
type Glob<'a> = &'a dyn Fn(&Path, &str) -> Result<Vec<String>, String>;

/// Whether the manifest writes a field a package is entered through. `null` writes
/// nothing, as Node reads `"exports": null` as no `exports`.
fn entered(manifest: &Value) -> bool {
    ["exports", "main", "types", "typings"].into_iter().any(|key| manifest.get(key).is_some_and(|value| !value.is_null()))
}

/// The name of a member that is published: named, and not `private`.
fn published(manifest: &Value) -> Option<&str> {
    manifest.get("name").and_then(Value::as_str).filter(|_| manifest.get("private") != Some(&Value::Bool(true)))
}

/// What an import between members is followed into: the names published, the
/// names with nothing written to enter them through, `private` or not, and the
/// specifiers published `exports` declare, each in code-unit order. A pattern
/// declares no specifier, and neither does a `null` target or an `exports` Node
/// refuses.
pub(crate) fn targets(manifests: &[(PathBuf, Value)]) -> [Vec<String>; 3] {
    let [mut names, mut unentered, mut declared] = std::array::from_fn(|_| HashSet::new());
    for (_, manifest) in manifests {
        if !entered(manifest) {
            unentered.extend(manifest.get("name").and_then(Value::as_str).map(str::to_owned));
        }
        let Some(name) = published(manifest) else { continue };
        names.insert(name.to_owned());
        for (subpath, written) in subpaths(manifest).unwrap_or_default() {
            if !written.is_null() && !subpath.contains('*') {
                declared.insert(requested(&format!("{name}{}", &subpath[1..])).1);
            }
        }
    }
    [names, unentered, declared].map(|set| {
        let mut names: Vec<_> = set.into_iter().collect();
        names.sort_unstable_by(|a, b| crate::order::code_unit(a, b));
        names
    })
}

/// What `manifests` publish, read through the view `configs` holds. A member that
/// is `private` publishes nothing, and one that cannot be read whole keeps what
/// was read and says what was not.
pub(crate) fn offerings<'a>(
    manifests: &'a [(PathBuf, Value)],
    configs: &Configs,
    glob: Glob<'_>,
) -> Vec<Offering<'a>> {
    let mut packages = Vec::new();
    for (path, manifest) in manifests {
        let Some(name) = published(manifest).map(str::to_owned) else { continue };
        let entry = entered(manifest);
        let dir = path.parent().unwrap_or(path).to_owned();
        let (mut openings, mut unreadable) = (Vec::new(), Vec::new());
        let listed = subpaths(manifest).unwrap_or_else(|conditions| {
            let named = conditions.iter().map(|key| format!("`{key}`")).collect::<Vec<_>>().join(", ");
            let why = format!(
                "{} mixes subpaths with the conditions {named} in `exports`, which Node refuses to load",
                path.display()
            );
            unreadable.push((name.clone(), why));
            Vec::new()
        });
        // A config held and not read is named, and read as adding no conditions.
        let custom = configs.custom_conditions(&dir.join("tsconfig.json")).read().unwrap_or_else(|why| {
            unreadable.push((name.clone(), why));
            None
        });
        let custom = custom.unwrap_or_default();
        for (subpath, written) in listed {
            if written.is_null() {
                continue;
            }
            let found = match followed(&dir, written, &custom, configs) {
                Ok(Some(condition)) => opened(&dir, subpath, condition, configs, glob),
                Ok(None) => continue,
                Err(why) => Err(why),
            };
            match found {
                Ok(found) => openings.extend(found),
                Err(why) => unreadable.push((format!("{name} {subpath}"), why)),
            }
        }
        packages.push(Offering { name, dir, entry, openings, unreadable, manifest });
    }
    packages
}

/// Whether any subpath `manifests` publish, or what stands behind it, is a pattern.
pub(crate) fn patterned(manifests: &[(PathBuf, Value)], configs: &Configs) -> bool {
    manifests.iter().filter(|(_, manifest)| published(manifest).is_some()).any(|(path, manifest)| {
        let dir = path.parent().unwrap_or(path);
        let custom = configs.custom_conditions(&dir.join("tsconfig.json")).read().ok().flatten().unwrap_or_default();
        let listed = subpaths(manifest).unwrap_or_default();
        listed.into_iter().filter(|(_, written)| !written.is_null()).any(|(subpath, written)| {
            let Ok(Some(condition)) = followed(dir, written, &custom, configs) else { return false };
            let named = [Some(subpath), condition.as_str(), declarations_of(condition)];
            named.into_iter().flatten().any(|text| text.contains('*'))
        })
    })
}

/// Every subpath one export opens: itself, or one for each file its pattern
/// matches.
fn opened(
    dir: &Path,
    subpath: &str,
    condition: &Value,
    configs: &Configs,
    glob: Glob<'_>,
) -> Result<Vec<(String, PathBuf)>, String> {
    let types = match beside(dir, condition, configs)? {
        Some(Beside::File(source)) => return Ok(vec![(subpath.to_owned(), normalize(&source))]),
        Some(Beside::Pattern(pattern)) => pattern,
        None => match declarations_of(condition) {
            Some(types) => types.to_owned(),
            None => return named_with_extension(dir, subpath, condition, glob),
        },
    };
    if !types.contains('*') {
        return Ok(vec![(subpath.to_owned(), normalize(&source_of(dir, &types, configs)?))]);
    }
    if [types.as_str(), subpath].iter().any(|text| text.matches('*').count() != 1) {
        return Err(format!("export pattern `{subpath}` -> `{types}` must contain one wildcard on each side"));
    }
    if !DECLARING.iter().any(|ext| types.ends_with(ext)) {
        return Err(format!("export pattern `{types}` is not source and cannot be mapped without built files"));
    }
    let pattern = from_package(&types);
    let (before, after) = pattern.split_once('*').unwrap_or((pattern, ""));
    let matched = glob(dir, pattern)?.into_iter().filter_map(|file| {
        let captured = file.strip_prefix(before)?.strip_suffix(after)?;
        Some((subpath.replacen('*', captured, 1), normalize(&dir.join(&file))))
    });
    Ok(matched.collect())
}

/// The subpaths of a pattern that leaves the extension to the importer, such as
/// `"./locales/*": "./src/locales/*"`: each source file under it, named with the
/// extension its JavaScript is imported by.
fn named_with_extension(
    dir: &Path,
    subpath: &str,
    condition: &Value,
    glob: Glob<'_>,
) -> Result<Vec<(String, PathBuf)>, String> {
    let ending = |text: &str| text.strip_suffix('*').filter(|before| !before.contains('*')).map(str::to_owned);
    let (Some(target), Some(opened)) = (condition.as_str().and_then(ending), ending(subpath)) else {
        return Ok(Vec::new());
    };
    let before = from_package(&target);
    let matched = glob(dir, &format!("{before}*.{{ts,tsx,mts,cts}}"))?.into_iter().filter_map(|file| {
        let (stem, extension) = file.strip_prefix(before)?.rsplit_once('.')?;
        if stem.ends_with(".d") {
            return None;
        }
        let imported = match extension {
            "mts" => "mjs",
            "cts" => "cjs",
            _ => "js",
        };
        Some((format!("{opened}{stem}.{imported}"), normalize(&dir.join(&file))))
    });
    Ok(matched.collect())
}

const DECLARING: [&str; 4] = [".ts", ".tsx", ".mts", ".cts"];

/// What stands beside a bare path to JavaScript: a file, or the pattern its
/// declarations follow.
enum Beside {
    File(PathBuf),
    Pattern(String),
}

/// The subpaths `exports` opens, each with what is written behind it, or the
/// conditions written among them, a mix Node refuses to load. A package with no
/// `exports` opens its root through the first entry field that is written.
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
/// why not, where the package's tsconfig is held and not read. Keys are taken in
/// the order written: a custom condition after `types` is never reached.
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

/// The declarations a condition names: a string that is TypeScript, its `types`,
/// or the first found beneath a nested condition such as `import`.
fn declarations_of(condition: &Value) -> Option<&str> {
    if let Some(target) = condition.as_str() {
        return DECLARING.into_iter().any(|ext| target.ends_with(ext)).then_some(target);
    }
    let map = condition.as_object()?;
    map.get("types").and_then(Value::as_str).or_else(|| map.values().find_map(declarations_of))
}

/// A compiler option written beside the package: in its tsconfig, or in a base in
/// the same directory. One from a directory above is relative to that directory,
/// and says nothing of this package.
fn own_setting(configs: &Configs, config: &Path, key: &str) -> Result<Option<String>, String> {
    let Some((value, directory)) = configs.setting(config, key).read()? else { return Ok(None) };
    Ok((Some(directory.as_path()) == config.parent()).then(|| value.as_str().map(str::to_owned)).flatten())
}

/// A manifest's `path`, spelled from the package. Node joins it to the package, so
/// one that opens with a slash starts there too, and not at the file system's root.
fn from_package(mut path: &str) -> &str {
    while let Some(rest) = path.strip_prefix("./").or_else(|| path.strip_prefix('/')) {
        path = rest;
    }
    path
}

/// The file a manifest's `path` names.
fn within(dir: &Path, path: &str) -> PathBuf {
    dir.join(from_package(path))
}

/// The path under `source` that a `target` under `out` is compiled from, or
/// `None` for a target outside it and for an `out` that holds the package. The
/// inner `None` is a tsconfig that declares an `outDir` and no `rootDir`.
fn compiled_from(dir: &Path, target: &str, out: &str, source: Option<&str>) -> Option<Option<PathBuf>> {
    let (target, out) = (normalize(&within(dir, target)), normalize(&dir.join(out)));
    if normalize(dir).starts_with(&out) {
        return None;
    }
    let relative = target.strip_prefix(out).ok().filter(|rest| !rest.as_os_str().is_empty())?;
    Some(source.map(|source| Path::new(source).join(relative)))
}

/// The source a bare path to JavaScript opens: the declaration or source beside
/// it, or, under the package's `outDir`, the source under `rootDir` it is
/// compiled from. Under an `outDir` what the build emitted is never read, so the
/// answer there does not change with whether somebody had built.
///
/// FIXME: a package with no tsconfig `outDir` that builds into `dist` beside a
/// bare `./dist/index.js` export opens the emitted `dist/index.d.ts` whenever a
/// build has run, so its answer does change. Open the sibling only when the
/// repository tracks it. [`source_of`] opens an emitted `types` target the same
/// way, and there the index, whose listing holds no ignored file, names the
/// subpath unreadable while an open workspace opens it.
fn beside(dir: &Path, condition: &Value, configs: &Configs) -> Result<Option<Beside>, String> {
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
        if let Some(compiled) = compiled_from(dir, stem, &out, source.as_deref()) {
            return Ok(compiled.and_then(|compiled| held(&dir.join(compiled), sources)).map(Beside::File));
        }
    }
    if stem.contains('*') {
        return Ok(Some(Beside::Pattern(format!("{stem}.{declaration}"))));
    }
    let authored = within(dir, stem);
    Ok(held(&authored, &[declaration]).or_else(|| held(&authored, sources)).map(Beside::File))
}

/// The source behind a `types` path: the path itself when it is source, the file
/// the package's `rootDir`/`outDir` pair says it is compiled from, and last the
/// declaration as it stands, for a package that keeps no source for it.
fn source_of(dir: &Path, types: &str, configs: &Configs) -> Result<PathBuf, String> {
    let emitted = within(dir, types);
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
    let Some(compiled) = compiled_from(dir, types, &out, Some(&source)).flatten() else {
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
    over_emitted(format!("`{types}` maps to `{}`, which is not there", normalize(&typed).display()))
}
