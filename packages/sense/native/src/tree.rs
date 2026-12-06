//! What the path set says, without the path set crossing the boundary.
//!
//! `reuse.ts` asks a repository's paths two questions before a file is opened:
//! which of them are configuration files, and what each directory holds. Both
//! are folds over strings, and a fold whose input is four hundred thousand paths
//! is a fold that should happen where the paths already are.

use rayon::prelude::*;
use std::collections::HashMap;

use crate::digest;
use crate::order;

/// Whether a path's name decides where other files resolve to.
///
/// The `tsconfig*.json` half is a pattern rather than a list and lives here; the
/// literal names are the caller's, because `reuse.ts` owns that list and a
/// second copy of it is a copy that drifts.
pub fn named(path: &str, names: &[String]) -> bool {
    let base = basename(path);
    if names.iter().any(|name| name == base) {
        return true;
    }

    base.starts_with("tsconfig") && base.ends_with(".json")
}

/// A path's last segment.
pub(crate) fn basename(path: &str) -> &str {
    match path.rfind('/') {
        Some(at) => &path[at + 1..],
        None => path,
    }
}

/// The key a directory's names sharing one stem are digested under: the
/// directory, a NUL no path holds, and the stem.
///
/// A stem is a name lowercased up to its first `.`, so every name a resolver
/// tries for a request's last segment — its extensions, an extension alias, a
/// module suffix — shares it, on a filesystem that folds case too.
pub(crate) fn stem_key(directory: &str, name: &str) -> String {
    keyed(directory, &stem(name))
}

fn keyed(directory: &str, stem: &str) -> String {
    format!("{directory}\0{stem}")
}

fn stem(name: &str) -> String {
    name.split('.').next().unwrap_or_default().to_lowercase()
}

/// Every directory in the tree, named by the entries it holds, and every stem
/// in it ([`stem_key`]), named by the entries that share it.
///
/// The repository root is the empty string, which is what `witness.ts` spells it
/// as and what a record's witnesses are compared against.
pub fn directories(paths: &[String]) -> HashMap<String, String> {
    let mut members: HashMap<&str, Vec<&str>> = HashMap::with_capacity(paths.len() / 4 + 16);

    for path in paths {
        let mut at = 0;
        loop {
            let parent = if at == 0 { "" } else { &path[..at - 1] };
            match path[at..].find('/') {
                None => {
                    members.entry(parent).or_default().push(&path[at..]);
                    break;
                }
                Some(offset) => {
                    let slash = at + offset;
                    members.entry(parent).or_default().push(&path[at..slash]);
                    at = slash + 1;
                }
            }
        }
    }

    // A directory's entries arrive once per path that passes through it, so a
    // directory of a hundred files collects its own name a hundred times. The
    // set is taken here rather than during the walk: a `HashSet` per directory
    // costs an allocation per directory and a hash per segment of every path,
    // and sorting is what the digest wanted anyway.
    members
        .into_par_iter()
        .flat_map_iter(|(directory, mut held)| {
            held.sort_unstable_by(|a, b| order::code_unit(a, b));
            held.dedup();
            let mut stems: HashMap<String, Vec<&str>> = HashMap::new();
            for name in &held {
                stems.entry(stem(name)).or_default().push(name);
            }
            let whole = (directory.to_string(), digest::of_string(&held.join("\n")));
            std::iter::once(whole).chain(stems.into_iter().map(move |(stem, names)| {
                (keyed(directory, &stem), digest::of_string(&names.join("\n")))
            }))
        })
        .collect()
}
