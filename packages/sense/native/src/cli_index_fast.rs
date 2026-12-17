//! The index alone: the first stage of `variance index`, and all of `--fast-index`.

// compass: variance-authority.reach.source-index

use std::path::Path;

use crate::resolve::Tsconfig;

use super::super::{cache::Layers, follow_ups, source};
use super::{report, source_line, turn, Listing};

/// Write the index and nothing after it. As `select` does, it takes no
/// reservation: it waits only while a live process may still fold the index,
/// and leaves a gone process's, whose follow-ups the next reader makes.
#[allow(clippy::too_many_arguments)]
pub(super) fn run(root: &str, index: &str, turn_path: &str, tsconfig: &Tsconfig, no_git: bool, listing: Listing, waiting: &mut impl FnMut(&str), layers: &Layers) -> Result<Option<(String, bool)>, String> {
    if follow_ups::source_readied(Path::new(index), &mut *waiting).is_none() { return Ok(None) }
    let mut alone = Vec::new();
    let _turn = turn(turn_path, root, &mut alone, waiting);
    let Some(Listing { tree, stores, .. }) = listing.current(Path::new(root), index) else { return Ok(None) };
    let describe = updated(&tree, root, index, tsconfig, no_git, layers, stores)?;
    Ok(Some((report(describe, alone, []), false)))
}

/// Bring the index up to `tree`, and the line that says what that took.
#[allow(clippy::too_many_arguments)]
pub(super) fn updated(tree: &crate::GitTree, root: &str, index: &str, tsconfig: &Tsconfig, no_git: bool, layers: &Layers, stores: Option<Vec<String>>) -> Result<String, String> {
    let existed = Path::new(index).try_exists().map_err(|error| format!("{index}: {error}"))?;
    let update = crate::stages::timed("index/source", || source::refresh(tree, root, index, tsconfig, no_git, Some((layers, stores))))
        .ok_or("source index could not read its TypeScript configuration")?
        .map_err(|error| error.reason)?;
    if let Some(why) = &update.refused {
        let reason = why.strip_prefix(index).and_then(|s| s.strip_prefix(": ")).unwrap_or(why);
        return Err(format!("source index not written: {reason}, at {index}"));
    }
    layers.mark(Path::new(root));
    Ok(source_line(&update, existed, index))
}
