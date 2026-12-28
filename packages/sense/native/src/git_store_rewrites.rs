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

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Mutex, OnceLock, PoisonError};

#[derive(Clone, Copy)]
enum Direction { Checkout, Stage }

const ATTRIBUTES: [&str; 6] = ["filter", "working-tree-encoding", "ident", "eol", "text", "crlf"];

/// What a checkout's configuration may rewrite.
pub(crate) struct Rewrites {
    direction: Direction,
    clean_line_endings: bool,
    named_attributes: bool,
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
    /// Whether a staged inventory can also supply the working source bytes.
    /// Staging can normalize input even where checkout would write the blob verbatim.
    pub(crate) fn stage_keeps(root: &Path, snapshot: &crate::git::Snapshot, objects: &crate::git_store::Objects) -> bool {
        let Some(rewrites) = Rewrites::configured(root, false, Direction::Stage) else { return false; };
        if rewrites.clean_line_endings || rewrites.sparse { return false; }
        let unchanged = snapshot.paths.iter().zip(&snapshot.oids).filter(|(path, _)| {
            Path::new(path).file_name().is_some_and(|name| name == ".gitattributes")
        }).all(|(_, oid)| {
            objects.with(|reader| reader.blob(&gix_hash::ObjectId::from_bytes_or_panic(oid))
                .is_some_and(|bytes| !Direction::Stage.names_a_rewrite(bytes)))
        });
        if !unchanged { return false; }
        let files: Vec<_> = snapshot.paths.iter().map(String::as_str).collect();
        if !rewrites.named_attributes && std::env::var_os("GIT_ATTR_SOURCE").is_none() && !rewrites.attributes_may_rewrite(root, &files) {
            return true;
        }
        crate::git::check_attr(root, &files, ATTRIBUTES)
            .is_some_and(|attributes| attributes.iter().flatten().all(|value| matches!(value.as_str(), "unspecified" | "unset")))
    }

    /// What the checkout `root` lies in may rewrite, as its configuration says.
    pub(crate) fn asked(root: &Path) -> Rewrites {
        Rewrites::asked_on(root, cfg!(windows))
    }

    /// [`Rewrites::asked`] on a platform whose native line ending is CRLF, or
    /// is not.
    pub(crate) fn asked_on(root: &Path, native_crlf: bool) -> Rewrites {
        Rewrites::configured(root, native_crlf, Direction::Checkout).unwrap_or_else(Rewrites::unread)
    }

    /// A configuration that could not be read: every file is rewritten.
    pub(crate) fn unread() -> Rewrites {
        Rewrites { direction: Direction::Checkout, clean_line_endings: true, named_attributes: false, drivers: Vec::new(), autocrlf: false, eol: None, sparse: true, unread: true, asks: AtomicUsize::new(0), answers: Mutex::default(), outside: OnceLock::new(), directories: Mutex::default() }
    }

