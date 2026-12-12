//! What the code map reads of one file, as a digest.
//!
//! The fold reads each file through `file` in `orient_map_read.rs`: its
//! record's targets, its parse's requests and the names they take, and its
//! effective lines; whether git lists it decides whether it is counted. Its
//! package and whether git marks it generated are answers about its path, and
//! the keep vouches for those with the manifests and the inputs it checks.
//! So two chains over the same base whose working layers' files read alike
//! read alike everywhere, and comparing the digests of those files names
//! every file whose reading moved: a file outside both working layers reads
//! from the base.

// compass: variance-authority.reach.relations

use crate::compact::Layer;

/// The digest of what the fold reads of `file` in `layers`, `""` when the
/// chain holds no record of it. `listed` is whether git lists it.
pub(crate) fn row(layers: &[Layer], file: &str, listed: bool) -> String {
    let Some(read) = crate::orient_map_read::file(layers, file, 0) else { return String::new() };
    let mut bytes: Vec<u8> = Vec::new();
    let mut put = |text: &str| {
        bytes.extend_from_slice(text.as_bytes());
        bytes.push(0);
    };
    put(if listed { "listed" } else { "unlisted" });
    put(if read.parsed { "parsed" } else { "unparsed" });
    put(&read.lines.map_or_else(String::new, |lines| lines.to_string()));
    for request in &read.requests {
        put(request.to.unwrap_or("\u{1}"));
        put(request.kind);
        put(if request.republishes { "republishes" } else { "takes" });
        put(if request.asset { "asset" } else { "code" });
        put(request.value.unwrap_or("\u{1}"));
        put(&request.names.len().to_string());
        request.names.iter().for_each(|name| put(name));
    }
    crate::help_store::graph_digest(&bytes)
}
