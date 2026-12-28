//! Build the private source generation that accompanies a staged comparison.
// compass: variance-authority.reach.source-index

use std::path::Path;
use std::sync::{Arc, atomic::{AtomicBool, Ordering}};

pub(super) const NAME: &str = "sources.bin";

pub(super) fn publish(root: &Path, reuse: &Path, directory: &Path, tree: &str, prior: Option<&Path>) -> Option<()> {
    // The source scanner's staged view supports ordinary, complete SHA-1 checkouts.
    if tree.len() != 40 || std::env::var_os("GIT_ALTERNATE_OBJECT_DIRECTORIES").is_some() { return None; }
    let root_text = root.to_str()?;
    let snapshot = crate::git::staged(&directory.join("index"))?;
    let objects = directory.join("objects");
    let real = crate::git::git(root_text, &["rev-parse", "--path-format=absolute", "--git-path", "objects"], None)?;
    let real = std::str::from_utf8(&real).ok()?.strip_suffix('\n')?;
    if real.contains(['\n', '\r']) { return None; }
    std::fs::create_dir_all(objects.join("info")).ok()?;
    std::fs::write(objects.join("info/alternates"), format!("{real}\n")).ok()?;
    let objects = crate::git_store::Objects::prepared(root, &objects)?;
    if !as_written(root, &snapshot, &objects) { return None; }
    let seeds = crate::seed::seeds_of(root_text, &[".".to_owned()], &snapshot);
    let mut tree = crate::git_tree::tree_from_snapshot(snapshot, seeds);
    let missing = Arc::new(AtomicBool::new(false));
    tree.store = crate::acquire::TreeObjects::staged(objects, Arc::clone(&missing));
    let config_file = "variance.config.json";
    let config_oid = tree.at.get(config_file).map(|row| &tree.oids[*row as usize]);
    let config: Option<serde_json::Value> = tree.store.staged_text(root, config_file, config_oid)?
        .map(|bytes| serde_json::from_str(&bytes)).transpose().ok()?;
    if config.as_ref().and_then(|value| value.pointer("/share/sourceIndex")).and_then(serde_json::Value::as_bool) == Some(true) {
        return None;
    }
    let tsconfig = crate::checkout_layers::tsconfig(root, config.as_ref())?;
    let graph = directory.join(NAME);
    let current = graph.to_str()?;
    let reused = prior.and_then(Path::to_str).is_some_and(|prior| fork_graph(prior, current).is_some());
    let update = crate::cli::source::refresh_from(&tree, root_text, current, &tsconfig, false, |options| {
        if !reused {
            options.others = reuse.to_str().map(|index| vec![crate::source_update::OtherIndex { index: index.to_owned(), store: None }]);
        }
        options.stores = crate::checkout_layers::parse_stores_of(root_text.to_owned());
    })?.ok()?;
    (update.refused.is_none() && update.files != 0 && !missing.load(Ordering::Relaxed)).then_some(())
}

/// Do not treat Git's normalized blobs as the source where Git rewrites the working text.
fn as_written(root: &Path, snapshot: &crate::git::Snapshot, objects: &crate::git_store::Objects) -> bool {
    let Some(listed) = crate::git::git(root.to_str().unwrap_or_default(), &["config", "-z", "--list"], None) else { return false; };
    let autocrlf = listed.split(|byte| *byte == 0).filter_map(|line| {
        line.strip_prefix(b"core.autocrlf\n").or_else(|| (line == b"core.autocrlf").then_some(b"true".as_slice()))
    }).next_back();
    if autocrlf.is_some_and(|value| ![b"false".as_slice(), b"no", b"off", b"0", b""].iter().any(|off| value.eq_ignore_ascii_case(off))) {
        return false;
    }
    let named_source = listed.split(|byte| *byte == 0).any(|line| line.starts_with(b"attr.tree\n") || line == b"attr.tree");
    let staged_attributes_hold = snapshot.paths.iter().zip(&snapshot.oids).filter(|(path, _)| {
        Path::new(path).file_name().is_some_and(|name| name == ".gitattributes")
    }).all(|(_, oid)| {
        objects.with(|reader| reader.blob(&gix_hash::ObjectId::from_bytes_or_panic(oid)).is_some_and(keeps_bytes))
    });
    if !staged_attributes_hold { return false; }
    if !named_source && no_rewrite_sources(root, &snapshot.paths) { return true; }
    let paths: Vec<_> = snapshot.paths.iter().map(String::as_str).collect();
    crate::git::check_attr(root, &paths, ["filter", "working-tree-encoding", "ident", "eol", "text", "crlf"])
        .is_some_and(|attributes| attributes.iter().flatten().all(|value| matches!(value.as_str(), "unspecified" | "unset")))
}

/// Ask once per directory that could supply attributes for a staged path.
/// Git's per-path lookup is needed only when there is a source to interpret.
fn no_rewrite_sources(root: &Path, paths: &[String]) -> bool {
    if std::env::var_os("GIT_ATTR_SOURCE").is_some() { return false; }
    let Some(external) = root.to_str().and_then(crate::git_inputs::attribute_files) else { return false; };
    let Some(info) = root.to_str().and_then(|root| crate::git::git(root, &["rev-parse", "--path-format=absolute", "--git-path", "info/attributes"], None)) else {
        return false;
    };
    let Some(info) = std::str::from_utf8(&info).ok().and_then(|path| path.strip_suffix('\n')) else { return false; };
    let leaves_bytes = |at: &Path| match std::fs::read(at) {
        Ok(bytes) => keeps_bytes(&bytes),
        Err(error) => error.kind() == std::io::ErrorKind::NotFound,
    };
    if !leaves_bytes(&root.join(info)) || external.iter().any(|at| !at.is_empty() && !leaves_bytes(&root.join(at))) {
        return false;
    }
    let mut directories = std::collections::HashSet::new();
    for file in paths {
        let mut parent = Path::new(file).parent();
        while let Some(directory) = parent.filter(|directory| directories.insert(*directory)) {
            if !leaves_bytes(&root.join(directory).join(".gitattributes")) { return false; }
            parent = directory.parent();
        }
    }
    true
}

/// A necessary spelling for each of Git's source transformations. A
/// possible match asks Git rather than interpreting patterns or macros here.
fn keeps_bytes(bytes: &[u8]) -> bool {
    !bytes.split(|byte| !byte.is_ascii_alphanumeric() && !matches!(byte, b'-' | b'_'))
        .any(|token| matches!(token.strip_prefix(b"-").unwrap_or(token),
            b"filter" | b"working-tree-encoding" | b"ident" | b"eol" | b"text" | b"crlf"))
}

/// The prior capture stays leased while this one is made. Its manifest and
/// segments are immutable. Link the base and let the existing updater publish
/// the delta in this capture's private directory.
fn fork_graph(prior: &str, current: &str) -> Option<()> {
    let manifest = std::fs::read(prior).ok()?;
    let (references, _) = crate::index_chain::manifest_references_of(&manifest)?;
    let from = format!("{prior}.segments");
    let into = format!("{current}.segments");
    std::fs::create_dir(&into).ok()?;
    for reference in references {
        std::fs::hard_link(crate::log::file_name(&from, &reference.digest), crate::log::file_name(&into, &reference.digest)).ok()?;
    }
    std::fs::write(current, manifest).ok()
}
