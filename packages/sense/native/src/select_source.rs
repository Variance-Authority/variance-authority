//! Bring selection's source graph up to the checkout before a skip is issued.

// compass: variance-authority.reach.source-index

use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use crate::change_tree::change_tree;
use crate::cli::daemon::{self, DaemonChanges};
use crate::file_stamp::Stamp;
use crate::index_chain::{read_chain, OpenedChain};
use crate::off_thread::{off_thread_on_libuv, OffThread};
use napi_derive::napi;
use crate::resolve::Tsconfig;
use crate::source_query::{RuntimeTree, SourceTree};
use crate::source_tree::{self, Mocking};

/// Use the merge base and working tree, as the journey has no commit of its own.
/// A moved install or untracked additions require their own readers.
pub(super) fn diff_since(root: &Path, since: &str) -> Option<String> {
    let git = |args: &[&str]| crate::git::git(root.to_str()?, args, None);
    let base = git(&["merge-base", "--end-of-options", since, "HEAD"])?;
    let base = std::str::from_utf8(&base).ok()?.trim();
    for file in ["pnpm-lock.yaml", "yarn.lock", "package-lock.json", "npm-shrinkwrap.json"] {
        if !root.join(file).try_exists().ok()? {
            continue;
        }
        if git(&["rev-parse", "--verify", &format!("{base}:{file}")])?
            != git(&["hash-object", "--no-filters", "--", file])?
        {
            return None;
        }
        break;
    }
    if !git(&["ls-files", "--others", "--exclude-standard", "-z"])?.is_empty() {
        return None;
    }
    let mut args = vec!["diff-index"];
    args.extend(crate::text_diff::DIFF_LINES);
    args.extend([base, "--"]);
    let patch = crate::git::plainly(root.to_str()?, &args, None).ok()?;
    String::from_utf8(patch).ok()
}

/// The index with every edit made before this call, brought there by the daemon or, where none did it, here.
/// Asked for after a capture, it holds all that the captured tree does.
pub(super) fn refresh(root: &Path, no_git: bool, tsconfig: Tsconfig) -> Option<RuntimeTree> {
    let index = crate::published_index::source_index(root)?;
    let index = index.to_str()?;
    let root = root.to_str()?;
    if no_git || !matches!(daemon::caught_up(Path::new(index), daemon::Kind::Source), Some(Ok(()))) {
        let tree = change_tree(root.to_owned(), index.to_owned(), vec![".".to_owned()])?;
        use super::super::source as index_source;
        let updated = index_source::refresh(&tree, root, index, &tsconfig, no_git, None)?.ok()?;
        if updated.refused.is_some() || updated.files == 0 {
            return None;
        }
    }
    // A recovered prefix can answer browsing questions, but cannot justify skipping a test.
    let chain = OpenedChain::whole(read_chain(index).ok()??).ok()?;
    let mocking = Mocking::at(root, tsconfig.clone(), super::super::source::code_extensions());
    let tree = SourceTree::read(&source_tree::tree(chain.layers(), &mocking), "").ok()?;
    let cuts = source_tree::mock_cuts(chain.layers(), root, tsconfig);
    Some(RuntimeTree::new(tree, &cuts))
}

/// The checkout as one tree: staged, unstaged and untracked files, captured
/// without touching the repository's index or leaving objects in its store.
pub(super) struct Worktree {
    root: PathBuf,
    borrowing: OsString,
    /// Whether the names were enough, and nothing else in the checkout was looked at.
    #[cfg(test)]
    by_name: bool,
    beside: Option<String>,
    tree: String,
    scratch: tempfile::TempDir,
}

/// JavaScript owns the private tree until it closes the snapshot.
#[napi(object, object_from_js = false)]
pub struct PrivateTree {
    pub tree: String,
    pub alternate: String,
    pub scratch: String,
    pub beside: Option<String>,
}

/// Wait for the daemon off the JavaScript thread before capturing the checkout.
/// bound: one private index and the paths that differ from HEAD
#[napi(ts_return_type = "Promise<PrivateTree>")]
pub fn selection_tree(root: String, no_git: bool) -> napi::bindgen_prelude::AsyncTask<OffThread<PrivateTree>> {
    off_thread_on_libuv(move || Worktree::capture(Path::new(&root), no_git).and_then(Worktree::into_snapshot).map_err(napi::Error::from_reason))
}

/// A synchronous snapshot for a reader that has no daemon barrier.
/// bound: one private index and the paths that differ from HEAD
#[napi]
pub fn snapshot_tree(root: String) -> napi::Result<PrivateTree> {
    Worktree::capture(Path::new(&root), true).and_then(Worktree::into_snapshot).map_err(napi::Error::from_reason)
}

