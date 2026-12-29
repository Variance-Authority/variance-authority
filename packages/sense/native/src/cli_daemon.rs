//! Wait for `variance daemon` to bring the index up to this moment.
//!
//! The question is a file beside the index. The daemon removes it once every edit
//! made before it is indexed, and writes in it when the update failed. A sandboxed agent may write its checkout and
//! may not open a socket, or see the daemon's process. The daemon holds a file locked
//! while it runs, and the kernel lets go of it however the daemon ends.

// compass: variance-authority.reach.source-index

use std::fs::{self, File, TryLockError};
use std::io::ErrorKind;
use std::path::Path;
use std::thread;
use std::time::{Duration, Instant, SystemTime};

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

/// What a question waits for. The daemon reads it from the file's name (`kindOf` in `daemon.ts`), because it hears of
/// the file as soon as it is made and may read it before anything is written in it.
#[derive(Clone, Copy, PartialEq)]
enum Kind {
    /// The index and its follow-ups. Answered by the file going away.
    Index,
    /// The changed files, once the index holds them.
    Selection,
    /// The changed files, as soon as Git has checked them.
    Recording,
}

impl Kind {
    fn prefix(self) -> &'static str {
        match self {
            Kind::Index => "",
            Kind::Selection => "changes-",
            Kind::Recording => "paths-",
        }
    }
}

/// Whether the daemon says the index holds every edit made before this call, or why it does not; `None` at once where none runs.
pub(crate) fn caught_up(index: &Path) -> Option<Result<(), String>> {
    ask(index, Kind::Index).map(|result| result.map(|_| ()))
}

/// The changes Git confirmed for this question. Only a complete reply can replace a scan.
#[napi_derive::napi(object, object_from_js = false)]
#[derive(serde::Deserialize)]
pub struct DaemonChanges {
    pub changed: Vec<String>,
    pub gone: Vec<String>,
}

pub(crate) fn changes(index: &Path) -> Option<DaemonChanges> {
    changed_paths(index, Kind::Selection)
}

/// The same Git evidence, without waiting for publication of the source index.
pub(crate) fn paths(index: &Path) -> Option<DaemonChanges> {
    changed_paths(index, Kind::Recording)
}

fn changed_paths(index: &Path, kind: Kind) -> Option<DaemonChanges> {
    let bytes = ask(index, kind)?.ok()?;
    serde_json::from_slice(&bytes).ok()
}

fn ask(index: &Path, kind: Kind) -> Option<Result<Vec<u8>, String>> {
    let index = index.to_str()?;
    if !alive(index) {
        return None;
    }
    let now = SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).unwrap_or_default();
    let asked = format!("{}/{}{}-{}", questions(index), kind.prefix(), std::process::id(), now.as_nanos());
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
                    return Some(Ok(Vec::new()));
                }
                return Some(Err("the cache was deleted while `variance daemon` updated the index".to_owned()));
            }
            Ok(file) if file.len() > 0 => {
                let answer = fs::read(&asked).ok();
                let _ = fs::remove_file(&asked);
                if kind != Kind::Index && folder() == first {
                    return Some(Ok(answer.unwrap_or_default()));
                }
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
