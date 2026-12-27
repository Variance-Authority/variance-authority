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

/// The folder questions leave their files in.
pub(crate) fn questions(index: &str) -> String {
    format!("{index}.asked")
}

/// Whether the daemon says the index holds every edit made before this call; `None` at once where none runs.
pub(crate) fn caught_up(index: &Path, mut waiting: impl FnMut(&str)) -> Option<bool> {
    let Some(index) = index.to_str() else { return None };
    if !alive(index) {
        return None;
    }
    let now = SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).unwrap_or_default();
    let asked = format!("{}/{}-{}.ask", questions(index), std::process::id(), now.as_nanos());
    // A folder of the same name made anew holds none of the questions of the one before.
    let folder = || fs::metadata(questions(index)).ok().map(|found| found.created().ok());
    let first = folder();
    if let Err(why) = fs::write(&asked, "") {
        waiting(&format!("variance: `variance daemon` keeps this index, and it could not be asked to catch up: {why}\n"));
        return Some(false);
    }
    let started = Instant::now();
    loop {
        match fs::metadata(&asked) {
            // Taken away with the whole folder, it was not answered: somebody deleted the cache.
            Err(gone) if gone.kind() == ErrorKind::NotFound => {
                if first.is_some() && folder() == first {
                    return Some(true);
                }
                waiting("variance: the cache was deleted while `variance daemon` updated the index; ask again\n");
                return Some(false);
            }
            Ok(file) if file.len() > 0 => {
                let _ = fs::remove_file(&asked);
                waiting("variance: `variance daemon` could not update the index, and its output says why; this answer is from the last one it finished\n");
                return Some(false);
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
        waiting(&format!("variance: `variance daemon` {why}; this answer is from the last index it finished\n"));
        return Some(false);
    }
}

/// Whether a daemon keeps the index at `index` now. Asked shared and let go at once, so questions never refuse each other.
fn alive(index: &str) -> bool {
    File::open(runs(index)).is_ok_and(|file| matches!(file.try_lock_shared(), Err(TryLockError::WouldBlock)))
}
