//! The grep filter experiment's corpus, queries and ground truth, as
//! `grep_experiment.md` freezes them. A measurement, run by hand.

// compass: variance-authority.report.agent-surface

use std::collections::HashSet;
use std::path::Path;
use std::process::Command;

use rayon::prelude::*;

#[path = "grep_experiment_run.rs"]
mod run;

/// One file of a corpus: its path, its directory's number, and its text.
pub(crate) struct File {
    pub(crate) path: String,
    pub(crate) dir: usize,
    pub(crate) text: Vec<u8>,
}

/// Every tracked file of at most 1 MiB with no NUL in its first 8 KiB.
pub(crate) fn corpus(root: &Path) -> (Vec<File>, usize) {
    let listed = Command::new("git").arg("-C").arg(root).args(["ls-files", "-z"]).output().expect("git ls-files");
    let paths: Vec<String> = listed.stdout.split(|&b| b == 0).filter(|p| !p.is_empty()).map(|p| String::from_utf8_lossy(p).into_owned()).collect();
    let read: Vec<Option<(String, Vec<u8>)>> = paths
        .par_iter()
        .map(|path| {
            let full = root.join(path);
            let meta = std::fs::symlink_metadata(&full).ok()?;
            if !meta.is_file() || meta.len() > 1 << 20 { return None }
            let text = std::fs::read(&full).ok()?;
            if text[..text.len().min(8192)].contains(&0) { return None }
            Some((path.clone(), text))
        })
        .collect();
    let mut dirs: Vec<String> = Vec::new();
    let mut files = Vec::new();
    for (path, text) in read.into_iter().flatten() {
        let dir = path.rsplit_once('/').map_or("", |(d, _)| d).to_string();
        let at = match dirs.last() { Some(last) if *last == dir => dirs.len() - 1, _ => { dirs.push(dir); dirs.len() - 1 } };
        files.push(File { path, dir: at, text });
    }
    // `ls-files` lists a directory's files together only when no subdirectory sorts between them; renumber by name.
    let mut names: Vec<&String> = dirs.iter().collect();
    names.sort();
    names.dedup();
    let number = |d: &String| names.binary_search(&d).unwrap();
    let renumbered: Vec<usize> = dirs.iter().map(number).collect();
    let count = names.len();
    for file in &mut files { file.dir = renumbered[file.dir] }
    (files, count)
}

/// Whether `byte` continues an identifier.
fn joins(byte: u8) -> bool {
    byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-' | b'$')
}

/// `text` folded: per line, its identifiers' letters and digits lowercased and
/// concatenated; lines kept apart by `\n`.
pub(crate) fn fold(text: &[u8]) -> Vec<u8> {
    let mut folded = Vec::with_capacity(text.len() / 2);
    for &byte in text {
        if byte == b'\n' { folded.push(b'\n'); continue }
        if !joins(byte) { continue }
        if byte.is_ascii_alphanumeric() { folded.push(byte.to_ascii_lowercase()) }
    }
    folded
}

/// An identifier's words: split at separators, at a lower-to-upper step, and
/// before the last capital of a run of capitals that a lowercase letter follows.
pub(crate) fn words_of(identifier: &[u8]) -> Vec<String> {
    let mut words: Vec<String> = Vec::new();
    for part in identifier.split(|b| !b.is_ascii_alphanumeric()).filter(|p| !p.is_empty()) {
        let mut start = 0;
        for at in 1..part.len() {
            let (before, here) = (part[at - 1], part[at]);
            let next = part.get(at + 1).copied();
            let step = (before.is_ascii_lowercase() || before.is_ascii_digit()) && here.is_ascii_uppercase()
                || before.is_ascii_uppercase() && here.is_ascii_uppercase() && next.is_some_and(|n| n.is_ascii_lowercase());
            if step {
                words.push(String::from_utf8_lossy(&part[start..at]).to_ascii_lowercase());
                start = at;
            }
        }
        words.push(String::from_utf8_lossy(&part[start..]).to_ascii_lowercase());
    }
    words
}

/// The frozen xorshift stream.
pub(crate) struct Stream(pub(crate) u64);

impl Stream {
    pub(crate) fn next(&mut self) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0
    }
}

/// One query: its form, its words folded, and each word's edit budget.
#[derive(Clone, Debug)]
pub(crate) struct Query {
    pub(crate) form: &'static str,
    pub(crate) text: String,
    pub(crate) words: Vec<Vec<u8>>,
    pub(crate) edits: Vec<usize>,
}

