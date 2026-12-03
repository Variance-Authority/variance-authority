//! ripgrep's search, over the files `grep` and `discover` already chose: the
//! one reader every reading of a question goes through, a pattern as written
//! (`grep_regex`) or a name folded (`grep_fold.rs`).
//!
//! The pattern language, BOM-sniffed encodings and binary detection come from
//! ripgrep's own crates. Binary files contribute no text rows. Hits
//! cross as columns, and a line is cut before it crosses: one match in a
//! minified bundle is a megabyte of line. The files are searched in the disk
//! reader's opening pool, not on every core: past a few threads at once, each
//! `open` costs more.
//!
//! A signed reading is first narrowed by the snapshot `variance index`
//! prepares under a watch (`read_ids`). The first list of at least `crossover`
//! files left opens git's object store for the question (`store`): a tracked
//! file the index holds as unchanged is then read out of it as `rg` reads a
//! file, and left unread where its blob's signature rules the name out
//! (`signatures`); every other file is opened. An untracked attributes file
//! that can rewrite a checkout runs the search again from the worktree.

// compass: variance-authority.report.agent-surface

use std::path::Path;
use crate::source_query::SourceTree;
use std::sync::OnceLock;

use grep_matcher::Matcher;
use grep_regex::{RegexMatcher, RegexMatcherBuilder};
use grep_searcher::{BinaryDetection, Searcher, SearcherBuilder, Sink, SinkMatch};
use napi_derive::napi;
use rayon::prelude::*;

use crate::acquire::opening_pool;
use crate::checkout_layers::Layers;
use crate::git_store::{Committed, LeftOutLazily, Store, STORE_CROSSOVER};
use crate::grep_fold::Folded;
#[path = "grep_literal.rs"]
mod literal;
use crate::grep_signatures::{beside, Signatures};

/// Characters of a matching line kept before the cut.
const WIDEST: usize = 240;

/// Every matching line, a column per field, in the order the files were asked.
#[napi(object)]
pub struct Grepped {
    /// The position in the asked list of each hit's file.
    pub file: Vec<u32>,
    pub line: Vec<u32>,
    pub text: Vec<String>,
    /// One per file that could not be read, naming the file.
    pub errors: Vec<String>,
}

/// The matching lines of `files`, each relative to `root`, for one ripgrep pattern.
#[napi(js_name = "ripgrep")]
pub fn ripgrep(root: String, pattern: String, files: Vec<String>) -> napi::Result<Grepped> {
    match_lines(Path::new(&root), &pattern, &files).map_err(napi::Error::from_reason)
}

pub(crate) fn match_lines(root: &Path, pattern: &str, files: &[String]) -> Result<Grepped, String> {
    Reader::new(root, STORE_CROSSOVER).exact(pattern, files).map(|found| found.lines)
}

/// What a reading found: its lines, for each whether it took an edit, and
/// what it read.
pub(crate) struct Found {
    pub lines: Grepped,
    pub edited: Vec<bool>,
    pub read: Read,
}

/// The files a reading read out of the store, read off the disk, and passed
/// over on their signature.
#[derive(Debug, Default, PartialEq)]
pub(crate) struct Read {
    pub stored: usize,
    pub disk: usize,
    pub ruled_out: usize,
}

/// A matcher the reader searches with, and what it asks beyond the lines.
pub(crate) trait Reading: Matcher + Sync {
    /// Whether a line it matched holds what was asked only with an edit.
    fn edited(&self, _line: &[u8]) -> bool {
        false
    }

    /// Whether a signature can rule a file out: none is looked up when not.
    fn signed(&self) -> bool {
        false
    }

    /// Whether a file signed `signature` may hold a match.
    fn passes(&self, _signature: &[u32]) -> bool {
        true
    }
}

impl Reading for RegexMatcher {}

impl Reading for Folded {
    fn edited(&self, line: &[u8]) -> bool {
        Folded::edited(self, line)
    }

