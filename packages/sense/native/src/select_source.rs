//! Bring selection's source graph up to the checkout before a skip is issued.

// compass: variance-authority.reach.source-index

use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use super::record::local::{self, LocalEntries, Obligation};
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

pub(super) fn refresh(root: &Path, no_git: bool, tsconfig: Tsconfig, prepared: Option<&Worktree>) -> Option<RuntimeTree> {
    let owned;
    let prepared = prepared.filter(|_| !no_git);
    let index = match prepared.and_then(Worktree::graph) {
        Some(index) => index.to_str()?,
        None => {
            owned = crate::published_index::source_index(root)?;
            let index = owned.to_str()?;
            let root = root.to_str()?;
            let tree = change_tree(root.to_owned(), index.to_owned(), vec![".".to_owned()])?;
            let updated = super::super::source::refresh(&tree, root, index, &tsconfig, no_git, None)?.ok()?;
            if updated.refused.is_some() || updated.files == 0 { return None; }
            index
        }
    };
    let chain = OpenedChain::read(index).ok()??;
    let code = super::super::source::code_extensions();
    let (mocking, missing) = match prepared.filter(|_| source_tree::has_mocks(chain.layers())) {
        Some(prepared) if prepared.graph().is_some() => {
            let captured = prepared.captured()?;
            let tsconfig = captured.tsconfig(root)?;
            (captured.mocking(root, tsconfig, code), Some(captured))
        }
        _ => (Mocking::at(root.to_str()?, tsconfig, code), None),
    };
    let tree = SourceTree::read(&source_tree::tree(chain.layers(), &mocking), "").ok()?;
    let cuts = source_tree::mock_cuts(chain.layers(), &mocking);
    if missing.is_some_and(CapturedTexts::missing) { return None; }
    Some(RuntimeTree::new(tree, &cuts))
}

/// The checkout as one tree: staged, unstaged and untracked files, captured
/// without touching the repository's index or leaving objects in its store.
pub(super) struct Worktree {
    root: PathBuf,
    borrowing: OsString,
    tree: String,
    graph: Option<PathBuf>,
    captured: std::sync::OnceLock<Option<CapturedTexts>>,
    _hold: StoreHold,
}

enum StoreHold {
    Local { _scratch: tempfile::TempDir },
    Daemon { _request: tempfile::NamedTempFile, _store: crate::worktree_lease::BorrowedStore },
}

impl Worktree {
    pub(super) fn take(root: &Path) -> Option<Self> {
        let scratch = tempfile::Builder::new().prefix("variance-tree-").tempdir().ok()?;
        Self::snapshot(root, scratch, None)
    }

    pub(super) fn take_after_daemon(root: &Path, index: &Path) -> Option<Self> {
        Self::from_daemon(root, index).or_else(|| Self::take(root))
    }

    fn from_daemon(root: &Path, index: &Path) -> Option<Self> {
        let index = crate::cli::daemon::worktree_mailbox(root, index)?;
        let before = crate::cli::daemon::WorktreeInputs::capture(root.to_str()?)?;
        let (tree, store, request) = crate::cli::daemon::worktree_reply(&index, &before)?;
        let borrowing = borrowed(&store.path().join("objects"))?;
        let graph = Some(store.path().join(prepared_graph::NAME));
        before.stable().then_some(Self { root: root.to_owned(), borrowing, tree, graph, captured: Default::default(), _hold: StoreHold::Daemon { _request: request, _store: store } })
    }

    fn snapshot(root: &Path, scratch: tempfile::TempDir, host_clean_drivers: Option<&[String]>) -> Option<Self> {
        use std::fs::{self, File, FileTimes};

        let root_text = root.to_str()?;
        let git_path = |name: &str| {
            let bytes = crate::git::git(root_text, &["rev-parse", "--path-format=absolute", "--git-path", name], None)?;
            Some(root.join(std::str::from_utf8(&bytes).ok()?.trim_end_matches(['\r', '\n'])))
        };
        let real_index = git_path("index")?;
        let real_objects = git_path("objects")?;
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
        let writing = borrowed(&real_objects)?;
        let borrowing = borrowed(&objects)?;
        let git = |args: &[&str]| {
            let mut command = Command::new("git");
            command.current_dir(root);
            if let Some(drivers) = host_clean_drivers {
                command.args(["-c", "core.hooksPath=/dev/null"]);
                // Git aborts if a changed path would use one of these drivers.
                // A configured but unused driver, such as a global Git LFS driver, does not cost a fallback.
                for driver in drivers {
                    command.arg("-c").arg(format!("filter.{driver}.process="))
                        .arg("-c").arg(format!("filter.{driver}.clean="))
                        .arg("-c").arg(format!("filter.{driver}.required=true"));
                }
            }
            command.args(args).stdin(Stdio::null());
            command.env("GIT_INDEX_FILE", &index).env("GIT_OBJECT_DIRECTORY", &objects);
            let out = command.env("GIT_ALTERNATE_OBJECT_DIRECTORIES", &writing).output().ok()?;
            out.status.success().then_some(out.stdout)
        };
        git(&["add", "-A"])?;
        let tree = String::from_utf8(git(&["write-tree"])?).ok()?.trim().to_owned();
        Some(Self { root: root.to_owned(), borrowing, tree, graph: None, captured: Default::default(), _hold: StoreHold::Local { _scratch: scratch } })
    }

