//! Bring selection's source graph up to the checkout before a skip is issued.

// compass: variance-authority.reach.source-index

use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use crate::change_tree::change_tree;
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

pub(super) fn refresh(root: &Path, no_git: bool, tsconfig: Tsconfig) -> Option<RuntimeTree> {
    read(root, no_git, tsconfig, None)
}

/// A captured tree already waited for its daemon. Asking again could pair two different edits.
pub(super) fn read(root: &Path, no_git: bool, tsconfig: Tsconfig, now: Option<&Worktree>) -> Option<RuntimeTree> {
    let index = crate::published_index::source_index(root)?;
    let index = index.to_str()?;
    let root = root.to_str()?;
    if no_git || !now.map_or_else(|| crate::cli::daemon::changes(Path::new(index)).is_some(), |tree| tree.confirmed) {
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
    confirmed: bool,
    tree: String,
    _scratch: tempfile::TempDir,
}

/// The JavaScript selector borrows the same private tree as native selection until it closes the snapshot.
#[napi(object, object_from_js = false)]
pub struct DaemonSnapshot {
    pub tree: String,
    pub alternate: String,
    pub scratch: String,
    pub note: String,
}

/// Wait for a daemon answer off the JavaScript thread and stage its paths once.
/// bound: one private index and the paths that differ from HEAD
#[napi(ts_return_type = "Promise<DaemonSnapshot | null>")]
pub fn daemon_snapshot(root: String, no_git: bool) -> napi::bindgen_prelude::AsyncTask<OffThread<Option<DaemonSnapshot>>> {
    off_thread_on_libuv(move || Ok(Worktree::capture(Path::new(&root), no_git, true).and_then(Worktree::into_snapshot)))
}

impl Worktree {
    pub(super) fn note(&self) -> Option<String> {
        self.confirmed.then(|| "the daemon checked the changed paths".to_owned())
    }

    fn into_snapshot(self) -> Option<DaemonSnapshot> {
        let note = self.note()?;
        let alternate = self.borrowing.into_string().ok()?;
        let scratch = self._scratch.path().to_str()?.to_owned();
        let _ = self._scratch.keep();
        Some(DaemonSnapshot { tree: self.tree, alternate, scratch, note })
    }

    pub(super) fn take(root: &Path, no_git: bool) -> Option<Self> {
        Self::capture(root, no_git, false)
    }

    fn capture(root: &Path, no_git: bool, daemon_only: bool) -> Option<Self> {
        use std::fs::{self, File, FileTimes};

        let root_text = root.to_str()?;
        let git_path = |name: &str| {
            let bytes = crate::git::git(root_text, &["rev-parse", "--path-format=absolute", "--git-path", name], None)?;
            Some(root.join(std::str::from_utf8(&bytes).ok()?.trim_end_matches(['\r', '\n'])))
        };
        let changes = if no_git { None } else { crate::published_index::source_index(root).and_then(|at| crate::cli::daemon::changes(&at)) };
        if daemon_only && changes.is_none() {
            return None;
        }
        let real_index = git_path("index")?;
        let real_objects = git_path("objects")?;
        let scratch = tempfile::Builder::new().prefix("variance-tree-").tempdir().ok()?;
        let objects = scratch.path().join("objects");
        let index = scratch.path().join("index");
        let stamp = fs::metadata(&real_index).ok()?;
        fs::create_dir(&objects).ok()?;
        fs::copy(real_index, &index).ok()?;
        File::options()
            .write(true)
            .open(&index)
            .ok()?
            .set_times(FileTimes::new().set_accessed(stamp.accessed().ok()?).set_modified(stamp.modified().ok()?))
            .ok()?;
        let inherited = std::env::var_os("GIT_ALTERNATE_OBJECT_DIRECTORIES");
        let alternate = |first: &Path| {
            std::env::join_paths(
                std::iter::once(first.to_owned()).chain(inherited.as_ref().into_iter().flat_map(std::env::split_paths)),
            )
            .ok()
        };
        let writing = alternate(&real_objects)?;
        let borrowing = alternate(&objects)?;
        let git = |args: &[&str]| {
            let mut command = Command::new("git");
            command.current_dir(root).args(args).stdin(Stdio::null());
            command.env("GIT_INDEX_FILE", &index).env("GIT_OBJECT_DIRECTORY", &objects);
            let out = command.env("GIT_ALTERNATE_OBJECT_DIRECTORIES", &writing).output().ok()?;
            out.status.success().then_some(out.stdout)
        };
        let confirmed = changes.is_some();
        if let Some(changes) = changes {
            for (mode, paths) in [("--force-remove", changes.gone), ("--add", changes.changed)] {
                for chunk in paths.chunks(128) {
                    let mut args = vec!["update-index", mode, "--"];
                    args.extend(chunk.iter().map(String::as_str));
                    git(&args)?;
                }
            }
        } else {
            git(&["add", "-A"])?;
        }
        let tree = String::from_utf8(git(&["write-tree"])?).ok()?.trim().to_owned();
        Some(Self { root: root.to_owned(), borrowing, confirmed, tree, _scratch: scratch })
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