    fn signed(&self) -> bool {
        self.asks()
    }

    fn passes(&self, signature: &[u32]) -> bool {
        Folded::passes(self, signature)
    }
}

/// The reader of one question: its root, the fewest files that open git's
/// store, and the store and the signatures once opened, for every reading of
/// the question after.
pub(crate) struct Reader<'r> {
    root: &'r Path,
    #[cfg(unix)]
    context: Option<(&'r SourceTree, std::path::PathBuf)>,
    #[cfg(unix)]
    file_index: OnceLock<Option<crate::grep_file_index::Index>>,
    crossover: usize,
    store: OnceLock<Option<Store>>,
    /// Where the signature stores lie, found the first time a reading asks.
    signed_at: OnceLock<Vec<String>>,
    signatures: OnceLock<Option<Signatures>>,
}

impl<'r> Reader<'r> {
    pub(crate) fn new(root: &'r Path, crossover: usize) -> Reader<'r> {
        Reader { root,
            #[cfg(unix)] context: None,
            #[cfg(unix)] file_index: OnceLock::new(),
            crossover, store: OnceLock::new(), signed_at: OnceLock::new(), signatures: OnceLock::new() }
    }

    pub(crate) fn indexed(root: &'r Path, workspace: &Path, tree: &'r SourceTree, crossover: usize) -> Self {
        let mut reader = Self::new(root, crossover);
        #[cfg(unix)] {
            reader.context = Layers::found(workspace).ok().map(|layers| (tree, crate::grep_file_index::path(&layers.top.join("source-index.bin"))));
        }
        #[cfg(not(unix))] let _ = (workspace, tree);
        reader
    }

    /// The lines of `files` that hold `pattern` as written.
    pub(crate) fn exact(&self, pattern: &str, files: &[String]) -> Result<Found, String> {
        self.exact_ids(pattern, files, None)
    }

    /// As `exact`, with `ids` the files' graph IDs, one per file, where they are known.
    pub(crate) fn exact_ids(&self, pattern: &str, files: &[String], ids: Option<&[u32]>) -> Result<Found, String> {
        let matcher = RegexMatcherBuilder::new()
            .multi_line(true)
            .line_terminator(Some(b'\n'))
            // NUL marks binary data, so a pattern holding one cannot match text; `rg` refuses it.
            .ban_byte(Some(b'\0'))
            .build(pattern)
            .map_err(|error| format!("ripgrep refused the pattern: {error}"))?;
        Ok(match literal::Literal::of(pattern, &matcher) {
            Some(literal) => self.read_ids(&literal, files, ids),
            None => self.read(&matcher, files),
        })
    }

    /// The lines of `files` that hold `folded`, and which of them an edit off;
    /// `ids` are the files' graph IDs, one per file, where they are known.
    pub(crate) fn folded(&self, folded: &Folded, files: &[String], ids: Option<&[u32]>) -> Found {
        self.read_ids(folded, files, ids)
    }

    /// What `read` finds in the files the snapshot passes on, where (on Unix)
    /// the reading asks a signature, the graph IDs are known and a snapshot
    /// answers for the watch, with the hits placed back in `files` and the
    /// files it passed over counted as ruled out; what it finds in every file
    /// otherwise. `read` opens the store by the length of the list it is given.
    fn read_ids<R: Reading>(&self, reading: &R, files: &[String], ids: Option<&[u32]>) -> Found {
        #[cfg(unix)]
        if let Some(ids) = ids.filter(|_| reading.signed()) {
            assert_eq!(ids.len(), files.len(), "one graph ID per file");
            if let Some((tree, path)) = &self.context {
                let index = crate::stages::timed("grep/file-index", || self.file_index.get_or_init(|| crate::grep_file_index::Index::open(self.root, path, tree)));
                if let Some(positions) = index.as_ref().and_then(|index| index.candidates(reading, ids)) {
                    let selected: Vec<String> = positions.iter().map(|&at| files[at].clone()).collect();
                    let mut found = self.read(reading, &selected);
                    for at in &mut found.lines.file { *at = positions[*at as usize] as u32; }
                    found.read.ruled_out += files.len() - positions.len();
                    if crate::stages::on() { eprintln!("variance grep indexed candidates: {} of {}", positions.len(), files.len()); }
                    return found;
                }
            }
        }
        #[cfg(not(unix))] let _ = ids;
        self.read(reading, files)
    }

