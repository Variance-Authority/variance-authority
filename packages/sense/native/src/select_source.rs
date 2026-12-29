//! Bring selection's source graph up to the checkout before a skip is issued.

// compass: variance-authority.reach.source-index

use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use crate::change_tree::change_tree;
use crate::cli::daemon::DaemonChanges;
use crate::file_stamp::Stamp;
use crate::git_names::per_command;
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

pub(super) fn refresh(root: &Path, no_git: bool, tsconfig: Tsconfig, changed: &[String]) -> Option<RuntimeTree> {
    read(root, no_git, tsconfig, None, changed)
}

/// A captured tree already waited for its daemon. Asking again could pair two different edits.
/// A pattern reaches each of `changed`, though the change took the file away.
pub(super) fn read(root: &Path, no_git: bool, tsconfig: Tsconfig, now: Option<&Worktree>, changed: &[String]) -> Option<RuntimeTree> {
    let published = crate::published_index::source_index(root)?;
    let root = root.to_str()?;
    let confirmed = !no_git && now.map_or_else(|| crate::cli::daemon::changes(&published).is_some(), |tree| tree.confirmed);
    let private = if confirmed || writable(&published) { None } else { Some(private_index(&published).ok()?) };
    let index = private.as_ref().map_or(published, |held| held.path().join(INDEX));
    let index = index.to_str()?;
    if !confirmed {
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
    let globbed = crate::glob_importers::matching(chain.layers(), changed, &mocking.code);
    let tree = SourceTree::read(&source_tree::tree(chain.layers(), &mocking, &globbed), "").ok()?;
    let cuts = source_tree::mock_cuts(chain.layers(), root, tsconfig);
    Some(RuntimeTree::new(tree, &cuts).with_uses(chain))
}

const INDEX: &str = "source-index.bin";

/// Whether an update can be published where the index lies.
fn writable(index: &Path) -> bool {
    let Some(folder) = index.parent() else { return false };
    std::fs::create_dir_all(folder).is_ok() && tempfile::tempfile_in(folder).is_ok()
}

/// The index as published, in a folder of this run's own, where a sandbox that
/// cannot write the cache can bring it up to the checkout. The segments are
/// linked, so what is written is the edits alone.
/// bound: one entry per segment of the index
fn private_index(published: &Path) -> std::io::Result<tempfile::TempDir> {
    let held = tempfile::tempdir()?;
    let own = held.path().join(INDEX);
    if !published.try_exists()? {
        return Ok(held);
    }
    // The manifest first: a segment it names that a writer removes since is missing below, and the chain is then refused.
    std::fs::copy(published, &own)?;
    let beside = |index: &Path| { let mut name = index.as_os_str().to_owned(); name.push(".segments"); PathBuf::from(name) };
    let (from, to) = (beside(published), beside(&own));
    std::fs::create_dir(&to)?;
    if from.try_exists()? {
        for entry in std::fs::read_dir(from)? {
            let entry = entry?;
            #[cfg(unix)]
            std::os::unix::fs::symlink(entry.path(), to.join(entry.file_name()))?;
            #[cfg(not(unix))]
            std::fs::copy(entry.path(), to.join(entry.file_name()))?;
        }
    }
    Ok(held)
}

/// The checkout as one tree: staged, unstaged and untracked files, captured
/// without touching the repository's index or leaving objects in its store.
pub(super) struct Worktree {
    root: PathBuf,
    borrowing: OsString,
    confirmed: bool,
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
    pub confirmed: bool,
    pub note: Option<String>,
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
    pub(super) fn note(&self) -> Option<String> {
        self.confirmed.then(|| "the daemon checked the changed paths".to_owned())
    }

    fn into_snapshot(self) -> Result<PrivateTree, String> {
        let note = self.note();
        let alternate = self.borrowing.into_string().map_err(|_| "invalid alternate object path")?;
        let scratch = self.scratch.path().to_str().ok_or("invalid temporary directory")?.to_owned();
        let _ = self.scratch.keep();
        Ok(PrivateTree { tree: self.tree, alternate, scratch, confirmed: self.confirmed, note, beside: self.beside })
    }

    pub(super) fn take(root: &Path, no_git: bool) -> Option<Self> {
        // Only the Node dispatcher can report a partial capture to the operator.
        Self::capture(root, no_git).ok().filter(|tree| tree.beside.is_none())
    }

    fn capture(root: &Path, no_git: bool) -> Result<Self, String> {
        let index = private_path(root, "index")?;
        let asked = crate::file_stamp::stamp(&index);
        let changes = if no_git { None } else { crate::published_index::source_index(root).and_then(|at| crate::cli::daemon::changes(&at)) };
        Self::staged(root, &index, asked, changes)
    }

    /// The tree of `root` with `changes` staged, or everything that differs where no daemon named them.
    /// They are what differs from git's `index` as it was `asked`, so another index by now is staged whole.
    fn staged(root: &Path, real_index: &Path, asked: Option<Stamp>, changes: Option<DaemonChanges>) -> Result<Self, String> {
        use std::fs::{self, File, FileTimes};

        let real_objects = private_path(root, "objects")?;
        let io = |e: std::io::Error| e.to_string();
        let scratch = tempfile::Builder::new().prefix("variance-tree-").tempdir().map_err(io)?;
        let objects = scratch.path().join("objects");
        let index = scratch.path().join("index");
        let stamp = fs::metadata(real_index).map_err(io)?;
        fs::create_dir(&objects).map_err(io)?;
        fs::copy(real_index, &index).map_err(io)?;
        File::options().write(true).open(&index).map_err(io)?
            .set_times(FileTimes::new().set_accessed(stamp.accessed().map_err(io)?).set_modified(stamp.modified().map_err(io)?))
            .map_err(io)?;
        let changes = changes.filter(|_| asked.is_some() && asked == crate::file_stamp::stamp(real_index));
        let inherited = std::env::var_os("GIT_ALTERNATE_OBJECT_DIRECTORIES");
        let alternate = |first: &Path| {
            std::env::join_paths(std::iter::once(first.to_owned()).chain(inherited.as_ref().into_iter().flat_map(std::env::split_paths)))
                .map_err(|e| e.to_string())
        };
        let writing = alternate(&real_objects)?;
        let borrowing = alternate(&objects)?;
        let mut beside = None;
        let mut git = |args: &[&str], stdin: Stdio| {
            let mut command = Command::new("git");
            command.current_dir(root).args(args).stdin(stdin);
            command.env("GIT_INDEX_FILE", &index).env("GIT_OBJECT_DIRECTORY", &objects);
            let out = command.env("GIT_ALTERNATE_OBJECT_DIRECTORIES", &writing).output().map_err(io)?;
            if !out.status.success() {
                let said = String::from_utf8_lossy(&out.stderr).lines().collect::<Vec<_>>().join("; ");
                if args[0] != "add" || out.status.code() != Some(1) {
                    return Err(said);
                }
                beside = Some(said);
            }
            Ok(out.stdout)
        };
        // By path rather than `git add`, which matches each name against the whole index and loses to adding everything.
        let mut named = |changes: DaemonChanges| -> Result<(), String> {
            // Gone from the index and still a file on disk is ignored by now, unless a conflict left it in both.
            let (on_disk, mut names): (Vec<_>, Vec<_>) =
                changes.gone.into_iter().partition(|name| fs::symlink_metadata(root.join(name)).is_ok_and(|at| !at.is_dir()));
            for chunk in per_command(&on_disk) {
                let mut args = vec!["--literal-pathspecs", "ls-files", "-z", "--"];
                args.extend(chunk.iter().map(String::as_str));
                let held = String::from_utf8(git(&args, Stdio::null())?).map_err(|e| e.to_string())?;
                names.extend(held.split('\0').filter(|name| !name.is_empty()).map(str::to_owned));
            }
            // What went comes first, so a folder can take the place of a file. A nested repository is listed with a slash.
            names.extend(changes.changed.into_iter().map(|name| name.trim_end_matches('/').to_owned()));
            let list = scratch.path().join("names");
            fs::write(&list, names.join("\0")).map_err(io)?;
            git(&["update-index", "-z", "--add", "--remove", "--stdin"], File::open(&list).map_err(io)?.into())?;
            Ok(())
        };
        let confirmed = changes.is_some_and(|changes| named(changes).is_ok());
        if !confirmed {
            git(&["add", "-A", "--ignore-errors"], Stdio::null())?;
        }
        let tree = String::from_utf8(git(&["write-tree"], Stdio::null())?).map_err(|e| e.to_string())?.trim().to_owned();
        Ok(Self { root: root.to_owned(), borrowing, confirmed, tree, scratch, beside })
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
