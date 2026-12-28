//! Wait for `variance daemon` to bring the index up to this moment.
//!
//! The question is a file beside the index. The daemon removes it once every edit
//! made before it is indexed, and writes in it when the update failed. A sandboxed agent may write its checkout and
//! may not open a socket, or see the daemon's process. The daemon holds a file locked
//! while it runs, and the kernel lets go of it however the daemon ends.

// compass: variance-authority.reach.source-index

use std::fs::{self, File, TryLockError};
use std::io::{ErrorKind, Read};
use std::path::{Path, PathBuf};
use std::thread;
use std::time::{Duration, Instant, SystemTime};

use serde::Deserialize;

pub(crate) const STORE_PREFIX: &str = "prepared-worktree-";

pub(crate) fn temporary(prefix: &str, name: &str) -> bool {
    name.strip_prefix(prefix).is_some_and(|id| id.len() == 6 && id.bytes().all(|byte| byte.is_ascii_alphanumeric()))
}

/// A question is answered from what is published rather than kept longer than this.
const PATIENCE: Duration = Duration::from_secs(30);

/// The file beside the index that the daemon holds locked while it keeps the checkout. Only another daemon asks for it.
pub(crate) fn hold(index: &str) -> String {
    format!("{index}.daemon")
}

/// The file it holds locked for questions to find. They lock it for a moment to learn that no daemon has it,
/// so it is not the one that says which daemon keeps the checkout.
pub(crate) fn runs(index: &str) -> String {
    format!("{index}.daemon.runs")
}

/// The folder questions leave their files in. Every file in it is one.
pub(crate) fn questions(index: &str) -> String {
    format!("{index}.asked")
}

/// The folder where a selector asks for a captured working tree.
pub(crate) fn worktrees(index: &str) -> String {
    format!("{index}.worktrees")
}

/// The line on standard error for a question the daemon could not bring the index up to, for the reason `why`.
pub(crate) fn said(why: &str) -> String {
    format!("variance: {why}; this answer may miss the latest edits\n")
}

/// Whether the daemon says the index holds every edit made before this call, or why it does not; `None` at once where none runs.
pub(crate) fn caught_up(index: &Path) -> Option<Result<(), String>> {
    let Some(index) = index.to_str() else { return None };
    if !alive(index) {
        return None;
    }
    let now = SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).unwrap_or_default();
    let asked = format!("{}/{}-{}", questions(index), std::process::id(), now.as_nanos());
    // A folder of the same name made anew holds none of the questions of the one before.
    let folder = || fs::metadata(questions(index)).ok().map(|found| found.created().ok());
    let first = folder();
    if let Err(why) = fs::write(&asked, "") {
        return Some(Err(format!("`variance daemon` could not be asked to catch up: {why}")));
    }
    let started = Instant::now();
    loop {
        match fs::metadata(&asked) {
            // Taken away with the whole folder, it was not answered: somebody deleted the cache.
            Err(gone) if gone.kind() == ErrorKind::NotFound => {
                if first.is_some() && folder() == first {
                    return Some(Ok(()));
                }
                return Some(Err("the cache was deleted while `variance daemon` updated the index".to_owned()));
            }
            Ok(file) if file.len() > 0 => {
                let _ = fs::remove_file(&asked);
                return Some(Err("`variance daemon` could not update the index, and its output says why".to_owned()));
            }
            _ => {}
        }
        let why = if started.elapsed() > PATIENCE {
            "is still at it after 30 s"
        } else if !alive(index) {
            "stopped"
        } else {
            thread::sleep(Duration::from_millis(5));
            continue;
        };
        let _ = fs::remove_file(&asked);
        return Some(Err(format!("`variance daemon` {why}")));
    }
}

/// Whether a daemon keeps the index at `index` now. Asked shared and let go at once, so questions never refuse each other.
fn alive(index: &str) -> bool {
    locked(&PathBuf::from(runs(index)))
}

fn locked(path: &Path) -> bool {
    File::open(path).is_ok_and(|file| matches!(file.try_lock_shared(), Err(TryLockError::WouldBlock)))
}

pub(crate) fn using_worktree(index: &str, question: &str) -> bool {
    if !temporary("", question) { return false; }
    let path = PathBuf::from(worktrees(index)).join(question);
    if locked(&path) { return true; }
    // A client killed before it could unlink its question no longer holds the lease.
    let _ = fs::remove_file(path);
    false
}

/// The worktree fast path shares the mailbox only when the cache is outside
/// the checkout. The default cache can be inside other tools' source watches.
pub(crate) fn worktree_mailbox(root: &Path, index: &Path) -> Option<PathBuf> {
    let root = root.canonicalize().ok()?;
    let cache = index.parent()?.canonicalize().ok()?;
    let key = cache.join(index.file_name()?);
    (!cache.starts_with(&root) && !crate::git_inputs::partial(&root) && owned(&cache) && alive(key.to_str()?)).then_some(key)
}

