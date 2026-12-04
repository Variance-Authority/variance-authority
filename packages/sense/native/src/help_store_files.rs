//! The questions' store on disk: a log (`log.rs`) whose manifest, at
//! `<index>.help.bin`, names two segments — the rows, then the head.
//!
//! The head is the generation the rows belong to and nothing else
//! (`help_store.rs`): which checkout, which manifest, when. A rebind over a
//! moved manifest, a restamp and a reroot change only that, so each writes a
//! head segment and a manifest naming the rows it kept: the rows, every
//! export of the repository, are never written again for a change of date.
//! A full publish writes both.

// compass: variance-authority.report.agent-surface

use std::io;

use crate::index_chain::{manifest_references_of, Reference};
use crate::log::{self, LogSegment, Over};

/// One published store, as its manifest names it.
pub(crate) struct StoreFiles {
    /// The manifest's bytes, which a writer of the next head checks are still there.
    published: Vec<u8>,
    rows: Reference,
    head: Reference,
    directory: String,
}

impl StoreFiles {
    /// The store whose manifest is at `at`. An error when there is none, it is not a manifest naming the rows and
    /// a head, or either is missing or of another length: a single-file store of an earlier version is not read,
    /// and is published again.
    pub(crate) fn read(at: &str) -> io::Result<Self> {
        let published = std::fs::read(at)?;
        let not = || io::Error::new(io::ErrorKind::InvalidData, "not a questions store of this version");
        let (references, _) = manifest_references_of(&published).ok_or_else(not)?;
        let [rows, head]: [Reference; 2] = references.try_into().map_err(|_| not())?;
        let held = Self { published, rows, head, directory: format!("{at}.segments") };
        // A segment of another length than its manifest names is not the one it names: a cut store is no store.
        for (file, reference) in [(held.rows(), &held.rows), (held.head(), &held.head)] {
            if std::fs::metadata(file)?.len() != reference.length { return Err(not()) }
        }
        Ok(held)
    }

    /// The file the rows are in.
    pub(crate) fn rows(&self) -> String {
        log::file_name(&self.directory, &self.rows.digest)
    }

    /// The file the head is in.
    pub(crate) fn head(&self) -> String {
        log::file_name(&self.directory, &self.head.digest)
    }

    /// The digest the rows are named by: the identity of what a reader answers from.
    pub(crate) fn rows_digest(&self) -> &str {
        &self.rows.digest
    }

    /// Both segments, for a writer that names them again.
    pub(crate) fn segments(&self) -> [LogSegment; 2] {
        [&self.rows, &self.head].map(|held| LogSegment { digest: held.digest.clone(), length: held.length as i64 })
    }

    /// The store at `at` with `head` in place of the head it had, when `at` still holds the store this was read
    /// from: the rows stay the file they were. `false`, with nothing written, when another writer published since.
    pub(crate) fn reheaded(&self, at: &str, head: &[u8]) -> io::Result<bool> {
        let [rows, old] = self.segments();
        log::written(at, Over::Published(&self.published), &[rows], &[head], &[old], 0)
    }
}

/// Publish `rows` and `head` as the store at `at`, over whatever was there, and remove the segments it named.
/// The digest the rows are named by, which a later restamp names to say which rows it stamps.
pub(crate) fn published(at: &str, rows: &[u8], head: &[u8]) -> io::Result<String> {
    use sha2::{Digest, Sha256};
    let replaced = StoreFiles::read(at).map(|held| held.segments().to_vec()).unwrap_or_default();
    log::publish(at, &[], &[rows, head], &replaced)?;
    Ok(crate::digest::of_sha256(Sha256::digest(rows).as_slice()))
}
