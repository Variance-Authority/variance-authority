//! What one source text declares and asks for, read the way `variance index`
//! reads it.
//!
//! A Rust program that already holds a file's text calls [`read_source`] and
//! gets its declarations, with their names, kinds, lines and docs, and its
//! requests: what its imports ask for. JavaScript, TypeScript,
//! stylesheets, `.vue` and `.svelte` files, Python, Rust, Java, Kotlin and Swift are read. Nothing is
//! resolved and no disk is touched: which file a request leads to needs a
//! checkout, and is not this crate's to say.
//!
//! ```
//! use variance_sense_read::read_source;
//!
//! let read = read_source("cart.py", "def total(x):\n    return x\n").unwrap();
//! assert_eq!(read.symbols[0].name, "total");
//! assert_eq!((read.symbols[0].line, read.symbols[0].end_line), (1, 2));
//! ```
//!
//! The crate ships inside the `@variance-authority/sense` package and is a path
//! dependency on `node_modules/@variance-authority/sense/native/read`. The
//! modules hidden here are the ones sense's own addon reads, and they change
//! with it.

// compass: variance-authority.reach.source-scan

#![deny(clippy::all)]

mod component;
mod component_files;
mod declarations;
mod depends;
mod nested;
mod read_rows;
mod span_text;
mod top_level;

#[doc(hidden)]
pub use depends::beside;
#[doc(hidden)]
pub use nested::is_function;

#[doc(hidden)]
pub mod assigned_object;
#[doc(hidden)]
pub mod declared_role;
#[cfg(feature = "grammars")]
#[doc(hidden)]
pub mod grammar;
#[doc(hidden)]
pub mod harvest;
#[doc(hidden)]
pub mod help_member_uses;
#[doc(hidden)]
pub mod help_own_uses;
#[doc(hidden)]
pub mod language;
#[cfg(feature = "grammars")]
#[doc(hidden)]
pub mod languages;
#[doc(hidden)]
pub mod loads;
#[doc(hidden)]
pub mod member_declarations;
#[doc(hidden)]
pub mod members;
#[doc(hidden)]
pub mod mocks;
#[doc(hidden)]
pub mod order;
#[doc(hidden)]
pub mod read;
#[doc(hidden)]
pub mod source_size;
#[doc(hidden)]
pub mod style;

pub use harvest::{SourceSymbol, TextSpan};
pub use language::{language_of, Language};
pub use read::{Binding, Export, Kind, Read, Request};

/// What `source`, the text of the file named `file`, declares and asks for.
///
/// The name's extension picks the language, and nothing is opened. A name in
/// no language this crate reads has no answer. A text that could only be read
/// in part says why in [`Read::unknown`], and holds what was read.
pub fn read_source(file: &str, source: &str) -> Option<Read> {
    language_of(file)?;
    Some(language::read_file(file, source, &oxc_allocator::Allocator::default(), true))
}