    /// The store, opened the first time a list of at least `crossover` files is read.
    fn store(&self, files: &[String]) -> Option<&Store> {
        match self.store.get() {
            Some(store) => store.as_ref(),
            None if files.len() >= self.crossover => self.store.get_or_init(|| Store::open(self.root)).as_ref(),
            None => None,
        }
    }

    /// The signatures beside the parse stores of the root's cache, opened once.
    /// A signature is of a blob's bytes: an update signs only a parse whose
    /// bytes it proved are the blob's (`source_update`), and a reading asks one
    /// only where the store proves the checkout is the blob (`Store::open`
    /// refuses a filter other than git-lfs's or an encoding, `verbatim` an
    /// `ident`, and a rewrite below the files reads them again without it),
    /// while the fold drops the `\r` an `autocrlf` adds.
    fn signatures(&self) -> Option<&Signatures> {
        let paths = self.signed_at.get_or_init(|| {
            let parses = Layers::found(self.root).ok().and_then(|layers| layers.parse_store_paths()).unwrap_or_default();
            parses.iter().filter_map(|parses| beside(parses)).collect()
        });
        self.signatures.get_or_init(|| Signatures::open(paths)).as_ref()
    }

    fn read<R: Reading>(&self, reading: &R, files: &[String]) -> Found {
        let store = crate::stages::timed("grep/store", || self.store(files));
        // A blob is its file's bytes only where no `ident` may have rewritten the checkout.
        let signed = crate::stages::timed("grep/signatures", || store.filter(|store| store.verbatim() && reading.signed()).and_then(|_| self.signatures()));
        let (searched, rewritten) = crate::stages::timed("grep/files", || std::thread::scope(|scope| {
            let below = store.map(|store| scope.spawn(|| store.rewritten_below(files)));
            let searched = each(self.root, reading, files, store, signed);
            (searched, below.is_some_and(|below| below.join().unwrap_or(true)))
        }));
        // A rewrite the store cannot see makes its every answer suspect, a signature's too.
        let searched = if rewritten { each(self.root, reading, files, None, None) } else { searched };
        let mut found = Found { lines: Grepped { file: Vec::new(), line: Vec::new(), text: Vec::new(), errors: Vec::new() }, edited: Vec::new(), read: Read::default() };
        for (at, (result, source)) in searched.into_iter().enumerate() {
            match source {
                Source::Store => found.read.stored += 1,
                Source::Disk => found.read.disk += 1,
                Source::RuledOut => found.read.ruled_out += 1,
            }
            match result {
                Ok(hits) => {
                    for (line, text, edited) in hits {
                        found.lines.file.push(at as u32);
                        found.lines.line.push(line);
                        found.lines.text.push(text);
                        found.edited.push(edited);
                    }
                }
                Err(error) => found.lines.errors.push(error),
            }
        }
        if crate::stages::on() { eprintln!("variance grep reads: stored {}, disk {}, ruled out {}", found.read.stored, found.read.disk, found.read.ruled_out); }
        found
    }
}

/// Where a file's bytes came from.
enum Source {
    Store,
    Disk,
    RuledOut,
}

/// One file's matching lines, numbered, each with whether it took an edit, or
/// why it could not be searched; and where its bytes came from.
type Searched = (Result<Vec<(u32, String, bool)>, String>, Source);

/// A file's text rows, discarded if the search engine detects binary data.
struct TextLines<'a, R> {
    rows: Vec<(u32, String, bool)>,
    reading: &'a R,
}