    fn configured(root: &Path, native_crlf: bool, direction: Direction) -> Option<Rewrites> {
        let listed = config(root, &["--null", "--get-regexp", r"^(filter\..*\.(clean|smudge|process)|core\.autocrlf|core\.eol|core\.sparsecheckout|attr\.tree)$"])?;
        let mut drivers = Vec::new();
        let (mut autocrlf, mut eol, mut sparse, mut named_attributes) = (None, None, false, false);
        for entry in listed.split('\0').filter(|entry| !entry.is_empty()) {
            let (key, value) = entry.split_once('\n').map_or((entry, None), |(key, value)| (key, Some(value)));
            match key.strip_prefix("filter.").and_then(|rest| rest.rsplit_once('.')) {
                Some((name, _)) if name != "lfs" => drivers.push(name.to_owned()),
                Some(_) => {}
                None if key == "core.autocrlf" => autocrlf = Some(value.unwrap_or_default().to_owned()),
                None if key == "core.sparsecheckout" => sparse = boolean(root, "core.sparseCheckout")?,
                None if key == "attr.tree" => named_attributes = true,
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
        Some(Rewrites { direction, clean_line_endings: autocrlf || input, named_attributes, drivers, autocrlf, eol, sparse, unread: false, asks: AtomicUsize::new(0), answers: Mutex::default(), outside: OnceLock::new(), directories: Mutex::default() })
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

    /// Whether checkout writes `file`, relative to `root`, as its blob holds
    /// it, decided without asking git: the configuration was read, and neither
    /// it nor an attributes source over the file names what may rewrite it.
    /// A file that may be rewritten is not asked about; the disk answers it.
    pub(crate) fn keeps(&self, root: &Path, file: &str) -> bool {
        !self.unread && !self.may_rewrite(root, &[file])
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
            for (file, [filter, encoding, ident, eol, text, _]) in asking.iter().zip(crate::git::check_attr(root, &asking, ATTRIBUTES)?) {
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
    /// file asked, tracked or not. Each directory's source is read once its
    /// answer is missing, with the answers' lock released: every thread that
    /// reads a blob asks here, and a read under the lock made each one wait
    /// for another's disk. Two threads may read one source together; they get
    /// the same answer, and the first kept stands.
    fn may_rewrite(&self, root: &Path, files: &[&str]) -> bool {
        if !self.drivers.is_empty() || self.autocrlf || self.eol.is_some() || self.sparse {
            return true;
        }
        self.attributes_may_rewrite(root, files)
    }

    fn attributes_may_rewrite(&self, root: &Path, files: &[&str]) -> bool {
        let Some((top, outside)) = self.outside.get_or_init(|| outside(root, self.direction)) else { return true };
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
        let missing: Vec<PathBuf> = {
            let directories = self.directories.lock().unwrap_or_else(PoisonError::into_inner);
            if wanted.iter().any(|directory| directories.get(directory) == Some(&true)) {
                return true;
            }
            wanted.into_iter().filter(|directory| !directories.contains_key(directory)).collect()
        };
        let read: Vec<(bool, PathBuf)> = missing.into_iter().map(|directory| (self.direction.reads_a_rewrite(&directory.join(".gitattributes")), directory)).collect();
        let named = read.iter().any(|(names, _)| *names);
        if !read.is_empty() {
            let mut directories = self.directories.lock().unwrap_or_else(PoisonError::into_inner);
            for (names, directory) in read {
                directories.entry(directory).or_insert(names);
            }
        }
        named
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
fn outside(root: &Path, direction: Direction) -> Option<(PathBuf, bool)> {
    let (located, listed) = std::thread::scope(|scope| {
        let listed = scope.spawn(|| crate::git_inputs::attribute_files(&root.to_string_lossy()));
        (git(root, &["rev-parse", "--show-prefix", "--git-path", "info/attributes"]), listed.join().ok().flatten())
    });
    let (located, listed) = (located?, listed?);
    let mut lines = located.lines();
    let (prefix, info) = (lines.next()?, root.join(lines.next()?));
    let top = root.ancestors().nth(prefix.matches('/').count())?.to_owned();
    // Git resolves a relative `core.attributesFile` from the top of the worktree.
    let files = listed.map(|path| (!path.is_empty()).then(|| top.join(path)));
    let outside = files.into_iter().flatten().chain([info]).any(|path| direction.reads_a_rewrite(&path));
    Some((top, outside))
}

impl Direction {
    fn reads_a_rewrite(self, path: &Path) -> bool {
        match std::fs::read(path) {
            Ok(bytes) => self.names_a_rewrite(&bytes),
            Err(error) => error.kind() != std::io::ErrorKind::NotFound,
        }
    }

    /// The spelling of a possible rewrite. Git interprets patterns and macros.
    fn names_a_rewrite(self, bytes: &[u8]) -> bool {
        let words: &[&[u8]] = match self {
            Direction::Checkout => &[b"working-tree-encoding", b"ident", b"eol=crlf"],
            Direction::Stage => &[b"filter", b"working-tree-encoding", b"ident", b"eol", b"text", b"crlf"],
        };
        bytes.split(|byte| !byte.is_ascii_alphanumeric() && !matches!(byte, b'-' | b'_' | b'='))
            .any(|token| {
                let token = token.strip_prefix(b"-").unwrap_or(token);
                let name = token.split(|byte| *byte == b'=').next().unwrap_or_default();
                words.contains(&token) || words.contains(&name)
            })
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
fn boolean(root: &Path, key: &str) -> Option<bool> {
    Some(config(root, &["--type=bool", "--get", key])?.trim_end() == "true")
}

#[cfg(test)]
#[path = "git_store_rewrites_tests.rs"]
mod tests;
