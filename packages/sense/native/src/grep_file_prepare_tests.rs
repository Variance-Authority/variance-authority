use super::*;
use crate::grep_signatures::holds;

#[test]
fn streamed_text_keeps_runs_across_buffers_and_binary_rows_are_empty() {
    let root = tempfile::tempdir().unwrap();
    let text = root.path().join("text.json");
    let mut bytes = vec![b'x'; 64 * 1024 + 2];
    bytes.extend_from_slice(b"NEEDLE");
    std::fs::write(&text, &bytes).unwrap();
    let signed = raw_signature(&text).unwrap();
    for three in b"needle".windows(3) { assert!(holds(&signed, three)); }
    bytes.push(0);
    std::fs::write(&text, &bytes).unwrap();
    assert!(raw_signature(&text).unwrap().is_empty(), "a late NUL clears even earlier matching text");
}

#[test]
fn utf16_boms_are_not_treated_as_binary_nuls_and_links_are_unproven() {
    let root = tempfile::tempdir().unwrap();
    let text = root.path().join("utf16.txt");
    let mut bytes = vec![0xff, 0xfe];
    for unit in "NEEDLE\n".encode_utf16() { bytes.extend(unit.to_le_bytes()); }
    std::fs::write(&text, &bytes).unwrap();
    let signed = raw_signature(&text).unwrap();
    for three in b"needle".windows(3) { assert!(holds(&signed, three)); }
    let link = root.path().join("link.txt");
    std::os::unix::fs::symlink(&text, &link).unwrap();
    assert!(raw_signature(&link).is_none());
}
