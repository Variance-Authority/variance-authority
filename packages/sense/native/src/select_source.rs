//! Bring selection's source graph up to the checkout before a skip is issued.

// compass: variance-authority.reach.source-index

use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use crate::change_tree::change_tree;
use crate::index_chain::{read_chain, OpenedChain};
use crate::resolve::Tsconfig;
use crate::source_query::{RuntimeTree, SourceTree};
use crate::source_tree::{self, Mocking};

pub(super) struct Indexed {
    pub(super) tree: RuntimeTree,
    pub(super) stale: Option<String>,
}

/// Refresh the published graph if possible. A complete older graph can still
/// answer bounded questions. Its freshness travels with it to those callers.
pub(super) fn read(root: &Path, no_git: bool, tsconfig: Tsconfig, changed: &[String]) -> Option<Indexed> {
    let published = crate::published_index::source_index(root)?;
    let root = root.to_str()?;
    let index = published.to_str()?;
    let updated = change_tree(root.to_owned(), index.to_owned(), vec![".".to_owned()])
        .and_then(|request| super::super::source::refresh(&request, root, index, &tsconfig, no_git, None));
    let refused = match updated {
        Some(Ok(fresh)) => fresh.refused,
        Some(Err(error)) => Some(error.to_string()),
        None => Some("nothing listed the source files".to_owned()),
    };
    let stale = refused.map(|why| format!("the source index at {index} could not be updated to the checkout: {why}"));
    // A recovered prefix can answer browsing questions, but cannot justify skipping a test.
    let chain = OpenedChain::whole(read_chain(index).ok()??).ok()?;
    let mocking = Mocking::at(root, tsconfig.clone(), super::super::source::code_extensions());
    let globbed = crate::glob_importers::matching(chain.layers(), changed, &mocking.code);
    let tree = SourceTree::read(&source_tree::tree(chain.layers(), &mocking, &globbed), "").ok()?;
    let cuts = source_tree::mock_cuts(chain.layers(), root, tsconfig);
    let tree = RuntimeTree::new(tree, &cuts).with_uses(chain);
    Some(Indexed { tree, stale })
}

/// The checkout as one tree: staged, unstaged and untracked files, captured
/// without touching the repository's index or leaving objects in its store.
pub(super) struct Worktree {
    root: PathBuf,
    borrowing: OsString,
    tree: String,
    _scratch: tempfile::TempDir,
    unread: Option<String>,
}

impl Worktree {
    pub(super) fn notes(&self) -> impl Iterator<Item = String> {
        self.beside().into_iter()
    }

    pub(super) fn beside(&self) -> Option<String> {
        self.unread.as_ref().map(|why| format!("git could not read part of the working state, which selects no test file: {why}"))
    }

    pub(super) fn take(root: &Path, _no_git: bool) -> Option<Self> {
        use std::fs::{self, File, FileTimes};

        let root_text = root.to_str()?;
        let git_path = |name: &str| {
            let bytes = crate::git::git(root_text, &["rev-parse", "--path-format=absolute", "--git-path", name], None)?;
            Some(root.join(std::str::from_utf8(&bytes).ok()?.trim_end_matches(['\r', '\n'])))
        };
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
        let mut unread = None;
        let mut git = |args: &[&str]| {
            let mut command = Command::new("git");
            command.current_dir(root).args(args).stdin(Stdio::null());
            command.env("GIT_INDEX_FILE", &index).env("GIT_OBJECT_DIRECTORY", &objects);
            let out = command.env("GIT_ALTERNATE_OBJECT_DIRECTORIES", &writing).output().ok()?;
            if !out.status.success() {
                if args[0] != "add" || out.status.code() != Some(1) {
                    return None;
                }
                unread = Some(String::from_utf8_lossy(&out.stderr).lines().collect::<Vec<_>>().join("; "));
            }
            Some(out.stdout)
        };
        git(&["add", "-A", "--ignore-errors"])?;
        let tree = String::from_utf8(git(&["write-tree"])?).ok()?.trim().to_owned();
        Some(Self { root: root.to_owned(), borrowing, tree, _scratch: scratch, unread })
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
