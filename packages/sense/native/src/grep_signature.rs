//! A file's signature: which three-letter runs of its folded text it holds, as
//! a Bloom filter, so a search can drop a file that cannot hold a name before
//! it reads the file — what ugrep-indexer keeps per directory, kept here per
//! blob.
//!
//! Text is folded as a name is read in any notation: each identifier — a run
//! of letters, digits, `_`, `-` and `$` — loses its separators and its case,
//! so `load_user_by_id`, `loadUserById` and `LOAD-USER-BY-ID` all fold to
//! `loaduserbyid`. Identifiers stay apart: no run crosses from one to the next.
//!
//! The filter answers "cannot hold" exactly and "may hold" loosely: a file it
//! passes is read and matched, and one it drops never held the query within
//! the asked edits. A string of `m` letters one edit off another shares at
//! least `m - 2 - 3` of its `m - 2` runs of three (the q-gram lemma).

// compass: variance-authority.report.agent-surface

/// Letters per run.
const Q: usize = 3;
/// Filter bits per distinct run: a few false passes in a hundred at two probes.
const BITS_PER_GRAM: usize = 8;

/// Whether `byte` continues an identifier.
fn joins(byte: u8) -> bool {
    byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-' | b'$')
}

/// Each identifier of `text`, folded: lowercase letters and digits only. One
/// that folds to nothing is left out.
pub(crate) fn folded_identifiers(text: &[u8]) -> impl Iterator<Item = Vec<u8>> + '_ {
    text.split(|&byte| !joins(byte))
        .map(|run| run.iter().filter(|byte| byte.is_ascii_alphanumeric()).map(u8::to_ascii_lowercase).collect::<Vec<u8>>())
        .filter(|folded| !folded.is_empty())
}

/// A query folded as one identifier, whatever it writes between its words.
pub(crate) fn folded_query(query: &str) -> Vec<u8> {
    query.bytes().filter(u8::is_ascii_alphanumeric).map(|byte| byte.to_ascii_lowercase()).collect()
}

/// A run of three folded bytes as one number.
fn gram(run: &[u8]) -> u32 {
    u32::from(run[0]) << 16 | u32::from(run[1]) << 8 | u32::from(run[2])
}

/// Two probe positions for one run, from one mixed hash.
fn probes(gram: u32, bits: usize) -> [usize; 2] {
    let mut hash = u64::from(gram).wrapping_add(0x9e37_79b9_7f4a_7c15);
    hash = (hash ^ (hash >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    hash = (hash ^ (hash >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
    hash ^= hash >> 31;
    let (first, step) = (hash as u32 as usize, (hash >> 32) as usize | 1);
    [first % bits, first.wrapping_add(step) % bits]
}

/// The distinct runs of three of every identifier in `text`.
fn grams_of(text: &[u8]) -> Vec<u32> {
    let mut grams: Vec<u32> = folded_identifiers(text).flat_map(|folded| folded.windows(Q).map(gram).collect::<Vec<_>>()).collect();
    grams.sort_unstable();
    grams.dedup();
    grams
}

/// One file's filter: its bits, sized by how many distinct runs it holds.
#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct Signature(pub(crate) Vec<u64>);

impl Signature {
    /// The signature of a file holding `text`.
    pub(crate) fn of(text: &[u8]) -> Self {
        let grams = grams_of(text);
        let words = (grams.len() * BITS_PER_GRAM).div_ceil(64).max(1).next_power_of_two();
        let mut bits = vec![0u64; words];
        for gram in grams {
            for probe in probes(gram, words * 64) {
                bits[probe / 64] |= 1 << (probe % 64);
            }
        }
        Signature(bits)
    }

    fn holds(&self, gram: u32) -> bool {
        let bits = self.0.len() * 64;
        bits > 0 && probes(gram, bits).iter().all(|&probe| self.0[probe / 64] & (1 << (probe % 64)) != 0)
    }
}

/// What a search asks of a signature: the folded query's runs and how many a
/// file must hold.
pub(crate) struct Asked {
    grams: Vec<u32>,
    need: usize,
}

impl Asked {
    /// `query` folded, held exactly (`edits` 0) or that many characters off. A
    /// query too short to keep a run asks nothing: every file passes.
    pub(crate) fn new(query: &str, edits: usize) -> Self {
        let mut grams: Vec<u32> = folded_query(query).windows(Q).map(gram).collect();
        // A run the query repeats is one bit, and one edit unmakes at most `Q` distinct runs.
        grams.sort_unstable();
        grams.dedup();
        Asked { need: grams.len().saturating_sub(edits * Q), grams }
    }

    /// Whether a file with `signature` may hold the query.
    pub(crate) fn passes(&self, signature: &Signature) -> bool {
        if self.need == 0 { return true }
        let mut held = 0;
        for (at, &gram) in self.grams.iter().enumerate() {
            if signature.holds(gram) { held += 1 }
            if held >= self.need { return true }
            if held + (self.grams.len() - at - 1) < self.need { return false }
        }
        false
    }
}

#[cfg(test)]
#[path = "grep_signature_tests.rs"]
mod tests;
