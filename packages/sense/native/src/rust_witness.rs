//! What a Rust path's answer stood on: the files it went through, by what each
//! of them declares.
//!
//! A path in code is resolved through every module it names, so an item, a
//! `mod` line or a `pub use` line added to one of them can move the answer of a
//! file nobody touched. A record keeps the files its paths went through as
//! witnesses, a path that landed nowhere included, and an update compares what
//! each declares with what it declared when the record was made. What a body
//! holds is no part of it.

// compass: variance-authority.reach.source-index

use std::collections::HashMap;

use rayon::prelude::*;

use crate::digest::of_string;
use crate::git::Oid;
use crate::world::World;

const DECLARES: &str = "\0\0rust";

/// What a `.rs` file declares, distinct from any directory or file-stem witness.
pub(crate) fn declares_key(file: &str) -> String {
    format!("{file}{DECLARES}")
}

/// What each `.rs` file declares, by [`declares_key`], and under the key of no
/// file the sources it was read from. Where those are the ones `held` was made
/// from, its answers stand and no file is read. `oid` is the object git names
/// for a file, none where it vouches for no content.
pub(crate) fn answers(world: &World, oid: impl Fn(&str) -> Option<Oid>, held: &HashMap<&str, &str>) -> Vec<(String, String)> {
    let files: Vec<&str> = world.below("").iter().copied().filter(|file| file.ends_with(".rs")).collect();
    if files.is_empty() {
        return Vec::new();
    }
    // A manifest names the crates a `pub use` is followed into.
    let manifests = world.below("").iter().copied().filter(|file| crate::tree::basename(file) == "Cargo.toml");
    let sources: Option<Vec<(&str, Oid)>> = files.iter().copied().chain(manifests).map(|file| Some((file, oid(file)?))).collect();
    let state = sources.map(|sources| (declares_key(""), of_string(&format!("{sources:?}"))));
    if let Some((key, state)) = &state {
        if held.get(key.as_str()) == Some(&state.as_str()) {
            return held.iter().filter(|(key, _)| key.ends_with(DECLARES)).map(|(key, digest)| ((*key).to_owned(), (*digest).to_owned())).collect();
        }
    }
    let reexports = world.rust_index();
    let mut answers: Vec<(String, String)> = files.par_iter().map(|file| (declares_key(file), of_string(&reexports.declares(world, file)))).collect();
    answers.extend(state);
    answers
}
