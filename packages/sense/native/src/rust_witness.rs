//! What a Rust path's answer stood on: the files it went through, by what each
//! of them declares.
//!
//! A path in code is resolved through every module it names, so an item, a
//! `mod` line or a `pub use` line added to one of them can move the answer of a
//! file nobody touched. A record keeps the files its paths went through as
//! witnesses, a path that landed nowhere included, and an update compares what
//! each declares with what it declared when the record was made. What a body
//! holds is no part of it. A path that names a crate keeps the name too, because
//! a crate it did not find went through no file: a manifest or a crate root
//! added later answers it.

// compass: variance-authority.reach.source-index

use std::collections::HashMap;
use std::path::Path;

use rayon::prelude::*;

use crate::digest::of_string;
use crate::emitted::Listing;
use crate::git::Oid;
use crate::rust_modules::{crates, root_under, sources, Trail};
use crate::world::World;

/// The files the answers were read from, by the object git names for each.
const SOURCES: &str = "\0\0rust-sources";

/// What a `.rs` file declares, distinct from any directory or file-stem witness.
fn declares_key(file: &str) -> String {
    format!("{file}\0\0rust")
}

/// Where a crate starts.
fn crate_key(name: &str) -> String {
    format!("{name}\0\0crate")
}

/// The witnesses of one path.
pub(crate) fn keys(trail: &Trail) -> impl Iterator<Item = String> + '_ {
    trail.files.iter().map(|file| declares_key(file)).chain(trail.crates.iter().map(|name| crate_key(name)))
}

/// What each `.rs` file declares and where each crate starts, by the keys
/// [`keys`] gives. Where every source is the one `held` was read from, what the
/// files declare is held, and only the manifests are read. A `#[path]` target
/// that is no `.rs` file is not a source, so one added alone moves nothing here
/// until a source moves.
pub(crate) fn answers(world: &World, listing: &Listing, held: &HashMap<&str, &str>) -> Vec<(String, String)> {
    let sources = sources(world);
    if sources.files.is_empty() {
        return Vec::new();
    }
    let read: Option<Vec<(&str, Oid)>> = sources.files.iter().chain(&sources.manifests).map(|file| Some((*file, listing.blob(Path::new(file))?))).collect();
    let state = read.map(|read| of_string(&format!("{read:?}")));
    let starts = |crates: &HashMap<String, String>| -> Vec<(String, String)> {
        crates.iter().filter_map(|(name, directory)| Some((crate_key(name), of_string(&root_under(world, directory)?)))).collect()
    };
    if state.is_some() && held.get(SOURCES).copied() == state.as_deref() {
        let files = sources.files.iter().map(|file| declares_key(file)).chain([SOURCES.to_owned()]);
        let stands: Option<Vec<_>> = files.map(|key| held.get(key.as_str()).map(|digest| (key.clone(), (*digest).to_owned()))).collect();
        if let Some(mut stands) = stands {
            stands.extend(starts(&crates(world, &sources.manifests)));
            return stands;
        }
    }
    let reexports = world.rust_index();
    let mut answers: Vec<(String, String)> = sources.files.par_iter().map(|file| (declares_key(file), of_string(&reexports.declares(world, file)))).collect();
    answers.extend(starts(&reexports.modules.crates));
    answers.extend(state.map(|state| (SOURCES.to_owned(), state)));
    answers
}
