//! Every tracked path under a root, with the digest of the bytes on disk.
//!
//! Git's index supplies tracked paths and blob identities. `worktree_status`
//! compares the working tree with that same loaded index; Git answers where
//! its monitor, untracked cache or checkout mode owns the comparison. Neither
//! inventory nor comparison traverses HEAD's object tree.
//! The overlay rules are that file's and are reproduced exactly — a digest may
//! cause work to be skipped only when it names the bytes being scanned, and a
//! stale digest on an edited file is the one unforgivable error.
//!
//! What moves is where the output lands. A repository of four hundred thousand
//! paths is a hundred and eighty megabytes of NUL-delimited text; decoded into
//! JavaScript it is four hundred thousand strings and a `Map` to hold them,
//! before a single file has been read. Parsed here it is one `Vec` of paths and
//! one of twenty-byte object names, and the boundary carries the answers a
//! caller actually asks for.

use std::collections::HashMap;
use std::io::Write;
use std::process::{Command, Output, Stdio};

use crate::git::git_porcelain::{configured, porcelain, settings_of, untracked_question};
use crate::stages::{part, summed, Sum};

/// A git object name, unformatted. Twenty bytes rather than forty characters.
pub type Oid = [u8; 20];

pub struct Snapshot {
    pub paths: Vec<String>,
    pub oids: Vec<Oid>,
    /// Whether git says the path is a regular file: indexed with a file mode
    /// and unchanged since. A symbolic link is a blob too, and `status` prints
    /// no mode for what it names, so neither is vouched for.
    pub regular: Vec<bool>,
    /// Paths the working tree holds and git gave no digest for. They are not
    /// in `paths`, and a directory holding one is not listed by what `paths`
    /// has in it.
    pub unhashed: Vec<String>,
}

/// Every tracked path under `root`, or nothing when git cannot answer.
///
/// Nothing rather than an error, for the reason `tree.ts` gives: the scanner's
/// own digest is correct and merely slower, and a tool that refused to run
/// outside a repository would be useless in exactly the tarball and sandbox
/// cases it should handle quietly.
pub fn snapshot(root: &str) -> Option<Snapshot> {
    snapshot_of(root, true, None).map(|(snapshot, _)| snapshot)
}

/// A snapshot using the held listing where Watchman says no file moved.
pub(crate) fn snapshot_since(root: &str, before: &worktree_moved::Before) -> Option<(Snapshot, bool)> {
    snapshot_of(root, true, Some(before))
}

