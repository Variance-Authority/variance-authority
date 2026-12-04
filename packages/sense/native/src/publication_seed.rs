//! A checkout's first index that stood on another's index starts the publications beside it from that
//! index's: the code map, the dependency lexicon and the questions. Each one's own keep or partial update
//! then reads what differs here as its edit, and nothing is folded from nothing. Any publication this
//! checkout holds already is its own, and is never replaced.

// compass: variance-authority.reach.source-index

use std::fs;
use std::path::{Path, PathBuf};

/// Each publication as the files it is made of, beside an index: those named after the index, and those
/// named in its layer. A publication is taken whole or not at all.
const PUBLICATIONS: [(&[&str], &[&str]); 2] = [
    (&[".map", ".map.basis", ".map.state", ".shipped", ".map.head"], &[]),
    (&[], &["dependency-lexicon.sites.bin", "dependency-lexicon.bin"]),
];

/// Start every publication `index` lacks from the one beside `from`, the index it was seeded from, for
/// checkout `root`. What could not be taken is left to be made here, as it would be with no seed at all.
pub(crate) fn seeded(from: &str, index: &str, root: &str) {
    let (from, index) = (Path::new(from), Path::new(index));
    for (beside, layer) in PUBLICATIONS {
        let files: Vec<(PathBuf, PathBuf)> = beside.iter().map(|suffix| (named(from, suffix), named(index, suffix)))
            .chain(layer.iter().map(|name| (sibling(from, name), sibling(index, name))))
            .collect();
        taken(&files);
    }
    questions(from, index, root);
}

/// The questions store, whose head names the checkout it answers for, and the tree it names.
fn questions(from: &Path, index: &Path, root: &str) {
    let (store, own) = (named(from, ".help.bin"), named(index, ".help.bin"));
    if own.exists() { return }
    let Ok(bytes) = fs::read(&store) else { return };
    let Ok(head) = crate::help_store::read_head(&mut std::io::Cursor::new(&bytes)) else { return };
    let (Some(donor), Some(graph)) = (head[1].as_deref(), head[crate::help_store::GRAPH].as_deref()) else { return };
    let Ok(here) = fs::canonicalize(root) else { return };
    let Ok(rerooted) = crate::help_store::rerooted(&bytes, donor, &here.to_string_lossy()) else { return };
    let tree = format!(".help-tree.{graph}.bin");
    // The tree first: a store taken without the tree it names is published again, never read half.
    if !taken(&[(named(from, &tree), named(index, &tree))]) { return }
    let _ = crate::journey_output::replace(&own.to_string_lossy(), &rerooted);
}

/// Copies every one of `files` to where it goes, unless any is there already, and says whether they all
/// are now. Each lands under its name only once whole, the last one last.
fn taken(files: &[(PathBuf, PathBuf)]) -> bool {
    if files.iter().any(|(_, to)| to.exists()) { return false }
    let landed = files.iter().all(|(from, to)| {
        let temporary = named(to, &format!(".seed-{}", std::process::id()));
        let done = fs::copy(from, &temporary).is_ok() && fs::rename(&temporary, to).is_ok();
        if !done { let _ = fs::remove_file(&temporary); }
        done
    });
    if !landed { for (_, to) in files { let _ = fs::remove_file(to); } }
    landed
}

fn named(index: &Path, suffix: &str) -> PathBuf {
    let mut name = index.as_os_str().to_owned();
    name.push(suffix);
    PathBuf::from(name)
}

fn sibling(index: &Path, name: &str) -> PathBuf {
    index.parent().map_or_else(|| PathBuf::from(name), |layer| layer.join(name))
}

#[cfg(test)]
#[path = "publication_seed_tests.rs"]
mod tests;
