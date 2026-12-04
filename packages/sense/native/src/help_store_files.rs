//! The questions' store on disk: a log (`log.rs`) whose manifest, at
//! `<index>.help.bin`, names the rows, a layer over them when there is one
//! (`help_store_layer.rs`), and the head.
//!
//! The head is the generation the rows belong to and nothing else
//! (`help_store.rs`): which checkout, which manifest, when. A rebind over a
//! moved manifest, a restamp and a reroot change only that, so each writes a
//! head segment and a manifest naming the rows it kept: the rows, every
//! export of the repository, are never written again for a change of date.
//! A publish over a few owners writes a layer and a head, and keeps the rows
//! too; any other publish writes the rows and the head.

// compass: variance-authority.report.agent-surface

use std::fs::File;
use std::io::{self, Read, Seek, SeekFrom};

use crate::index_chain::{manifest_references_of, Reference};
use crate::log::{self, LogSegment, Over};

/// One published store, as its manifest names it.
pub(crate) struct StoreFiles {
    /// The manifest's bytes, which a writer of the next head checks are still there.
    published: Vec<u8>,
    rows: Reference,
    layer: Option<Reference>,
    head: Reference,
    directory: String,
}

/// The rows a reader answers from: the rows file, and the layer over them, read whole, when there is one. A
/// question reads the columns it asks for from the file and looks each key up in the layer first
/// (`help_layered_rows.rs`).
pub(crate) struct Rows {
    file: File,
    layer: Option<Vec<u8>>,
}

impl Rows {
    /// The layer over the rows, when there is one.
    pub(crate) fn layer(&self) -> Option<&[u8]> {
        self.layer.as_deref()
    }
}

impl Read for Rows {
    fn read(&mut self, into: &mut [u8]) -> io::Result<usize> {
        self.file.read(into)
    }
}

impl Seek for Rows {
    fn seek(&mut self, to: SeekFrom) -> io::Result<u64> {
        self.file.seek(to)
    }
}

impl StoreFiles {
    /// The store whose manifest is at `at`. An error when there is none, it is not a manifest naming the rows and
    /// a head, or any segment it names is missing or of another length: a single-file store of an earlier version
    /// is not read, and is published again. Nothing is opened or merged: a writer and a check of the head read the
    /// manifest alone.
    ///
    /// A segment gone from under a manifest that moved since it was read was replaced by the writer that moved
    /// it, and the manifest is read again.
    pub(crate) fn read(at: &str) -> io::Result<Self> {
        Self::retried(at, |held| {
            for (file, length) in held.named() {
                if std::fs::metadata(file)?.len() != length { return Err(not_this_version()) }
            }
            Ok(held)
        })
    }

    /// [`Self::read`], with the head and the rows open, in that order: a writer that replaces either after this
    /// returns leaves what was opened as it was read. A layer is read whole, and refused when it does not parse.
    pub(crate) fn opened(at: &str) -> io::Result<(Self, File, Rows)> {
        Self::retried(at, |held| {
            // A segment of another length than its manifest names is not the one it names: a cut store is no store.
            let open = |file: String, length: u64| {
                let file = File::open(file)?;
                if file.metadata()?.len() != length { return Err(not_this_version()) }
                Ok(file)
            };
            let head = open(held.head(), held.head.length)?;
            let file = open(held.rows(), held.rows.length)?;
            let layer = match &held.layer {
                None => None,
                Some(layer) => {
                    let mut over = Vec::new();
                    open(held.file(&layer.digest), layer.length)?.read_to_end(&mut over)?;
                    crate::stored::Stored::open_as(&over, crate::help_store::FORMAT, crate::help_store::VERSION)
                        .map_err(|why| io::Error::new(io::ErrorKind::InvalidData, why))?;
                    Some(over)
                }
            };
            let rows = Rows { file, layer };
            Ok((held, head, rows))
        })
    }

    /// `then` over the store the manifest at `at` names, read again when a segment it named is gone and the
    /// manifest moved meanwhile.
    fn retried<T>(at: &str, then: impl Fn(Self) -> io::Result<T>) -> io::Result<T> {
        let mut tries = 0;
        loop {
            let published = std::fs::read(at)?;
            match Self::named_by(at, published.clone()).and_then(&then) {
                Err(error) if error.kind() == io::ErrorKind::NotFound && tries < 3 && std::fs::read(at)? != published => tries += 1,
                done => return done,
            }
        }
    }

    fn named_by(at: &str, published: Vec<u8>) -> io::Result<Self> {
        let (mut references, _) = manifest_references_of(&published).ok_or_else(not_this_version)?;
        if !(2..=3).contains(&references.len()) { return Err(not_this_version()) }
        let head = references.pop().ok_or_else(not_this_version)?;
        let layer = (references.len() == 2).then(|| references.pop()).flatten();
        let rows = references.pop().ok_or_else(not_this_version)?;
        Ok(Self { published, rows, layer, head, directory: format!("{at}.segments") })
    }

