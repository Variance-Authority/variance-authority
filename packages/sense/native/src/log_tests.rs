//! A publish lands where `openImmutableLog` looks for it, and a compaction
//! removes only what its manifest stopped naming.

use super::{publish, LogSegment};
use sha2::{Digest, Sha256};

#[test]
fn segments_land_under_their_digest_and_the_manifest_names_them() {
    let directory = std::env::temp_dir().join(format!("va-log-{}", std::process::id()));
    std::fs::create_dir_all(&directory).unwrap();
    let path = directory.join("index.bin");
    let path = path.to_str().unwrap();
    publish(path, &[], &[b"one", b"second"], &[]).unwrap();
    let manifest = std::fs::read(path).unwrap();
    assert_eq!(&manifest[..8], b"VAIDXLSM");
    let length = u32::from_le_bytes(manifest[8..12].try_into().unwrap()) as usize;
    assert_eq!(length, manifest.len() - 12);
    let digest = crate::digest::of_sha256(Sha256::digest(b"one").as_slice());
    let json = std::str::from_utf8(&manifest[12..]).unwrap();
    assert_eq!(
        json,
        format!(
            r#"{{"format":"variance-authority-immutable-log","version":1,"segments":[{{"digest":"{digest}","length":3}},{{"digest":"{}","length":6}}],"generation":1}}"#,
            crate::digest::of_sha256(Sha256::digest(b"second").as_slice())
        )
    );
    let segment = format!("{path}.segments/{}.bin", digest.replacen(':', "-", 1));
    assert_eq!(std::fs::read(segment).unwrap(), b"one");
    let left: Vec<_> = std::fs::read_dir(format!("{path}.segments")).unwrap().flatten().collect();
    assert_eq!(left.len(), 2, "no scratch file is left behind");
    std::fs::remove_dir_all(directory).unwrap();
}

#[test]
fn a_publish_that_fails_leaves_no_scratch_file() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("index.bin");
    let path = path.to_str().unwrap();
    // The segment's name is a directory that is not empty, so its scratch file
    // is written whole and the rename onto that name fails.
    let name = format!("{path}.segments/{}.bin", named(b"one").digest.replacen(':', "-", 1));
    std::fs::create_dir_all(format!("{name}/occupied")).unwrap();
    assert!(publish(path, &[], &[b"one"], &[]).is_err());
    let scratch = |entry: &std::fs::DirEntry| entry.file_name().to_string_lossy().ends_with(".tmp");
    let left: Vec<_> = std::fs::read_dir(root.path())
        .unwrap()
        .chain(std::fs::read_dir(format!("{path}.segments")).unwrap())
        .flatten()
        .filter(scratch)
        .collect();
    assert!(left.is_empty(), "scratch files left: {left:?}");
}

fn named(bytes: &[u8]) -> LogSegment {
    LogSegment {
        digest: crate::digest::of_sha256(Sha256::digest(bytes).as_slice()),
        length: bytes.len() as i64,
    }
}

fn segments_named(path: &str) -> Vec<String> {
    let manifest = std::fs::read(path).unwrap();
    let json: serde_json::Value = serde_json::from_slice(&manifest[12..]).unwrap();
    json["segments"].as_array().unwrap().iter().map(|segment| segment["digest"].as_str().unwrap().to_owned()).collect()
}

#[test]
fn an_append_keeps_the_chain_and_a_compaction_removes_what_it_replaced() {
    let directory = std::env::temp_dir().join(format!("va-log-chain-{}", std::process::id()));
    std::fs::create_dir_all(&directory).unwrap();
    let path = directory.join("index.bin");
    let path = path.to_str().unwrap();
    let file = |bytes: &[u8]| format!("{path}.segments/{}.bin", named(bytes).digest.replacen(':', "-", 1));

    publish(path, &[], &[b"one"], &[]).unwrap();
    publish(path, &[named(b"one")], &[b"two"], &[]).unwrap();
    assert_eq!(segments_named(path), [named(b"one").digest, named(b"two").digest]);

    // The whole keeps `one` as its first layer, so only `two` goes.
    publish(path, &[], &[b"one", b"whole"], &[named(b"one"), named(b"two")]).unwrap();
    assert_eq!(segments_named(path), [named(b"one").digest, named(b"whole").digest]);
    assert!(std::path::Path::new(&file(b"one")).exists());
    assert!(!std::path::Path::new(&file(b"two")).exists());
    assert!(std::path::Path::new(&file(b"whole")).exists());
    std::fs::remove_dir_all(directory).unwrap();
}

#[test]
fn metadata_only_writes_preserve_publication_identity_but_not_writer_identity() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("source.bin");
    let path = path.to_str().unwrap();
    publish(path, &[], &[b"facts and old listing"], &[]).unwrap();
    let before = std::fs::read(path).unwrap();
    let identity = crate::index_chain::content_identity(&before);
    assert!(super::written_same_content(path, &before, &[], &[b"facts and new listing"], &[named(b"facts and old listing")], 0).unwrap());
    let after = std::fs::read(path).unwrap();
    assert_ne!(before, after, "writer comparisons still detect the new generation");
    assert_eq!(crate::index_chain::content_identity(&after), identity);
    assert!(!super::written_same_content(path, &before, &[], &[b"stale writer"], &[], 0).unwrap());
    publish(path, &[], &[b"different source facts"], &[named(b"facts and new listing")]).unwrap();
    assert_ne!(crate::index_chain::content_identity(&std::fs::read(path).unwrap()), identity);
}

