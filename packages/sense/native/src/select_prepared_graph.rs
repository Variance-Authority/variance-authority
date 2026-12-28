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
    let (tree, missing) = staged(root, &objects, snapshot, true)?;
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

/// Reopen the captured inputs when a test adds or cuts a mock edge.
pub(super) fn mocking(root: &Path, index: &Path, tsconfig: crate::resolve::Tsconfig, code: Vec<String>) -> Option<(crate::source_tree::Mocking, Arc<AtomicBool>)> {
    let directory = index.parent()?;
    let snapshot = crate::git::staged(&directory.join("index"))?;
    let (tree, missing) = staged(root, &directory.join("objects"), snapshot, false)?;
    let checkout = crate::resolve::checkout_root(root);
    let view = crate::emitted::Emitted::walked(&checkout, tree.listing(), &tree.store);
    Some((crate::source_tree::Mocking::over(checkout, tsconfig, code, view), missing))
}

fn staged(root: &Path, objects: &Path, snapshot: crate::git::Snapshot, publish: bool) -> Option<(crate::git_tree::GitTree, Arc<AtomicBool>)> {
    let objects = crate::git_store::Objects::prepared(root, objects)?;
    let seeds = if publish {
        if !crate::git_store::Rewrites::stage_keeps(root, &snapshot, &objects) { return None; }
        crate::seed::seeds_of(root.to_str()?, &[".".to_owned()], &snapshot)
    } else {
        Vec::new()
    };
    let mut tree = crate::git_tree::tree_from_snapshot(snapshot, seeds);
    let missing = Arc::new(AtomicBool::new(false));
    tree.store = crate::acquire::TreeObjects::staged(objects, Arc::clone(&missing));
    Some((tree, missing))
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