/// Where git keeps `name` for the checkout at `root`.
fn private_path(root: &Path, name: &str) -> Result<PathBuf, String> {
    let at = root.to_str().ok_or("invalid checkout path")?;
    let bytes = crate::git::answer(at, &["rev-parse", "--path-format=absolute", "--git-path", name], None)?;
    Ok(root.join(std::str::from_utf8(&bytes).map_err(|e| e.to_string())?.trim_end_matches(['\r', '\n'])))
}

impl Worktree {
    fn into_snapshot(self) -> Result<PrivateTree, String> {
        let alternate = self.borrowing.into_string().map_err(|_| "invalid alternate object path")?;
        let scratch = self.scratch.path().to_str().ok_or("invalid temporary directory")?.to_owned();
        let _ = self.scratch.keep();
        Ok(PrivateTree { tree: self.tree, alternate, scratch, beside: self.beside })
    }

    pub(super) fn take(root: &Path, no_git: bool) -> Option<Self> {
        // Only the Node dispatcher can report a partial capture to the operator.
        Self::capture(root, no_git).ok().filter(|tree| tree.beside.is_none())
    }

    fn capture(root: &Path, no_git: bool) -> Result<Self, String> {
        let index = private_path(root, "index")?;
        let asked = crate::file_stamp::stamp(&index);
        let changes = if no_git { None } else { crate::published_index::source_index(root).and_then(|at| daemon::changes(&at)) };
        Self::staged(root, &index, asked, changes)
    }

    /// The tree of `root` with `changes` staged, or everything that differs where no daemon named them.
    /// They are what differs from git's `index` as it was `asked`, so another index by now is staged whole.
    fn staged(root: &Path, real_index: &Path, asked: Option<Stamp>, changes: Option<DaemonChanges>) -> Result<Self, String> {
        let real_objects = private_path(root, "objects")?;
        let ordinary = Stage::copy(root, real_index, alternate(&real_objects)?)?;
        let changes = changes.filter(|_| asked.is_some() && asked == crate::file_stamp::stamp(real_index));
        if let Some(changes) = changes {
            if ordinary.stage(&changes.gone, &["--force-remove"]).is_ok() {
                let names: Vec<_> = changes.changed.iter().map(|name| name.trim_end_matches('/')).collect();
                if names.is_empty() {
                    return ordinary.finish(true, None);
                }
                if let Ok(input) = ordinary.names(&names) {
                    #[cfg(unix)]
                    if let Some(tree) = pack::take(&ordinary, &names, &input) {
                        return Ok(tree);
                    }
                    if ordinary.add_names(&input).is_ok() {
                        return ordinary.finish(true, None);
                    }
                }
            }
        }
        let output = ordinary.git(&["add", "-A", "--ignore-errors"], Stdio::null())?;
        let beside = if output.status.code() == Some(1) { Some(diagnostic(&output)) } else { None };
        if !output.status.success() && beside.is_none() {
            return Err(diagnostic(&output));
        }
        ordinary.finish(false, beside)
    }

    /// `git diff-tree` between two trees, the checkout's own where `to` names none.
    fn compared(&self, options: &[&str], from: &str, to: Option<&str>) -> Option<String> {
        let mut command = Command::new("git");
        command.current_dir(&self.root).args(crate::git::PLAIN).args(["diff-tree", "-r"]).args(options);
        command.args([from, to.unwrap_or(&self.tree), "--"]).stdin(Stdio::null());
        let out = command.env("GIT_ALTERNATE_OBJECT_DIRECTORIES", &self.borrowing).output().ok()?;
        out.status.success().then(|| String::from_utf8(out.stdout).ok()).flatten()
    }

    pub(super) fn diff(&self, from: &str, to: Option<&str>) -> Option<String> {
        self.compared(&crate::text_diff::DIFF_LINES, from, to)
    }

    /// The files that differ, or only those `to` adds.
    pub(super) fn names(&self, from: &str, to: Option<&str>, added: bool) -> Option<Vec<String>> {
        let mut options = vec!["--name-only", "-z", "--no-renames"];
        options.extend(added.then_some("--diff-filter=A"));
        let out = self.compared(&options, from, to)?;
        Some(out.split('\0').filter(|name| !name.is_empty()).map(str::to_owned).collect())
    }
}

fn alternate(first: &Path) -> Result<OsString, String> {
    let inherited = std::env::var_os("GIT_ALTERNATE_OBJECT_DIRECTORIES");
    std::env::join_paths(std::iter::once(first.to_owned()).chain(inherited.as_ref().into_iter().flat_map(std::env::split_paths)))
        .map_err(|error| error.to_string())
}

fn diagnostic(output: &std::process::Output) -> String {
    String::from_utf8_lossy(&output.stderr).lines().collect::<Vec<_>>().join("; ")
}

/// The index and objects of one staging attempt. A packed attempt has its own
/// copy so a failed Git command cannot leave object references in the ordinary one.
struct Stage<'a> {
    root: &'a Path,
    scratch: tempfile::TempDir,
    index: PathBuf,
    objects: PathBuf,
    writing: OsString,
}

