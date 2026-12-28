//! Wait for `variance daemon` to bring the index up to this moment.
//!
//! The question is a file beside the index. The daemon removes it once every edit
//! made before it is indexed, and writes in it when the update failed. A sandboxed agent may write its checkout and
//! may not open a socket, or see the daemon's process. The daemon holds a file locked
//! while it runs, and the kernel lets go of it however the daemon ends.

// compass: variance-authority.reach.source-index

use std::fs::{self, File, TryLockError};
use std::io::ErrorKind;
use std::path::{Component, Path};
use std::thread;
use std::time::{Duration, Instant, SystemTime};

use serde::Deserialize;

const WORKTREE_PREFIX: &str = "worktree-";

/// Worktree questions use a live Git comparison rather than the ordering of source events.
pub(crate) fn is_worktree_question(question: &str) -> bool {
    question.strip_prefix(WORKTREE_PREFIX).is_some_and(|id| id.len() == 6 && id.bytes().all(|byte| byte.is_ascii_alphanumeric()))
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
    File::open(runs(index)).is_ok_and(|file| matches!(file.try_lock_shared(), Err(TryLockError::WouldBlock)))
}

/// The worktree fast path shares the mailbox only when the cache is outside
/// the checkout. The default cache can be inside other tools' source watches.
pub(crate) fn keeps_worktree(root: &Path, index: &Path) -> bool {
    cfg!(unix)
        && index.to_str().is_some_and(alive)
        && index.parent().and_then(|path| path.canonicalize().ok()).zip(root.canonicalize().ok())
            .is_some_and(|(cache, root)| !cache.starts_with(root))
}

/// The Git view a process could use for a worktree comparison.
#[napi_derive::napi]
pub struct WorktreeInputs {
    #[napi(readonly)]
    pub marker: String,
    #[napi(readonly)]
    pub external_clean: bool,
    inputs: crate::git_inputs::Looks,
}

impl WorktreeInputs {
    pub(crate) fn capture(root: &str) -> Option<Self> {
        if ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR"].into_iter().any(|name| std::env::var_os(name).is_some()) {
            return None;
        }
        let (paths, settings, external_clean) = crate::git_inputs::worktree_view(root)?;
        let inputs = crate::git_inputs::looks(&paths);
        let version = crate::git::git(root, &["--version"], None)?;
        // Diagnostics and the command for SSH remotes do not change Git's local view.
        let env = crate::publication_inputs::env_digest(std::env::vars_os().filter(|(name, _)| {
            let name = name.as_encoded_bytes();
            !name.starts_with(b"GIT_TRACE") && name != b"GIT_SSH_COMMAND"
        }));
        let marker = crate::help_store::graph_digest(&serde_json::to_vec(&(&inputs, settings, version, env)).ok()?);
        Some(Self { marker, external_clean, inputs })
    }
}

#[napi_derive::napi]
impl WorktreeInputs {
    #[napi]
    pub fn stable(&self) -> bool {
        crate::git_inputs::stand(&self.inputs, |_| false)
    }
}

#[derive(Deserialize)]
struct WorktreeReply {
    marker: String,
    paths: Vec<String>,
}

/// The host's Git comparison in response to a new question, never a cached
/// empty list. Drop unlinks the question on timeout or on successful reading.
pub(crate) fn worktree_paths(index: &Path, witness: &WorktreeInputs) -> Option<Vec<String>> {
    let index = index.to_str()?;
    let request = tempfile::Builder::new().prefix(WORKTREE_PREFIX).tempfile_in(questions(index)).ok()?;
    let until = Instant::now() + Duration::from_secs(3);
    while Instant::now() < until && alive(index) {
        // The daemon may still be writing. Parse only a complete JSON value.
        let bytes = fs::read(request.path()).ok()?;
        if let Ok(answer) = serde_json::from_slice::<Option<WorktreeReply>>(&bytes) {
            let WorktreeReply { marker, paths } = answer?;
            if marker != witness.marker { return None; }
            return paths.iter().all(|path| {
                !path.is_empty() && !path.contains('\0') && Path::new(path).components().all(|part| matches!(part, Component::Normal(_)))
            }).then_some(paths);
        }
        thread::sleep(Duration::from_millis(5));
    }
    None
}
