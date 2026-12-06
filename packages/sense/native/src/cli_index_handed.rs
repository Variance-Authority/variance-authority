//! What a `variance index` hands its follow-ups worker after the reservation:
//! the moment it listed at, the line it described the index with, and the tree
//! git listed, so the worker prepares the follow-ups over the tree and index
//! its parent wrote, and asks git nothing again (#2143).

// compass: variance-authority.reach.source-index

use std::io::{self, Read, Write};

use crate::bytes_codec::{In, Out};
use crate::git::Snapshot;
use crate::GitTree;

/// The parent's listing, as the worker reads it off its stdin.
pub(super) struct Handed {
    pub started: String,
    pub describe: String,
    /// The tree git listed; none when it could not list, and the parent read the disk.
    pub tree: Option<GitTree>,
}

pub(super) fn write(out: &mut impl Write, started: &str, describe: &str, tree: Option<&GitTree>) -> io::Result<()> {
    let mut bytes = Out::default();
    bytes.str(started);
    bytes.str(describe);
    bytes.opt(tree, |bytes, tree| {
        bytes.list(&tree.paths, |bytes, path| bytes.str(path));
        bytes.list(&tree.oids, |bytes, oid| oid.iter().for_each(|byte| bytes.u8(*byte)));
        bytes.list(&tree.regular, |bytes, regular| bytes.u8(u8::from(*regular)));
        bytes.list(&tree.unhashed, |bytes, path| bytes.str(path));
        bytes.list(&tree.seeds, |bytes, seed| bytes.str(seed));
    });
    out.write_all(&bytes.bytes)?;
    out.flush()
}

pub(super) fn read(input: &mut impl Read) -> io::Result<Handed> {
    let mut wire = Vec::new();
    input.read_to_end(&mut wire)?;
    decode(&mut In::new(&wire))
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "the handed listing does not read"))
}

fn decode(bytes: &mut In) -> Option<Handed> {
    let started = bytes.string()?;
    let describe = bytes.string()?;
    let tree = bytes.opt(|bytes| {
        let paths = bytes.list(|bytes| bytes.string())?;
        let oids = bytes.list(|bytes| {
            let mut oid = [0; 20];
            for byte in &mut oid { *byte = bytes.u8()?; }
            Some(oid)
        })?;
        let regular = bytes.list(|bytes| bytes.u8().map(|byte| byte == 1))?;
        let unhashed = bytes.list(|bytes| bytes.string())?;
        let seeds = bytes.list(|bytes| bytes.string())?;
        (oids.len() == paths.len() && regular.len() == paths.len())
            .then(|| crate::git_tree::tree_from_snapshot(Snapshot { paths, oids, regular, unhashed }, seeds))
    })?;
    bytes.done().then_some(Handed { started, describe, tree })
}

#[cfg(test)]
#[path = "cli_index_handed_tests.rs"]
mod tests;