impl<R: Reading> Sink for TextLines<'_, R> {
    type Error = std::io::Error;

    fn matched(&mut self, _searcher: &Searcher, matched: &SinkMatch<'_>) -> Result<bool, Self::Error> {
        let first = matched.line_number().unwrap();
        for (offset, bytes) in matched.lines().enumerate() {
            self.rows.push(((first + offset as u64) as u32, shown(bytes), self.reading.edited(bytes)));
        }
        Ok(true)
    }

    fn binary_data(&mut self, _searcher: &Searcher, _offset: u64) -> Result<bool, Self::Error> {
        self.rows.clear();
        Ok(false)
    }
}

/// Each file of `files` searched, out of `store` where it proves the bytes,
/// but for one whose signature among `signed` rules the reading out; one the
/// sparse checkout leaves out of the disk, in its committed blob.
fn each<R: Reading>(root: &Path, reading: &R, files: &[String], store: Option<&Store>, signed: Option<&Signatures>) -> Vec<Searched> {
    let left_out = LeftOutLazily::new(root);
    let search = || -> Vec<Searched> {
        files
            .par_iter()
            .map_init(
                || {
                    let searcher =
                        SearcherBuilder::new().line_number(true).binary_detection(BinaryDetection::quit(b'\0')).build();
                    (searcher, store.map(Store::reader))
                },
                |(searcher, reader), file| {
                    let mut hits = TextLines { rows: Vec::new(), reading };
                    let record = store.and_then(|store| store.recorded(file));
                    let signature = record.zip(signed).and_then(|((blob, _), signed)| signed.of(blob.as_slice().try_into().ok()?));
                    if signature.is_some_and(|signature| !reading.passes(&signature)) {
                        return (Ok(Vec::new()), Source::RuledOut);
                    }
                    let fresh = record.zip(store).and_then(|(record, store)| store.fresh(record));
                    let stored = fresh.as_ref().zip(reader.as_mut()).and_then(|(fresh, reader)| reader.checkout_bytes(fresh));
                    let source = if stored.is_some() { Source::Store } else { Source::Disk };
                    let searched = match stored {
                        Some(bytes) => searcher.search_reader(reading, bytes, &mut hits),
                        None => match searcher.search_path(reading, root.join(file), &mut hits) {
                            // A file a sparse checkout leaves out is searched in its committed blob.
                            Err(error) if error.kind() == std::io::ErrorKind::NotFound => match left_out.read(file) {
                                Some(Committed::Blob(bytes)) => searcher.search_slice(reading, &bytes, &mut hits),
                                Some(Committed::NotHeld) => return (Err(crate::git_store::not_held(file)), source),
                                Some(Committed::Rewritten(why)) => return (Err(why), source),
                                Some(Committed::Pointer | Committed::Large(_)) | None => Err(error),
                            },
                            searched => searched,
                        },
                    };
                    match searched {
                        Ok(()) => (Ok(hits.rows), source),
                        Err(error) => (Err(format!("{file}: {error}")), source),
                    }
                },
            )
            .collect()
    };
    // Every search looks its file up and opens it or inflates its blob, at the disk reader's width.
    match opening_pool(None, files.len()) {
        Ok(pool) => pool.install(search),
        Err(_) => search(),
    }
}

/// A matching line without its terminator, cut at `WIDEST`; bytes that are not UTF-8 read as U+FFFD.
pub(crate) fn shown(bytes: &[u8]) -> String {
    let bytes = bytes.strip_suffix(b"\n").unwrap_or(bytes);
    let bytes = bytes.strip_suffix(b"\r").unwrap_or(bytes);
    let text = String::from_utf8_lossy(bytes);
    match text.char_indices().nth(WIDEST) {
        Some((cut, _)) => format!("{}…", &text[..cut]),
        None => text.into_owned(),
    }
}

#[cfg(test)]
#[path = "help_grep_tests.rs"]
mod tests;

#[cfg(test)]
#[path = "help_grep_signed_tests.rs"]
mod signed_tests;
