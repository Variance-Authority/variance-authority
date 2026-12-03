//! A tracked file the disk does not hold, as a sparse checkout leaves it:
//! read from the blob its id names, declined where checkout would rewrite
//! that blob, or not held where git's objects lack it.

// compass: variance-authority.reach.source-index

use std::fs;
use std::io::ErrorKind;
use std::path::Path;

use gix_hash::ObjectId;

use super::{open_and_parse, parsed, too_large, Named, Outcome, TreeObjects, LARGEST_FILE};
use crate::git::Oid;
use crate::git_store::{committed, Committed, Rewrites};
use crate::read::Read;

impl TreeObjects {
    /// What the checkout under `root` may rewrite, asked once; `None` where
    /// no store opens.
    pub(crate) fn rewrites(&self, root: &Path) -> Option<&Rewrites> {
        let objects = self.held(root)?;
        Some(self.rewrites.get_or_init(|| Rewrites::asked(root, &objects)))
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
        .filter(|(row, _)| fs::symlink_metadata(at.join(&files[*row])).is_err_and(|error| error.kind() == ErrorKind::NotFound))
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
    match committed {
        Committed::Blob(bytes) => match String::from_utf8(bytes) {
            Ok(source) => (parsed(file, source, digests, symbols), true),
            // The words `read_to_string` gives the same bytes on the disk.
            Err(_) => unread(format!("{file} is not UTF-8, so this scan does not parse it: stream did not contain valid UTF-8"), Outcome::Declined),
        },
        Committed::Large(size) => unread(too_large(file, size, largest), Outcome::Declined),
        Committed::NotHeld => unread(crate::git_store::not_held(file), Outcome::Failed),
        // Checkout would have smudged the pointer.
        Committed::Pointer => unread(crate::lfs::checked_out(file), Outcome::Failed),
        Committed::Rewritten(why) => unread(why, Outcome::Failed),
    }
}

/// Read again off the disk every row of `read` the store answered from a blob
/// checkout would rewrite: the disk holds the file as checked out, and one it
/// does not hold is declined after (`absent`). Nothing is asked where nothing
/// in the checkout's configuration or attributes can rewrite a blob.
#[allow(clippy::too_many_arguments, reason = "one read's whole request")]
pub(super) fn rewritten_off_disk(store: &TreeObjects, at: &Path, files: &[String], oids: &[Option<Oid>], read: &mut [Named], largest: u64, digests: bool, symbols: bool) {
    let Some(rewrites) = store.rewrites(at) else { return };
    let rows: Vec<usize> = (0..files.len()).filter(|row| oids[*row].is_some() && read[*row].1).collect();
    let asked: Vec<&str> = rows.iter().map(|row| files[*row].as_str()).collect();
    for (row, why) in rows.into_iter().zip(rewrites.of(at, &asked)) {
        if why.is_some() {
            read[row] = open_and_parse(at, &files[row], oids[row].as_ref(), largest, digests, symbols);
        }
    }
}

/// Of `asked`, each a file the disk does not hold and its id, whether its
/// blob is what a scan of it reads: held, a regular blob and not one checkout
/// would rewrite. A parse kept for one that is not stands for nothing here.
pub(crate) fn left_out_readable(store: &TreeObjects, root: &Path, asked: &[(&str, Oid)]) -> Vec<bool> {
    let (Some(objects), Some(rewrites)) = (store.held(root), store.rewrites(root)) else { return vec![false; asked.len()] };
    let asked: Vec<(&str, ObjectId)> = asked.iter().map(|(file, oid)| (*file, ObjectId::from_bytes_or_panic(oid))).collect();
    committed(&objects, rewrites, root, &asked, u64::MAX).into_iter().map(|committed| matches!(committed, Committed::Blob(_))).collect()
}
