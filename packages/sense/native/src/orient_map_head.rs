//! The code map's head: which index the map answers for, what its fold read,
//! and the change set it is compared against, kept apart from the pages.
//!
//! The pages and the shipped list are written once per fold, each carrying the
//! digest of the manifest it was folded under. The head is written last and
//! names that digest (`folded`) beside the one the map answers for now
//! (`index`), so a keep moves the map to a new index by writing a few
//! kilobytes, and a fold stopped before its head leaves pages no reader takes
//! for current.

// compass: variance-authority.reach.relations

use serde::{Deserialize, Serialize};

use crate::orient_map::{Inputs, Made, FORMAT};

#[derive(Serialize, Deserialize)]
pub(crate) struct Head {
    pub(crate) format: u32,
    /// Full-byte digest of the manifest the map answers for now.
    pub(crate) index: String,
    /// Full-byte digest of the manifest the pages and the shipped list were written under.
    pub(crate) folded: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) content: Option<String>,
    /// What the fold read outside the source facts; absent where nothing can vouch for it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) inputs: Option<Inputs>,
    /// sha256 over the path and blob id of every manifest and `.gitattributes`
    /// git listed; absent when git listed nothing.
    pub(crate) listed: Option<String>,
    /// sha256 over every path git listed; absent when git listed nothing.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) paths: Option<String>,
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

/// The digest of the manifest a payload written under `folded` answers for
/// now: the head's, when the head names that payload; `folded` otherwise,
/// which is current only if nothing has been published since.
pub(crate) fn answering(index: &str, folded: &str) -> String {
    /// The head's names alone: a question reads no more of it.
    #[derive(Deserialize)]
    struct Names {
        format: u32,
        index: String,
        folded: String,
    }
    let names = std::fs::read(head_path(index)).ok().and_then(|bytes| serde_json::from_slice::<Names>(&bytes).ok());
    match names {
        Some(names) if names.format == FORMAT && names.folded == folded => names.index,
        _ => folded.to_owned(),
    }
}

/// Whether the file at `path` opens with the JSON object `{"<field>":"<value>"`
/// after the fields `before`, as this map's writer lays them out: the keep
/// checks a payload names the head's fold without reading the payload whole.
pub(crate) fn opens_with(path: &str, before: &str, field: &str, value: &str) -> bool {
    use std::io::Read;
    let expected = format!("{{{before}\"{field}\":\"{value}\"");
    let mut start = vec![0u8; expected.len()];
    std::fs::File::open(path).and_then(|mut file| file.read_exact(&mut start)).is_ok() && start == expected.as_bytes()
}