/// Tests ask both the native comparison and Git for the same working bytes.
fn snapshot_of(root: &str, compared: bool, before: Option<&worktree_moved::Before>) -> Option<(Snapshot, bool)> {
    let checkout = summed(Sum::Locate, || crate::git_store::checkout(std::path::Path::new(root)))?;
    let index_stamp = crate::file_stamp::stamp(&checkout.index);
    if index_stamp.is_none() && checkout.index.try_exists().ok()? { return None; }
    let (inventory, listed) = std::thread::scope(|scope| {
        let listed = scope.spawn(|| configured(root));
        (summed(Sum::Inventory, || inventory::read(&checkout)), listed.join().ok())
    });
    let inventory = inventory?;
    let listed = listed?;
    let prefix = checkout.prefix.as_bytes();
    let config = worktree_status::config_of(&listed);
    let walked = inventory.index.as_ref().filter(|_| compared).and_then(|index| {
        std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            let _worktree = part(Sum::Worktree);
            let moved = before.and_then(|before| worktree_moved::walk(&checkout, &config, before, index));
            let followed = moved.is_some();
            moved.or_else(|| worktree_status::walk(&checkout, &config, index)).map(|changes| (changes, followed))
        })).ok().flatten()
    });
    let (status, followed) = match walked {
        Some((changes, followed)) => (Some(Status::Known(changes)), followed),
        None => {
            let mut args = vec!["--no-optional-locks", "status", "--porcelain=v1", "-z"];
            args.extend(untracked_question(prefix, settings_of(&listed)));
            (summed(Sum::GitStatus, || git(root, &args, None)).map(Status::Printed), false)
        }
    };
    let mut listed = Vec::with_capacity(inventory.blobs.len());
    let mut links = std::collections::HashSet::new();
    for (path, id, link) in inventory.blobs {
        if link { links.insert(path.clone()); }
        let mut oid = [0u8; 20];
        oid.copy_from_slice(id.as_bytes());
        listed.push((path, oid));
    }

    let (moved, unhashed) = match summed(Sum::Overlay, || overlay(root, prefix, status, &links)) {
        Some((moved, unhashed)) => (Some(moved), unhashed),
        None => (None, Vec::new()),
    };
    let _merge = part(Sum::Merge);
    // Indexed links come from a set, so the order is fixed here: the listing writes it into the segment.
    let mut unhashed: Vec<String> = unhashed.iter().map(|path| String::from_utf8_lossy(path).into_owned()).collect();
    unhashed.sort_by(|a, b| crate::order::code_unit(a, b));
    let mut unvouched = links;
    unvouched.extend(moved.iter().flat_map(|moved| moved.keys().cloned()));
    let held = match moved {
        None => Vec::new(),
        Some(moved) if moved.is_empty() => listed,
        Some(moved) => {
            let kept: Vec<(Vec<u8>, Oid)> = listed.into_iter().filter(|(path, _)| !moved.contains_key(path)).collect();
            let mut added: Vec<(Vec<u8>, Oid)> = moved.into_iter().filter_map(|(path, oid)| oid.map(|oid| (path, oid))).collect();
            added.sort_unstable_by(|a, b| a.0.cmp(&b.0));
            merge(kept, added)
        }
    };

    let mut by_path: Vec<(String, Oid, bool)> = held
        .into_iter()
        .map(|(path, oid)| {
            let regular = !unvouched.contains(&path);
            (String::from_utf8_lossy(&path).into_owned(), oid, regular)
        })
        .collect();
    // Byte order and code unit order part only past U+E000, and a name git could
    // not spell as UTF-8 is respelled above; either way this is checked, not assumed.
    if !by_path.is_sorted_by(|a, b| crate::order::code_unit(&a.0, &b.0).is_le()) {
        by_path.sort_unstable_by(|a, b| crate::order::code_unit(&a.0, &b.0));
    }

    let mut paths: Vec<String> = Vec::with_capacity(by_path.len());
    let mut oids = Vec::with_capacity(by_path.len());
    let mut regular = Vec::with_capacity(by_path.len());
    for (path, oid, vouched) in by_path {
        paths.push(path);
        oids.push(oid);
        regular.push(vouched);
    }

    // An atomic index replacement must not pair old blob identities with newer status.
    let after = crate::file_stamp::stamp(&checkout.index);
    if after != index_stamp || (after.is_none() && checkout.index.try_exists().ok()?) { return None; }
    Some((Snapshot { paths, oids, regular, unhashed }, followed))
}

/// What the working tree says instead of the index: compared in-process, or printed by `status`.
enum Status {
    Known(crate::git::worktree_status::Changes),
    Printed(Vec<u8>),
}

/// What the working tree says instead of the indexed listing, path by path:
/// `Some` is a digest for the bytes on disk, and `None` a path not there to name
/// — deleted, renamed away, or unreadable.
pub(crate) type Moved = HashMap<Vec<u8>, Option<Oid>>;

/// Every path the working tree disagrees about, with the ones it holds that
/// hashed nothing, or `None` when git did not answer and every indexed digest
/// is withdrawn with it.
///
/// Porcelain status spells every path from the top of the checkout, wherever it
/// runs, and ignores `status.relativePaths`. So each path loses `prefix` here,
/// the scan root's place in the checkout, to match the listing's names, and a
/// path beside the root is dropped: a rename across the root is a deletion or
/// an addition on the root's side.
///
/// Failure removes the disagreeing paths rather than leaving them: a stale
/// digest on an edited file is a subject nobody observes, and no digest at all
/// is a file the scan hashes for itself.
fn overlay(root: &str, prefix: &[u8], status: Option<Status>, links: &std::collections::HashSet<Vec<u8>>) -> Option<(Moved, Vec<Vec<u8>>)> {
    let (mut moved, mut dirty) = match status? {
        Status::Known(changes) => (changes.gone.into_iter().map(|path| (path, None)).collect(), changes.dirty),
        Status::Printed(printed) => porcelain(root, prefix, &printed)?,
    };

    // A link's object is the path it holds, not the bytes behind it, so a link is named as an edited file is.
    let unlisted: Vec<Vec<u8>> = links.iter().filter(|link| !moved.contains_key(*link) && !dirty.contains(link)).cloned().collect();
    dirty.extend(unlisted);
    if dirty.is_empty() {
        return Some((moved, Vec::new()));
    }

    // Hashed nothing: the path is not a file, or it is unreadable or vanished
    // between the two calls. Withdrawing the entry hands the question back to
    // the scan rather than answering it with a digest for contents nobody saw.
    for path in &dirty {
        moved.insert(path.clone(), None);
    }
    // Only files go to `hash-object`. A submodule `status` names without a
    // trailing slash, or a link to a directory or to nothing, fails the batch,
    // and a failed batch withdraws every edited file's digest with its own.
    let files: Vec<&[u8]> = dirty.iter().map(Vec::as_slice).filter(|path| is_file(root, path)).collect();
    for (path, oid) in hash_on_disk(root, prefix, &files) {
        moved.insert(path, Some(oid));
    }
    let unhashed = dirty.into_iter().filter(|path| moved.get(path).is_some_and(Option::is_none)).collect();

    Some((moved, unhashed))
}

