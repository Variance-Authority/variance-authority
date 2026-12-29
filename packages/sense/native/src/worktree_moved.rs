//! The working tree against the index, after the index moved under a watch:
//! a branch switch, a reset, a commit. Compared where Watchman reports a file
//! moved since a held listing, and read from that listing everywhere else.
//!
//! A path Watchman reports nothing for holds the bytes the held listing named
//! when it was taken, so a clean one needs no stat: what it holds is that
//! listing's object name, and the index entry either names it or the path is
//! edited. A path the index tracks that the listing did not hold clean, and
//! every path that moved, is compared as `worktree_status` compares the whole
//! tree. The untracked half is the listing's untracked paths and the moved
//! ones git neither tracks nor ignores, and the directories whose
//! `.gitignore` moved, walked again.
//!
//! `None` hands the question back to the walk of the whole tree: where
//! that walk would hand it to `git status`, and where a repository was made
//! below the root since, which no file event says is not ours to list.

// compass: variance-authority.reach.source-scan

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
use std::io::Write;
use std::path::Path;
use std::process::{Command, Stdio};

use bstr::ByteSlice;
use gix_index::entry::{Flags, Mode, Stage};

use super::worktree_status::{can_compare, changes, worktree, Changes, Config, Paths};
use crate::git::Snapshot;
use crate::git_store::Checkout;

/// A listing held since a Watchman clock, and every file below the root
/// Watchman reports moved since it.
pub(crate) struct Before<'a> {
    pub(crate) listing: &'a Snapshot,
    pub(crate) moved: &'a [String],
}

/// The working tree walked against the index where `before` cannot say, or
/// `None` where the walk of the whole tree must answer.
pub(crate) fn walk(head: &Checkout, config: &Config, before: &Before, index: &gix_index::File) -> Option<Changes> {
    if !can_compare(head, config, index) { return None; }
    let (prefix, top) = (head.prefix.as_bytes(), head.top.as_path());
    let moved: HashSet<&[u8]> = before.moved.iter().map(|path| path.as_bytes()).collect();
    if moved.iter().any(|path| path.split(|byte| *byte == b'/').any(|part| part == b".git")) {
        return None;
    }
    let listing = before.listing;
    // A name the listing respelled is no name to find on disk.
    if listing.paths.iter().chain(&listing.unhashed).any(|path| path.contains('\u{FFFD}')) {
        return None;
    }
    let held: HashMap<&[u8], (&[u8; 20], bool)> = listing.paths.iter().zip(&listing.oids).zip(&listing.regular).map(|((path, oid), regular)| (path.as_bytes(), (oid, *regular))).collect();

    // The entries the listing speaks for leave the index the comparison reads.
    let mut dirty = Paths::new();
    let mut trimmed = index.clone();
    trimmed.remove_entries(|_, path, entry| {
        let Some(path) = path.strip_prefix(prefix) else {
            return true;
        };
        let plain = entry.stage() == Stage::Unconflicted && !entry.flags.intersects(Flags::ASSUME_VALID | Flags::INTENT_TO_ADD) && (entry.mode == Mode::FILE || entry.mode == Mode::FILE_EXECUTABLE);
        match held.get(path) {
            Some((oid, true)) if plain && !moved.contains(path) => {
                if oid.as_slice() != entry.id.as_bytes() {
                    dirty.insert(path.to_vec());
                }
                true
            }
            _ => false,
        }
    });
    let tracked = |path: &[u8]| {
        let mut full = prefix.to_vec();
        full.extend_from_slice(path);
        index.entry_by_path(full.as_bstr()).is_some()
    };

    // A directory whose `.gitignore` moved may hide or show any file below it, and is walked again.
    let mut again: Vec<Vec<u8>> = moved
        .iter()
        .filter_map(|path| match path.rsplit_once_str("/") {
            Some((dir, name)) if name == b".gitignore" => Some(dir.to_vec()),
            None if *path == b".gitignore" => Some(Vec::new()),
            _ => None,
        })
        .filter(|dir| top.join(gix_path::from_bstr(join(prefix, dir).as_bstr()).ok().unwrap_or_default()).is_dir())
        .collect();
    again.sort();
    again.dedup_by(|below, above| below.starts_with(above) && (above.is_empty() || below.get(above.len()) == Some(&b'/')));
    let outside = |path: &[u8]| !again.iter().any(|dir| dir.is_empty() || (path.starts_with(dir) && path.get(dir.len()) == Some(&b'/')));

    let mut nested = HashMap::new();
    let candidates: Vec<&[u8]> = listing
        .paths
        .iter()
        .chain(&listing.unhashed)
        .map(|path| path.as_bytes())
        .filter(|path| !moved.contains(path))
        .chain(moved.iter().copied().filter(|path| on_disk(top, &join(prefix, path)) && nested_above(top, prefix, path, &mut nested).is_none()))
        .filter(|path| outside(path) && !tracked(path))
        .collect();

    let (compared, ignored, walked) = std::thread::scope(|scope| {
        let ignored = scope.spawn(|| ignored(&top.join(&head.prefix), &candidates));
        let walked = scope.spawn(|| {
            let dirs: Vec<Vec<u8>> = again.iter().map(|dir| join(prefix, dir).trim_end_with(|c| c == '/').to_vec()).collect();
            if dirs.is_empty() { Some(BTreeSet::new()) } else { super::worktree_untracked::untracked_below(head, &index, config, dirs) }
        });
        (worktree(head, &trimmed, config), ignored.join().ok().and_then(|(found, whole)| whole.then_some(found)), walked.join().ok().flatten())
    });
    let (removed, compared) = compared?;
    dirty.extend(compared);
    let ignored = ignored?;
    let mut untracked = walked?;
    untracked.extend(candidates.into_iter().filter(|path| !ignored.contains(*path)).map(<[u8]>::to_vec));
    Some(changes(removed, dirty, untracked))
}

