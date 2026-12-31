//! Where each package's shipped code starts: the files its manifest offers,
//! read as the source they are built from.
//!
//! What a package ships is its manifest's to say. `exports`, `main`, `module`
//! and `bin` are what a consumer loads, and a runtime loads nothing else of it,
//! so a file they name is an entry whoever else imports it and whatever its
//! path says: a package whose every source file its own tests also import
//! still ships them, and so does one offering `./src/jest.ts` as `./jest`. The
//! exception is a package inside a test's fixtures, which offers its files to
//! that test (`read` in `orient_map_read.rs`). A path under
//! a build's output is read back through the `tsconfig` that emits it
//! (`emitted.rs`), by the same resolver the scan resolves an import with, so
//! `./dist/index.js` is `src/index.ts` whether or not the build ran.
//!
//! A subpath pattern names no file: its `*` stands for whatever a consumer
//! writes after the key. So each file the package holds is asked which
//! substitutions could reach it, and the same resolver answers each one;
//! `./dist/*.js` reaches `src/a/b.ts` through `a/b` exactly as a consumer's
//! `pkg/a/b` would.
//!
//! The root config's `entrypoints` is not read here: the fold reads it beside
//! these entries (`roles` in `orient_map_roles.rs`), and the kept map is keyed
//! by both, so a change to what a package offers or to what the config
//! declares folds the map again.

// compass: variance-authority.reach.relations

use std::collections::HashMap;
use std::path::Path;

use rayon::prelude::*;

use crate::package_owners::Package;
use crate::orient_map_inputs::Notes;

/// What resolving one package's entries found: the files it offers, and
/// what that read when the notes are taken.
pub(crate) struct Declared {
    pub(crate) entries: Vec<usize>,
    /// Whether it offers code that led to no counted file (`code_offered`).
    pub(crate) unfollowed: bool,
    pub(crate) reads: Option<crate::orient_map_inputs::Reads>,
}

/// Each package's declared entries, as indices into the counted files, by the
/// package's index in `packages`: the files its manifest offers that resolve to
/// a counted file it owns. Empty when it offers nothing that does, which is the
/// caller's to fall back from and to say so. `owner` is each counted file's
/// package. Each package is resolved by resolvers of its own from `notes`,
/// over the listing the scan used, under the default conditions; `None` for a
/// package `asked` leaves out, which is not resolved.
pub(crate) fn declared(root: &str, packages: &[&Package], counted: &HashMap<&str, usize>, owner: &[u32], notes: &Notes, asked: impl Fn(usize) -> bool + Sync) -> Vec<Option<Declared>> {
    let unresolved = |at: usize, package: &Package| asked(at).then(|| Declared { entries: Vec::new(), unfollowed: false, reads: notes.reads(&package.directory, None) });
    if packages.iter().all(|package| package.offers.is_empty()) {
        return packages.iter().enumerate().map(|(at, package)| unresolved(at, package)).collect();
    }
    let root = crate::resolve::checkout_root(Path::new(root));
    // A counted file under a directory the disk alone declines, such as a
    // tracked `build/`, is one git listed, and that is the word `resolve` takes.
    let known: HashMap<String, u32> = counted.keys().map(|&path| (path.to_owned(), 0)).collect();
    let mut path_of = vec![""; counted.len()];
    for (&path, &at) in counted {
        path_of[at] = path;
    }
    let mut owned = vec![Vec::new(); packages.len()];
    for (file, &package) in owner.iter().enumerate() {
        owned[package as usize].push(file);
    }
    packages
        .par_iter()
        .enumerate()
        .map(|(at, package)| {
            if package.offers.is_empty() || !asked(at) { return unresolved(at, package) }
            let (resolvers, seen) = notes.package();
            let from = root.join(&package.directory).join("package.json");
            let reaches = |request: &str| resolvers.resolve(&root, &from, request, Some(&known)).and_then(|file| counted.get(file.as_str()).copied());
            let (patterns, targets): (Vec<String>, Vec<String>) = package
                .offers
                .iter()
                .filter(|target| !target.starts_with('/'))
                // A manifest path is relative to the manifest, `./` or not; a
                // request without it would name an installed package.
                .map(|target| if target.starts_with("./") || target.starts_with("../") { target.clone() } else { format!("./{target}") })
                .partition(|target| target.contains('*'));
            let mut unfollowed = false;
            let mut entries = Vec::new();
            for target in &targets {
                match reaches(target) {
                    Some(file) if owner[file] as usize == at => entries.push(file),
                    Some(_) => {}
                    None => unfollowed |= code_offered(target),
                }
            }
            let prefix = if package.directory.is_empty() { String::new() } else { format!("{}/", package.directory) };
            for (offered, pattern) in patterns.iter().filter_map(|offered| Some((offered, offered.split_once('*')?))).filter(|(_, (_, tail))| !tail.contains('*')) {
                let before = entries.len();
                entries.extend(owned[at].iter().copied().filter(|&file| {
                    let Some(inside) = path_of[file].strip_prefix(&prefix) else { return false };
                    substitutions(inside, pattern.1).any(|x| reaches(&format!("{}{x}{}", pattern.0, pattern.1)) == Some(file))
                }));
                unfollowed |= entries.len() == before && code_offered(offered);
            }
            entries.sort_unstable();
            entries.dedup();
            drop(resolvers);
            Some(Declared { entries, unfollowed, reads: notes.reads(&package.directory, seen.as_deref()) })
        })
        .collect()
}

/// Whether an offered path may name code: it ends as a module does, or in no
/// extension, which a runtime completes. `package.json` or a stylesheet is
/// offered too, and leads to no source file by being none.
fn code_offered(target: &str) -> bool {
    crate::journeys_graph::code(target) || stem(target).len() == target.len()
}

/// `path` with its last segment's extension cut off.
fn stem(path: &str) -> &str {
    let name = path.rfind('/').map_or(0, |at| at + 1);
    path[name..].rfind('.').map_or(path, |dot| &path[..name + dot])
}

/// The strings a pattern's `*` could stand for to reach the file at `inside`,
/// its path within the package, given what follows the `*`: every trailing run
/// of whole segments left once that tail is cut off, with and without both
/// extensions, since a build's output names the file its source is emitted to.
fn substitutions<'a>(inside: &'a str, tail: &'a str) -> impl Iterator<Item = &'a str> {
    [(inside, tail), (inside, stem(tail)), (stem(inside), tail), (stem(inside), stem(tail))]
        .into_iter()
        .filter_map(|(path, tail)| path.strip_suffix(tail))
        .flat_map(|rest| std::iter::once(0).chain(rest.match_indices('/').map(|(at, _)| at + 1)).map(move |start| &rest[start..]))
        .filter(|x| !x.is_empty())
}

#[cfg(all(test, unix))]
#[path = "orient_map_entries_tests.rs"]
mod tests;
