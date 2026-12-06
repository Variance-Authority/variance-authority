//! The code map's head: which index the map answers for, what its fold read,
//! and the change set it is compared against, kept apart from the pages.
//!
//! The pages, the shipped list, the state an update starts from
//! (`orient_map_state.rs`) and the basis a keep compares (`Basis`) are each
//! written stamped with the publication that wrote them (`publication`). The
//! head is written last and names each stamp beside the manifest the map
//! answers for now (`index`), so an update that rewrites none of them moves the
//! map to a new index by writing the head alone, and a run stopped before its
//! head leaves payloads no reader takes for current. The stamp is the
//! publication's and not the manifest's: a manifest edit moves the map and not
//! the source index, so a payload stamped with the manifest's digest alone
//! would open as the one the head names after the edit was reverted. The head
//! holds stamps and counts alone: a question reads it beside its page.

// compass: variance-authority.reach.relations

use serde::{Deserialize, Serialize};

use crate::orient_map::{Made, FORMAT};
use crate::orient_map_inputs::Inputs;

#[derive(Serialize, Deserialize)]
pub(crate) struct Head {
    pub(crate) format: u32,
    /// Full-byte digest of the manifest the map answers for now.
    pub(crate) index: String,
    /// The stamps of the pages, the shipped list, the state and the basis.
    pub(crate) folded: String,
    pub(crate) shipped: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) state: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) basis: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) content: Option<String>,
    /// Whether the root declared workspaces when the map was folded.
    pub(crate) workspaces: bool,
    /// The pages' own, copied so a keep reports without reading them.
    pub(crate) unmarked: bool,
    pub(crate) made: Option<Made>,
    pub(crate) unmade: Option<String>,
}

/// What the map was folded from beside the source facts, which only a keep
/// and an update compare: lists as long as the repository, so a question,
/// which reads the head, never reads them.
#[derive(Serialize, Deserialize)]
pub(crate) struct Basis {
    /// The stamp, written in the opening (`payload`).
    #[serde(default, skip_serializing)]
    pub(crate) index: String,
    /// What the fold read outside the source facts; absent where nothing can vouch for it.
    pub(crate) inputs: Option<Inputs>,
    /// Every manifest that may name a package and every `.gitattributes` git
    /// listed, with its blob id (`listing` in `orient_map.rs`); absent when
    /// git listed nothing or gave one no blob id.
    pub(crate) manifests: Option<Vec<(String, String)>>,
    /// The digest of every path git listed, in its order (`tracked` in
    /// `orient_map_part.rs`); absent where nothing listed the checkout.
    #[serde(default)]
    pub(crate) tracked: Option<String>,
    /// Every file the index holds that git does not list, which the map does
    /// not count, in code-unit order: what a listing that moved is compared by.
    #[serde(default)]
    pub(crate) unlisted: Vec<String>,
    /// The digests of the base segments the map was folded over, oldest
    /// first; absent when the working layer's files cannot stand for what changed.
    pub(crate) base: Option<Vec<String>>,
    /// Every file the working layer puts or deletes, with the digest of what
    /// the map read of it (`orient_map_rows.rs`), in code-unit order of path.
    pub(crate) rows: Vec<(String, String)>,
}

fn head_path(index: &str) -> String {
    format!("{index}.map.head")
}

fn basis_path(index: &str) -> String {
    format!("{index}.map.basis")
}

/// Every file the map beside the index at `index` is made of, as `head` names them, the head last.
pub(crate) fn files(index: &str, head: &Head) -> Vec<String> {
    let mut files = vec![crate::orient_map::map_path(index), crate::orient_map_shipped::shipped_path(index)];
    files.extend(head.state.as_ref().map(|_| crate::orient_map_state::state_path(index)));
    files.extend(head.basis.as_ref().map(|_| basis_path(index)));
    files.push(head_path(index));
    files
}

/// The basis the head names, when it is the one kept beside the index.
pub(crate) fn basis(index: &str, head: &Head) -> Option<Basis> {
    let stamp = head.basis.as_deref()?;
    let basis: Basis = serde_json::from_slice(&std::fs::read(basis_path(index)).ok()?).ok()?;
    (basis.index == stamp).then_some(basis)
}

/// Whether git, in the checkout at `root`, reads its marks from the files the map beside `index` was folded
/// under, as `head` names it. The map's inputs vouch for those files' bytes; only this says another checkout,
/// a worktree with its own configuration among them, reads the same files.
pub(crate) fn marked_alike(index: &str, head: &Head, root: &str) -> bool {
    let Some(inputs) = basis(index, head).and_then(|basis| basis.inputs) else { return false };
    let checkout = crate::resolve::checkout_root(std::path::Path::new(root));
    crate::held_listing::attribute_inputs(root).is_some_and(|here| crate::held_listing::attribute_sources(&checkout, &here) == inputs.attributes)
}

/// Write `basis` stamped `stamp`; the head is written after it to name it.
pub(crate) fn write_basis(index: &str, stamp: &str, basis: &Basis) -> Result<(), String> {
    crate::journey_output::replace(&basis_path(index), &payload(None, stamp, basis)?)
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

/// The payloads a question reads, each named in the head by its own stamp.
#[derive(Clone, Copy)]
pub(crate) enum Payload {
    Pages,
    Shipped,
    /// What the last fold leaves for the next (`orient_map_state.rs`).
    State,
}

/// A stamp no earlier publication wrote: the digest of the manifest `digest`
/// it is written for, then this process and the moment, then a count within it.
pub(crate) fn publication(digest: &str) -> String {
    static COUNT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let count = COUNT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |since| since.as_nanos());
    format!("{digest}.{:x}.{now:x}.{count:x}", std::process::id())
}

/// The digest of the manifest the `payload` stamped `stamp` answers for now:
/// the head's, when the head names that stamp for that payload; `stamp`
/// otherwise, a publication no head names, which answers for no manifest.
pub(crate) fn answering(index: &str, payload: Payload, stamp: &str) -> String {
    /// The head's names alone.
    #[derive(Deserialize)]
    struct Names {
        format: u32,
        index: String,
        folded: String,
        shipped: String,
        state: Option<String>,
    }
    let names = std::fs::read(head_path(index)).ok().and_then(|bytes| serde_json::from_slice::<Names>(&bytes).ok());
    let names = names.filter(|names| names.format == FORMAT);
    match names {
        Some(names) if Some(stamp) == match payload { Payload::Pages => Some(names.folded.as_str()), Payload::Shipped => Some(names.shipped.as_str()), Payload::State => names.state.as_deref() } => names.index,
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