fn join(prefix: &[u8], path: &[u8]) -> Vec<u8> {
    [prefix, path].concat()
}

/// Whether a file or link is at `path`, from the top of the checkout.
fn on_disk(top: &Path, path: &[u8]) -> bool {
    gix_path::from_bstr(path.as_bstr()).is_ok_and(|path| std::fs::symlink_metadata(top.join(path)).is_ok_and(|meta| !meta.is_dir()))
}

/// The outermost directory above `path`, below the root, that holds a repository of its own or is a link: git may refuse a path beyond it.
fn nested_above<'p>(top: &Path, prefix: &[u8], path: &'p [u8], seen: &mut HashMap<Vec<u8>, bool>) -> Option<&'p [u8]> {
    let mut at = 0;
    while let Some(slash) = path[at..].find_byte(b'/') {
        let dir = &path[..at + slash];
        let nested = *seen.entry(dir.to_vec()).or_insert_with(|| {
            gix_path::from_bstr(join(prefix, dir).as_bstr()).is_ok_and(|dir| {
                let dir = top.join(dir);
                std::fs::symlink_metadata(dir.join(".git")).is_ok() || dir.is_symlink()
            })
        });
        if nested {
            return Some(dir);
        }
        at += slash + 1;
    }
    None
}

/// Which of `paths`, relative to `root`, git ignores, and whether it answered for every one of them.
/// A path beyond a nested repository or a link is ignored when that directory is, and otherwise as git answers from
/// inside it: a path in a submodule or beyond a link makes git refuse every path asked with it.
pub(crate) fn ignored(root: &Path, paths: &[&[u8]]) -> (HashSet<Vec<u8>>, bool) {
    let mut seen = HashMap::new();
    let mut asked: Vec<&[u8]> = Vec::new();
    let mut beyond: BTreeMap<&[u8], Vec<&[u8]>> = BTreeMap::new();
    for path in paths {
        match nested_above(root, b"", path, &mut seen) {
            Some(dir) => beyond.entry(dir).or_default().push(&path[dir.len() + 1..]),
            None => asked.push(path),
        }
    }
    asked.extend(beyond.keys());
    let (mut found, mut whole) = match check_ignore(root, &asked) {
        Some(found) => (found, true),
        None => (HashSet::new(), false),
    };
    for (dir, inner) in beyond {
        let within = |path: &[u8]| [dir, path].join(&b'/');
        if found.remove(dir) {
            found.extend(inner.into_iter().map(within));
            continue;
        }
        let (below, answered) = gix_path::from_bstr(dir.as_bstr()).map_or_else(|_| (HashSet::new(), false), |dir| ignored(&root.join(dir), &inner));
        found.extend(below.iter().map(|path| within(path)));
        whole &= answered;
    }
    (found, whole)
}

/// Git ignores every one of `paths` under `root`, so none of them is in a listing.
/// A tool's cache, a build's output: most of what moves in a checkout is these.
/// A tracked file is never ignored, whatever pattern matches it.
pub(crate) fn ignores_all(root: &str, paths: &[String]) -> bool {
    let paths: Vec<&[u8]> = paths.iter().map(|path| path.as_bytes()).collect();
    let (found, whole) = ignored(Path::new(root), &paths);
    whole && paths.iter().all(|path| found.contains(*path))
}

