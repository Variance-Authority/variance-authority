//! The files each unmerged change touches, by name, for `ask concurrent`:
//! every worktree's and every commit's read at once while the caller lists
//! the open pull requests. Git answers each question as `unmerged-changes.ts`
//! asks it; only the waiting is shared. A change's lines are read later, and
//! only for the files another change shares.

// compass: variance-authority.reach

use std::collections::{BTreeSet, HashMap, HashSet};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;
use std::thread::{self, JoinHandle};

use napi_derive::napi;

use crate::git::{git, hash_on_disk, parse_oid, Oid};

/// One change to read: the files on disk of the worktree at `at`, or the commit `head` read in the clone at `at`.
#[napi(object)]
pub struct ChangeAsked {
    pub at: String,
    pub head: String,
    pub worktree: bool,
}

/// What git said of one change, by name.
#[napi(object)]
#[derive(Default)]
pub struct ChangeNamed {
    /// Whether the clone holds the commit; a worktree's is always held.
    pub held: bool,
    /// Where it parts from the mainline; absent when they share no history or git could not say.
    pub base: Option<String>,
    /// The tracked files that differ from `base`, a file whose stat alone moved among them.
    pub files: Vec<String>,
    /// A worktree's files git does not track and does not ignore.
    pub untracked: Vec<String>,
    /// Whether git refused a read of it after its base, such as of an index it cannot read.
    pub unread: bool,
}

/// Changes being read; `take` waits for the last.
#[napi]
pub struct ChangeReads {
    running: Option<JoinHandle<Vec<ChangeNamed>>>,
}

#[napi]
impl ChangeReads {
    /// Every change asked, in the order asked.
    /// bound: one entry per change asked, each with the files that change touches, not the checkout's
    #[napi]
    pub fn take(&mut self) -> napi::Result<Vec<ChangeNamed>> {
        match self.running.take() {
            None => Err(napi::Error::from_reason("the change names were already taken")),
            Some(running) => running.join().map_err(|_| napi::Error::from_reason("the thread reading change names panicked")),
        }
    }
}

/// Starts reading each of `asked` against `mainline`, a ref git reads, and returns at once.
/// A worktree's untracked files are looked for among `within` alone when it is
/// given: the walk then reads only the folders on their paths, not the worktree.
/// bound: the worktrees and pull request heads of the repository, and the files of the asking change
#[napi]
pub fn read_change_names(asked: Vec<ChangeAsked>, mainline: String, within: Option<Vec<String>>) -> ChangeReads {
    ChangeReads { running: Some(thread::spawn(move || each(&asked, |one| named(one, &mainline, within.as_deref().map_or(Among::All, Among::Untracked))))) }
}

/// Starts reading each of `asked` against `mainline`, as `read_change_names`
/// does, within `scope` alone, each a file or a folder: a worktree's files,
/// tracked and untracked, and a commit's, are those of the scope, and a
/// worktree is never read whole.
/// bound: the worktrees and recent branches that touch one change's packages, and the files of those packages
#[napi]
pub fn read_changes_within(asked: Vec<ChangeAsked>, mainline: String, scope: Vec<String>) -> ChangeReads {
    ChangeReads { running: Some(thread::spawn(move || each(&asked, |one| named(one, &mainline, Among::Every(&scope))))) }
}

