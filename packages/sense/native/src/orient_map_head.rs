//! The code map's head: which index the map answers for, what its fold read,
//! and the change set it is compared against, kept apart from the pages.
//!
//! The pages, the shipped list and the state an update starts from
//! (`orient_map_state.rs`) are each written stamped with the digest of the
//! manifest they were written for. The head is written last and names each
//! stamp beside the manifest the map answers for now (`index`), so an update
//! that rewrites none of them moves the map to a new index by writing the head
//! alone, and a run stopped before its head leaves payloads no reader takes for
//! current.

// compass: variance-authority.reach.relations

use serde::{Deserialize, Serialize};

use crate::orient_map::{Inputs, Made, FORMAT};

#[derive(Serialize, Deserialize)]
pub(crate) struct Head {
    pub(crate) format: u32,
    /// Full-byte digest of the manifest the map answers for now.
    pub(crate) index: String,
    /// The stamps of the pages, the shipped list and the state.
    pub(crate) folded: String,
    pub(crate) shipped: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) state: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) content: Option<String>,
    /// What the fold read outside the source facts; absent where nothing can vouch for it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) inputs: Option<Inputs>,
    /// Every manifest that may name a package and every `.gitattributes` git
    /// listed, with its blob id (`listing` in `orient_map.rs`); absent when
    /// git listed nothing or gave one no blob id.
    pub(crate) manifests: Option<Vec<(String, String)>>,
    /// Whether the root declared workspaces when the map was folded.
    pub(crate) workspaces: bool,
    /// The pages' own, copied so a keep reports without reading them.
    pub(crate) unmarked: bool,
    pub(crate) made: Option<Made>,
    pub(crate) unmade: Option<String>,
    /// The digests of the base segments the map was folded over, oldest
    /// first; absent when the working layer's files cannot stand for what changed.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) base: Option<Vec<String>>,
    /// Every file the working layer puts or deletes, with the digest of what
    /// the map read of it (`orient_map_rows.rs`), in code-unit order of path.
    #[serde(default)]
    pub(crate) rows: Vec<(String, String)>,
}

fn head_path(index: &str) -> String {
    format!("{index}.map.head")
}

/// The head kept beside the index at `index`, when it is one of this format.
pub(crate) fn read(index: &str) -> Result<Option<Head>, String> {
    let path = head_path(index);
    let bytes = match std::fs::read(&path) {
        Ok(bytes) => bytes,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(format!("the code map's head at {path} did not read: {error}")),
    };
    Ok(serde_json::from_slice::<Head>(&bytes).ok().filter(|head| head.format == FORMAT))
}

pub(crate) fn write(index: &str, head: &Head) -> Result<(), String> {
    let text = serde_json::to_vec(head).map_err(|error| error.to_string())?;
    crate::journey_output::replace(&head_path(index), &text)
}

/// The digest of the manifest a payload stamped `stamp` answers for now: the
/// head's, when the head names that payload; `stamp` otherwise, which is
/// current only if nothing has been published since.
pub(crate) fn answering(index: &str, stamp: &str) -> String {
    /// The head's names alone: a question reads no more of it.
    #[derive(Deserialize)]
    struct Names {
        format: u32,
        index: String,
        folded: String,
        shipped: String,
    }
    let names = std::fs::read(head_path(index)).ok().and_then(|bytes| serde_json::from_slice::<Names>(&bytes).ok());
    match names {
        Some(names) if names.format == FORMAT && (names.folded == stamp || names.shipped == stamp) => names.index,
        _ => stamp.to_owned(),
    }
}

/// What a payload opens with: the map's format when it has one, then its stamp.
fn opening(format: Option<u32>, stamp: &str) -> String {
    match format {
        Some(format) => format!("{{\"format\":{format},\"index\":\"{stamp}\","),
        None => format!("{{\"index\":\"{stamp}\","),
    }
}

/// A payload's bytes: its opening, then the fields of `body`, which has some.
/// The one writer of the layout `opens` checks.
pub(crate) fn payload(format: Option<u32>, stamp: &str, body: &impl Serialize) -> Result<Vec<u8>, String> {
    let body = serde_json::to_vec(body).map_err(|error| error.to_string())?;
    let fields = body.strip_prefix(b"{").filter(|fields| fields.len() > 1).ok_or("a payload holds fields")?;
    let mut bytes = opening(format, stamp).into_bytes();
    bytes.extend_from_slice(fields);
    Ok(bytes)
}

/// Whether the payload at `path` was written stamped `stamp`, read from its
/// first bytes alone.
pub(crate) fn opens(path: &str, format: Option<u32>, stamp: &str) -> bool {
    use std::io::Read;
    let expected = opening(format, stamp);
    let mut start = vec![0u8; expected.len()];
    std::fs::File::open(path).and_then(|mut file| file.read_exact(&mut start)).is_ok() && start == expected.as_bytes()
}

/// Write `bytes` at `path`, replacing what was there in one rename.
pub(crate) fn replace(path: &str, bytes: &[u8]) -> Result<(), String> {
    let written = format!("{path}.{}", std::process::id());
    std::fs::write(&written, bytes)
        .and_then(|()| std::fs::rename(&written, path))
        .map_err(|error| format!("{path} was not written: {error}"))
}
