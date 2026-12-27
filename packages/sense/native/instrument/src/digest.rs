//! This project's digest, taken natively.
//!
//! `v1:` and the first thirty-two hex characters of a SHA-256, which is what
//! `@variance-authority/core/format` hands out and what every stored digest in
//! an index already is. The prefix and the truncation are that package's to
//! decide and are reproduced here rather than reinvented: a second place
//! choosing either is a digest domain that splits without anybody noticing.

use sha2::{Digest, Sha256};

const PREFIX: &str = "v1";
const HEX_LENGTH: usize = 32;

/// A string's digest, in the shape every other digest in the system has.
pub fn of_string(input: &str) -> String {
    of_sha256(Sha256::digest(input.as_bytes()).as_slice())
}

/// The digest of a text decoded from a file's bytes, none where it holds U+FFFD: bytes that are not
/// UTF-8 all read as that, so such a text can equal another it is not.
pub fn of_decoded(text: &str) -> Option<String> {
    (!text.contains('\u{FFFD}')).then(|| of_string(text))
}

/// A SHA-256 some other pass already computed, given this project's identity.
pub fn of_sha256(hashed: &[u8]) -> String {
    let mut out = String::with_capacity(PREFIX.len() + 1 + HEX_LENGTH);
    out.push_str(PREFIX);
    out.push(':');
    for byte in &hashed[..HEX_LENGTH / 2] {
        out.push_str(HEX[(byte >> 4) as usize]);
        out.push_str(HEX[(byte & 0x0f) as usize]);
    }

    out
}

/// The digest whose hex a file is named by. None for a name that is not one digest's hex.
pub fn of_hex(name: &str) -> Option<String> {
    let hex = name.len() == HEX_LENGTH && name.bytes().all(|byte| matches!(byte, b'0'..=b'9' | b'a'..=b'f'));
    hex.then(|| format!("{PREFIX}:{name}"))
}

/// Every digest `bytes` spell, wherever they spell it.
pub fn spelled_in(bytes: &[u8]) -> impl Iterator<Item = &str> {
    let length = PREFIX.len() + 1 + HEX_LENGTH;
    memchr::memmem::find_iter(bytes, PREFIX).filter_map(move |at| {
        let spelled = std::str::from_utf8(bytes.get(at..at + length)?).ok()?;
        let hex = spelled[PREFIX.len()..].strip_prefix(':')?;
        of_hex(hex).is_some().then_some(spelled)
    })
}

const HEX: [&str; 16] = [
    "0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "a", "b", "c", "d", "e", "f",
];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_the_shape_the_index_stores() {
        // sha256("") = e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855
        assert_eq!(of_string(""), "v1:e3b0c44298fc1c149afbf4c8996fb924");
    }

    #[test]
    fn names_a_digest_by_its_hex_and_nothing_else_by_any_other_name() {
        let digest = of_string("");
        let hex = digest.strip_prefix("v1:").unwrap();
        assert_eq!(of_hex(hex), Some(digest.clone()));
        assert_eq!(of_hex(&format!("{hex}.tmp-1-2")), None);
        assert_eq!(of_hex(&hex[1..]), None);
        assert_eq!(of_hex(&hex.to_uppercase()), None);
    }

    #[test]
    fn finds_each_digest_some_bytes_spell_and_nothing_cut_short() {
        let [one, two] = ["one", "two"].map(of_string);
        let bytes = [b"\xff{\"v1\":\"", one.as_bytes(), two.as_bytes(), b"\xff", &two.as_bytes()[..34]].concat();
        assert_eq!(spelled_in(&bytes).collect::<Vec<_>>(), [&one, &two]);
    }
}
