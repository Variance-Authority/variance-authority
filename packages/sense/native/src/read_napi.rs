//! What one module reads, as TypeScript asks for it with source text it already
//! holds: the oxc parse for a module, and the tree-sitter readers for the other
//! languages, and the checkout's texts of files. Each call answers with JSON
//! and does its work in [`crate::read`], [`crate::languages`] or
//! [`crate::git_store`].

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
    let texts = crate::git_store::checkout_texts(std::path::Path::new(&root), &paths);
    Ok(texts.into_iter().map(|text| text.map(|text| match text {
        Ok(text) => CheckoutText { text: Some(text), unread: None },
        Err(why) => CheckoutText { text: None, unread: Some(why) },
    })).collect())
}

#[cfg(all(test, unix))]
#[path = "read_napi_tests.rs"]
mod tests;
