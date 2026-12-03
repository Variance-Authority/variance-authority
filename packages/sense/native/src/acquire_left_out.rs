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
use crate::git_store::{Reader, Rewrites};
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
    let asked: Vec<&str> = missing.iter().map(|(row, _)| files[*row].as_str()).collect();
    let reasons = rewrites.of(at, &asked);
    let mut reader = objects.reader();
    let largest = u64::from(largest_file.unwrap_or(LARGEST_FILE));
    for ((row, oid), why) in missing.into_iter().zip(reasons) {
        read[row] = match why {
            Some(why) => ((Read { unknown: Some(why), ..Read::default() }, String::new(), Outcome::Failed), false),
            None => committed(&files[row], &oid, &mut reader, largest, digests.unwrap_or(false), symbols),
        };
    }
}

/// A file the disk does not hold, read from the blob `oid` names as a
/// checkout would have written it, or not held.
fn committed(file: &str, oid: &Oid, reader: &mut Reader, largest: u64, digests: bool, symbols: bool) -> Named {
    let id = ObjectId::from_bytes_or_panic(oid);
    let declined = |unknown: String| ((Read { unknown: Some(unknown), ..Read::default() }, String::new(), Outcome::Declined), false);
    match reader.size(&id) {
        None => return not_held(file),
        Some(size) if size > largest => return declined(too_large(file, size, largest)),
        Some(_) => {}
    }
    let Some(bytes) = reader.blob(&id) else {
        // `blob` refuses an LFS pointer, which checkout would have smudged.
        return ((Read { unknown: Some(crate::lfs::checked_out(file)), ..Read::default() }, String::new(), Outcome::Failed), false);
    };
    match String::from_utf8(bytes.to_vec()) {
        Ok(source) => (parsed(file, source, digests, symbols), true),
        // The words `read_to_string` gives the same bytes on the disk.
        Err(_) => declined(format!("{file} is not UTF-8, so this scan does not parse it: stream did not contain valid UTF-8")),
    }
}

/// The record of a tracked file neither the disk nor git's objects hold.
fn not_held(file: &str) -> Named {
    ((Read { unknown: Some(crate::git_store::not_held(file)), ..Read::default() }, String::new(), Outcome::Failed), false)
}

/// Read again off the disk every row of `read` the store answered from a blob
/// checkout would rewrite: the disk holds the file as checked out, and one it
/// does not hold is declined after (`absent`). Nothing is asked where nothing
/// in the checkout's configuration or attributes can rewrite a blob.
#[allow(clippy::too_many_arguments, reason = "one read's whole request")]
pub(super) fn rewritten_off_disk(store: &TreeObjects, at: &Path, files: &[String], oids: &[Option<Oid>], read: &mut [Named], largest: u64, digests: bool, symbols: bool) {
    let Some(rewrites) = store.rewrites(at).filter(|rewrites| rewrites.may()) else { return };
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
    let files: Vec<&str> = asked.iter().map(|(file, _)| *file).collect();
    let mut reader = objects.reader();
    asked
        .iter()
        .zip(rewrites.of(root, &files))
        .map(|((_, oid), why)| why.is_none() && reader.blob(&ObjectId::from_bytes_or_panic(oid)).is_some())
        .collect()
}