    pub(super) fn graph(&self) -> Option<&Path> {
        self.graph.as_deref()
    }

    pub(super) fn captured(&self) -> Option<&CapturedTexts> {
        self.captured.get_or_init(|| CapturedTexts::open(&self.root, self.graph()?)).as_ref()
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

pub(super) use prepared_graph::CapturedTexts;

/// Keep the daemon's observation alive until the Node selector finishes comparing it.
#[napi_derive::napi]
pub struct DaemonSnapshot {
    #[napi(readonly)]
    pub tree: String,
    #[napi(readonly)]
    pub alternates: String,
    #[napi(readonly)]
    pub graph: Option<String>,
    worktree: Option<Worktree>,
}

#[napi_derive::napi]
impl DaemonSnapshot {
    /// Recheck passes against this selection's captured tree.
    /// bound: the tests asked and the files their record names
    #[napi]
    pub fn local_entries(&self, file: String, asked: Vec<Obligation>, since: Vec<String>, no_git: bool) -> Option<LocalEntries> {
        let captured = self.worktree.as_ref()?;
        local::local_entries_at(&captured.root, Path::new(&file), &asked, &since, no_git, Some(captured))
    }

    #[napi]
    pub fn close(&mut self) {
        self.worktree = None;
    }
}

#[napi_derive::napi(catch_unwind)]
pub fn daemon_snapshot(root: String) -> Option<DaemonSnapshot> {
    let root = Path::new(&root);
    let index = crate::published_index::source_index(root)?;
    let worktree = Worktree::from_daemon(root, &index)?;
    let alternates = worktree.borrowing.clone().into_string().ok()?;
    let graph = worktree.graph().and_then(Path::to_str).map(str::to_owned);
    Some(DaemonSnapshot { tree: worktree.tree.clone(), alternates, graph, worktree: Some(worktree) })
}

/// One comparison prepared on the host. The owner keeps its objects while the questions are live.
#[napi_derive::napi]
pub struct PreparedWorktree {
    #[napi(readonly)]
    pub marker: String,
    #[napi(readonly)]
    pub store: String,
    #[napi(readonly)]
    pub tree: String,
    owner: Option<crate::worktree_lease::PreparedStore>,
}

#[napi_derive::napi]
impl PreparedWorktree {
    /// Whether a runner still holds this capture.
    /// bound: requests that shared this capture
    #[napi]
    pub fn used_by(&self, index: String, questions: Vec<String>) -> bool {
        questions.iter().any(|question| crate::cli::daemon::using_worktree(&index, question))
    }

    #[napi]
    pub fn close(&mut self) {
        self.owner = None;
    }
}

impl PreparedWorktree {
    pub(crate) fn take(root: &Path, index: &Path, previous: Option<&str>) -> Option<Self> {
        use crate::cli::daemon;
        let index = daemon::worktree_mailbox(root, index)?;
        let inputs = daemon::WorktreeInputs::capture(root.to_str()?)?;
        let scratch = tempfile::Builder::new().prefix(daemon::STORE_PREFIX).tempdir_in(index.parent()?).ok()?;
        let directory = scratch.path().to_owned();
        let store = directory.file_name()?.to_str()?.to_owned();
        let worktree = Worktree::snapshot(root, scratch, Some(&inputs.clean_drivers))?;
        let prior = previous.filter(|name| daemon::temporary(daemon::STORE_PREFIX, name))
            .and_then(|name| index.parent().map(|cache| cache.join(name).join(prepared_graph::NAME)));
        prepared_graph::publish(root, &index, &directory, &worktree.tree, prior.as_deref())?;
        inputs.stable().then_some(())?;
        let StoreHold::Local { _scratch: directory } = worktree._hold else { return None };
        let owner = crate::worktree_lease::PreparedStore::keep(directory)?;
        Some(Self { marker: inputs.marker, store, tree: worktree.tree, owner: Some(owner) })
    }
}

fn borrowed(objects: &Path) -> Option<OsString> {
    let inherited = std::env::var_os("GIT_ALTERNATE_OBJECT_DIRECTORIES");
    std::env::join_paths(std::iter::once(objects.to_owned()).chain(inherited.as_ref().into_iter().flat_map(std::env::split_paths))).ok()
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

#[path = "select_prepared_graph.rs"]
mod prepared_graph;

#[cfg(test)]
#[path = "select_source_tests.rs"]
mod tests;