/// Two lists in byte order, as one.
fn merge(left: Vec<(Vec<u8>, Oid)>, right: Vec<(Vec<u8>, Oid)>) -> Vec<(Vec<u8>, Oid)> {
    let mut out = Vec::with_capacity(left.len() + right.len());
    let (mut left, mut right) = (left.into_iter().peekable(), right.into_iter().peekable());
    loop {
        let take_left = match (left.peek(), right.peek()) {
            (Some(l), Some(r)) => l.0 <= r.0,
            (Some(_), None) => true,
            (None, Some(_)) => false,
            (None, None) => return out,
        };
        out.extend(if take_left { left.next() } else { right.next() });
    }
}

/// Whether `path` is a file on disk, following a link as `hash-object` does.
///
/// Asked of the disk because the disk is what `hash-object` reads: a gitlink's
/// or a link's entry in `status` does not say what it points at now.
fn is_file(root: &str, path: &[u8]) -> bool {
    #[cfg(unix)]
    let path = std::path::Path::new(<std::ffi::OsStr as std::os::unix::ffi::OsStrExt>::from_bytes(path));
    #[cfg(not(unix))]
    let Ok(path) = std::str::from_utf8(path).map(std::path::Path::new) else {
        return false;
    };
    std::fs::metadata(std::path::Path::new(root).join(path)).is_ok_and(|meta| meta.is_file())
}

/// Blob digests for the bytes currently on disk.
///
/// The paths come back in the order they went in, which is the only thing
/// pairing them — `hash-object` prints digests and nothing else. A short answer
/// means git stopped early, on a path that went away or could not be opened
/// after `is_file` saw it, and pairing the survivors by position would attach
/// one file's digest to another's name; the whole batch is discarded instead.
///
/// `hash-object --stdin-paths` reads each path from the top of the checkout,
/// wherever it runs, so each goes in behind `prefix` and comes back without it.
/// Spelled from the top rather than absolute, a path matches `.gitattributes`
/// as it would from a scan at the top.
pub(crate) fn hash_on_disk(root: &str, prefix: &[u8], paths: &[&[u8]]) -> Vec<(Vec<u8>, Oid)> {
    if paths.is_empty() {
        return Vec::new();
    }
    let mut stdin = Vec::with_capacity(paths.iter().map(|path| prefix.len() + path.len() + 1).sum());
    for path in paths {
        stdin.extend_from_slice(prefix);
        stdin.extend_from_slice(path);
        stdin.push(b'\n');
    }

    let Some(out) = summed(Sum::HashObject, || git(root, &["hash-object", "--stdin-paths"], Some(stdin))) else {
        return Vec::new();
    };

    let lines: Vec<&[u8]> = out
        .split(|byte| *byte == b'\n')
        .filter(|line| !line.is_empty())
        .collect();
    if lines.len() != paths.len() {
        return Vec::new();
    }

    lines
        .iter()
        .zip(paths)
        .filter_map(|(line, path)| parse_oid(trim(line)).map(|oid| (path.to_vec(), oid)))
        .collect()
}

fn trim(line: &[u8]) -> &[u8] {
    let mut end = line.len();
    while end > 0 && line[end - 1].is_ascii_whitespace() {
        end -= 1;
    }
    &line[..end]
}

pub(crate) fn parse_oid(hex: &[u8]) -> Option<Oid> {
    if hex.len() != 40 {
        return None;
    }
    let mut oid = [0u8; 20];
    for (at, byte) in oid.iter_mut().enumerate() {
        *byte = (nibble(hex[at * 2])? << 4) | nibble(hex[at * 2 + 1])?;
    }
    Some(oid)
}

fn nibble(byte: u8) -> Option<u8> {
    match byte {
        b'0'..=b'9' => Some(byte - b'0'),
        b'a'..=b'f' => Some(byte - b'a' + 10),
        b'A'..=b'F' => Some(byte - b'A' + 10),
        _ => None,
    }
}

