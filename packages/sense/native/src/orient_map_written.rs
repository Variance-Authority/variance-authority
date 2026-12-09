//! The one writer of what a publication of the code map leaves beside the
//! index: the pages, the shipped list, the state and the basis, each under the
//! publication's own stamp (`orient_map_head::publication`), then the head,
//! last, naming each. A fold writes every payload, an update the ones that
//! moved, and a kept map its basis at most; all three go through `publish`,
//! so the order that lets a stopped run leave nothing a reader takes for
//! current is written once.
// compass: variance-authority.reach.relations

use super::*;
use crate::orient_map_head::{Basis, Head};
use crate::orient_map_state::State;

/// What one publication writes; a payload left `None` stands under the stamp
/// the head already names for it.
#[derive(Default)]
pub(super) struct Payloads<'a> {
    pub(super) map: Option<&'a Stored>,
    /// The shipped files and the catalogued ones.
    pub(super) shipped: Option<(&'a [String], &'a [String])>,
    pub(super) state: Option<&'a State>,
    pub(super) basis: Option<&'a Basis>,
}

/// Write `payloads` under one new stamp, name each in `head`, and write `head`
/// last, answering for the manifest whose digest is `digest`. The files
/// written, in the order they were.
pub(super) fn publish(index: &str, digest: &str, head: &mut Head, payloads: Payloads) -> Result<Vec<&'static str>, String> {
    let stamp = crate::orient_map_head::publication(digest);
    let mut written = Vec::new();
    if let Some(map) = payloads.map {
        crate::journey_output::replace(&map_path(index), &crate::orient_map_head::payload(Some(FORMAT), &stamp, map)?)?;
        head.folded = stamp.clone();
        written.push("map");
    }
    if let Some((files, catalogued)) = payloads.shipped {
        crate::orient_map_shipped::write(index, &stamp, files, catalogued)?;
        head.shipped = stamp.clone();
        written.push("shipped list");
    }
    if let Some(state) = payloads.state {
        crate::orient_map_state::write(index, &stamp, state)?;
        head.state = Some(stamp.clone());
        written.push("state");
    }
    if let Some(basis) = payloads.basis {
        crate::orient_map_head::write_basis(index, &stamp, basis)?;
        head.basis = Some(stamp);
        written.push("basis");
    }
    // The head goes last: until it names these payloads, no keep stands on them.
    head.index = digest.to_owned();
    crate::orient_map_head::write(index, head)?;
    written.push("head");
    Ok(written)
}

/// The kept map, its head now naming the manifest whose bytes are `manifest`,
/// with `basis` written again when what it compares moved. The manifest is held
/// still while the head is written, so a reader sees a current map; `None`
/// when it moved again since it was read, and the map is folded.
pub(super) fn rebound(index: &str, mut head: Head, manifest: &[u8], basis: Option<Basis>, walked: bool, relisted: bool) -> Result<Option<OrientMapPrepared>, String> {
    let digest = crate::help_store::graph_digest(manifest);
    if head.index != digest || basis.is_some() {
        // An index that moved since it was read is folded again, as the questions are.
        let Some(_source) = crate::log::Locked::at(index, crate::log::Over::Digest(&digest)).map_err(|error| error.to_string())? else {
            return Ok(None);
        };
        publish(index, &digest, &mut head, Payloads { basis: basis.as_ref(), ..Payloads::default() })?;
    }
    Ok(Some(OrientMapPrepared { map: head.made.map(Into::into), unmade: head.unmade, walked, unmarked: head.unmarked, relisted, kept: true, derived: None, changed: None, rewritten: None, refused: None, line: String::new() }))
}
