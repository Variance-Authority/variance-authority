//! Whether a file's blob is its bytes as checked out: a clean, smudge or
//! process filter, a `working-tree-encoding`, `ident` or a CRLF line ending
//! rewrites it. The one decision of it, for the search's store, which reads a
//! blob in place of a file the disk holds, and for the files a sparse
//! checkout leaves out, read from their blobs. A blob checkout would rewrite
//! is not read in place of the file: the store reads the disk, and a file the
//! disk does not hold is declined. Applying the rewrite is checkout's. A CRLF
//! line ending changes the length of every file it rewrites, so the store,
//! which holds the file to compare, leaves that one to the size check.
//!
//! Git answers what it can: the configuration through `git config`, booleans
//! as it reads them, and each file's attributes through one batched
//! `git check-attr` over the files asked, whatever attributes file sets them,
//! each file's answer kept so it is asked once. On Kibana (134,734 tracked
//! files) that call takes 305 ms for every file and 33 ms for 10,000, so no
//! reading of the attributes files stands before it where the configuration
//! may rewrite, or the checkout is sparse. Where neither is so, as in most full
//! checkouts, git is not asked at all unless an attributes source that applies
//! to the files asked names `working-tree-encoding`, `ident` or `eol=crlf`: only
//! those can rewrite a checkout with no filter configured and no CRLF default
//! (`may_rewrite`). On Kibana that call cost a search over every file 124 ms;
//! the sources' reading costs it a few. What git does not expose is decided
//! here: the line ending `core.eol=native` means, CRLF on Windows. Git's own
//! conversion, `git cat-file --batch --filters`, would apply the rewrite, but
//! it carries every blob through a pipe: over Kibana's 115,015 code files it
//! takes 1,233 ms against `check-attr`'s 289 ms, so it is not asked.

// compass: variance-authority.reach.source-index

use std::io::Write as _;
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Mutex, OnceLock, PoisonError};

/// What a checkout's configuration may rewrite.
pub(crate) struct Rewrites {
    /// The filters configured to clean, smudge or process a checkout, but
    /// git-lfs's, whose pointers the blob reader already refuses.
    drivers: Vec<String>,
    autocrlf: bool,
    /// The CRLF line ending `core.eol` asks for, as said: `crlf`, or `native`,
    /// its default, on a platform whose native line ending is CRLF.
    eol: Option<&'static str>,
    /// Whether `core.sparseCheckout` is on, so the checkout may leave files
    /// out that the disk then does not hold.
    sparse: bool,
    /// Whether the configuration could not be read: every file is then
    /// declined.
    unread: bool,
    /// How many times `git check-attr` was asked.
    asks: AtomicUsize,
    /// Each file asked, relative to the root, and how checkout rewrites it.
    answers: Mutex<HashMap<String, Option<Rewrite>>>,
    /// The top of the worktree and whether an attributes source outside it
    /// names a rewrite, read once; `None` where git could not say.
    outside: OnceLock<Option<(PathBuf, bool)>>,
    /// Each directory whose `.gitattributes` was read, and whether it names a
    /// rewrite.
    directories: Mutex<HashMap<PathBuf, bool>>,
}

/// How checkout rewrites a file's blob.
#[derive(Clone)]
struct Rewrite {
    how: String,
    /// Whether it rewrites only the line endings, which changes the length.
    line_ending: bool,
}

/// Why a file the checkout leaves out is not read: checkout would rewrite it.
pub(crate) fn rewritten(file: &str, how: &str) -> String {
    format!("{file} is not read: the checkout leaves it out of the working tree, and would rewrite its blob through {how}, which this scan does not apply")
}

const UNSET: [&str; 3] = ["unspecified", "unset", "set"];

impl Rewrites {
    /// What the checkout `root` lies in may rewrite, as its configuration says.
    pub(crate) fn asked(root: &Path) -> Rewrites {
        Rewrites::asked_on(root, cfg!(windows))
    }

