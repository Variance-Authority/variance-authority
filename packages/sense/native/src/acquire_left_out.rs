//! A tracked file the disk does not hold, as a sparse checkout leaves it:
//! read from the blob its id names, declined where checkout would rewrite
//! that blob, or not held where git's objects lack it.

// compass: variance-authority.reach.source-index

use std::fs;
use std::path::Path;
use std::sync::Arc;

use gix_hash::ObjectId;

use super::{parsed, Named, Outcome, TreeObjects, LARGEST_FILE};
use crate::git::Oid;
use crate::git_store::{committed, missing, Committed, Declined, Rewrites};
use crate::read::Read;

impl TreeObjects {
    /// What the checkout under `root` may rewrite, asked once; `None` where
    /// no store opens.
    pub(crate) fn rewrites(&self, root: &Path) -> Option<&Arc<Rewrites>> {
        self.held(root)?;
        Some(self.rewrites.get_or_init(|| Arc::new(Rewrites::asked(root))))
    }
}

/// Answer again, out of git's objects, every file of `read` the disk failed
/// because it does not hold it and `oid_of` names a blob for: a sparse
/// checkout leaves such a file out of the working tree, and its record is the
/// one a full checkout of the same commit writes. A blob the objects lack too,
/// as a `blob:none` clone leaves one, is not held, and the record says so.
#[allow(clippy::too_many_arguments, reason = "one read's whole request")]
pub(crate) fn absent(
    store: &TreeObjects,
    root: &str,
    files: &[String],
    oid_of: impl Fn(usize) -> Option<Oid>,
    read: &mut [Named],
    largest_file: Option<u32>,
    digests: Option<bool>,
    symbols: bool,
) {
    let at = Path::new(root);
    let missing: Vec<(usize, Oid)> = read
        .iter()
        .enumerate()
        .filter(|(_, ((_, _, outcome), _))| *outcome == Outcome::Failed)
        .filter_map(|(row, _)| Some((row, oid_of(row)?)))
        // The entry, not what it points to: a link the disk holds is no file
        // the checkout left out, whatever its target.
        .filter(|(row, _)| fs::symlink_metadata(at.join(&files[*row])).is_err_and(|error| missing(&error)))
        .collect();
    if missing.is_empty() {
        return;
    }
    // A store this scan cannot read says nothing of what git holds, and the
    // disk's answer stands.
    let (Some(objects), Some(rewrites)) = (store.held(at), store.rewrites(at)) else { return };
    let asked: Vec<(&str, ObjectId)> = missing.iter().map(|(row, oid)| (files[*row].as_str(), ObjectId::from_bytes_or_panic(oid))).collect();
    let largest = u64::from(largest_file.unwrap_or(LARGEST_FILE));
    for (((row, _), (file, _)), committed) in missing.iter().zip(&asked).zip(committed(&objects, rewrites, at, &asked, largest)) {
        read[*row] = recorded(file, committed, largest, digests.unwrap_or(false), symbols);
    }
}

/// The record of a file the disk does not hold, as [`committed`] read it.
fn recorded(file: &str, committed: Committed, largest: u64, digests: bool, symbols: bool) -> Named {
    let unread = |unknown: String, outcome: Outcome| ((Read { unknown: Some(unknown), ..Read::default() }, String::new(), outcome), false);
    match committed.bytes(file, largest) {
        Ok(bytes) => match String::from_utf8(bytes) {
            Ok(source) => (parsed(file, source, digests, symbols), true),
            // The words `read_to_string` gives the same bytes on the disk.
            Err(_) => unread(format!("{file} is not UTF-8, so this scan does not parse it: stream did not contain valid UTF-8"), Outcome::Declined),
        },
        Err(Declined::Large(why)) => unread(why, Outcome::Declined),
        Err(Declined::NotHeld(why)) => ((Read { unknown: Some(why), not_held: true, ..Read::default() }, String::new(), Outcome::Failed), false),
        Err(Declined::Rewritten(why)) => unread(why, Outcome::Failed),
    }
}
