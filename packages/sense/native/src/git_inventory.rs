//! Working-checkout inventory from Git's index, without reading HEAD's trees.
// compass: variance-authority.reach.source-scan

use gix_hash::ObjectId;
use gix_index::entry::{Flags, Mode, Stage};

use crate::git_store::Checkout;

pub(super) struct Listed {
    /// Carried into the worktree comparison, rather than opened there again.
    pub index: Option<gix_index::File>,
    pub blobs: Vec<Blob>,
}

type Blob = (Vec<u8>, ObjectId, bool);

/// Decode paths and object names once. Each caller says which entries it
/// can account for before unsupported modes and duplicate paths are omitted.
fn index_blobs(
    index: &gix_index::File,
    prefix: &[u8],
    accepts: impl Fn(&gix_index::Entry, Option<bool>) -> bool,
) -> Option<Vec<Blob>> {
    let mut blobs: Vec<Blob> = Vec::with_capacity(index.entries().len());
    for entry in index.entries() {
        let linked = match entry.mode {
            Mode::FILE | Mode::FILE_EXECUTABLE => Some(false),
            Mode::SYMLINK => Some(true),
            _ => None,
        };
        if !accepts(entry, linked) { return None; }
        let Some((linked, path)) = linked.zip(entry.path(index).strip_prefix(prefix)) else { continue; };
        // Conflict stages name one working path; the overlay supplies its bytes.
        if blobs.last().is_some_and(|(last, _, _)| last == path) { continue; }
        blobs.push((path.to_vec(), entry.id, linked));
    }
    Some(blobs)
}

/// Read native index formats directly; let Git expand a sparse index or answer a format it owns.
pub(super) fn read(checkout: &Checkout) -> Option<Listed> {
    if checkout.format != "sha1" { return None; }
    let index = gix_index::File::at_or_default(&checkout.index, gix_hash::Kind::Sha1, false, Default::default()).ok();
    let prefix = checkout.prefix.as_bytes();
    if let Some(index) = index.filter(|index| !index.is_sparse()) {
        let blobs = index_blobs(&index, prefix, |_, _| true)?;
        return Some(Listed { index: Some(index), blobs });
    }
    let bytes = crate::stages::summed(crate::stages::Sum::LsFiles, || super::git(checkout.root.to_str()?, &["--no-optional-locks", "ls-files", "--stage", "--full-name", "-z", "--", "."], None))?;
    let mut blobs = Vec::new();
    for entry in bytes.split(|byte| *byte == 0).filter(|entry| !entry.is_empty()) {
        let tab = entry.iter().position(|byte| *byte == b'\t')?;
        let mut fields = entry[..tab].split(|byte| *byte == b' ');
        let (mode, oid) = (fields.next()?, super::parse_oid(fields.next()?)?);
        if !matches!(mode, b"100644" | b"100755" | b"120000") { continue; }
        let Some(path) = entry[tab + 1..].strip_prefix(prefix) else { continue; };
        if blobs.last().is_some_and(|(last, _, _)| last == path) { continue; }
        blobs.push((path.to_vec(), ObjectId::from(oid), mode == b"120000"));
    }
    Some(Listed { index: None, blobs })
}

/// The stage-zero files of a completed temporary index. A symlink's entry
/// names the link's text, so a resolver that reaches it must ask elsewhere.
pub(crate) fn staged(index: &std::path::Path) -> Option<super::Snapshot> {
    let index = gix_index::File::at(index, gix_hash::Kind::Sha1, true, Default::default()).ok()?;
    if index.is_sparse() { return None; }
    let blobs = index_blobs(&index, b"", |entry, linked| {
        linked.is_some() && entry.stage() == Stage::Unconflicted
            && !entry.flags.intersects(Flags::ASSUME_VALID | Flags::SKIP_WORKTREE | Flags::INTENT_TO_ADD)
    })?;
    let mut entries: Vec<(String, super::Oid)> = Vec::with_capacity(blobs.len());
    let mut unhashed = Vec::new();
    for (path, oid, linked) in blobs {
        let path = String::from_utf8(path).ok()?;
        if linked {
            unhashed.push(path);
        } else {
            entries.push((path, oid.as_bytes().try_into().ok()?));
        }
    }
    entries.sort_unstable_by(|(left, _), (right, _)| crate::order::code_unit(left, right));
    let (paths, oids): (Vec<_>, Vec<_>) = entries.into_iter().unzip();
    let regular = vec![true; paths.len()];
    Some(super::Snapshot { paths, oids, regular, unhashed })
}

#[cfg(all(test, unix))]
#[path = "git_inventory_tests.rs"]
mod tests;
