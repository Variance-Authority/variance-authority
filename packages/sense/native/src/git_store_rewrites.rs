//! Whether checkout writes a blob as committed: a smudge filter, a
//! `working-tree-encoding`, `ident` or a CRLF line ending rewrites it. A file
//! the checkout leaves out of the working tree is read from its blob, and a
//! blob checkout would rewrite is not the file a full checkout holds, so it is
//! not read. Applying the rewrite is not this reader's: it is declined.
//!
//! Git answers what it can: the configuration through `git config`, booleans
//! as it reads them, and each file's attributes through one batched
//! `git check-attr` over the files asked, whatever attributes file sets them.
//! On Kibana (134,734 tracked files) that call takes 305 ms for every file and
//! 33 ms for 10,000, so no reading of the attributes files stands before it.
//! What git does not expose is decided here: the line ending `core.eol=native`
//! means, CRLF on Windows.

// compass: variance-authority.reach.source-index

use std::io::Write as _;
use std::path::Path;
use std::process::{Command, Stdio};

/// What a checkout's configuration may rewrite.
pub(crate) struct Rewrites {
    /// The filters configured to smudge or process a checkout, but git-lfs's,
    /// whose pointers the blob reader already refuses.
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
        Rewrites::configured(root, native_crlf).unwrap_or(Rewrites { drivers: Vec::new(), autocrlf: false, eol: None, sparse: true, unread: true })
    }

    fn configured(root: &Path, native_crlf: bool) -> Option<Rewrites> {
        let listed = config(root, &["--null", "--get-regexp", r"^(filter\..*\.(smudge|process)|core\.autocrlf|core\.eol|core\.sparsecheckout)$"])?;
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
        Some(Rewrites { drivers, autocrlf, eol, sparse, unread: false })
    }

    /// Whether the checkout may leave files out of the working tree.
    pub(crate) fn sparse(&self) -> bool {
        self.sparse
    }

    /// For each of `files`, relative to `root`, how checkout would rewrite its
    /// blob, as [`rewritten`] says it; `None` where it writes it as committed.
    /// Git is asked once for them all.
    pub(crate) fn of(&self, root: &Path, files: &[&str]) -> Vec<Option<String>> {
        if files.is_empty() {
            return Vec::new();
        }
        let unread = || files.iter().map(|file| Some(rewritten(file, "attributes this scan could not read"))).collect();
        if self.unread {
            return unread();
        }
        let Some(attributes) = check_attr(root, files) else { return unread() };
        files.iter().zip(attributes).map(|(file, [filter, encoding, ident, eol, text])| self.how(&filter, &encoding, &ident, &eol, &text).map(|how| rewritten(file, &how))).collect()
    }

    fn how(&self, filter: &str, encoding: &str, ident: &str, eol: &str, text: &str) -> Option<String> {
        if !UNSET.contains(&filter) && self.drivers.iter().any(|driver| driver == filter) {
            return Some(format!("the `{filter}` filter"));
        }
        if !UNSET.contains(&encoding) {
            return Some(format!("working-tree-encoding={encoding}"));
        }
        if ident == "set" {
            return Some("ident".to_owned());
        }
        if text == "unset" || eol == "lf" {
            return None;
        }
        if eol == "crlf" {
            return Some("eol=crlf".to_owned());
        }
        if self.autocrlf {
            return Some("core.autocrlf=true".to_owned());
        }
        self.eol.filter(|_| text == "set" || text == "auto").map(str::to_owned)
    }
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
