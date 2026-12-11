//! Update the same source chain that the addon reads and writes.

// compass: variance-authority.reach.source-index

use std::path::Path;

use super::cache::Layers;
use crate::acquire::LARGEST_FILE;
use crate::read_any::{language_of, Language, EXTENSIONS};
use crate::resolve::Tsconfig;
use crate::source_update::{UpdateOptions, Updated};
use crate::GitTree;
use serde_json::Value;

pub(super) fn tsconfig(root: &Path, config: Option<&Value>) -> Option<Tsconfig> {
    let Some(raw) = config.and_then(|value| value.get("typescript")) else { return Some(Tsconfig::Auto) };
    let object = raw.as_object()?;
    if object.keys().any(|key| key != "tsconfig") {
        return None;
    }
    match object.get("tsconfig") {
        None => Some(Tsconfig::Auto),
        Some(Value::Bool(false)) => Some(Tsconfig::Off),
        Some(Value::String(value)) if value == "auto" => Some(Tsconfig::Auto),
        Some(Value::String(value)) if !value.is_empty() && !Path::new(value).is_absolute() => {
            let path = crate::conditions::normalize(&root.join(value));
            (path.starts_with(root) && path.is_file()).then_some(Tsconfig::Named(path))
        }
        _ => None,
    }
}

/// The root config's `entrypoints`, as its reader in `test-selection/entrypoints.ts`
/// accepts them: none when it declares none, `None` for a value that reader
/// refuses, which it is left to say.
pub(super) fn entrypoints(config: Option<&Value>) -> Option<Vec<crate::orient_map_roles::Entrypoint>> {
    let Some(raw) = config.and_then(|value| value.get("entrypoints")) else { return Some(Vec::new()) };
    let object = raw.as_object().filter(|object| !object.is_empty())?;
    let mut declared: Vec<crate::orient_map_roles::Entrypoint> = Vec::new();
    for (directory, patterns) in object {
        let patterns: Vec<String> = patterns.as_array().filter(|patterns| !patterns.is_empty())?.iter().map(|pattern| pattern.as_str().map(str::to_owned)).collect::<Option<_>>()?;
        if patterns.iter().any(|pattern| pattern.is_empty() || pattern.starts_with('/') || pattern.split('/').any(|part| part == "..")) {
            return None;
        }
        let parts: Vec<&str> = directory.split('/').filter(|part| !part.is_empty() && *part != ".").collect();
        if directory.starts_with('/') || parts.contains(&"..") {
            return None;
        }
        let directory = parts.join("/");
        if declared.iter().any(|one| one.directory == directory) {
            return None;
        }
        declared.push(crate::orient_map_roles::Entrypoint { directory, patterns });
    }
    Some(crate::orient_map_roles::sorted(declared))
}

pub(super) fn code_extensions() -> Vec<String> {
    EXTENSIONS.iter().filter(|ext| language_of(ext) != Some(Language::Style)).map(|ext| (*ext).to_owned()).collect()
}

pub(super) fn refresh(
    tree: &GitTree,
    root: &str,
    index: &str,
    tsconfig: &Tsconfig,
    no_git: bool,
    layers: Option<(&Layers, Option<Vec<String>>)>,
) -> Option<napi::Result<Updated>> {
    let (named, option) = match tsconfig {
        Tsconfig::Auto => ("auto".to_owned(), None),
        Tsconfig::Off => ("off".to_owned(), Some(napi::Either::B(false))),
        Tsconfig::Named(path) => (
            format!("file {}", path.strip_prefix(root).ok()?.to_str()?.replace('\\', "/")),
            Some(napi::Either::A(path.to_str()?.to_owned())),
        ),
    };
    // The cache shape's spelling is shared with reuse.ts.
    let shape =
        format!("version 18\ntsconfig {named}\nconditions source,import,require,default + tsconfig customConditions");
    let mut digest = crate::digest::of_string(&shape);
    if tree.disk.is_some() {
        digest = crate::digest::of_string(&format!("not listed by git\n{digest}"));
    }
    let options = UpdateOptions {
        root: root.to_owned(),
        index: index.to_owned(),
        config: digest,
        largest_file: Some(LARGEST_FILE),
        readers: None,
        tsconfig: option,
        condition_names: None,
        builtins: include_str!("node_builtins.txt").lines().map(str::to_owned).collect(),
        code_extensions: code_extensions(),
        readable: EXTENSIONS.iter().map(|ext| (*ext).to_owned()).collect(),
        stores: None,
        packs: no_git.then_some(false),
        others: None,
        published: None,
    };
    Some(tree.update_index_with_reuse(options, |options| {
        // The stores are the ones its listing opened, at the paths it settled; a checkout git does not list reads none.
        if let Some((layers, stores)) = layers {
            options.stores = stores.filter(|_| tree.disk.is_none());
            let name = Path::new(index).file_name().and_then(|name| name.to_str()).unwrap_or("source-index.bin");
            let others = layers.indexes_beside(Path::new(root), name);
            options.others = (!others.is_empty()).then_some(others);
        }
    }))
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    #[test]
    fn the_entrypoints_read_as_the_config_reader_reads_them_or_decline() {
        let read = |config: serde_json::Value| super::entrypoints(Some(&config)).map(|declared| declared.into_iter().map(|one| (one.directory, one.patterns)).collect::<Vec<_>>());
        assert_eq!(super::entrypoints(None).map(|declared| declared.len()), Some(0), "absent declares nothing");
        assert_eq!(read(json!({ "entrypoints": { "./b/": ["x.ts"], "a": ["**"] } })), Some(vec![("a".to_owned(), vec!["**".to_owned()]), ("b".to_owned(), vec!["x.ts".to_owned()])]));
        for invalid in [json!({}), json!({ "a": [] }), json!({ "a": ["../x"] }), json!({ "/a": ["x"] }), json!({ "a": ["x"], "./a": ["y"] })] {
            assert_eq!(read(json!({ "entrypoints": invalid })), None, "an invalid setting declines to the JS reader");
        }
    }
}