    /// [`Rewrites::asked`] on a platform whose native line ending is CRLF, or
    /// is not.
    pub(crate) fn asked_on(root: &Path, native_crlf: bool) -> Rewrites {
        Rewrites::configured(root, native_crlf).unwrap_or_else(Rewrites::unread)
    }

    /// A configuration that could not be read: every file is rewritten.
    pub(crate) fn unread() -> Rewrites {
        Rewrites { drivers: Vec::new(), autocrlf: false, eol: None, sparse: true, unread: true, asks: AtomicUsize::new(0), answers: Mutex::default(), outside: OnceLock::new(), directories: Mutex::default() }
    }

    fn configured(root: &Path, native_crlf: bool) -> Option<Rewrites> {
        let listed = config(root, &["--null", "--get-regexp", r"^(filter\..*\.(clean|smudge|process)|core\.autocrlf|core\.eol|core\.sparsecheckout)$"])?;
        let mut drivers = Vec::new();
        let (mut autocrlf, mut eol, mut sparse) = (None, None, false);
        for entry in listed.split('\0').filter(|entry| !entry.is_empty()) {
            let (key, value) = entry.split_once('\n').map_or((entry, None), |(key, value)| (key, Some(value)));
            match key.strip_prefix("filter.").and_then(|rest| rest.rsplit_once('.')) {
                Some((name, _)) if name != "lfs" => drivers.push(name.to_owned()),
                Some(_) => {}
                None if key == "core.autocrlf" => autocrlf = Some(value.unwrap_or_default().to_owned()),
                None if key == "core.sparsecheckout" => sparse = boolean(root, "core.sparseCheckout")?,
                None => eol = value.map(str::to_ascii_lowercase),
            }
        }
        // `input` converts only on the way into the index; any other value is
        // a boolean, read as git reads it.
        let input = autocrlf.as_deref().is_some_and(|value| value.eq_ignore_ascii_case("input"));
        let autocrlf = match autocrlf {
            Some(_) if !input => boolean(root, "core.autocrlf")?,
            _ => false,
        };
        // Git ignores `core.eol` where `core.autocrlf` is `true` or `input`.
        let eol = match eol.as_deref() {
            _ if autocrlf || input => None,
            Some("crlf") => Some("core.eol=crlf"),
            Some("native") if native_crlf => Some("core.eol=native, whose line ending is CRLF here"),
            None if native_crlf => Some("core.eol's default, native, whose line ending is CRLF here"),
            _ => None,
        };
        Some(Rewrites { drivers, autocrlf, eol, sparse, unread: false, asks: AtomicUsize::new(0), answers: Mutex::default(), outside: OnceLock::new(), directories: Mutex::default() })
    }

    /// How many times `git check-attr` was asked.
    #[cfg(test)]
    pub(crate) fn asks(&self) -> usize {
        self.asks.load(Ordering::Relaxed)
    }

    /// Whether the checkout may leave files out of the working tree.
    pub(crate) fn sparse(&self) -> bool {
        self.sparse
    }

    /// Whether the configuration was read; where it was not, every file is
    /// rewritten.
    pub(crate) fn read(&self) -> bool {
        !self.unread
    }

    /// For each of `files`, relative to `root`, how checkout would rewrite its
    /// blob, as [`rewritten`] says it; `None` where it writes it as committed.
    /// Git is asked once for every file not asked before, and a caller that
    /// asks meanwhile waits for that answer rather than asking again.
    pub(crate) fn of(&self, root: &Path, files: &[&str]) -> Vec<Option<String>> {
        match self.answered(root, files) {
            Some(answers) => files.iter().zip(answers).map(|(file, rewrite)| rewrite.map(|rewrite| rewritten(file, &rewrite.how))).collect(),
            None => files.iter().map(|file| Some(rewritten(file, "attributes this scan could not read"))).collect(),
        }
    }