/// A git object name as this project spells a digest.
///
/// Prefixed, because this repository's own digests are `v1:` and the two schemes
/// must never be compared as though they were one.
pub fn spell(oid: &Oid) -> String {
    let mut out = String::with_capacity(44);
    out.push_str("git:");
    for byte in oid {
        out.push(HEX[(byte >> 4) as usize]);
        out.push(HEX[(byte & 0x0f) as usize]);
    }
    out
}

/// A raw object name for `cat-file --batch`.
pub fn hex(oid: &Oid) -> String {
    spell(oid)[4..].to_owned()
}

const HEX: [char; 16] = [
    '0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'a', 'b', 'c', 'd', 'e', 'f',
];

/// Run git in `root`, with an optional stdin, returning its stdout bytes.
///
/// Identity is never inherited into the child beyond what the environment
/// already holds: these are read-only queries and write no objects.
pub(crate) fn git(root: &str, args: &[&str], stdin: Option<Vec<u8>>) -> Option<Vec<u8>> {
    answer(root, args, stdin).ok()
}

/// [`git`], or why git did not answer: what it wrote to stderr, or how it
/// ended when it wrote nothing. For a caller whose answer is wrong without
/// git's, which then fails with git's own reason rather than a softer answer.
pub(crate) fn answer(root: &str, args: &[&str], stdin: Option<Vec<u8>>) -> Result<Vec<u8>, String> {
    run(root, args, stdin).map_err(|refused| reason(args, refused))
}

/// Why git did not answer `args`, as [`answer`] words it.
fn reason(args: &[&str], refused: Refused) -> String {
    match refused {
        Refused::Start(error) => format!("git did not start: {error}"),
        Refused::Input => "git took no input".to_owned(),
        Refused::Finish(error) => format!("git did not finish: {error}"),
        Refused::Said(said) => said,
        Refused::Ended(status) => format!("git {} ended with {status}", args.join(" ")),
    }
}

/// As many bytes of names as go on git's command line; Windows refuses one past 32,767 characters.
pub(crate) const NAMED_BYTES: usize = 16_000;

/// Configuration a path is read under, whatever the operator's own says: `GIT_PLAIN` in `git-plain.ts`, and no optional lock.
pub(crate) const PLAIN: [&str; 3] = ["--no-optional-locks", "-c", "core.quotePath=false"];

/// Git's options for a plain patch of changed lines alone, renames read as a
/// removal and an addition; the package asks for them through `patch_options`.
/// The algorithm and the indent heuristic, which say where a hunk starts, are
/// stated because `diff-index` and `diff-tree` follow a file's diff driver for
/// the one and `diff.indentHeuristic` for the other.
pub(crate) const DIFF_LINES: [&str; 7] = ["-p", "--no-color", "--no-ext-diff", "--diff-algorithm=default", "--indent-heuristic", "--no-renames", "-U0"];

/// [`answer`] under [`PLAIN`]: `gitRead` in `git-plain.ts`.
pub(crate) fn plainly(root: &str, args: &[&str], stdin: Option<Vec<u8>>) -> Result<Vec<u8>, String> {
    let all: Vec<&str> = PLAIN.iter().chain(args).copied().collect();
    answer(root, &all, stdin)
}

/// [`answer`] for a refusal a person reads: it names what the addon ran beside
/// what git said, `` `git ls-tree HEAD` said: fatal: not a git repository ``,
/// or how it ended when git wrote nothing, or that it did not start.
pub(crate) fn answer_or_refusal(root: &str, args: &[&str]) -> Result<Vec<u8>, String> {
    let ran = format!("`git {}`", args.join(" "));
    run(root, args, None).map_err(|refused| match refused {
        Refused::Start(error) => format!("{ran} did not start: {error}"),
        Refused::Input => format!("{ran} took no input"),
        Refused::Finish(error) => format!("{ran} did not finish: {error}"),
        Refused::Said(said) => format!("{ran} said: {said}"),
        Refused::Ended(status) => format!("{ran} ended with {status}"),
    })
}

