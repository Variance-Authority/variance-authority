//! A checkout's first index that stood on another's index starts the publications beside it from that
//! index's: the code map, the dependency lexicon and the questions. Each one's own keep or partial update
//! then reads what differs here as its edit, and nothing is folded from nothing. Any publication this
//! checkout holds already is its own, and is never replaced.

// compass: variance-authority.reach.source-index

use std::fs;
use std::path::{Path, PathBuf};

/// Start every publication `index` lacks from the one beside `from`, the index it was seeded from, for
/// checkout `root`. What could not be taken is left to be made here, as it would be with no seed at all.
pub(crate) fn seeded(from: &str, index: &str, root: &str) {
    if let Ok(Some(head)) = crate::orient_map_head::read(from) {
        let (theirs, ours) = (crate::orient_map_head::files(from, &head), crate::orient_map_head::files(index, &head));
        taken(&theirs.into_iter().map(PathBuf::from).zip(ours.into_iter().map(PathBuf::from)).collect::<Vec<_>>());
    }
    if let (Some(theirs), Some(ours)) = (Path::new(from).parent(), Path::new(index).parent()) {
        let ((catalogue, sites), (own_catalogue, own_sites)) = (crate::dependency_lexicon::query::files(theirs), crate::dependency_lexicon::query::files(ours));
        // The sites first: the catalogue is what a reader opens, and it lands last.
        taken(&[(sites, own_sites), (catalogue, own_catalogue)]);
    }
    questions(Path::new(from), Path::new(index), root);
}

/// The questions store, whose head names the checkout it answers for, and the tree it names.
fn questions(from: &Path, index: &Path, root: &str) {
    let (store, own) = (named(from, ".help.bin"), named(index, ".help.bin"));
    if own.exists() { return }
    let Ok(bytes) = fs::read(&store) else { return };
    let Ok(head) = crate::help_store::read_head(&mut std::io::Cursor::new(&bytes)) else { return };
    let (Some(donor), Some(graph)) = (head[crate::help_store::GRAPH_ROOT].as_deref(), head[crate::help_store::GRAPH].as_deref()) else { return };
    let Ok(here) = fs::canonicalize(root) else { return };
    let Ok(rerooted) = crate::help_store::rerooted(&bytes, donor, &here.to_string_lossy()) else { return };
    let tree = format!(".help-tree.{graph}.bin");
    // The tree first: a store taken without the tree it names is published again, never read half.
    if !taken(&[(named(from, &tree), named(index, &tree))]) { return }
    let _ = crate::journey_output::replace(&own.to_string_lossy(), &rerooted);
}

/// Copies every one of `files` to where it goes, unless any is there already, and says whether they all
/// are now. Each lands under its name only once whole, in order, so the last one lands last. A copy that
/// fails takes back what it placed and nothing else.
fn taken(files: &[(PathBuf, PathBuf)]) -> bool {
    if files.iter().any(|(_, to)| to.exists()) { return false }
    let mut placed = Vec::new();
    static COPIES: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
    for (from, to) in files {
        let copy = COPIES.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        let temporary = named(to, &format!(".seed-{}-{copy}", std::process::id()));
        if fs::copy(from, &temporary).is_ok() && fs::rename(&temporary, to).is_ok() {
            placed.push(to);
            continue;
        }
        let _ = fs::remove_file(&temporary);
        for to in placed { let _ = fs::remove_file(to); }
        return false;
    }
    true
}

fn named(index: &Path, suffix: &str) -> PathBuf {
    let mut name = index.as_os_str().to_owned();
    name.push(suffix);
    PathBuf::from(name)
}

#[cfg(test)]
#[path = "publication_seed_tests.rs"]
mod tests;