    /// For each of `files`, relative to `root`, whether checkout may rewrite
    /// its blob and keep its length: as [`Rewrites::of`], but for a rewrite of
    /// the line endings alone, which a size compared with the file's catches.
    pub(crate) fn of_length(&self, root: &Path, files: &[&str]) -> Vec<bool> {
        match self.answered(root, files) {
            Some(answers) => answers.into_iter().map(|rewrite| rewrite.is_some_and(|rewrite| !rewrite.line_ending)).collect(),
            None => vec![true; files.len()],
        }
    }

    /// Each of `files`' rewrite, git asked once for those not asked before; a
    /// caller that asks meanwhile waits for that answer rather than asking
    /// again. `None` where the configuration or the attributes were not read.
    fn answered(&self, root: &Path, files: &[&str]) -> Option<Vec<Option<Rewrite>>> {
        if self.unread {
            return None;
        }
        if !self.may_rewrite(root, files) {
            return Some(vec![None; files.len()]);
        }
        let mut answers = self.answers.lock().unwrap_or_else(PoisonError::into_inner);
        let mut asking: Vec<&str> = files.iter().copied().filter(|file| !answers.contains_key(*file)).collect();
        asking.sort_unstable();
        asking.dedup();
        if !asking.is_empty() {
            self.asks.fetch_add(1, Ordering::Relaxed);
            for (file, [filter, encoding, ident, eol, text]) in asking.iter().zip(check_attr(root, &asking)?) {
                answers.insert((*file).to_owned(), self.how(&filter, &encoding, &ident, &eol, &text));
            }
        }
        Some(files.iter().map(|file| answers.get(*file).cloned().flatten()).collect())
    }

    /// Whether checkout may rewrite any of `files`, relative to `root`, as
    /// the configuration and the attributes sources that apply to them say:
    /// always where a filter or a CRLF line ending is configured, or the
    /// checkout is sparse, whose attributes files may be off the disk;
    /// otherwise only where a source names `working-tree-encoding`, `ident` or
    /// `eol=crlf`, a macro defining them included, or cannot be read (the
    /// words, not the attributes: `autocrlf` in a comment opens nothing, and
    /// `text` alone rewrites nothing without a CRLF default). A source is git's system, global or `info` attributes file, or a
    /// `.gitattributes` in a directory from the top of the worktree down to a
    /// file asked, tracked or not.
    fn may_rewrite(&self, root: &Path, files: &[&str]) -> bool {
        if !self.drivers.is_empty() || self.autocrlf || self.eol.is_some() || self.sparse {
            return true;
        }
        let Some((top, outside)) = self.outside.get_or_init(|| outside(root)) else { return true };
        if *outside {
            return true;
        }
        let mut wanted = HashSet::new();
        for directory in root.ancestors().take_while(|directory| directory.starts_with(top)) {
            wanted.insert(directory.to_owned());
        }
        for file in files {
            let mut at = *file;
            // A directory met before had its own parents met with it.
            while let Some((parent, _)) = at.rsplit_once('/') {
                if !wanted.insert(root.join(parent)) {
                    break;
                }
                at = parent;
            }
        }
        let mut directories = self.directories.lock().unwrap_or_else(PoisonError::into_inner);
        wanted.into_iter().any(|directory| *directories.entry(directory).or_insert_with_key(|directory| names_a_rewrite(&directory.join(".gitattributes"))))
    }

    fn how(&self, filter: &str, encoding: &str, ident: &str, eol: &str, text: &str) -> Option<Rewrite> {
        let kept = |how: String| Some(Rewrite { how, line_ending: false });
        if !UNSET.contains(&filter) && self.drivers.iter().any(|driver| driver == filter) {
            return kept(format!("the `{filter}` filter"));
        }
        if !UNSET.contains(&encoding) {
            return kept(format!("working-tree-encoding={encoding}"));
        }
        if ident == "set" {
            return kept("ident".to_owned());
        }
        if text == "unset" || eol == "lf" {
            return None;
        }
        let how = if eol == "crlf" {
            "eol=crlf"
        } else if self.autocrlf {
            "core.autocrlf=true"
        } else {
            self.eol.filter(|_| text == "set" || text == "auto")?
        };
        Some(Rewrite { how: how.to_owned(), line_ending: true })
    }
}

