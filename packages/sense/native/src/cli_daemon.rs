//! Wait for `variance daemon` to bring the index up to this moment.
//!
//! The question is a file beside the index, and the daemon removes it once every
//! edit made before it is indexed. A sandboxed agent may write its checkout and
//! may not open a socket, or see the daemon's process.

// compass: variance-authority.reach.source-index

use std::fs;
use std::path::Path;
use std::thread;
use std::time::{Duration, Instant, SystemTime};

/// The daemon touches its file every second; older than this, it is gone.
const GONE_AFTER: Duration = Duration::from_secs(5);
/// A question is answered from what is published rather than kept longer than this.
const PATIENCE: Duration = Duration::from_secs(30);

/// Whether a daemon says the index holds every edit made before this call. Without a daemon, false at once.
pub(crate) fn caught_up(index: &Path, mut waiting: impl FnMut(&str)) -> bool {
    let Some(index) = index.to_str() else { return false };
    if !alive(index) {
        return false;
    }
    let now = SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).unwrap_or_default();
    let asked = format!("{index}.asked/{}-{}.ask", std::process::id(), now.as_nanos());
    if let Err(why) = fs::write(&asked, "") {
        waiting(&format!("variance: `variance daemon` keeps this index, and it could not be asked to catch up: {why}\n"));
        return false;
    }
    let started = Instant::now();
    while Path::new(&asked).exists() {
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
        return false;
    }
    let failed = format!("{}failed", asked.trim_end_matches("ask"));
    if fs::remove_file(failed).is_ok() {
        waiting("variance: `variance daemon` could not update the index, and its output says why; this answer is from the last one it finished\n");
        return false;
    }
    true
}

/// Whether a daemon keeps the index at `index` now.
pub(crate) fn alive(index: &str) -> bool {
    let Ok(touched) = fs::metadata(format!("{index}.daemon")).and_then(|found| found.modified()) else { return false };
    // A clock that reads earlier than the file is no sign of a daemon gone.
    touched.elapsed().map_or(true, |age| age < GONE_AFTER)
}
