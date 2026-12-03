//! A name asked of `ask grep` in any notation, or a letter off: what it asks
//! of a file's signature (`grep_signatures.rs`, which folds), and the matcher
//! the reader (`help_grep.rs`) finds its lines with.
//!
//! A word of five letters or more also matches one edit off — a letter
//! changed, dropped or added, or two neighbours swapped — where in a shorter
//! word one edit is most of it. A line's identifiers run together folded, so a
//! name written across two of them still reads whole.
//!
//! A file that cannot hold a word folded misses one of its runs; one that
//! cannot hold it an edit off misses a run of each half, the halves split
//! around the middle letter: one edit lands in at most one of them, a swap
//! across the split too, because the letter between them is in neither
//! (pigeonhole). It also misses more than four of the word's runs, since an
//! edit spoils at most three runs and a swap four (the q-gram lemma). A word
//! under three letters asks nothing.

// compass: variance-authority.report.agent-surface

use grep_matcher::{LineMatchKind, LineTerminator, Match, Matcher, NoCaptures, NoError};
use memchr::memmem;

use crate::grep_signatures::{fold, holds};

/// The shortest word matched one edit off.
pub(crate) const LOOSE_FROM: usize = 5;

/// Bytes of text the matcher folds at first, before each next block twice the last.
const FIRST_BLOCK: usize = 4096;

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
    /// The pieces of the longest word: every line that holds the name holds one of them as written.
    anchors: Vec<memmem::Finder<'static>>,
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
        let anchors = words.iter().max_by_key(|word| word.text.len())?.pieces().iter().map(|piece| memmem::Finder::new(piece).into_owned()).collect();
        Some(Folded { words, anchors })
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

    /// Whether a line the matcher found holds the name only with an edit.
    pub(crate) fn edited(&self, line: &[u8]) -> bool {
        !self.in_order(&fold(line), |_| 0)
    }

    /// The first line of `text` that holds every word in order, as its span
    /// with its terminator. The text is folded a block of lines at a time, each
    /// block twice the last: a line found early costs a small block, and a text
    /// that holds none is folded once.
    fn first_line(&self, text: &[u8]) -> Option<(usize, usize)> {
        let (mut start, mut block) = (0, FIRST_BLOCK);
        while start < text.len() {
            let cut = (start + block).min(text.len());
            let end = memchr::memchr(b'\n', &text[cut..]).map_or(text.len(), |at| cut + at + 1);
            let lines = &text[start..end];
            if let Some(line) = self.first_in(&fold(lines)) {
                let from = if line == 0 { 0 } else { memchr::memchr_iter(b'\n', lines).nth(line - 1)? + 1 };
                let to = memchr::memchr(b'\n', &lines[from..]).map_or(lines.len(), |at| from + at + 1);
                return Some((start + from, start + to));
            }
            start = end;
            block = block.saturating_mul(2);
        }
        None
    }

    /// The first line of `folded`, numbered from zero, that holds every word
    /// in order, as written or as many edits off as each may be: only a line
    /// an anchor is found on is matched, and only once, at its first anchor.
    fn first_in(&self, folded: &[u8]) -> Option<usize> {
        let mut found: Vec<usize> = self.anchors.iter().flat_map(|anchor| anchor.find_iter(folded)).collect();
        found.sort_unstable();
        // Where the last line checked ends: an anchor before it is on that line, so a line costs its length once.
        let mut checked = 0;
        for at in found {
            if at < checked {
                continue;
            }
            let from = memchr::memrchr(b'\n', &folded[..at]).map_or(0, |end| end + 1);
            let to = memchr::memchr(b'\n', &folded[at..]).map_or(folded.len(), |end| at + end);
            let line = &folded[from..to];
            // As written first: a find costs less than the table, and most lines an anchor is on hold the name as written.
            if self.in_order(line, |_| 0) || self.in_order(line, |word| word.edits) {
                return Some(memchr::memchr_iter(b'\n', &folded[..from]).count());
            }
            checked = to;
        }
        None
    }

    /// Whether `line` holds every word in order, each at most `edits` of it off.
    fn in_order(&self, line: &[u8], edits: impl Fn(&Word) -> usize) -> bool {
        let mut from = 0;
        self.words.iter().all(|word| {
            match nearest_end(&word.text, &line[from..], edits(word)) {
                Some(end) => {
                    from += end;
                    true
                }
                None => false,
            }
        })
    }
}

/// The name as ripgrep's searcher asks a matcher: a line at a time, each
/// line found confirmed, so the searcher keeps its own binary detection, BOM
/// sniffing and line numbers.
impl Matcher for Folded {
    type Captures = NoCaptures;
    type Error = NoError;

    fn find_at(&self, haystack: &[u8], at: usize) -> Result<Option<Match>, NoError> {
        Ok(self.first_line(&haystack[at..]).map(|(start, end)| Match::new(at + start, at + end)))
    }

    fn new_captures(&self) -> Result<NoCaptures, NoError> {
        Ok(NoCaptures::new())
    }

    fn line_terminator(&self) -> Option<LineTerminator> {
        Some(LineTerminator::byte(b'\n'))
    }

    fn find_candidate_line(&self, haystack: &[u8]) -> Result<Option<LineMatchKind>, NoError> {
        Ok(self.first_line(haystack).map(|(start, _)| LineMatchKind::Confirmed(start)))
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