/// The top of the worktree `root` lies in, and whether git's system, global or
/// `info` attributes file names a rewrite; `None` where git could not say, as
/// git before 2.42 names no system or global file to `git var`.
fn outside(root: &Path) -> Option<(PathBuf, bool)> {
    let (located, listed) = std::thread::scope(|scope| {
        let listed = scope.spawn(|| git(root, &["var", "-l"]));
        (git(root, &["rev-parse", "--show-prefix", "--git-path", "info/attributes"]), listed.join().ok().flatten())
    });
    let (located, listed) = (located?, listed?);
    let mut lines = located.lines();
    let (prefix, info) = (lines.next()?, root.join(lines.next()?));
    let top = root.ancestors().nth(prefix.matches('/').count())?.to_owned();
    let named = |key: &str| listed.lines().find_map(|line| line.strip_prefix(key)?.strip_prefix('=')).map(str::to_owned);
    // Git resolves a relative `core.attributesFile` from the top of the worktree.
    let files = [named("GIT_ATTR_SYSTEM")?, named("GIT_ATTR_GLOBAL")?].map(|path| (!path.is_empty()).then(|| top.join(path)));
    let outside = files.into_iter().flatten().chain([info]).any(|path| names_a_rewrite(&path));
    Some((top, outside))
}

/// Whether the attributes file at `path` names what can rewrite a checkout
/// with no filter configured and no CRLF default, or cannot be read; a file
/// that is not there names nothing.
fn names_a_rewrite(path: &Path) -> bool {
    match std::fs::read(path) {
        Ok(bytes) => [&b"working-tree-encoding"[..], b"ident", b"eol=crlf"].iter().any(|word| memchr::memmem::find(&bytes, word).is_some()),
        Err(error) => error.kind() != std::io::ErrorKind::NotFound,
    }
}

/// A git command's standard output, from `root`, where it succeeded.
fn git(root: &Path, args: &[&str]) -> Option<String> {
    let output = Command::new("git").args(args).current_dir(root).output().ok()?;
    output.status.success().then(|| String::from_utf8(output.stdout).ok()).flatten()
}

/// `git config` with `args`, from `root`: what it printed, nothing where the
/// key is unset, and `None` where it failed.
fn config(root: &Path, args: &[&str]) -> Option<String> {
    let output = Command::new("git").arg("config").args(args).current_dir(root).output().ok()?;
    match output.status.code() {
        Some(1) => Some(String::new()),
        Some(0) => String::from_utf8(output.stdout).ok(),
        _ => None,
    }
}

/// `key` as git reads a boolean; `None` where git refuses its value.
/// Whether `core.sparseCheckout` is on in the checkout `root` lies in.
pub(crate) fn sparse_checkout(root: &Path) -> bool {
    boolean(root, "core.sparseCheckout") == Some(true)
}

fn boolean(root: &Path, key: &str) -> Option<bool> {
    Some(config(root, &["--type=bool", "--get", key])?.trim_end() == "true")
}

/// `filter`, `working-tree-encoding`, `ident`, `eol` and `text` of each of
/// `files`, in order, as `git check-attr` answers them; nothing is fetched.
fn check_attr(root: &Path, files: &[&str]) -> Option<Vec<[String; 5]>> {
    let mut child = Command::new("git")
        .args(["check-attr", "-z", "--stdin", "filter", "working-tree-encoding", "ident", "eol", "text"])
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
    let answered: Vec<[String; 5]> = fields
        .chunks(15)
        .filter(|chunk| chunk.len() == 15)
        .map(|chunk| std::array::from_fn(|at| String::from_utf8_lossy(chunk[at * 3 + 2]).into_owned()))
        .collect();
    (answered.len() == files.len()).then_some(answered)
}

#[cfg(test)]
#[path = "git_store_rewrites_tests.rs"]
mod tests;
