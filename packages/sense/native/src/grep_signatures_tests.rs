//! The signature store keeps each git blob an update parsed, and no other,
//! and every one it was given however many segments it grew to.

use super::{add, add_parsed, Signatures, SEGMENTS};
use crate::git::Oid;
use crate::index_chain::manifest_references_of;

/// An empty directory for one test's stores, and the parse store's path in it.
fn parses(name: &str) -> String {
    let directory = std::env::temp_dir().join(format!("sense-signatures-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&directory);
    std::fs::create_dir_all(&directory).unwrap();
    directory.join("parses.bin").to_str().unwrap().to_owned()
}

#[test]
fn a_parsed_blob_is_signed_by_its_git_identity_alone() {
    let parses = parses("parsed");
    let (signed, unsigned) = ([0x11u8; 20], [0x22u8; 20]);
    let identities = [format!("git:{}", "11".repeat(20)), format!("git:{}", "22".repeat(20)), "sha256:abc".to_owned()];
    let rows = [(identities[0].as_str(), Some(&[7u32, 9][..])), (identities[1].as_str(), None), (identities[2].as_str(), Some(&[1u32][..]))];

    add_parsed(Some(&[parses.clone()]), rows.into_iter());

    let store = super::beside(&parses).unwrap();
    assert!(store.ends_with("signatures.bin"));
    let read = Signatures::open(&[store]).expect("a segment");
    assert_eq!(read.of(&signed), Some(vec![7, 9]));
    assert_eq!(read.of(&unsigned), None, "a blob parsed without a signature is read, never ruled out");
}

#[test]
fn past_its_segments_the_store_is_written_as_one_and_keeps_every_blob() {
    let store = super::beside(&parses("segments")).unwrap();
    let blobs: Vec<Oid> = (0..SEGMENTS as u8 + 4).map(|at| [at; 20]).collect();
    for (at, blob) in blobs.iter().enumerate() {
        add(&store, vec![(*blob, &[at as u32, 1][..])]);
    }

    let (references, _) = manifest_references_of(&std::fs::read(&store).unwrap()).unwrap();
    assert!(references.len() <= SEGMENTS, "{} segments", references.len());
    let read = Signatures::open(&[store]).expect("a segment");
    for (at, blob) in blobs.iter().enumerate() {
        assert_eq!(read.of(blob), Some(vec![at as u32, 1]), "blob {at}");
    }
    assert_eq!(read.of(&[0xff; 20]), None);
}