/// Which files of a change are read: all of them, its untracked ones among
/// the paths given and its tracked ones whole, or every one among them.
#[derive(Clone, Copy)]
enum Among<'a> {
    All,
    Untracked(&'a [String]),
    Every(&'a [String]),
}

/// `read` of every one of `asked`, on as many threads as the machine runs, in the order asked.
fn each<T: Sync, R: Send + Default>(asked: &[T], read: impl Fn(&T) -> R + Sync) -> Vec<R> {
    let next = AtomicUsize::new(0);
    let out: Mutex<Vec<R>> = Mutex::new(std::iter::repeat_with(R::default).take(asked.len()).collect());
    let threads = thread::available_parallelism().map_or(4, usize::from).min(asked.len());
    thread::scope(|scope| {
        for _ in 0..threads {
            scope.spawn(|| loop {
                let at = next.fetch_add(1, Ordering::Relaxed);
                let Some(one) = asked.get(at) else { break };
                let answer = read(one);
                if let Ok(mut out) = out.lock() {
                    out[at] = answer;
                }
            });
        }
    });
    out.into_inner().unwrap_or_default()
}

/// Configuration a name is read under, whatever the operator's own says: `GIT_PLAIN` in `git-plain.ts`, and no optional lock.
const PLAIN: [&str; 7] = ["--no-optional-locks", "-c", "core.quotePath=false", "-c", "diff.noprefix=false", "-c", "diff.mnemonicPrefix=false"];

fn run(at: &str, args: &[&str], stdin: Option<Vec<u8>>) -> Option<Vec<u8>> {
    let all: Vec<&str> = PLAIN.iter().copied().chain(args.iter().copied()).collect();
    git(at, &all, stdin)
}

fn names(listed: &[u8]) -> Vec<String> {
    listed.split(|byte| *byte == 0).filter(|name| !name.is_empty()).map(|name| String::from_utf8_lossy(name).into_owned()).collect()
}

fn named(one: &ChangeAsked, mainline: &str, among: Among) -> ChangeNamed {
    let held = one.worktree || run(&one.at, &["cat-file", "-e", &format!("{}^{{commit}}", one.head)], None).is_some();
    if !held {
        return ChangeNamed::default();
    }
    let base = run(&one.at, &["merge-base", &one.head, mainline], None).map(|said| String::from_utf8_lossy(&said).trim().to_owned()).filter(|base| !base.is_empty());
    let Some(base) = base else {
        return ChangeNamed { held, ..ChangeNamed::default() };
    };
    let read = if one.worktree {
        on_disk(&one.at, &base, among)
    } else {
        committed(&one.at, &base, &one.head, match among {
            Among::Every(scope) => Some(scope),
            Among::All | Among::Untracked(_) => None,
        })
    };
    match read {
        Some((files, untracked)) => ChangeNamed { held, base: Some(base), files, untracked, unread: false },
        None => ChangeNamed { held, base: Some(base), unread: true, ..ChangeNamed::default() },
    }
}

/// As many bytes of names as go on git's command line; Windows refuses one past 32,767 characters.
/// How many bytes of paths one command line names: past it, paths are named by their folders.
const NAMED: usize = 16_000;

/// `within` as pathspecs one command line can carry: each path, or, where they
/// are too long together, their folders, folded upward until they fit, and the
/// whole tree as `.` at the last. A folded answer is kept to `within` by [`among`].
pub(crate) fn fitted(within: &[String]) -> Vec<String> {
    let mut paths: BTreeSet<String> = within.iter().cloned().collect();
    while paths.iter().map(|path| path.len() + 1).sum::<usize>() > NAMED {
        let folders: BTreeSet<String> = paths.iter().map(|path| path.rsplit_once('/').map_or(String::new(), |(folder, _)| folder.to_owned())).collect();
        if folders.contains("") {
            return vec![".".to_owned()];
        }
        paths = folders;
    }
    paths.into_iter().collect()
}

/// `files` kept to `within`, where `named` folded it: as if each had been named.
fn kept<T>(files: &mut Vec<T>, file: impl Fn(&T) -> &str, within: &[String], named: &[String]) {
    if named.len() == within.len() && named.iter().zip(within).all(|(one, other)| one == other) {
        return;
    }
    let within: HashSet<&str> = within.iter().map(String::as_str).collect();
    files.retain(|one| among(file(one), &within));
}

/// The files commit `head` changes from `base`, among `within` alone when given.
fn committed(at: &str, base: &str, head: &str, within: Option<&[String]>) -> Option<(Vec<String>, Vec<String>)> {
    let named = within.map(|within| (within, fitted(within)));
    let mut args = vec!["--literal-pathspecs", "diff-tree", "-r", "--name-only", "-z", "--no-renames", base, head];
    if let Some((_, paths)) = &named {
        args.push("--");
        args.extend(paths.iter().map(String::as_str));
    }
    let mut files = names(&run(at, &args, None)?);
    if let Some((within, paths)) = &named {
        kept(&mut files, |file| file, within, paths);
    }
    Some((files, Vec::new()))
}

/// Whether `file` is one of `within`, or lies under one of them.
fn among(file: &str, within: &HashSet<&str>) -> bool {
    within.contains(file) || file.match_indices('/').any(|(at, _)| within.contains(&file[..at]))
}

/// The worktree's tracked files that differ from `base`, and its untracked
/// ones, each kept to the paths `among` names for it.
fn on_disk(at: &str, base: &str, among: Among) -> Option<(Vec<String>, Vec<String>)> {
    let (within, scoped) = match among {
        Among::All => (None, false),
        Among::Untracked(within) => (Some(within), false),
        Among::Every(scope) => (Some(scope), true),
    };
    let mut listing = vec!["--literal-pathspecs", "ls-files", "--others", "--exclude-standard", "--full-name", "-z"];
    let named = within.map(|within| (within, fitted(within)));
    if let Some((_, paths)) = &named {
        listing.push("--");
        listing.extend(paths.iter().map(String::as_str));
    }
    let mut diffing = vec!["--literal-pathspecs", "diff-index", "--raw", "-z", "--no-renames", base];
    if let (true, Some((_, paths))) = (scoped, &named) {
        diffing.push("--");
        diffing.extend(paths.iter().map(String::as_str));
    }
    // Both walk the worktree, and neither waits for the other: on a large one the walk is the whole cost.
    let (listed, diffed) = thread::scope(|scope| {
        let listed = scope.spawn(|| run(at, &listing, None));
        let diffed = run(at, &diffing, None);
        (listed.join().ok().flatten(), diffed)
    });
    // bound: the change's own new files — ignored files are excluded, so what is left is what the change adds
    let mut untracked = names(&listed?);
    let (mut files, mut unhashed) = raw_changes(&diffed?);
    if let Some((within, paths)) = &named {
        kept(&mut untracked, |file| file, within, paths);
        if scoped {
            kept(&mut files, |file| file, within, paths);
            kept(&mut unhashed, |(file, _)| file, within, paths);
        }
    }
    let paths: Vec<&[u8]> = unhashed.iter().map(|(file, _)| file.as_bytes()).collect();
    // An empty answer is a batch git could not hash whole: every file in it stays a change.
    let hashed: HashMap<Vec<u8>, Oid> = hash_on_disk(at, b"", &paths).into_iter().collect();
    files.extend(unhashed.into_iter().filter(|(file, blob)| hashed.get(file.as_bytes()) != Some(blob)).map(|(file, _)| file));
    Some((files, untracked))
}

/// The files of a `diff-index --raw -z`, and apart from them each regular
/// file whose bytes git did not hash, with the blob `base` holds for it.
/// `diff-index` reads the index's stat, so it lists a file whose stat alone
/// moved beside one whose bytes did: hashing tells them apart. A name
/// `--stdin-paths` cannot take, one with a line break or an opening quote,
/// stays a change.
pub(crate) fn raw_changes(raw: &[u8]) -> (Vec<String>, Vec<(String, Oid)>) {
    let fields: Vec<&[u8]> = raw.split(|byte| *byte == 0).collect();
    let mut changed = Vec::new();
    let mut unhashed = Vec::new();
    for pair in fields.chunks(2).filter(|pair| pair.len() == 2 && !pair[0].is_empty()) {
        let record = String::from_utf8_lossy(pair[0]);
        let file = String::from_utf8_lossy(pair[1]).into_owned();
        let parts: Vec<&str> = record.trim_start_matches(':').split(' ').collect();
        let [old_mode, new_mode, old_blob, new_blob, status] = parts[..] else {
            changed.push(file);
            continue;
        };
        let regular = matches!(new_mode, "100644" | "100755");
        let not_hashed = new_blob.bytes().all(|byte| byte == b'0');
        // `--stdin-paths` reads a line, and unquotes one that opens with a quote: such a name stays a change.
        let readable = !file.contains('\n') && !file.starts_with('"');
        let old = parse_oid(old_blob.as_bytes()).filter(|_| status == "M" && old_mode == new_mode && regular && not_hashed && readable);
        if let Some(old) = old {
            unhashed.push((file, old));
        } else {
            changed.push(file);
        }
    }
    (changed, unhashed)
}

#[cfg(test)]
#[path = "change_names_tests.rs"]
mod tests;
