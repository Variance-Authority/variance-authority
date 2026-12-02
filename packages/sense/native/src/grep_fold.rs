//! A name asked of `ask grep` in any notation, or a letter off: folding, a
//! file's signature, and the matcher.
//!
//! Folding keeps a line's ASCII letters, lowercased, and its digits, and
//! drops every other byte but the line break: `LoadUser`, `load_user` and
//! `LOAD-USER` all fold to `loaduser`, and a line's identifiers run together,
//! so a name written across two of them still reads whole. A word of five
//! letters or more also matches one edit off — a letter changed, dropped or
//! added, or two neighbours swapped — where in a shorter word one edit is most
//! of it.
//!
//! A file's signature is a Bloom filter over the distinct three-letter runs
//! of its folded lines: four bits a run, two probes a run from one mixed
//! hash, in whole 32-bit words. A run never crosses a line break, so a word
//! one line holds puts every run of it in. A file that cannot hold a word
//! folded misses one of its runs; one that cannot hold it an edit off misses
//! a run of each half, the halves split around the middle letter: one edit
//! lands in at most one of them, a swap across the split too, because the
//! letter between them is in neither (pigeonhole). It also misses more than
//! four of the word's runs, since an edit spoils at most three runs and a swap
//! four (the q-gram lemma). A word under three letters asks nothing. The
//! signature only ever says no: a file it passes is read and matched, and so
//! is one it does not cover.

// compass: variance-authority.report.agent-surface

use memchr::memmem;

/// Bits of signature a distinct run costs.
const BITS_PER_RUN: usize = 4;

/// The shortest word matched one edit off.
pub(crate) const LOOSE_FROM: usize = 5;

/// What folding keeps of each byte: a letter lowercased, a digit, a line break; zero for the rest.
const KEPT: [u8; 256] = {
    let mut table = [0u8; 256];
    let mut byte = 0;
    while byte < 256 {
        table[byte] = match byte as u8 {
            letter @ b'A'..=b'Z' => letter + 32,
            kept @ (b'a'..=b'z' | b'0'..=b'9' | b'\n') => kept,
            _ => 0,
        };
        byte += 1;
    }
    table
};

/// `bytes` folded: letters lowercased, digits, and every line break, so line `n` of the fold is line `n` of the text.
pub(crate) fn fold(bytes: &[u8]) -> Vec<u8> {
    let mut folded = Vec::with_capacity(bytes.len() / 2);
    folded.extend(bytes.iter().map(|&byte| KEPT[byte as usize]).filter(|&kept| kept != 0));
    folded
}

/// The bytes a run is made of: a digit or a letter, folded.
const PLACES: usize = 36;

/// Every run there can be.
const RUNS: usize = PLACES * PLACES * PLACES;

/// A folded digit's or letter's place among [`PLACES`].
fn place(kept: u8) -> usize {
    if kept >= b'a' {
        (kept - b'a') as usize + 10
    } else {
        (kept - b'0') as usize
    }
}

/// A run of three folded bytes, as one key below [`RUNS`].
fn run(three: &[u8]) -> u32 {
    ((place(three[0]) * PLACES + place(three[1])) * PLACES + place(three[2])) as u32
}

