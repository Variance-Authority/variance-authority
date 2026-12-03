//! Source facts keep their identity when only their carried listing changes.
// compass: variance-authority.reach.source-index

use serde::Deserialize;
use sha2::{Digest, Sha256};
use napi_derive::napi;

#[derive(Deserialize)]
struct Identity { format: String, version: u8, content: Option<String> }

pub(crate) fn of(bytes: &[u8]) -> String {
    let held = bytes.strip_prefix(b"VAIDXLSM").and_then(|bytes| {
        let length = u32::from_le_bytes(bytes.get(..4)?.try_into().ok()?) as usize;
        if length != bytes.len() - 4 { return None; }
        let held: Identity = serde_json::from_slice(bytes.get(4..4 + length)?).ok()?;
        let digest = held.content?;
        (held.format == "variance-authority-immutable-log" && held.version == 1
            && digest.len() == 64 && digest.bytes().all(|byte| byte.is_ascii_hexdigit())).then_some(digest)
    });
    held.unwrap_or_else(|| Sha256::digest(bytes).iter().map(|byte| format!("{byte:02x}")).collect())
}

pub(crate) fn read(path: &str) -> Option<String> { std::fs::read(path).ok().map(|bytes| of(&bytes)) }

/// Identity of published source facts, retained across proven metadata-only rewrites.
#[napi]
pub fn source_publication_identity(index: String) -> Option<String> { read(&index) }
