//! What a `variance index` hands its follow-ups worker after the reservation:
//! the moment it listed at, the line it described the index with, the tree
//! git listed, and the workspace manifests it read, so the worker prepares the
//! follow-ups over the tree, index and manifests its parent read, and asks git
//! nothing again (#2143) and reads no manifest again (#2168).

// compass: variance-authority.reach.source-index

use std::io::{self, Read, Write};

use super::super::manifests::Manifests;
use crate::bytes_codec::{In, Out};
use crate::git::Snapshot;
use crate::help_names::HelpEntry;
use crate::help_publish::{PublishOpening, PublishPackage};
use crate::GitTree;

/// The parent's listing, as the worker reads it off its stdin.
pub(super) struct Handed {
    pub started: String,
    pub describe: String,
    /// The tree git listed; none when it could not list, and the parent read the disk.
    pub tree: Option<GitTree>,
    /// The workspace manifests the parent read before it listed.
    pub manifests: Manifests,
}

pub(super) fn write(
    out: &mut impl Write,
    started: &str,
    describe: &str,
    tree: Option<&GitTree>,
    manifests: &Manifests,
) -> io::Result<()> {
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
    // Every field is named, so one added to the manifests is handed or refused by the compiler.
    let Manifests { workspaces, packages, entries, targets, digest, unreadable, members } = manifests;
    bytes.u8(u8::from(*workspaces));
    bytes.list(packages, |bytes, package| {
        bytes.str(&package.name);
        bytes.u8(u8::from(package.entry));
        bytes.list(&package.openings, |bytes, opening| {
            bytes.str(&opening.subpath);
            bytes.str(&opening.source);
            bytes.str(&opening.spec);
        });
    });
    bytes.list(entries, |bytes, entry| {
        bytes.str(&entry.key);
        bytes.str(&entry.file);
    });
    targets.iter().for_each(|names| bytes.list(names, |bytes, name| bytes.str(name)));
    bytes.str(digest);
    bytes.list(unreadable, |bytes, why| bytes.str(why));
    bytes.list(members, |bytes, (name, dir)| {
        bytes.str(name);
        bytes.str(dir);
    });
    out.write_all(&bytes.bytes)?;
    out.flush()
}

/// The listing, and the workspace manifests the parent read before it listed.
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
    let workspaces = bytes.u8()? == 1;
    let packages = bytes.list(|bytes| {
        let name = bytes.string()?;
        let entry = bytes.u8()? == 1;
        let openings = bytes.list(|bytes| {
            Some(PublishOpening { subpath: bytes.string()?, source: bytes.string()?, spec: bytes.string()? })
        })?;
        Some(PublishPackage { name, entry, openings })
    })?;
    let entries = bytes.list(|bytes| Some(HelpEntry { key: bytes.string()?, file: bytes.string()? }))?;
    let targets = [bytes.list(|bytes| bytes.string())?, bytes.list(|bytes| bytes.string())?, bytes.list(|bytes| bytes.string())?];
    let digest = bytes.string()?;
    let unreadable = bytes.list(|bytes| bytes.string())?;
    let members = bytes.list(|bytes| Some((bytes.string()?, bytes.string()?)))?;
    let manifests = Manifests { workspaces, packages, entries, targets, digest, unreadable, members };
    bytes.done().then_some(Handed { started, describe, tree, manifests })
}

#[cfg(test)]
#[path = "cli_index_handed_tests.rs"]
mod tests;
