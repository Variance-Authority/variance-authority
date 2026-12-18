//! Update the same source chain that the addon reads and writes.

// compass: variance-authority.reach.source-index

use std::path::Path;

use super::cache::Layers;
use crate::acquire::LARGEST_FILE;
use crate::read_any::{carries_code, EXTENSIONS};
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

/// The root config's `entrypoints`, read by the one reader: none when it
/// declares none, `None` for a value it refuses, which the JavaScript path is
/// left to word.
pub(super) fn entrypoints(config: Option<&Value>) -> Option<Vec<crate::entrypoints::Entrypoint>> {
    let Some(raw) = config.and_then(|value| value.get("entrypoints")) else { return Some(Vec::new()) };
    let pairs = raw.as_object().map(|object| object.iter().map(|(key, value)| (key.as_str(), value)));
    crate::entrypoints::read(pairs, || raw.to_string()).ok().map(crate::entrypoints::sorted)
}

pub(super) fn code_extensions() -> Vec<String> {
    EXTENSIONS.iter().filter(|ext| carries_code(ext)).map(|ext| (*ext).to_owned()).collect()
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
    // Match VERSION and the default shape in sense/src/reuse.ts. The native
    // index integration tests open the same cache from both entry points.
    let shape =
        format!("version 26\ntsconfig {named}\nconditions source,import,require,default + tsconfig customConditions");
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
