//! The files an `import.meta.glob` call could load: those of the listed tree
//! inside the directory a pattern names, whose path ends as the pattern ends.
//!
//! Which of them it does load is Vite's to say, and no glob is matched here. A
//! pattern is read only where it writes a path out: the names before its first
//! wildcard and the text after its last one. A file it loads has both, so none
//! is missed but one Vite reaches through a linked directory, which git lists
//! elsewhere, and one in a directory no import is resolved into, such as
//! `dist/` or `coverage/`. A file it does not load runs a test that need not
//! run. An exclusion only takes files out, so none is read. ADR-0105 holds the
//! choice and what it costs, and `glob-vite.integration.test.ts` asks Vite
//! whether a file is missed.

// compass: variance-authority.reach.source-scan

use std::collections::BTreeSet;

use crate::path::excluded_when_listed;
use crate::tree::basename;
use crate::witness::{dirname, join};
use crate::world::World;

/// What a glob gives a meaning, a `\` that takes it away among them.
const MAGIC: [char; 11] = ['*', '?', '[', ']', '{', '}', '(', ')', '|', '"', '\\'];

/// The files `file` could load through `pattern`, sorted and never itself, and
/// every directory whose names decided it, added to `listed`: each that holds
/// anything, down to the first the scan declines, since a file added to one
/// that held only a declined directory changes no other's names.
pub(crate) fn bounded(world: &World, file: &str, pattern: &str, listed: &mut Vec<String>) -> Vec<String> {
    let Some(Bound { directory, ending }) = Bound::of(file, pattern) else { return Vec::new() };
    let mut found = BTreeSet::new();
    let mut directories = BTreeSet::from([directory.as_str()]);
    let from = if directory.is_empty() { 0 } else { directory.len() + 1 };
    for &path in world.below(&directory) {
        let within = path[from..].match_indices('/').map(|(at, _)| &path[..from + at]);
        directories.extend(within.take_while(|within| !excluded_when_listed(basename(within))));
        if path != file && format!("/{}", &path[from..]).ends_with(&ending) && world.importer(path).is_some() {
            found.insert(path.to_owned());
        }
    }
    listed.extend(directories.into_iter().map(str::to_owned));
    found.into_iter().collect()
}

/// What a pattern writes out of every path it matches.
struct Bound {
    /// The directory its names before the first wildcard lead to.
    directory: String,
    /// What the path below that directory, opened with a `/`, ends with.
    ending: String,
}

impl Bound {
    /// None when the pattern names a directory outside the repository.
    fn of(file: &str, pattern: &str) -> Option<Self> {
        // Vite joins a pattern to its module's directory, which takes `..` and `//` out, before it matches.
        let pattern = join(&[pattern]);
        let segments: Vec<&str> = pattern.split('/').collect();
        let names: Vec<String> = segments[..segments.len() - 1].iter().map_while(|segment| name(segment)).collect();
        let named = names.len();
        let directory = join(&[dirname(file), &names.join("/")]);
        // Above the repository, a wildcard can lead back into it.
        let above = directory.split('/').all(|name| name == "." || name == "..");
        let directory = if above { String::new() } else { directory };
        let below = format!("/{}", segments[named..].join("/"));
        // A group can end otherwise than it is written: Vite loads `a.css` for `!(a).ts`.
        // A `+` after a wildcard repeats it, and is no text: Vite loads `ab.ts` for `[ab]+.ts`.
        let ending = if below.contains(['(', '|']) { "" } else { below.rfind(MAGIC).map_or(below.as_str(), |at| below[at + 1..].trim_start_matches('+')) };
        (!directory.starts_with("../")).then(|| Self { directory, ending: ending.to_owned() })
    }
}

/// The one name a segment writes, its escaped brackets read as themselves:
/// `(docs)` for `\(docs\)`. None when it holds a wildcard.
fn name(segment: &str) -> Option<String> {
    let mut name = String::new();
    let mut rest = segment.chars();
    while let Some(letter) = rest.next() {
        name.push(match letter {
            '\\' => rest.next().filter(|escaped| "()[]".contains(*escaped))?,
            _ if MAGIC.contains(&letter) => return None,
            _ => letter,
        });
    }
    Some(name)
}

#[cfg(test)]
#[path = "resolve_glob_tests.rs"]
mod tests;
