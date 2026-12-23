//! The files an `import.meta.glob` call loads: those of the listed tree its
//! patterns match, less those its `!` patterns do.
//!
//! A pattern is relative to the module that writes it, a module never matches
//! itself, and an exclusion opening with `**` is matched below the directory
//! each pattern searches. What Vite leaves out beyond that, dotted names and
//! installed files, is kept: a file too many runs a test that need not run,
//! and a file too few skips one that must. ADR-0105 holds why this is answered
//! here, and `glob-vite.integration.test.ts` asks Vite whether a file is missed.
//!
//! A pattern splits into the directory it names and the glob below it, so only
//! that directory's files are matched, and the importer's own path, which may
//! hold `[slug]` or `(group)`, is never read as a glob.

// compass: variance-authority.reach.source-scan

use std::collections::BTreeSet;

use crate::loads::GLOB;
use crate::witness::{dirname, join, whole_directory};
use crate::world::World;

pub(crate) fn is_glob(value: &str) -> bool {
    value.starts_with(GLOB)
}

/// The files `file` loads through the call `value` carries, sorted, and every
/// directory whose names decided it, added to `candidates`.
pub(crate) fn matched(world: &World, file: &str, value: &str, candidates: &mut Vec<String>) -> Vec<String> {
    let patterns = value.strip_prefix(GLOB).unwrap_or_default().split('\n');
    let (excluded, included): (Vec<&str>, Vec<&str>) = patterns.partition(|pattern| pattern.starts_with('!'));
    let excluded: Vec<&str> = excluded.into_iter().map(|pattern| &pattern[1..]).collect();
    let (anywhere, excluded): (Vec<&str>, Vec<&str>) = excluded.into_iter().partition(|pattern| pattern.starts_with("**"));
    let excluded: Vec<Below> = excluded.into_iter().filter_map(|pattern| Below::of(file, pattern)).collect();
    let mut found = BTreeSet::new();
    for pattern in included.into_iter().filter_map(|pattern| Below::of(file, pattern)) {
        let mut directories = BTreeSet::from([pattern.directory.as_str()]);
        for &path in world.below(&pattern.directory) {
            let below = pattern.below(path).unwrap_or_default();
            directories.extend(below.match_indices('/').take(pattern.depth()).map(|(at, _)| &path[..path.len() - below.len() + at]));
            if path != file
                && pattern.matches(path)
                && !excluded.iter().any(|pattern| pattern.excludes(path))
                && (is_dotted(path) || !anywhere.iter().any(|glob| fast_glob::glob_match(glob, below)))
            {
                found.insert(path.to_owned());
            }
        }
        candidates.extend(directories.into_iter().map(whole_directory));
    }
    found.into_iter().collect()
}

/// A pattern as the directory it names and the glob matched below it.
struct Below {
    directory: String,
    glob: String,
}

impl Below {
    /// None when the pattern leaves the repository.
    fn of(file: &str, pattern: &str) -> Option<Self> {
        let segments: Vec<&str> = pattern.split('/').collect();
        let named = segments.iter().position(|segment| is_magic(segment)).unwrap_or(segments.len()).min(segments.len() - 1);
        let literal = segments[..named].join("/").replace('\\', "");
        let directory = join(&[dirname(file), &literal]);
        let directory = if directory == "." { String::new() } else { directory };
        let inside = directory != ".." && !directory.starts_with("../");
        inside.then(|| Self { directory, glob: segments[named..].join("/") })
    }

    /// How many directories below its own the glob can reach.
    fn depth(&self) -> usize {
        if self.glob.contains("**") { usize::MAX } else { self.glob.matches('/').count() }
    }

    fn below<'p>(&self, path: &'p str) -> Option<&'p str> {
        if self.directory.is_empty() { Some(path) } else { path.strip_prefix(&self.directory)?.strip_prefix('/') }
    }

    fn matches(&self, path: &str) -> bool {
        self.below(path).is_some_and(|below| fast_glob::glob_match(&self.glob, below))
    }

    fn excludes(&self, path: &str) -> bool {
        self.matches(path) && !self.below(path).is_some_and(is_dotted)
    }
}

/// Whether a name on the path opens with a dot. An exclusion's wildcard never
/// takes such a file out: Vite's does not, unless the exclusion spells the dot.
fn is_dotted(path: &str) -> bool {
    path.split('/').any(|name| name.starts_with('.'))
}

/// Whether a segment holds a character a glob reads, unless a `\` writes it out.
fn is_magic(segment: &str) -> bool {
    let mut escaped = false;
    segment.chars().any(|at| {
        let magic = !escaped && matches!(at, '*' | '?' | '[' | '{');
        escaped = !escaped && at == '\\';
        magic
    })
}

#[cfg(test)]
#[path = "resolve_glob_tests.rs"]
mod tests;
