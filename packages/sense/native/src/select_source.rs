//! Bring selection's source graph up to the checkout before a skip is issued.

// compass: variance-authority.reach.source-index

use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use crate::change_tree::change_tree;
use crate::index_chain::OpenedChain;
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
    let index = crate::published_index::source_index(root)?;
    let index = index.to_str()?;
    let root = root.to_str()?;
    let tree = change_tree(root.to_owned(), index.to_owned(), vec![".".to_owned()])?;
    use super::super::source as index_source;
    let updated = index_source::refresh(&tree, root, index, &tsconfig, no_git, None)?.ok()?;
    if updated.refused.is_some() || updated.files == 0 {
        return None;
    }
    let chain = OpenedChain::read(index).ok()??;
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
    tree: String,
    _scratch: tempfile::TempDir,
}

impl Worktree {
    pub(super) fn take(root: &Path) -> Option<Self> {
        Self::snapshot(root, None)
    }

    pub(super) fn take_after_daemon(root: &Path, index: &Path) -> Option<Self> {
        Self::from_daemon(root, index).or_else(|| Self::take(root))
    }

    fn from_daemon(root: &Path, index: &Path) -> Option<Self> {
        crate::cli::daemon::keeps_worktree(root, index).then_some(())?;
        let (_, git) = crate::git_inputs::inputs(root.to_str()?)?;
        let before = crate::git_inputs::looks(&git);
        let paths = crate::cli::daemon::worktree_paths(index)?;
        let snapshot = Self::snapshot(root, Some(&paths))?;
        crate::git_inputs::stand(&before, |_| false).then_some(snapshot)
    }

    fn snapshot(root: &Path, paths: Option<&[String]>) -> Option<Self> {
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
        let git = |args: &[&str]| {
            let mut command = Command::new("git");
            command.current_dir(root).args(args).stdin(Stdio::null());
            command.env("GIT_INDEX_FILE", &index).env("GIT_OBJECT_DIRECTORY", &objects);
            let out = command.env("GIT_ALTERNATE_OBJECT_DIRECTORIES", &writing).output().ok()?;
            out.status.success().then_some(out.stdout)
        };
        match paths {
            None => { git(&["add", "-A"])?; }
            Some([]) => {}
            Some(paths) => {
                let pathspec = scratch.path().join("paths");
                let literal: Vec<_> = paths.iter().flat_map(|path| path.bytes().chain([0])).collect();
                fs::write(&pathspec, literal).ok()?;
                git(&["--literal-pathspecs", "add", "-A", "--pathspec-from-file", pathspec.to_str()?, "--pathspec-file-nul"])?;
            }
        }
        let tree = String::from_utf8(git(&["write-tree"])?).ok()?.trim().to_owned();
        Some(Self { root: root.to_owned(), borrowing, tree, _scratch: scratch })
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

/// Keep the same snapshot alive for the Node selector as for the standalone CLI.
#[napi_derive::napi]
pub struct DaemonSnapshot {
    #[napi(readonly)]
    pub tree: String,
    #[napi(readonly)]
    pub alternates: String,
    scratch: Option<tempfile::TempDir>,
}

#[napi_derive::napi]
impl DaemonSnapshot {
    #[napi]
    pub fn close(&mut self) {
        self.scratch = None;
    }
}

/// A snapshot staged from the daemon's path evidence, if it answered.
#[napi_derive::napi(catch_unwind)]
pub fn daemon_snapshot(root: String) -> Option<DaemonSnapshot> {
    let root = Path::new(&root);
    let index = crate::published_index::source_index(root)?;
    let Worktree { tree, borrowing, _scratch, .. } = Worktree::from_daemon(root, &index)?;
    Some(DaemonSnapshot { tree, alternates: borrowing.into_string().ok()?, scratch: Some(_scratch) })
}

/// What the checkout changed since `commit`.
#[cfg(test)]
pub(super) fn recorded_diff(root: &Path, commit: &str) -> Option<String> {
    Worktree::take(root)?.diff(commit, None)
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
