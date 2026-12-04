//! What one module reads, as TypeScript asks for it with source text it already
//! holds: the oxc parse for a module, and the tree-sitter readers for the other
//! languages. Each call answers with JSON and does its work in [`crate::read`] or
//! [`crate::languages`].

use napi_derive::napi;

/// One module's parse, as JSON: the value `readBatch` answers for a file on
/// disk, for source text the caller already holds.
#[napi(catch_unwind)]
pub fn read_source(file: String, source: String) -> String {
    let read = crate::read::read_module(&file, &source, &oxc_allocator::Allocator::default(), true);
    serde_json::to_string(&read).unwrap_or_default()
}

/// What one file of a tree-sitter language asks for and publishes, as JSON.
///
/// The AST does not cross — a `Read` is a handful of specifiers and names, the
/// same object graph every reader answers with, and no more. `null` means no
/// reader here claims that language, and the caller records the file as unknown.
#[cfg(feature = "grammars")]
#[napi(catch_unwind)]
pub fn read_language(language: String, source: String) -> Option<String> {
    let read = crate::languages::read(&language, &source)?;
    serde_json::to_string(&read).ok()
}

/// The same method on a build whose grammars did not compile: it claims nothing.
///
/// The method stays rather than disappearing, so its callers have one branch
/// for it: `null` is a read nobody could make. Everything else this crate does — git
/// identity, the path set, the oxc parse, resolution, the journey fold — is here
/// and is what it was.
#[cfg(not(feature = "grammars"))]
#[napi(catch_unwind)]
pub fn read_language(_language: String, _source: String) -> Option<String> {
    None
}

/// One file's text, or why it is not read.
#[napi(object)]
pub struct CheckoutText {
    pub text: Option<String>,
    pub unread: Option<String>,
}

/// Each of `paths`' text, read on every core, in the order asked. Bytes that
/// are not UTF-8 read as U+FFFD, as `readFileSync(path, 'utf8')` reads them.
///
/// Each path, relative to `root` or absolute under it, is read as the checkout
/// holds it: off the disk, or for a file a sparse checkout leaves out, its
/// committed blob; the reason where git holds no blob for it either, or the
/// disk refuses it, and `null` where neither the disk nor git holds it. The
/// files the disk does not hold are asked of git together, once.
/// bound: the paths the caller names
#[napi(catch_unwind)]
pub fn read_texts(paths: Vec<String>, root: String) -> napi::Result<Vec<Option<CheckoutText>>> {
    use crate::git_store::{not_held, Committed, LeftOutLazily};
    use rayon::prelude::*;
    use std::io::ErrorKind::NotFound;
    use std::path::{Path, PathBuf};
    let text = |bytes: Vec<u8>| String::from_utf8(bytes).unwrap_or_else(|error| String::from_utf8_lossy(error.as_bytes()).into_owned());
    let read = |text: String| Some(CheckoutText { text: Some(text), unread: None });
    let unread = |why: String| Some(CheckoutText { text: None, unread: Some(why) });
    let root = PathBuf::from(root);
    // A file outside `root` is no file of the checkout: the disk alone answers it.
    let under = |file: &str| {
        let path = Path::new(file);
        if path.is_relative() {
            return Some(file.to_owned());
        }
        path.strip_prefix(&root).ok()?.to_str().map(str::to_owned)
    };
    // `Err` holds a file the disk does not hold, relative to the root.
    let mut texts: Vec<Result<Option<CheckoutText>, String>> = paths
        .par_iter()
        .map(|file| match std::fs::read(root.join(file)) {
            Ok(bytes) => Ok(read(text(bytes))),
            Err(error) if error.kind() == NotFound => under(file).ok_or(()).map_or(Ok(None), Err),
            Err(error) => Ok(unread(format!("{file} could not be read: {error}"))),
        })
        .collect();
    let missing: Vec<usize> = (0..texts.len()).filter(|&at| texts[at].is_err()).collect();
    if !missing.is_empty() {
        let asked: Vec<&str> = missing.iter().map(|&at| texts[at].as_ref().err().map_or("", String::as_str)).collect();
        let committed = LeftOutLazily::new(&root).read_all(&asked);
        for (at, committed) in missing.into_iter().zip(committed) {
            let file = &paths[at];
            texts[at] = Ok(match committed {
                Some(Committed::Blob(bytes)) => read(text(bytes)),
                Some(Committed::NotHeld) => unread(not_held(file)),
                Some(Committed::Rewritten(why)) => unread(why),
                Some(Committed::Pointer | Committed::Large(_)) | None => None,
            });
        }
    }
    Ok(texts.into_iter().map(|text| text.unwrap_or(None)).collect())
}
