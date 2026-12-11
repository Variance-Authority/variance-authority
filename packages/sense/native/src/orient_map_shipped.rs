//! The files the code map read as shipped, kept beside it.
//!
//! The fold decides which counted files are on the tests' side, test or support
//! (`roles` in `orient_map_roles.rs`); every other counted file is one its
//! package ships: production and loose ends both. A loose end is a file no
//! root was shown to reach, not one shown never to run, so a rule on shipped
//! code still holds it: a loose end running a `@testOnly` name is a defect.
//! A relation rule about what a package offers seeds from these files, so the
//! split is written down once, where it is made, and read back rather than
//! decided a second time by a path pattern. It is a file of its own because
//! the map's pages are read a page at a time and this list is read whole.
//!
//! Beside it is the list of files on the tests' side that a catalog shows
//! (`orient_map_catalogued.rs`): not shipped, and not test code either. A
//! list kept before that one existed does not say which files those are, so
//! it is not current.

// compass: variance-authority.reach.relations

use napi_derive::napi;
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize)]
struct Stored {
    /// sha256 of the index manifest the list was read from; it opens the
    /// payload (`payload` in `orient_map_head.rs`), so it is written there.
    #[serde(skip_serializing)]
    index: String,
    files: Vec<String>,
    catalogued: Option<Vec<String>>,
}

pub(crate) fn shipped_path(index: &str) -> String {
    format!("{index}.shipped")
}

/// Whether the list kept beside the index at `index` was written under the
/// manifest whose digest is `digest`, read from the list's first bytes alone.
pub(crate) fn kept(index: &str, digest: &str) -> bool {
    crate::orient_map_head::opens(&shipped_path(index), None, digest)
}

/// Write `files` and `catalogued` beside the index at `index`, replacing what
/// was there in one rename.
pub(crate) fn write(index: &str, digest: &str, files: &[String], catalogued: &[String]) -> Result<(), String> {
    let stored = Stored { index: String::new(), files: files.to_vec(), catalogued: Some(catalogued.to_vec()) };
    crate::journey_output::replace(&shipped_path(index), &crate::orient_map_head::payload(None, digest, &stored)?)
}

#[napi(object)]
pub struct OrientShipped {
    /// Whether the lists were read from the index as it stands now.
    pub current: bool,
    /// Every counted file not on the tests' side, production and loose ends
    /// both, in code-unit order.
    pub files: Vec<String>,
    /// The files on the tests' side that a catalog shows, in code-unit order;
    /// `undefined` from a list kept before they were read, which is not current.
    pub catalogued: Option<Vec<String>>,
}

/// The shipped files kept beside the index at `index`. `undefined` when no
/// list is kept there.
#[napi(catch_unwind)]
pub fn orient_shipped(index: String) -> napi::Result<Option<OrientShipped>> {
    let path = shipped_path(&index);
    let bytes = match std::fs::read(&path) {
        Ok(bytes) => bytes,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(napi::Error::from_reason(format!("{path} did not read: {error}"))),
    };
    let stored: Stored =
        serde_json::from_slice(&bytes).map_err(|error| napi::Error::from_reason(format!("{path} did not read: {error}")))?;
    let current = stored.catalogued.is_some() && crate::orient_map::manifest_digest(&index) == Some(crate::orient_map_head::answering(&index, crate::orient_map_head::Payload::Shipped, &stored.index));
    Ok(Some(OrientShipped { current, files: stored.files, catalogued: stored.catalogued }))
}