/// The two bits of `bits` a run sets and asks for (SplitMix64's finalizer, then double hashing).
fn probes(run: u32, bits: usize) -> [usize; 2] {
    let mut hash = (run as u64).wrapping_add(0x9e37_79b9_7f4a_7c15);
    hash = (hash ^ (hash >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    hash = (hash ^ (hash >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
    hash ^= hash >> 31;
    let (first, step) = (hash as u32 as usize, (hash >> 32) as usize | 1);
    [first % bits, first.wrapping_add(step) % bits]
}

/// The signature of a file's `bytes`: no words when its lines hold no run.
pub(crate) fn signature(bytes: &[u8]) -> Vec<u32> {
    // The runs the lines hold, each once, read in one pass over the bytes: the
    // key rolls the last three places in, and a line break starts a run again.
    let mut held = [0u64; RUNS.div_ceil(64)];
    let (mut distinct, mut key, mut length) = (0, 0, 0);
    for &byte in bytes {
        match KEPT[byte as usize] {
            0 => {}
            b'\n' => length = 0,
            kept => {
                key = (key * PLACES + place(kept)) % RUNS;
                length += 1;
                if length >= 3 {
                    let (word, bit) = (key / 64, 1u64 << (key % 64));
                    distinct += usize::from(held[word] & bit == 0);
                    held[word] |= bit;
                }
            }
        }
    }
    let mut words = vec![0u32; (distinct * BITS_PER_RUN).div_ceil(32)];
    let bits = words.len() * 32;
    for (at, &each) in held.iter().enumerate() {
        let mut rest = each;
        while rest != 0 {
            let key = at * 64 + rest.trailing_zeros() as usize;
            rest &= rest - 1;
            for bit in probes(key as u32, bits) {
                words[bit / 32] |= 1 << (bit % 32);
            }
        }
    }
    words
}

/// Whether `signature` may hold the run `three`.
fn holds(signature: &[u32], three: &[u8]) -> bool {
    let bits = signature.len() * 32;
    bits != 0 && probes(run(three), bits).iter().all(|&bit| signature[bit / 32] & (1 << (bit % 32)) != 0)
}

/// Whether `signature` may hold every run of `piece`; a piece under three letters asks nothing.
fn may_hold(signature: &[u32], piece: &[u8]) -> bool {
    piece.windows(3).all(|three| holds(signature, three))
}

/// Runs a single edit spoils at most: a swap of neighbours, which four runs span.
const SPOILED: usize = 4;

/// One word of a name, folded, and the edits it may be off by.
#[derive(Debug)]
struct Word {
    text: Vec<u8>,
    edits: usize,
}

impl Word {
    /// The parts of the word one of which a line holding it, as many edits off as it may be, holds as written.
    fn pieces(&self) -> Vec<&[u8]> {
        if self.edits == 0 {
            return vec![&self.text];
        }
        let half = self.text.len() / 2;
        vec![&self.text[..half], &self.text[half + 1..]]
    }
}

/// A name, asked as its words in order on a line, each folded.
#[derive(Debug)]
pub(crate) struct Folded {
    words: Vec<Word>,
}

impl Folded {
    /// `query` as a name: its words split at spaces, each folded, and a word of
    /// five letters or more one edit off. `None` for a pattern — any byte but a
    /// letter, a digit, `_`, `-` or a space — or a query that folds to nothing.
    pub(crate) fn of(query: &str) -> Option<Folded> {
        if !query.bytes().all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-' | b' ')) {
            return None;
        }
        let words: Vec<Word> = query
            .split(' ')
            .map(|word| fold(word.as_bytes()))
            .filter(|text| !text.is_empty())
            .map(|text| Word { edits: usize::from(text.len() >= LOOSE_FROM), text })
            .collect();
        (!words.is_empty()).then_some(Folded { words })
    }

    /// Whether a signature can rule the name out: some word every piece of
    /// which holds a run. A word of five or six letters asked one edit off
    /// has a half under three letters, and no more runs than an edit spoils,
    /// so it asks nothing.
    pub(crate) fn asks(&self) -> bool {
        self.words.iter().any(|word| word.pieces().iter().all(|piece| piece.len() >= 3))
    }

    /// Whether a file signed `signature` may hold every word: all of a word's
    /// runs, or for a word one edit off, all of one half's and all but
    /// [`SPOILED`] of the word's.
    pub(crate) fn passes(&self, signature: &[u32]) -> bool {
        self.words.iter().all(|word| {
            let kept = word.text.len().saturating_sub(2).saturating_sub(SPOILED * word.edits);
            word.pieces().iter().any(|piece| may_hold(signature, piece))
                && (word.edits == 0 || word.text.windows(3).filter(|three| holds(signature, three)).count() >= kept)
        })
    }

    /// Each line of `bytes` that holds every word in order, numbered from one,
    /// with whether it holds them only with an edit.
    pub(crate) fn lines(&self, bytes: &[u8]) -> Vec<(u32, bool)> {
        let folded = fold(bytes);
        let breaks: Vec<usize> = memchr::memchr_iter(b'\n', &folded).collect();
        // The longest word anchors: every line that holds it holds one of its pieces as written.
        let anchor = self.words.iter().max_by_key(|word| word.text.len()).expect("a name has a word");
        let mut candidates: Vec<usize> = anchor
            .pieces()
            .iter()
            .flat_map(|piece| memmem::find_iter(&folded, piece).map(|at| breaks.partition_point(|&end| end < at)).collect::<Vec<_>>())
            .collect();
        candidates.sort_unstable();
        candidates.dedup();
        candidates
            .into_iter()
            .filter_map(|line| {
                let start = if line == 0 { 0 } else { breaks[line - 1] + 1 };
                let end = breaks.get(line).copied().unwrap_or(folded.len());
                let text = &folded[start..end];
                let edited = if self.in_order(text, false) { false } else { self.in_order(text, true).then_some(true)? };
                Some((line as u32 + 1, edited))
            })
            .collect()
    }

    /// Whether `line` holds every word in order, each as written or, when `loose`, as many edits off as it may be.
    fn in_order(&self, line: &[u8], loose: bool) -> bool {
        let mut from = 0;
        self.words.iter().all(|word| {
            let edits = if loose { word.edits } else { 0 };
            match nearest_end(&word.text, &line[from..], edits) {
                Some(end) => {
                    from += end;
                    true
                }
                None => false,
            }
        })
    }
}

/// The first place in `text` where a part of it ending there is at most
/// `edits` off `word` — a letter changed, dropped or added, or two neighbours
/// swapped, each one edit — as an end offset. The earliest end leaves the most
/// line to the words after it. By the table, a column of `word` at a time,
/// over the lines a piece of the word was found on alone.
pub(crate) fn nearest_end(word: &[u8], text: &[u8], edits: usize) -> Option<usize> {
    if edits == 0 {
        return memmem::find(text, word).map(|at| at + word.len());
    }
    let rows = word.len() + 1;
    // Three columns: the one two back, for a swap; the last; and this one.
    // A part may start anywhere, so the row of no letters costs nothing in any column.
    let mut before = vec![0usize; rows];
    let mut previous: Vec<usize> = (0..rows).collect();
    let mut current = vec![0usize; rows];
    if previous[word.len()] <= edits {
        return Some(0);
    }
    for column in 1..=text.len() {
        let letter = text[column - 1];
        current[0] = 0;
        for row in 1..rows {
            let changed = previous[row - 1] + usize::from(word[row - 1] != letter);
            let mut best = changed.min(previous[row] + 1).min(current[row - 1] + 1);
            if row > 1 && column > 1 && word[row - 1] == text[column - 2] && word[row - 2] == letter {
                best = best.min(before[row - 2] + 1);
            }
            current[row] = best;
        }
        if current[word.len()] <= edits {
            return Some(column);
        }
        std::mem::swap(&mut before, &mut previous);
        std::mem::swap(&mut previous, &mut current);
    }
    None
}

#[cfg(test)]
#[path = "grep_fold_tests.rs"]
mod tests;
