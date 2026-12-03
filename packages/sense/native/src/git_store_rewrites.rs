//! Whether checkout writes a blob as committed: a smudge filter, a
//! `working-tree-encoding`, `ident` or a CRLF line ending rewrites it. A file
//! the checkout leaves out of the working tree is read from its blob, and a
//! blob checkout would rewrite is not the file a full checkout holds, so it is
//! not read. Applying the rewrite is not this reader's: it is declined.

// compass: variance-authority.reach.source-index

use std::io::Write as _;
use std::path::Path;
use std::process::{Command, Stdio};

use super::{attributes, git, Objects};

/// What a checkout's configuration and attributes may rewrite.
pub(crate) struct Rewrites {
    /// The filters configured to smudge or process a checkout, but git-lfs's,
    /// whose pointers the blob reader already refuses.
    drivers: Vec<String>,
    autocrlf: bool,
    /// `core.eol` is `crlf`.
    crlf: bool,
    /// Whether any rewrite may apply at all; where none can, no file is asked.
    may: bool,
    /// Whether the configuration or the attributes could not be read: every
    /// file is then declined.
    unread: bool,
}

/// Why a file the checkout leaves out is not read: checkout would rewrite it.
pub(crate) fn rewritten(file: &str, how: &str) -> String {
    format!("{file} is not read: the checkout leaves it out of the working tree, and would rewrite its blob through {how}, which this scan does not apply")
}

const UNSET: [&str; 3] = ["unspecified", "unset", "set"];

impl Rewrites {
    const UNREAD: Rewrites = Rewrites { drivers: Vec::new(), autocrlf: false, crlf: false, may: true, unread: true };

    /// What the checkout `root` lies in may rewrite: its configuration, and
    /// whether any attributes source, read from `objects` where the checkout
    /// leaves it out, names a rewrite.
    pub(crate) fn asked(root: &Path, objects: &Objects) -> Rewrites {
        Rewrites::configured(root).and_then(|rewrites| Some(Rewrites { may: rewrites.may || named(root, objects)?, ..rewrites })).unwrap_or(Rewrites::UNREAD)
    }

    fn configured(root: &Path) -> Option<Rewrites> {
        let output = Command::new("git")
            .args(["config", "--null", "--get-regexp", r"^(filter\..*\.(smudge|process)|core\.autocrlf|core\.eol)$"])
            .current_dir(root)
            .output()
            .ok()?;
        let listed = match output.status.code() {
            Some(1) => Vec::new(),
            Some(0) => output.stdout,
            _ => return None,
        };
        let mut rewrites = Rewrites { drivers: Vec::new(), autocrlf: false, crlf: false, may: false, unread: false };
        for entry in listed.split(|byte| *byte == 0).filter(|entry| !entry.is_empty()) {
            let entry = std::str::from_utf8(entry).ok()?;
            let (key, value) = entry.split_once('\n').unwrap_or((entry, ""));
            match key.strip_prefix("filter.").and_then(|rest| rest.rsplit_once('.')) {
                Some((name, _)) if name != "lfs" => rewrites.drivers.push(name.to_owned()),
                Some(_) => {}
                None if key == "core.autocrlf" => rewrites.autocrlf = value.eq_ignore_ascii_case("true"),
                None => rewrites.crlf = value.eq_ignore_ascii_case("crlf"),
            }
        }
        rewrites.may = !rewrites.drivers.is_empty() || rewrites.autocrlf || rewrites.crlf;
        Some(rewrites)
    }

    /// Whether any blob may be rewritten at all.
    pub(crate) fn may(&self) -> bool {
        self.may
    }

    /// For each of `files`, relative to `root`, how checkout would rewrite its
    /// blob, as [`rewritten`] says it; `None` where it writes it as committed.
    pub(crate) fn of(&self, root: &Path, files: &[&str]) -> Vec<Option<String>> {
        if !self.may || files.is_empty() {
            return vec![None; files.len()];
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
        (self.crlf && (text == "set" || text == "auto")).then(|| "core.eol=crlf".to_owned())
    }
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
        .chunks_exact(15)
        .map(|chunk| std::array::from_fn(|at| String::from_utf8_lossy(chunk[at * 3 + 2]).into_owned()))
        .collect();
    (answered.len() == files.len()).then_some(answered)
}

/// Whether any attributes source names a rewrite an attribute alone turns on:
/// a `working-tree-encoding`, `ident` or a CRLF line ending. Every
/// `.gitattributes` the index holds is read on the disk and as committed, and
/// a committed one the store does not hold names one.
fn named(root: &Path, objects: &Objects) -> Option<bool> {
    let names = |bytes: &[u8]| ["working-tree-encoding", "ident", "crlf"].iter().any(|word| memchr::memmem::find(bytes, word.as_bytes()).is_some());
    let on_disk = |path: &Path| std::fs::read(path).is_ok_and(|bytes| names(&bytes));
    let top = git(root, &["rev-parse", "--show-toplevel"])?;
    let top = Path::new(top.trim_end_matches('\n'));
    let info = git(root, &["rev-parse", "--git-path", "info/attributes"])?;
    let [system, global] = attributes(root)?;
    let outside = [system, global].into_iter().filter(|path| !path.is_empty()).map(|path| top.join(path)).chain([root.join(info.trim_end_matches('\n'))]);
    if outside.into_iter().any(|path| on_disk(&path)) {
        return Some(true);
    }
    let listed = git(top, &["ls-files", "-z", "-s", "--", ".gitattributes", ":(glob)**/.gitattributes"])?;
    let mut reader = objects.reader();
    Some(listed.split('\0').filter(|entry| !entry.is_empty()).any(|entry| {
        let Some((meta, path)) = entry.split_once('\t') else { return true };
        let Some(id) = meta.split(' ').nth(1).and_then(|hex| gix_hash::ObjectId::from_hex(hex.as_bytes()).ok()) else { return true };
        on_disk(&top.join(path)) || reader.blob(&id).is_none_or(names)
    }))
}