#[cfg(any(target_os = "linux", target_os = "macos"))]
fn owned(path: &Path) -> bool {
    use std::os::unix::fs::MetadataExt;
    // The operator and runner share a user. An ancestor another user can replace does not bind this cache.
    let uid = unsafe { libc::geteuid() };
    path.ancestors().all(|dir| fs::metadata(dir).is_ok_and(|at| {
        at.is_dir() && (at.uid() == uid || at.uid() == 0) && (at.mode() & 0o022 == 0 || at.mode() & 0o1000 != 0)
    }))
}

#[cfg(not(any(target_os = "linux", target_os = "macos")))]
fn owned(_path: &Path) -> bool { false }

/// The Git view a process could use for a worktree comparison.
pub(crate) struct WorktreeInputs {
    pub(crate) marker: String,
    pub(crate) clean_drivers: Vec<String>,
    inputs: crate::git_inputs::Looks,
}

impl WorktreeInputs {
    pub(crate) fn capture(root: &str) -> Option<Self> {
        if ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR"].into_iter().any(|name| std::env::var_os(name).is_some()) {
            return None;
        }
        let (mut paths, settings, clean_drivers) = crate::git_inputs::worktree_view(root)?;
        paths.push(Path::new(root).join("variance.config.json"));
        let inputs = crate::git_inputs::looks(&paths);
        let version = crate::git::git(root, &["--version"], None)?;
        // Diagnostics and the command for SSH remotes do not change Git's local view.
        let env = crate::publication_inputs::env_digest(std::env::vars_os().filter(|(name, _)| {
            let name = name.as_encoded_bytes();
            !name.starts_with(b"GIT_TRACE") && name != b"GIT_SSH_COMMAND"
        }));
        let marker = crate::help_store::graph_digest(&serde_json::to_vec(&(&inputs, settings, version, env)).ok()?);
        Some(Self { marker, clean_drivers, inputs })
    }

    pub(crate) fn stable(&self) -> bool {
        crate::git_inputs::stand(&self.inputs, |_| false)
    }
}

#[derive(Deserialize)]
struct WorktreeReply {
    marker: String,
    capture: String,
    tree: String,
}

/// Read the reply through the file the caller created and keep that question
/// alive as the lease on the staged objects until the comparison is done.
pub(crate) fn worktree_reply(index: &Path, witness: &WorktreeInputs) -> Option<(String, crate::worktree_lease::BorrowedStore, tempfile::NamedTempFile)> {
    let parent = index.parent()?;
    let key = index.to_str()?;
    let asked = PathBuf::from(worktrees(key));
    owned(&asked.canonicalize().ok()?).then_some(())?;
    let mut request = tempfile::Builder::new().prefix("").tempfile_in(asked).ok()?;
    request.as_file().try_lock().ok()?;
    let until = Instant::now() + PATIENCE;
    while Instant::now() < until && alive(key) {
        use std::io::Seek;
        let file = request.as_file_mut();
        let mut bytes = Vec::new();
        file.rewind().ok()?;
        file.take(1024).read_to_end(&mut bytes).ok()?;
        if let Ok(answer) = serde_json::from_slice::<serde_json::Value>(&bytes) {
            let WorktreeReply { marker, capture, tree } = serde_json::from_value(answer).ok()?;
            if marker != witness.marker || !temporary(STORE_PREFIX, &capture) || !matches!(tree.len(), 40 | 64)
                || !tree.bytes().all(|byte| byte.is_ascii_hexdigit()) { return None; }
            let store = parent.join(capture);
            if store.symlink_metadata().ok()?.is_dir() && store.join("objects").symlink_metadata().ok()?.is_dir() {
                return Some((tree, crate::worktree_lease::BorrowedStore::open(store)?, request));
            }
            return None;
        }
        thread::sleep(Duration::from_millis(5));
    }
    None
}

#[cfg(test)]
mod tests {
    #[test]
    fn only_a_reply_for_the_complete_capture_protocol_can_be_read() {
        let reply = |fields: serde_json::Value| serde_json::from_value::<super::WorktreeReply>(fields);
        assert!(reply(serde_json::json!({
            "marker": "same-git-view",
            "capture": "prepared-worktree-Xyz456",
            "tree": "captured-tree"
        })).is_ok());
        assert!(reply(serde_json::json!({
            "marker": "same-git-view",
            "store": "prepared-worktree-Xyz456",
            "tree": "captured-tree",
            "graph": false
        })).is_err());
    }
}
