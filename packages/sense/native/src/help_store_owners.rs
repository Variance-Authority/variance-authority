//! A digest of what each package of the questions' store holds of its own: its
//! row, its openings and its entries. A cold store carries the digests
//! (`owner.*`), so an update over it (`help_update.rs`) writes only the packages
//! whose digest moved.
//!
//! A digest is taken over the joined rows, not over a file's text: a package
//! whose README starts to mention an entry holds a new row, though no source
//! file of it changed.

// compass: variance-authority.report.agent-surface

use sha2::{Digest, Sha256};

use crate::help_search::joined;
use crate::help_store::{PackageRef, StoreRef, NONE};
use crate::segment::{u32s, u8s, Column};
use crate::stored::Stored;

/// The bytes of a digest kept: 128 bits tell two packages' rows apart.
const KEPT: usize = 16;
pub(crate) type OwnerDigest = [u8; KEPT];

/// A field, its length first, so no two rows feed the same bytes.
pub(crate) fn feed(hasher: &mut Sha256, text: &str) {
    hasher.update((text.len() as u32).to_le_bytes());
    hasher.update(text.as_bytes());
}

fn maybe(hasher: &mut Sha256, text: Option<&str>) {
    match text {
        Some(text) => feed(hasher, text),
        None => hasher.update(NONE.to_le_bytes()),
    }
}

fn number(hasher: &mut Sha256, value: u32) {
    hasher.update(value.to_le_bytes());
}

fn kept(hasher: Sha256) -> OwnerDigest {
    let mut digest = [0; KEPT];
    digest.copy_from_slice(&hasher.finalize()[..KEPT]);
    digest
}

/// A package's own rows: its row, its openings and its entries, without the uses its importers write.
pub(crate) fn package_digest(owner: &PackageRef) -> OwnerDigest {
    let mut hasher = Sha256::new();
    feed(&mut hasher, owner.name);
    hasher.update([u8::from(owner.entry)]);
    for opening in &owner.openings {
        for text in [opening.subpath, opening.source, opening.spec] { feed(&mut hasher, text); }
        number(&mut hasher, opening.entries.len() as u32);
        for entry in &opening.entries {
            for text in [entry.name, entry.kind, entry.at, entry.declared] { feed(&mut hasher, text); }
            number(&mut hasher, entry.line);
            maybe(&mut hasher, entry.signature);
            maybe(&mut hasher, entry.doc);
            maybe(&mut hasher, entry.mention.as_ref().map(|held| held.at));
            number(&mut hasher, entry.mention.as_ref().map_or(0, |held| held.line));
            maybe(&mut hasher, entry.mention.as_ref().map(|held| held.text));
        }
    }
    kept(hasher)
}

/// The columns a cold store carries its packages' digests in, in the store's order.
pub(crate) fn owners_of(input: &StoreRef) -> Vec<Column> {
    let mut packages = Vec::new();
    input.packages.each(&mut |run| packages.extend(run.iter().map(|owner| (owner.name, package_digest(owner)))));
    let (off, blob) = joined(packages.iter().map(|(name, _)| name), "");
    vec![u32s("owner.packageOff", off), u8s("owner.package", blob), u8s("owner.packageDigest", packages.iter().flat_map(|(_, digest)| *digest).collect())]
}

/// The packages a cold store `stored` carries and their digests, in its order, or why it carries none.
pub(crate) fn packages_in<'s>(stored: &Stored<'s>) -> Result<Vec<(&'s str, OwnerDigest)>, String> {
    let (off, blob, digests) = (stored.u32s("owner.packageOff")?, stored.u8s("owner.package")?, stored.u8s("owner.packageDigest")?);
    let count = off.len().checked_sub(1).ok_or("owners with no offsets")?;
    if digests.len() != count * KEPT { return Err("owner digests that do not match their owners".to_owned()) }
    (0..count).map(|at| {
        let name = blob.get(off.at(at) as usize..off.at(at + 1) as usize).and_then(|name| std::str::from_utf8(name).ok()).ok_or("an owner that is not a string")?;
        let mut digest = [0; KEPT];
        digest.copy_from_slice(&digests[at * KEPT..(at + 1) * KEPT]);
        Ok((name, digest))
    }).collect()
}