/// Which of `paths` git ignores, from `root`; `None` when git did not answer.
/// `check-ignore` left to spare the tracked files itself compares every path with every entry of the index:
/// 20,000 new files beside 107,000 tracked ones took it 25 s. Without the index it takes 0.3 s, and what is
/// tracked is taken out here.
fn check_ignore(root: &Path, paths: &[&[u8]]) -> Option<HashSet<Vec<u8>>> {
    if paths.is_empty() {
        return Some(HashSet::new());
    }
    let asked: Vec<u8> = paths.iter().flat_map(|path| path.iter().copied().chain([0])).collect();
    // For a handful of edits let git check the index (and refuse paths inside a gitlink).
    // Only ignored directories might still contain tracked files.
    let small = paths.len() <= 32 && asked.len() <= 32768;
    let mut child = Command::new("git")
        .arg("check-ignore")
        .args((!small).then_some("--no-index"))
        .args(["--stdin", "-z"])
        .current_dir(root)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;
    let mut pipe = child.stdin.take()?;
    // On its own thread, as `git::answer` writes: a long list outgrows the pipe while git writes back.
    std::thread::spawn(move || {
        let _ = pipe.write_all(&asked);
    });
    let output = child.wait_with_output().ok()?;
    // 1 is git ignoring none of them.
    let mut found: HashSet<Vec<u8>> = match output.status.code() {
        Some(0 | 1) => output.stdout.split(|byte| *byte == 0).filter(|path| !path.is_empty()).map(<[u8]>::to_vec).collect(),
        _ => return None,
    };
    let tracked = if small {
        if found.is_empty() {
            return Some(found);
        }
        let mut args = vec!["--literal-pathspecs", "ls-files", "-z", "--"];
        for path in &found {
            args.push(std::str::from_utf8(path).ok()?);
        }
        super::git(root.to_str()?, &args, None)?
    } else {
        super::git(root.to_str()?, &["ls-files", "-z"], None)?
    };
    let above: HashSet<&[u8]> = paths.iter().flat_map(|path| path.iter().enumerate().filter(|(_, byte)| **byte == b'/').map(|(at, _)| &path[..at])).collect();
    // A folder that holds a tracked file moved with it, so it is no more ignored than the file. Git lists a
    // folder's files together, so a folder the path before lay in is already taken out.
    let mut before: &[u8] = b"";
    for path in tracked.split(|byte| *byte == 0) {
        // Tracked, with a path below it: a submodule, whose own rules git reads only from inside it.
        if above.contains(path) {
            return None;
        }
        found.remove(path);
        for (at, _) in path.iter().enumerate().rev().filter(|(_, byte)| **byte == b'/') {
            if before.starts_with(&path[..=at]) {
                break;
            }
            found.remove(&path[..at]);
        }
        before = path;
    }
    Some(found)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_path_git_refuses_is_asked_where_git_answers_and_hides_no_other() {
        let root = std::env::temp_dir().join(format!("variance-ignored-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let git = |at: &str, args: &[&str]| {
            let done = Command::new("git").args(args).current_dir(root.join(at)).output().unwrap();
            assert!(done.status.success(), "{}", String::from_utf8_lossy(&done.stderr));
        };
        let write = |path: &str, text: &str| {
            std::fs::create_dir_all(root.join(path).parent().unwrap()).unwrap();
            std::fs::write(root.join(path), text).unwrap();
        };
        write(".gitignore", "dist\n");
        write("real/dist/a.js", "");
        for nested in ["sub", "dist/own"] {
            std::fs::create_dir_all(root.join(nested)).unwrap();
            git(nested, &["init", "-q"]);
        }
        write("sub/.gitignore", "lib\n");
        git("", &["init", "-q"]);
        git("", &["update-index", "--add", "--cacheinfo", "160000,1111111111111111111111111111111111111111,sub"]);
        std::os::unix::fs::symlink(root.join("real"), root.join("link")).unwrap();

        let ask = |paths: &[&str]| {
            let (found, whole) = ignored(&root, &paths.iter().map(|path| path.as_bytes()).collect::<Vec<_>>());
            let mut found: Vec<String> = found.into_iter().map(|path| String::from_utf8(path).unwrap()).collect();
            found.sort();
            (found, whole)
        };
        assert_eq!(
            ask(&["real/dist/a.js", "real/a.js", "sub/lib/a.js", "sub/a.js", "link/dist/a.js", "link/a.js", "dist/own/a.js"]),
            (["dist/own/a.js", "link/dist/a.js", "real/dist/a.js", "sub/lib/a.js"].map(String::from).to_vec(), true),
        );
        // A link out of every repository has no git to ask, and hides no answer git gave.
        let outside = root.with_extension("outside");
        std::fs::create_dir_all(&outside).unwrap();
        std::os::unix::fs::symlink(&outside, root.join("away")).unwrap();
        assert_eq!(ask(&["real/dist/a.js", "away/a.js"]), (vec!["real/dist/a.js".to_owned()], false));
        let _ = std::fs::remove_dir_all(&outside);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn a_folder_that_holds_a_tracked_file_is_not_ignored() {
        let root = std::env::temp_dir().join(format!("variance-ignored-folder-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(root.join("out/deep")).unwrap();
        std::fs::write(root.join(".gitignore"), "out\n").unwrap();
        std::fs::write(root.join("out/deep/kept.ts"), "").unwrap();
        for args in [&["init", "-q"][..], &["add", "-f", "out/deep/kept.ts"]] {
            assert!(Command::new("git").args(args).current_dir(&root).status().unwrap().success());
        }
        // What an event names when the whole folder is moved away.
        let ignores = |path: &str| ignores_all(root.to_str().unwrap(), &[path.to_owned()]);
        assert_eq!(["out", "out/deep", "out/deep/kept.ts", "out/other"].map(ignores), [false, false, false, true]);
        let _ = std::fs::remove_dir_all(&root);
    }
}