/// The values git's `check-attr` gives each of `attributes` for each of
/// `files`, in order; nothing is fetched. `None` when git refuses, or answers
/// other than once per file asked.
pub(crate) fn check_attr<const N: usize>(root: &std::path::Path, files: &[&str], attributes: [&str; N]) -> Option<Vec<[String; N]>> {
    let mut child = Command::new("git")
        .args(["check-attr", "-z", "--stdin"])
        .args(attributes)
        .env("GIT_NO_LAZY_FETCH", "1")
        .current_dir(root)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;
    let mut stdin = child.stdin.take()?;
    let asked: Vec<u8> = files.iter().flat_map(|file| file.bytes().chain([0])).collect();
    let writer = std::thread::spawn(move || stdin.write_all(&asked));
    let output = child.wait_with_output().ok()?;
    writer.join().ok()?.ok()?;
    if !output.status.success() {
        return None;
    }
    let fields: Vec<&[u8]> = output.stdout.split(|byte| *byte == 0).collect();
    let answered: Vec<[String; N]> = fields
        .chunks(N * 3)
        .filter(|chunk| chunk.len() == N * 3)
        .map(|chunk| std::array::from_fn(|at| String::from_utf8_lossy(chunk[at * 3 + 2]).into_owned()))
        .collect();
    (answered.len() == files.len()).then_some(answered)
}

/// Why git did not answer.
enum Refused {
    Start(std::io::Error),
    Input,
    Finish(std::io::Error),
    /// What it wrote to stderr, trimmed.
    Said(String),
    /// How it ended, having written nothing.
    Ended(std::process::ExitStatus),
}

/// What `git diff -U0` prints for `before` and `after`, two files or two
/// directories named from `directory`, which no repository need hold; or why git
/// could not say. Such a diff ends with 1 where the two differ, whatever it
/// warned of. No plumbing compares paths outside a tree, so this is `git diff`,
/// run [`unconfigured`].
pub(crate) fn unindexed_diff(directory: &str, before: &str, after: &str) -> Result<Vec<u8>, String> {
    let args: Vec<&str> = PLAIN.into_iter().chain(["diff", "--no-index"]).chain(DIFF_LINES).chain(["--", before, after]).collect();
    let ended = finished(unconfigured(Command::new("git").args(&args).current_dir(directory)), None).and_then(|output| if output.status.code() == Some(1) { Ok(output.stdout) } else { printed(output) });
    ended.map_err(|refused| reason(&args, refused))
}

/// `command` with no git config to read: not the operator's, the machine's, a
/// repository's or the one a parent git passed down, so no `diff.*` setting
/// rewords what it prints.
fn unconfigured(command: &mut Command) -> &mut Command {
    command
        .env("GIT_CONFIG_GLOBAL", "/dev/null")
        .env("GIT_CONFIG_NOSYSTEM", "1")
        .env_remove("GIT_CONFIG_PARAMETERS")
        .env_remove("GIT_CONFIG_COUNT")
        .env("GIT_DIR", "/dev/null")
}

fn run(root: &str, args: &[&str], stdin: Option<Vec<u8>>) -> Result<Vec<u8>, Refused> {
    output(root, args, stdin).and_then(printed)
}

fn output(root: &str, args: &[&str], stdin: Option<Vec<u8>>) -> Result<Output, Refused> {
    finished(Command::new("git").args(args).current_dir(root), stdin)
}

/// What `command` printed and how it ended, given `stdin`.
fn finished(command: &mut Command, stdin: Option<Vec<u8>>) -> Result<Output, Refused> {
    command
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .stdin(if stdin.is_some() {
            Stdio::piped()
        } else {
            Stdio::null()
        });

    let mut child = command.spawn().map_err(Refused::Start)?;

    if let Some(bytes) = stdin {
        // On its own thread: a list of two hundred thousand paths is larger than
        // a pipe buffer, and writing it from here while git waits for us to read
        // its output is a deadlock rather than a slow call.
        let mut pipe = child.stdin.take().ok_or(Refused::Input)?;
        std::thread::spawn(move || {
            let _ = pipe.write_all(&bytes);
        });
    }

    child.wait_with_output().map_err(Refused::Finish)
}

fn printed(output: Output) -> Result<Vec<u8>, Refused> {
    if !output.status.success() {
        let said = String::from_utf8_lossy(&output.stderr);
        let said = said.trim();
        return Err(if said.is_empty() { Refused::Ended(output.status) } else { Refused::Said(said.to_owned()) });
    }

    Ok(output.stdout)
}

// What `status` asks git, and the comparison that answers in its place.
#[path = "git_porcelain.rs"]
pub(crate) mod git_porcelain;
#[path = "worktree_moved.rs"]
pub(crate) mod worktree_moved;
#[path = "worktree_status.rs"]
pub(crate) mod worktree_status;
#[path = "worktree_untracked.rs"]
pub(crate) mod worktree_untracked;

#[cfg(all(test, unix))]
#[path = "git_tests.rs"]
mod tests;

#[path = "git_inventory.rs"]
mod inventory;
