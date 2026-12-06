//! Who owns each row of the questions' store, and a digest of what each owner
//! holds: a package its row, its openings and its entries; a file every use it
//! writes, each export it makes and each deep import it reads. A cold store
//! carries the digests (`owner.*`), so a later publish over it writes, as a
//! layer, only the owners whose digest moved (`help_store_layer.rs`).
//!
//! A digest is taken over the joined rows, not over the file's text: a file
//! whose import starts to land on an entry its package just began to publish
//! holds a new site, and so a new digest, though not one byte of it changed.

// compass: variance-authority.report.agent-surface

use rustc_hash::FxHashMap;
use sha2::{Digest, Sha256};

use crate::help_search::joined;
use crate::help_store::{flags, PackageRef, StoreRef, UseRef, NONE};
use crate::help_usage::NamedExport;
use crate::segment::{u32s, u8s, Column};
use crate::stored::Stored;

/// The bytes of a digest kept: 128 bits tell two owners' rows apart.
const KEPT: usize = 16;
pub(crate) type OwnerDigest = [u8; KEPT];

/// Every owner of one store and its digest: packages in the order the store
/// lists them, files by path.
pub(crate) struct Owners<'a> {
    pub(crate) packages: Vec<(&'a str, OwnerDigest)>,
    pub(crate) files: FxHashMap<&'a str, OwnerDigest>,
}

/// A field, its length first, so no two rows feed the same bytes.
fn feed(hasher: &mut Sha256, text: &str) {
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

/// One use, as its row holds it, after what it is the use of.
fn use_fed(hasher: &mut Sha256, of: &[&str], held: &UseRef) {
    for key in of { feed(hasher, key); }
    feed(hasher, held.by);
    feed(hasher, held.at);
    number(hasher, held.line);
    hasher.update([flags(held)]);
    number(hasher, if held.through.is_some() { held.through_line } else { 0 });
    maybe(hasher, held.local);
    maybe(hasher, held.name);
}

/// A package's own rows: its row, its openings and its entries, without the uses its importers write.
fn package_digest(owner: &PackageRef) -> OwnerDigest {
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

/// Every owner of `input` and `exported`, and its digest.
pub(crate) fn owners_of<'a>(input: &'a StoreRef<'a>, exported: &'a [NamedExport]) -> Owners<'a> {
    let mut packages = Vec::new();
    let mut files: FxHashMap<&'a str, Sha256> = FxHashMap::default();
    input.packages.each(&mut |run| {
        for owner in run {
            packages.push((owner.name, package_digest(owner)));
            for opening in &owner.openings {
                for entry in &opening.entries {
                    for (tag, held) in [("site", &entry.sites), ("default", &entry.through_default)] {
                        for site in held {
                            use_fed(files.entry(site.at).or_default(), &[tag, owner.name, opening.subpath, entry.name], site);
                        }
                    }
                }
                for site in &opening.whole {
                    use_fed(files.entry(site.at).or_default(), &["whole", owner.name, opening.subpath], site);
                }
            }
        }
    });
    for named in exported {
        let hasher = files.entry(named.at.as_str()).or_default();
        for text in [&named.name, &named.by, &named.kind] { feed(hasher, text); }
        number(hasher, named.line);
        hasher.update([u8::from(named.r#type)]);
        for text in [&named.bound, &named.declaration, &named.doc, &named.signature] { maybe(hasher, text.as_deref()); }
        number(hasher, named.bound_line.unwrap_or(NONE));
    }
    for (group, held) in input.deep.iter().enumerate() {
        for deep in held {
            let hasher = files.entry(deep.at).or_default();
            number(hasher, group as u32);
            for text in [deep.specifier, deep.by] { feed(hasher, text); }
            number(hasher, deep.line);
            maybe(hasher, deep.to);
            number(hasher, deep.names.len() as u32);
            for name in &deep.names { use_fed(hasher, &[], name); }
        }
    }
    Owners { packages, files: files.into_iter().map(|(file, hasher)| (file, kept(hasher))).collect() }
}

impl Owners<'_> {
    /// The columns a cold store carries them in: packages in order, files in byte order.
    pub(crate) fn columns(&self) -> Vec<Column> {
        let mut files: Vec<(&&str, &OwnerDigest)> = self.files.iter().collect();
        files.sort_unstable_by(|a, b| a.0.cmp(b.0));
        let (package_off, package_blob) = joined(self.packages.iter().map(|(name, _)| name), "");
        let (file_off, file_blob) = joined(files.iter().map(|(file, _)| file), "");
        vec![
            u32s("owner.packageOff", package_off), u8s("owner.package", package_blob), u8s("owner.packageDigest", self.packages.iter().flat_map(|(_, digest)| *digest).collect()),
            u32s("owner.fileOff", file_off), u8s("owner.file", file_blob), u8s("owner.fileDigest", files.iter().flat_map(|(_, digest)| **digest).collect()),
        ]
    }
}

/// The owners a cold store `stored` carries, or why it carries none.
pub(crate) fn owners_in<'s>(stored: &Stored<'s>) -> Result<Owners<'s>, String> {
    let side = |off: &str, blob: &str, digests: &str| -> Result<Vec<(&'s str, OwnerDigest)>, String> {
        let (off, blob, digests) = (stored.u32s(off)?, stored.u8s(blob)?, stored.u8s(digests)?);
        let count = off.len().checked_sub(1).ok_or("owners with no offsets")?;
        if digests.len() != count * KEPT { return Err("owner digests that do not match their owners".to_owned()) }
        (0..count).map(|at| {
            let name = blob.get(off.at(at) as usize..off.at(at + 1) as usize).and_then(|name| std::str::from_utf8(name).ok()).ok_or("an owner that is not a string")?;
            let mut digest = [0; KEPT];
            digest.copy_from_slice(&digests[at * KEPT..(at + 1) * KEPT]);
            Ok((name, digest))
        }).collect()
    };
    let packages = side("owner.packageOff", "owner.package", "owner.packageDigest")?;
    let files = side("owner.fileOff", "owner.file", "owner.fileDigest")?.into_iter().collect();
    Ok(Owners { packages, files })
}
