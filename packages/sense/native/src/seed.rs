//! Repository files under configured roots, selected from Git identity when available.

use std::fs;
use std::path::{Component, Path, PathBuf};

use napi_derive::napi;
use rayon::prelude::*;
use rayon::ThreadPoolBuilder;

const READERS: usize = 6;

/// Every readable path of `paths`, which Git lists, below the configured roots.
/// One call for the whole list, since the answer is a part of it.
///
/// bound: the paths the caller already holds
#[napi(js_name = "seedPaths", catch_unwind)]
pub fn seed_listed(root: String, dirs: Vec<String>, paths: Vec<String>) -> Vec<String> {
    seed_paths(&root, &dirs, &paths)
}

/// Select readable paths from the snapshot that supplies their content identity.
pub(crate) fn seed_paths(root: &str, dirs: &[String], paths: &[String]) -> Vec<String> {
    let root = PathBuf::from(root);
    let prefixes: Vec<String> = dirs
        .iter()
        .filter_map(|dir| {
            let absolute = if Path::new(dir).is_absolute() {
                PathBuf::from(dir)
            } else {
                root.join(dir)
            };
            repo_path(&root, &absolute)
        })
        .collect();

    paths
        .iter()
        .filter(|path| readable(path) && prefixes.iter().any(|prefix| below(path, prefix)))
        .cloned()
        .collect()
}

/// The seeds of a snapshot: the paths git named a digest for, and the ones it
/// could not, such as a tracked link to nothing. What cannot be read is
/// charged as unknown by the scan that tries, never dropped from it.
pub(crate) fn seeds_of(root: &str, dirs: &[String], snapshot: &crate::git::Snapshot) -> Vec<String> {
    let mut seeds = seed_paths(root, dirs, &snapshot.paths);
    let unhashed = seed_paths(root, dirs, &snapshot.unhashed);
    if !unhashed.is_empty() {
        seeds.extend(unhashed);
        seeds.sort_unstable_by(|a, b| crate::order::code_unit(a, b));
    }
    seeds
}

/// Whether some reader claims `path`. Seeding is where a language enters the
/// graph at all: a file no reader claims is never opened, resolved or reported,
/// so the seeder asks the table the reader reads by, `language_of`, rather than
/// keeping a list of its own (`native-readable.check.ts` holds that table to
/// the TypeScript ones).
fn readable(path: &str) -> bool {
    crate::read_any::language_of(path).is_some()
}

fn every(_: &str) -> bool {
    true
}

fn below(path: &str, prefix: &str) -> bool {
    let relative = if prefix.is_empty() {
        path
    } else if let Some(relative) = path
        .strip_prefix(prefix)
        .and_then(|path| path.strip_prefix('/'))
    {
        relative
    } else {
        return false;
    };
    let mut components = relative.split('/').peekable();
    while let Some(component) = components.next() {
        // Every path seeded here is one Git lists, so a tracked `build/` is
        // source; the disk walk below still declines it.
        if components.peek().is_some() && crate::path::excluded_when_listed(component) {
            return false;
        }
    }
    !relative.is_empty()
}

struct Directory {
    absolute: PathBuf,
    prefix: String,
    seeded: bool,
}

struct Found {
    directories: Vec<Directory>,
    files: Vec<String>,
}

/// Every readable file under the configured roots, for a scan Git does not
/// describe, with independent directory reads fanned over the filesystem width.
#[napi(catch_unwind)]
pub fn seed_files(root: String, dirs: Vec<String>) -> Vec<String> {
    walk(&PathBuf::from(root), dirs, readable, &[])
}

/// Every file of the working tree, for a scan Git does not describe: what the
/// languages that resolve over the tree ask about, manifests included. A
/// repository of its own is stepped over unless it is one of `asked`, or holds
/// one: its manifests are what resolves the files asked for.
pub(crate) fn disk_listing(root: &Path, asked: &[String]) -> Vec<String> {
    let asked: Vec<String> = asked.iter().filter_map(|dir| repo_path(root, &root.join(dir))).filter(|dir| !dir.is_empty()).collect();
    walk(root, vec![String::new()], every, &asked)
}

