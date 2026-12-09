//! A signature is fixed by its definition, and the store keeps each git blob
//! an update parsed, and no other: every one it was given however many
//! segments it grew to, until a prune drops what no parse kept.

use std::time::{Duration, SystemTime};

use super::{add, add_parsed, beside, fold, prune, signature, Signatures, SEGMENTS};
use crate::git::Oid;
use crate::index_chain::manifest_references_of;
use crate::log::file_name;

#[test]
fn folding_keeps_letters_lowercased_digits_and_line_breaks_alone() {
    assert_eq!(fold(b"LoadUser(id);\nload_user_by_id-2 $x\r\n"), b"loaduserid\nloaduserbyid2x\n");
    assert_eq!(fold("ab\u{e9}cd \u{4e2d}\u{6587}ef".as_bytes()), b"ab cd ef", "a run of characters past ASCII is one break");
}

/// A store written with one signature defined, and read with another, rules
/// files out wrongly: a change to the fold, the runs, the probes or the sizing
/// fails here, and the segment's magic is bumped with it.
#[test]
fn a_signature_is_the_bytes_its_definition_made_when_the_store_was_written() {
    assert_eq!(signature(b"export function loadUser(id) {}\n"), [0x857a_d24e, 0x1470_9383, 0xca20_4302]);
    assert_eq!(signature("na\u{ef}ve_Loader\r\n".as_bytes()), [0x8095_8846], "the break leaves `na` no run");
}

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

/// The segment files of the store at `path`, oldest first.
fn segments(path: &str) -> Vec<String> {
    let (references, _) = manifest_references_of(&std::fs::read(path).unwrap()).unwrap();
    references.iter().map(|reference| file_name(&format!("{path}.segments"), &reference.digest)).collect()
}

#[test]
fn a_segment_gone_missing_loses_only_its_own_blobs_when_the_store_is_written_as_one() {
    let store = beside(&parses("missing")).unwrap();
    let blobs: Vec<Oid> = (0..SEGMENTS as u8).map(|at| [at; 20]).collect();
    for (at, blob) in blobs.iter().enumerate() {
        add(&store, vec![(*blob, &[at as u32, 1][..])]);
    }
    let held = segments(&store);
    assert_eq!(held.len(), SEGMENTS);
    std::fs::remove_file(&held[3]).unwrap();

    add(&store, vec![([0xee; 20], &[7][..])]);

    assert_eq!(segments(&store).len(), 1, "written as one");
    let read = Signatures::open(&[store]).expect("a segment");
    for (at, blob) in blobs.iter().enumerate().filter(|(at, _)| *at != 3) {
        assert_eq!(read.of(blob), Some(vec![at as u32, 1]), "blob {at}");
    }
    assert_eq!(read.of(&blobs[3]), None, "a blob no segment holds is read");
    assert_eq!(read.of(&[0xee; 20]), Some(vec![7]));
}

#[test]
fn a_prune_drops_the_signature_of_a_blob_no_kept_parse_read_unless_it_was_written_within_the_grace() {
    let parses = parses("prune");
    let store = beside(&parses).unwrap();
    let (kept, gone, young) = ([0x11u8; 20], [0x22u8; 20], [0x33u8; 20]);
    add(&store, vec![(kept, &[1][..]), (gone, &[2][..])]);
    let old = SystemTime::now() - Duration::from_secs(2 * 60 * 60);
    std::fs::File::options().write(true).open(&segments(&store)[0]).unwrap().set_modified(old).unwrap();
    add(&store, vec![(young, &[3][..])]);

    let dropped = prune(&parses, |blob| *blob == kept, Duration::from_secs(60 * 60)).unwrap();

    assert_eq!(dropped, 1);
    let read = Signatures::open(&[store.clone()]).expect("a segment");
    assert_eq!(read.of(&kept), Some(vec![1]), "a blob a kept parse read");
    assert_eq!(read.of(&gone), None, "a blob no kept parse read, written past the grace");
    assert_eq!(read.of(&young), Some(vec![3]), "a blob written within the grace, whose root may not be published yet");
    // The store written again is as old as the oldest it replaced, as the parse store is.
    assert_eq!(prune(&parses, |blob| [kept, young].contains(blob), Duration::from_secs(60 * 60)).unwrap(), 0, "nothing more goes");
}

#[test]
fn a_store_an_append_wrote_as_one_is_as_old_as_its_oldest_blob_when_a_prune_reads_it() {
    let parses = parses("compacted-prune");
    let store = beside(&parses).unwrap();
    let blobs: Vec<Oid> = (0..SEGMENTS as u8).map(|at| [at; 20]).collect();
    for (at, blob) in blobs.iter().enumerate() {
        add(&store, vec![(*blob, &[at as u32][..])]);
    }
    let old = SystemTime::now() - Duration::from_secs(2 * 24 * 60 * 60);
    for segment in segments(&store) {
        std::fs::File::options().write(true).open(&segment).unwrap().set_modified(old).unwrap();
    }
    // One more append writes every blob into one segment.
    add(&store, vec![([0xee; 20], &[7][..])]);
    assert_eq!(segments(&store).len(), 1);

    let dropped = prune(&parses, |_| false, Duration::from_secs(60 * 60)).unwrap();

    assert_eq!(dropped, SEGMENTS + 1, "blobs signed two days ago, and the one written into their segment, are past the grace");
}

#[test]
fn a_segment_whose_counts_its_bytes_cannot_hold_is_no_segment() {
    let store = beside(&parses("damaged")).unwrap();
    add(&store, vec![([0x11; 20], &[1, 2][..]), ([0x22; 20], &[3][..])]);
    let segment = segments(&store).remove(0);
    let whole = std::fs::read(&segment).unwrap();

    let mut counted = whole.clone();
    counted[8..12].copy_from_slice(&u32::MAX.to_le_bytes());
    std::fs::write(&segment, &counted).unwrap();
    assert!(Signatures::open(&[store.clone()]).is_none(), "a count past the file's length");

    let mut descending = whole.clone();
    let ends = 12 + 2 * 20;
    descending[ends..ends + 4].copy_from_slice(&3u32.to_le_bytes());
    descending[ends + 4..ends + 8].copy_from_slice(&2u32.to_le_bytes());
    std::fs::write(&segment, &descending).unwrap();
    assert!(Signatures::open(&[store.clone()]).is_none(), "ends that do not ascend");

    std::fs::write(&segment, &whole[..whole.len() - 4]).unwrap();
    assert!(Signatures::open(&[store]).is_none(), "words cut short");
}

#[test]
fn streamed_signature_is_independent_of_chunk_boundaries() {
    let bytes = b"ab_cd-ef\nOther Thing\n\xffXYZ012345";
    let expected = signature(bytes);
    for size in 1..=bytes.len() {
        let mut streamed = super::Signature::new();
        for chunk in bytes.chunks(size) { streamed.saw(chunk); }
        assert_eq!(streamed.finish(), expected, "chunk size {size}");
    }
}