    /// Every segment the manifest names, as its file and the length it names.
    fn named(&self) -> Vec<(String, u64)> {
        std::iter::once(&self.rows).chain(&self.layer).chain([&self.head]).map(|held| (self.file(&held.digest), held.length)).collect()
    }

    fn file(&self, digest: &str) -> String {
        log::file_name(&self.directory, digest)
    }

    /// The file the rows are in.
    pub(crate) fn rows(&self) -> String {
        log::file_name(&self.directory, &self.rows.digest)
    }

    /// The file the head is in.
    pub(crate) fn head(&self) -> String {
        log::file_name(&self.directory, &self.head.digest)
    }

    /// The file the layer is in, when there is one.
    pub(crate) fn layer(&self) -> Option<String> {
        self.layer.as_ref().map(|layer| self.file(&layer.digest))
    }

    /// The newest of the rows: the layer when there is one. It holds the inputs the store was published over.
    pub(crate) fn newest(&self) -> String {
        self.layer().unwrap_or_else(|| self.rows())
    }

    /// The identity of what a reader answers from: the rows' digest, and the layer's after it when there is one.
    pub(crate) fn rows_digest(&self) -> String {
        match &self.layer {
            None => self.rows.digest.clone(),
            Some(layer) => format!("{}+{}", self.rows.digest, layer.digest),
        }
    }

    /// The rows and the layer: what a reader answers from.
    pub(crate) fn answered(&self) -> Vec<LogSegment> {
        std::iter::once(&self.rows).chain(&self.layer).map(segment).collect()
    }

    /// Every segment, the head last, for a writer that names them again.
    pub(crate) fn segments(&self) -> Vec<LogSegment> {
        let mut held = self.answered();
        held.push(segment(&self.head));
        held
    }

    /// The store at `at` with `head` in place of the head it had, when `at` still holds the store this was read
    /// from: the rows stay the file they were. `false`, with nothing written, when another writer published since.
    pub(crate) fn reheaded(&self, at: &str, head: &[u8]) -> io::Result<bool> {
        log::written(at, Over::Published(&self.published), &self.answered(), &[head], &[segment(&self.head)], 0)
    }
}

fn not_this_version() -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, "not a questions store of this version")
}

fn segment(held: &Reference) -> LogSegment {
    LogSegment { digest: held.digest.clone(), length: held.length as i64 }
}

/// The rows of the store at `at`, without any layer over them, for a publish to write its layer over: the digest
/// they are named by, and their bytes. `None` when no store of this version is there.
pub(crate) fn base_of(at: &str) -> Option<(String, Vec<u8>)> {
    let files = StoreFiles::read(at).ok()?;
    let rows = std::fs::read(files.rows()).ok()?;
    Some((files.rows.digest, rows))
}

/// Publish `layer` and `head` as the store at `at`, over the rows named `base`, while `at` still names those
/// rows: the rows stay the file they were, and the layer and head they had are removed. `false`, with nothing
/// written, when other rows were published there since. A layer is written against the rows alone, so one
/// published over the same rows meanwhile is replaced as a publish of rows replaces what it finds.
pub(crate) fn layered(at: &str, base: &str, layer: &[u8], head: &[u8]) -> io::Result<bool> {
    let files = StoreFiles::read(at)?;
    if files.rows.digest != base { return Ok(false) }
    let replaced: Vec<LogSegment> = files.layer.iter().chain([&files.head]).map(segment).collect();
    log::written(at, Over::Published(&files.published), &[segment(&files.rows)], &[layer, head], &replaced, 0)
}

/// [`layered`], for a writer in JavaScript.
#[napi_derive::napi(catch_unwind)]
pub fn layer_help_store(at: String, base: String, layer: napi::bindgen_prelude::Buffer, head: napi::bindgen_prelude::Buffer) -> napi::Result<bool> {
    layered(&at, &base, &layer, &head).map_err(|error| napi::Error::from_reason(format!("{at}: {error}")))
}

/// Publish `rows` and `head` as the store at `at`, over whatever was there, and remove the segments it named.
/// The digest the rows are named by, which a later restamp names to say which rows it stamps.
pub(crate) fn published(at: &str, rows: &[u8], head: &[u8]) -> io::Result<String> {
    let replaced = StoreFiles::read(at).map(|held| held.segments()).unwrap_or_default();
    let added = log::published_as(at, &[], &[rows, head], &replaced)?;
    added.into_iter().next().map(|rows| rows.digest).ok_or_else(|| io::Error::other("the rows were not published"))
}