fn walk(root: &Path, dirs: Vec<String>, keep: fn(&str) -> bool, asked: &[String]) -> Vec<String> {
    let mut pending: Vec<Directory> = dirs
        .into_iter()
        .filter_map(|dir| {
            let absolute = if Path::new(&dir).is_absolute() {
                PathBuf::from(dir)
            } else {
                root.join(dir)
            };
            let prefix = repo_path(root, &absolute)?;
            Some(Directory {
                absolute,
                prefix,
                seeded: true,
            })
        })
        .collect();
    let mut files = Vec::new();
    let pool = ThreadPoolBuilder::new().num_threads(READERS).build();

    while !pending.is_empty() {
        let work = || pending.par_iter().map(|directory| read(directory, keep, asked)).collect::<Vec<_>>();
        let found = crate::acquire::on_pool(&pool, work);
        pending = Vec::new();
        for mut batch in found.into_iter().flatten() {
            pending.append(&mut batch.directories);
            files.append(&mut batch.files);
        }
    }

    files.sort_unstable_by(|left, right| crate::order::code_unit(left, right));
    files
}

/// Every file in one directory that `keep` keeps, unless it is a
/// repository of its own that holds no directory `asked` for.
///
/// A checkout inside a checkout — a worktree, a vendored clone — is a different
/// repository that happens to sit at this path. Git tracks none of its files, so
/// every one misses the digest lookup and is opened and parsed on every run; and
/// its files are another repository's copies of these ones, which doubles every
/// count taken over the walk. A seed is never tested this way, only what is found
/// beneath it: a caller that points the scan at a checkout means that checkout.
///
/// A configured directory that is not there contributes nothing; the caller is
/// the one that can say whether an empty result is wrong.
fn read(directory: &Directory, keep: fn(&str) -> bool, asked: &[String]) -> Option<Found> {
    let entries: Vec<_> = fs::read_dir(&directory.absolute)
        .ok()?
        .filter_map(Result::ok)
        .collect();
    if !directory.seeded && entries.iter().any(|entry| entry.file_name() == ".git") {
        return None;
    }

    let mut directories = Vec::new();
    let mut files = Vec::new();
    for entry in entries {
        let name = entry.file_name();
        let name = name.to_string_lossy().into_owned();
        let path = entry.path();
        let at = if directory.prefix.is_empty() {
            name.clone()
        } else {
            format!("{}/{}", directory.prefix, name)
        };
        let kind = entry.file_type().ok()?;
        if kind.is_dir() {
            if !crate::path::excluded(&name) {
                let seeded = asked.iter().any(|dir| dir.strip_prefix(at.as_str()).is_some_and(|rest| rest.is_empty() || rest.starts_with('/')));
                directories.push(Directory {
                    absolute: path,
                    prefix: at,
                    seeded,
                });
            }
        } else if keep(&name) {
            files.push(at);
        }
    }
    Some(Found { directories, files })
}

fn repo_path(root: &Path, absolute: &Path) -> Option<String> {
    let relative = absolute.strip_prefix(root).ok()?;
    let mut parts = Vec::new();
    for component in relative.components() {
        let Component::Normal(part) = component else {
            return None;
        };
        parts.push(part.to_str()?);
    }
    Some(parts.join("/"))
}

#[cfg(test)]
mod tests {
    use super::{disk_listing, seed_paths};

    /// `world.test.ts`: walks the tree the scan would, and skips what a scan skips.
    #[test]
    fn a_disk_listing_holds_every_file_and_skips_what_a_scan_skips() {
        let root = std::env::temp_dir().join(format!("sense-disk-listing-{}", std::process::id()));
        for (path, contents) in [("Cargo.toml", "[package]\nname = \"held\"\n"), ("src/lib.rs", ""), ("node_modules/dep/index.js", "")] {
            let file = root.join(path);
            std::fs::create_dir_all(file.parent().unwrap()).unwrap();
            std::fs::write(file, contents).unwrap();
        }
        let listed = disk_listing(&root, &[]);
        std::fs::remove_dir_all(&root).unwrap();
        assert_eq!(listed, ["Cargo.toml", "src/lib.rs"]);
    }

    #[test]
    fn snapshot_seeds_stay_below_roots_and_out_of_generated_directories() {
        let paths = [
            "jira/build/tooling.ts".to_owned(),
            "jira/dist/built.js".to_owned(),
            "jira/src/a.ts".to_owned(),
            "jira/src/a.css".to_owned(),
            "jira/src/readme.md".to_owned(),
            "platform/button.tsx".to_owned(),
        ];

        assert_eq!(
            seed_paths("/repo", &["jira".to_owned()], &paths),
            ["jira/build/tooling.ts", "jira/src/a.ts", "jira/src/a.css"]
        );
    }
}