#[test]
fn legacy_manifest_identity_is_supported_but_a_malformed_preserved_identity_is_refused() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("legacy.bin");
    publish(path.to_str().unwrap(), &[], &[b"legacy facts"], &[]).unwrap();
    let bytes = std::fs::read(path).unwrap();
    assert_eq!(crate::index_chain::content_identity(&bytes), Some(crate::help_store::graph_digest(&bytes)));
    let mut manifest: serde_json::Value = serde_json::from_slice(&bytes[12..]).unwrap();
    manifest["content"] = serde_json::json!("not-a-source-identity");
    let json = serde_json::to_vec(&manifest).unwrap();
    let mut malformed = b"VAIDXLSM".to_vec();
    malformed.extend((json.len() as u32).to_le_bytes());
    malformed.extend(json);
    assert_eq!(crate::index_chain::content_identity(&malformed), None, "a refused manifest never becomes a different identity");
}

#[test]
fn publication_digest_checks_hold_the_same_writer_lock_and_refuse_a_moved_manifest() {
    let directory = std::env::temp_dir().join(format!("va-log-publication-lock-{}", std::process::id()));
    std::fs::create_dir_all(&directory).unwrap();
    let path = directory.join("source.bin");
    let path = path.to_str().unwrap();
    publish(path, &[], &[b"source"], &[]).unwrap();
    let digest = crate::help_store::graph_digest(&std::fs::read(path).unwrap());
    let held = super::Locked::at(path, super::Over::Digest(&digest)).unwrap().unwrap();
    let other = std::fs::File::options().write(true).open(format!("{path}.lock")).unwrap();
    assert!(matches!(other.try_lock(), Err(std::fs::TryLockError::WouldBlock)));
    drop(held);
    // Waits: a child another test is starting holds a copy of the lock's file until it execs.
    other.lock().unwrap();
    drop(other);
    publish(path, &[], &[b"different source"], &[]).unwrap();
    assert!(super::Locked::at(path, super::Over::Digest(&digest)).unwrap().is_none());
    // Refusal must release the lock too.
    let other = std::fs::File::options().write(true).open(format!("{path}.lock")).unwrap();
    other.lock().unwrap();
    drop(other);
    std::fs::remove_dir_all(directory).unwrap();
}

#[test]
fn a_segment_already_under_its_digest_is_kept_where_a_reader_may_have_it_mapped() {
    use std::os::unix::fs::MetadataExt;
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("index.bin");
    let path = path.to_str().unwrap();
    let file = format!("{path}.segments/{}.bin", named(b"one").digest.replacen(':', "-", 1));
    publish(path, &[], &[b"one"], &[]).unwrap();
    let first = std::fs::metadata(&file).unwrap().ino();
    // Kept, it is written as of now, as a renamed one was: a store prunes by that time.
    let old = std::time::SystemTime::now() - std::time::Duration::from_secs(86_400);
    std::fs::File::options().write(true).open(&file).unwrap().set_modified(old).unwrap();
    // A reader on Windows that maps `one` refuses a rename onto it.
    publish(path, &[], &[b"one", b"two"], &[]).unwrap();
    assert_eq!(std::fs::metadata(&file).unwrap().ino(), first, "the published file is not replaced");
    assert!(std::fs::metadata(&file).unwrap().modified().unwrap() > old, "the kept file is written as of now");
    assert_eq!(segments_named(path), [named(b"one").digest, named(b"two").digest]);
}

/// A segment under its digest that holds other bytes of its length is damaged,
/// and a publish of that digest writes it again: an update that found it
/// damaged heals it so.
#[test]
fn a_segment_under_its_digest_with_other_bytes_is_written_again() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("index.bin");
    let path = path.to_str().unwrap();
    let file = format!("{path}.segments/{}.bin", named(b"one").digest.replacen(':', "-", 1));
    publish(path, &[], &[b"one"], &[]).unwrap();
    std::fs::write(&file, b"two").unwrap();
    publish(path, &[], &[b"one"], &[]).unwrap();
    assert_eq!(std::fs::read(&file).unwrap(), b"one");
}

/// A kept segment is written as of now or not kept: one whose time cannot be
/// set, as a read-only file's cannot through a handle to write, is written
/// again as it was before, so a store does not prune it as old.
#[test]
fn a_segment_whose_time_cannot_be_set_is_written_again() {
    use std::os::unix::fs::PermissionsExt;
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("index.bin");
    let path = path.to_str().unwrap();
    let file = format!("{path}.segments/{}.bin", named(b"one").digest.replacen(':', "-", 1));
    publish(path, &[], &[b"one"], &[]).unwrap();
    let old = std::time::SystemTime::now() - std::time::Duration::from_secs(86_400);
    std::fs::File::options().write(true).open(&file).unwrap().set_modified(old).unwrap();
    std::fs::set_permissions(&file, std::fs::Permissions::from_mode(0o444)).unwrap();
    publish(path, &[], &[b"one"], &[]).unwrap();
    assert!(std::fs::metadata(&file).unwrap().modified().unwrap() > old, "the segment is written as of now");
    assert_eq!(std::fs::read(&file).unwrap(), b"one");
}

/// A segment already held costs no write of its bytes, not even to a scratch
/// file that is then dropped: no entry comes or goes in its directory.
#[test]
fn a_segment_already_held_is_not_written_to_a_scratch_file() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("index.bin");
    let path = path.to_str().unwrap();
    publish(path, &[], &[b"one"], &[]).unwrap();
    let segments = format!("{path}.segments");
    let old = std::time::SystemTime::now() - std::time::Duration::from_secs(86_400);
    std::fs::File::open(&segments).unwrap().set_modified(old).unwrap();
    publish(path, &[], &[b"one"], &[]).unwrap();
    assert_eq!(std::fs::metadata(&segments).unwrap().modified().unwrap(), old, "no entry came or went in the segments directory");
}
