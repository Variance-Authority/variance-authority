//! `ask grep`'s second reading of a name no line holds as written: folded,
//! and one letter off (`grep_fold.rs`), over the files the first reading
//! searched.
//!
//! A list of at least [`FOLDED_CROSSOVER`] files opens git's store, and with
//! it each unchanged file's blob: a file whose blob's signature
//! (`grep_signatures.rs`) rules the name out is never read, and the files left
//! are read out of that store, which the lookup already paid for. Every other
//! file — changed since it was recorded, untracked, larger than the store
//! inflates, or in a checkout whose `ident` attribute may rewrite it — is read
//! as the store reads it: out of the store where it proves the bytes, off the
//! disk where not. A line is shown as ripgrep shows it; a file holding a NUL is
//! binary and shows none, and one opening with a UTF-16 byte-order mark is read
//! as the text it encodes, as ripgrep reads them.

// compass: variance-authority.report.agent-surface

use std::borrow::Cow;
use std::path::Path;
use std::time::{Duration, Instant};

use rayon::prelude::*;

use crate::acquire::opening_pool;
use crate::checkout_layers::Layers;
use crate::git_store::{Store, STORE_CROSSOVER};
use crate::grep_fold::Folded;
use crate::grep_signatures::{Signatures, FILE};
use crate::help_grep::{shown, Grepped};

/// The fewest files a folded reading must be asked over to open git's store
/// and look their signatures up, rather than read every one off the disk.
///
/// The cost model, per file asked: a disk read `D` (an open, then the bytes),
/// a store read `I` (an lstat, then an inflate), a lookup `L` (an lstat, a
/// binary search in memory, one positional read of the signature's words), and
/// one open of the store `O` (git's questions, then the index loaded). The exact
/// search meets the disk at `O = C·(D − I)`, `C` being [`STORE_CROSSOVER`]; the
/// folded one, reading only the few files no signature rules out, at
/// `O = N·(D − L)`. An open costs about four inflates (`git_store.rs`), and a
/// lookup opens nothing, so `L` is small beside `D`: `N = C·(D − I)/(D − L)`,
/// about three quarters of `C`. A machine whose opens cost more — a file-access
/// monitor inspects each — lowers both, and a measurement there moves this.
pub(crate) const FOLDED_CROSSOVER: usize = STORE_CROSSOVER / 4 * 3;

/// The lines a name matched folded, and for each whether only one letter off.
pub(crate) struct FoldedFound {
    pub hits: Grepped,
    pub edited: Vec<bool>,
}

/// The lines of `files`, each relative to `root`, that hold `folded`.
pub(crate) fn match_folded(root: &Path, folded: &Folded, files: &[String]) -> Result<FoldedFound, String> {
    search(root, folded, files, FOLDED_CROSSOVER, &signature_stores(root)).map(|(found, _)| found)
}

/// The signature stores the updates of the checkout at `root` write: its own
/// cache's, then its primary checkout's, beside their parse stores.
fn signature_stores(root: &Path) -> Vec<String> {
    let Ok(layers) = Layers::found(root) else { return Vec::new() };
    let mut caches = vec![layers.cache];
    if layers.primary_cache != caches[0] {
        caches.push(layers.primary_cache);
    }
    caches.iter().filter_map(|cache| cache.join("test-selection/.parses").join(FILE).into_os_string().into_string().ok()).collect()
}

/// What a search cost, apart: the files signatures ruled out and the time
/// looking them up took; the files read out of the store and off the disk, and
/// their bytes; the time reading and matching took; the store's open.
#[derive(Debug, Default)]
pub(crate) struct Tally {
    pub opening: Duration,
    pub ruled_out: usize,
    pub filtering: Duration,
    pub stored: (usize, u64),
    pub disk: (usize, u64),
    pub reading: Duration,
}

/// One file's matching lines, numbered, each with whether it took an edit, or
/// why the file could not be read; and the bytes read, and whether out of the store.
type Searched = (Result<Vec<(u32, String, bool)>, String>, Option<(u64, bool)>);