impl Query {
    fn new(form: &'static str, text: String, loose: bool) -> Self {
        let words: Vec<Vec<u8>> = text.split(' ').map(|w| w.bytes().filter(u8::is_ascii_alphanumeric).map(|b| b.to_ascii_lowercase()).collect::<Vec<u8>>()).filter(|w| !w.is_empty()).collect();
        let edits = words.iter().map(|w| usize::from(loose && w.len() >= 5 && w.len() <= 64)).collect();
        Query { form, text, words, edits }
    }
}

pub(crate) const PHRASES: [&str; 12] = [
    "hello world", "load user", "fetch data", "is loading", "error message", "click handler",
    "user id", "submit form", "dark mode", "max retries", "not found", "render button",
];

/// The frozen query set of one corpus: 40 sampled names in five forms, then the phrases.
pub(crate) fn queries(files: &[File]) -> Vec<Query> {
    let mut seen = HashSet::new();
    let mut names: Vec<(Vec<u8>, Vec<String>)> = Vec::new();
    for file in files {
        for identifier in file.text.split(|&b| !joins(b)).filter(|i| !i.is_empty()) {
            if identifier.len() > 64 || !seen.insert(identifier) { continue }
            let words = words_of(identifier);
            let folded: usize = words.iter().map(String::len).sum();
            if (2..=4).contains(&words.len()) && folded >= 8 && words.iter().all(|w| w.bytes().any(|b| b.is_ascii_alphabetic())) {
                names.push((identifier.to_vec(), words));
            }
        }
    }
    let mut stream = Stream(0x5eed);
    let mut chosen = HashSet::new();
    let mut queries = Vec::new();
    while chosen.len() < 40.min(names.len()) {
        let at = (stream.next() % names.len() as u64) as usize;
        if !chosen.insert(at) { continue }
        let words = &names[at].1;
        let folded: String = words.concat();
        queries.push(Query::new("exact", folded.clone(), false));
        queries.push(Query::new("spaced", words.join(" "), false));
        let cut = (stream.next() % folded.len() as u64) as usize;
        queries.push(Query::new("deleted", format!("{}{}", &folded[..cut], &folded[cut + 1..]), true));
        let swap = (stream.next() % folded.len() as u64) as usize;
        let old = folded.as_bytes()[swap];
        let new = if old.is_ascii_lowercase() { b'a' + (old - b'a' + 1 + (stream.next() % 25) as u8) % 26 } else { b'x' };
        queries.push(Query::new("swapped", format!("{}{}{}", &folded[..swap], new as char, &folded[swap + 1..]), true));
        queries.push(Query::new("prefix", words[..2].concat(), false));
    }
    queries.extend(PHRASES.iter().map(|p| Query::new("phrase", (*p).to_string(), true)));
    queries
}

/// The end of the first occurrence of `word` in `text` within `edits` (0 or
/// 1), by Myers' bit-vector algorithm for a word of at most 64 letters.
pub(crate) fn first_end(word: &[u8], text: &[u8], edits: usize) -> Option<usize> {
    if edits == 0 || word.len() > 64 { return memchr::memmem::find(text, word).map(|at| at + word.len()) }
    let mut peq = [0u64; 256];
    for (at, &byte) in word.iter().enumerate() { peq[byte as usize] |= 1 << at }
    let last = 1u64 << (word.len() - 1);
    let (mut pv, mut mv, mut score) = (!0u64, 0u64, word.len());
    for (at, &byte) in text.iter().enumerate() {
        let eq = peq[byte as usize];
        let xv = eq | mv;
        let xh = ((eq & pv).wrapping_add(pv) ^ pv) | eq;
        let mut ph = mv | !(xh | pv);
        let mut mh = pv & xh;
        if ph & last != 0 { score += 1 } else if mh & last != 0 { score -= 1 }
        ph <<= 1;
        mh <<= 1;
        pv = mh | !(xv | ph);
        mv = ph & xv;
        if score <= edits { return Some(at + 1) }
    }
    None
}

/// Whether one folded line holds every word of `query`, in order.
fn line_holds(line: &[u8], query: &Query) -> bool {
    let mut from = 0;
    for (word, &edits) in query.words.iter().zip(&query.edits) {
        match first_end(word, &line[from..], edits) { Some(end) => from += end, None => return false }
    }
    true
}

/// Whether a folded file holds `query` on one of its lines.
pub(crate) fn holds(folded: &[u8], query: &Query) -> bool {
    let Some(first) = query.words.first() else { return true };
    if first_end(first, folded, query.edits[0]).is_none() { return false }
    folded.split(|&b| b == b'\n').any(|line| line_holds(line, query))
}