impl<'a> Stage<'a> {
    fn copy(root: &'a Path, from: &Path, writing: OsString) -> Result<Self, String> {
        use std::fs::{self, File, FileTimes};

        let io = |error: std::io::Error| error.to_string();
        let scratch = tempfile::Builder::new().prefix("variance-tree-").tempdir().map_err(io)?;
        let objects = scratch.path().join("objects");
        let index = scratch.path().join("index");
        let stamp = fs::metadata(from).map_err(io)?;
        fs::create_dir(&objects).map_err(io)?;
        fs::copy(from, &index).map_err(io)?;
        File::options().write(true).open(&index).map_err(io)?
            .set_times(FileTimes::new().set_accessed(stamp.accessed().map_err(io)?).set_modified(stamp.modified().map_err(io)?))
            .map_err(io)?;
        Ok(Self { root, scratch, index, objects, writing })
    }

    fn command(&self, args: &[&str]) -> Command {
        let mut command = Command::new("git");
        command.current_dir(self.root).args(args)
            .env("GIT_INDEX_FILE", &self.index)
            .env("GIT_OBJECT_DIRECTORY", &self.objects)
            .env("GIT_ALTERNATE_OBJECT_DIRECTORIES", &self.writing);
        command
    }

    fn git(&self, args: &[&str], stdin: Stdio) -> Result<std::process::Output, String> {
        self.command(args).stdin(stdin).output().map_err(|error| error.to_string())
    }

    fn names(&self, names: &[&str]) -> Result<PathBuf, String> {
        use std::io::Write;
        let path = self.scratch.path().join("names");
        let mut file = std::io::BufWriter::new(std::fs::File::create(&path).map_err(|error| error.to_string())?);
        for name in names {
            file.write_all(name.as_bytes()).and_then(|_| file.write_all(&[0])).map_err(|error| error.to_string())?;
        }
        file.flush().map_err(|error| error.to_string())?;
        Ok(path)
    }

    fn update(&self, input: &Path, how: &[&str]) -> Result<(), String> {
        let file = std::fs::File::open(input).map_err(|error| error.to_string())?;
        if file.metadata().map_err(|error| error.to_string())?.len() == 0 {
            return Ok(());
        }
        let output = self.git(&[&["update-index", "-z"], how, &["--stdin"]].concat(), file.into())?;
        if output.status.success() { Ok(()) } else { Err(diagnostic(&output)) }
    }

    fn stage(&self, names: &[String], how: &[&str]) -> Result<(), String> {
        if names.is_empty() {
            return Ok(());
        }
        let names: Vec<_> = names.iter().map(String::as_str).collect();
        self.update(&self.names(&names)?, how)
    }

    fn add_names(&self, input: &Path) -> Result<(), String> {
        // Git add matches each path against the index and loses to adding everything.
        self.update(input, &["--add", "--remove"])
    }

    fn finish(self, _by_name: bool, beside: Option<String>) -> Result<Worktree, String> {
        let output = self.git(&["write-tree"], Stdio::null())?;
        if !output.status.success() {
            return Err(diagnostic(&output));
        }
        let tree = String::from_utf8(output.stdout).map_err(|error| error.to_string())?.trim().to_owned();
        Ok(Worktree {
            root: self.root.to_owned(),
            borrowing: alternate(&self.objects)?,
            #[cfg(test)]
            by_name: _by_name,
            tree,
            scratch: self.scratch,
            beside,
        })
    }
}

#[cfg(unix)]
#[path = "select_source_pack.rs"]
mod pack;

/// What the checkout changed since `commit`.
#[cfg(test)]
pub(super) fn recorded_diff(root: &Path, commit: &str) -> Option<String> {
    Worktree::take(root, false)?.diff(commit, None)
}

/// What the working tree changed since its fork from `since`, untracked files included, sorted.
pub(super) fn changed_names(root: &Path, since: &str) -> Option<Vec<String>> {
    let root = root.to_str()?;
    let said = |args: &[&str]| crate::git::plainly(root, args, None).ok();
    let base = said(&["merge-base", "--end-of-options", since, "HEAD"])?;
    let base = std::str::from_utf8(&base).ok()?.trim();
    let moved = said(&["diff", "--name-only", "-z", "--no-renames", "--no-ext-diff", base, "--"])?;
    let untracked = said(&["ls-files", "--others", "--exclude-standard", "-z"])?;
    let mut names = [moved, untracked]
        .iter()
        .flat_map(|listed| listed.split(|byte| *byte == 0))
        .filter(|name| !name.is_empty())
        .map(|name| String::from_utf8(name.to_vec()).ok())
        .collect::<Option<Vec<_>>>()?;
    names.sort_unstable_by(|a, b| crate::order::code_unit(a, b));
    names.dedup();
    Some(names)
}

#[cfg(test)]
#[path = "select_source_tests.rs"]
mod tests;