/// The search, and what it cost: a file the signatures in `signatures` rule
/// out is not read, and none is looked up when `files` is under `crossover`,
/// which opens no store.
fn search(root: &Path, folded: &Folded, files: &[String], crossover: usize, signatures: &[String]) -> Result<(FoldedFound, Tally), String> {
    let began = Instant::now();
    let store = if files.len() >= crossover { Store::open(root) } else { None };
    let signed = store.as_ref().map(|_| Signatures::open(signatures));
    let mut tally = Tally { opening: began.elapsed(), ..Tally::default() };
    let (searched, rewritten) = std::thread::scope(|scope| {
        let below = store.as_ref().map(|store| scope.spawn(|| store.rewritten_below(files)));
        let searched = each(root, folded, files, store.as_ref(), signed.as_ref(), &mut tally);
        (searched, below.is_some_and(|below| below.join().unwrap_or(true)))
    });
    // A rewrite the store cannot see makes its every answer suspect, a signature's too.
    let searched = if rewritten {
        tally = Tally { opening: tally.opening, ..Tally::default() };
        each(root, folded, files, None, None, &mut tally)
    } else {
        searched
    };
    let mut found = FoldedFound { hits: Grepped { file: Vec::new(), line: Vec::new(), text: Vec::new(), errors: Vec::new() }, edited: Vec::new() };
    for (at, (result, read)) in searched.into_iter().enumerate() {
        if let Some((bytes, stored)) = read {
            let counted = if stored { &mut tally.stored } else { &mut tally.disk };
            *counted = (counted.0 + 1, counted.1 + bytes);
        }
        match result {
            Ok(hits) => {
                for (line, text, edited) in hits {
                    found.hits.file.push(at as u32);
                    found.hits.line.push(line);
                    found.hits.text.push(text);
                    found.edited.push(edited);
                }
            }
            Err(error) => found.hits.errors.push(error),
        }
    }
    Ok((found, tally))
}

/// Each file of `files` matched, but for one whose signature rules the name
/// out: the lookups first, every one, then the reads of the files left.
fn each(root: &Path, folded: &Folded, files: &[String], store: Option<&Store>, signed: Option<&Signatures>, tally: &mut Tally) -> Vec<Searched> {
    let began = Instant::now();
    let kept: Vec<bool> = match store.zip(signed) {
        Some((store, signed)) => files
            .par_iter()
            .map(|file| {
                let signature = store.blob_of(file).and_then(|blob| signed.of(blob.as_slice().try_into().ok()?));
                signature.is_none_or(|signature| folded.passes(&signature))
            })
            .collect(),
        None => vec![true; files.len()],
    };
    tally.filtering = began.elapsed();
    tally.ruled_out = kept.iter().filter(|&&kept| !kept).count();
    let began = Instant::now();
    let search = || -> Vec<Searched> {
        files
            .par_iter()
            .zip(&kept)
            .map_init(
                || store.map(Store::reader),
                |reader, (file, &kept)| {
                    if !kept {
                        return (Ok(Vec::new()), None);
                    }
                    let fresh = store.and_then(|store| store.checked_out(file));
                    let stored = fresh.as_ref().zip(reader.as_mut()).and_then(|(fresh, reader)| reader.checkout_bytes(fresh));
                    let (bytes, stored) = match stored {
                        Some(bytes) => (Cow::Borrowed(bytes), true),
                        None => match std::fs::read(root.join(file)) {
                            Ok(bytes) => (Cow::Owned(bytes), false),
                            Err(error) => return (Err(format!("{file}: {error}")), None),
                        },
                    };
                    (Ok(matched(folded, &bytes)), Some((bytes.len() as u64, stored)))
                },
            )
            .collect()
    };
    // Every read opens its file or inflates its blob, at the disk reader's width.
    let searched = match opening_pool(None, files.len()) {
        Ok(pool) => pool.install(search),
        Err(_) => search(),
    };
    tally.reading = began.elapsed();
    searched
}

/// The lines of `bytes` that hold the name, as ripgrep shows them.
fn matched(folded: &Folded, bytes: &[u8]) -> Vec<(u32, String, bool)> {
    let text = transcoded(bytes);
    if memchr::memchr(0, &text).is_some() {
        return Vec::new();
    }
    let lines = folded.lines(&text);
    if lines.is_empty() {
        return Vec::new();
    }
    let starts: Vec<usize> = std::iter::once(0).chain(memchr::memchr_iter(b'\n', &text).map(|at| at + 1)).collect();
    lines
        .into_iter()
        .map(|(number, edited)| {
            let at = number as usize - 1;
            let end = starts.get(at + 1).copied().unwrap_or(text.len());
            (number, shown(&text[starts[at]..end]), edited)
        })
        .collect()
}

/// `bytes` as UTF-8 where a UTF-16 byte-order mark opens them, as ripgrep's BOM sniffing reads them; else as they are.
fn transcoded(bytes: &[u8]) -> Cow<'_, [u8]> {
    let units = |big: bool| bytes[2..].chunks_exact(2).map(move |pair| if big { u16::from_be_bytes([pair[0], pair[1]]) } else { u16::from_le_bytes([pair[0], pair[1]]) });
    match bytes {
        [0xff, 0xfe, ..] => Cow::Owned(char::decode_utf16(units(false)).map(|unit| unit.unwrap_or(char::REPLACEMENT_CHARACTER)).collect::<String>().into_bytes()),
        [0xfe, 0xff, ..] => Cow::Owned(char::decode_utf16(units(true)).map(|unit| unit.unwrap_or(char::REPLACEMENT_CHARACTER)).collect::<String>().into_bytes()),
        _ => Cow::Borrowed(bytes),
    }
}

#[cfg(test)]
#[path = "help_grep_folded_tests.rs"]
mod tests;
