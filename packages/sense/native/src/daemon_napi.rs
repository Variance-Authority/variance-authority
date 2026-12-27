//! What `variance daemon` and a question in Node ask of this crate, so neither
//! has a second reading of git's rules, of Watchman's watches or of the wait.

// compass: variance-authority.reach.source-index

use std::path::Path;

use napi::bindgen_prelude::AsyncTask;
use napi_derive::napi;

use crate::off_thread::{off_thread_on_libuv, OffThread};

/// How a wait for the daemon ended.
#[napi(object)]
pub struct DaemonWait {
    /// The daemon says the index holds every edit made before the call.
    pub caught_up: bool,
    /// Why it does not, for the reader of the answer; empty without a daemon.
    pub said: String,
}

/// Wait, off the JavaScript thread, until the daemon of the index at `index` has indexed every edit made before the call.
#[napi(ts_return_type = "Promise<DaemonWait>")]
pub fn daemon_caught_up(index: String) -> AsyncTask<OffThread<DaemonWait>> {
    off_thread_on_libuv(move || {
        let mut said = String::new();
        let caught_up = crate::cli::daemon::caught_up(Path::new(&index), |text| said.push_str(text));
        Ok(DaemonWait { caught_up, said })
    })
}

/// Whether a daemon keeps the index at `index` now: it touches its file beside it every second.
#[napi]
pub fn daemon_alive(index: String) -> bool {
    crate::cli::daemon::alive(&index)
}

/// Every file git reads before it says what the checkout at `root` holds, there or not: HEAD, the index, the
/// exclude files and the configuration. Empty when git could not say, as before a branch's first commit.
/// bound: the files git itself reads, a handful in any checkout
#[napi(ts_return_type = "Promise<Array<string>>")]
pub fn git_inputs(root: String) -> AsyncTask<OffThread<Vec<String>>> {
    off_thread_on_libuv(move || {
        let (_, files) = crate::git_inputs::inputs(&root).unwrap_or_default();
        Ok(files.into_iter().map(|file| file.to_string_lossy().into_owned()).collect())
    })
}

/// Whether git ignores every one of `paths`, relative to `root`; false when it could not say.
///
/// bound: a thousand paths, the most `variance daemon` asks about at once
#[napi(ts_return_type = "Promise<boolean>")]
pub fn ignores_all(root: String, paths: Vec<String>) -> AsyncTask<OffThread<bool>> {
    off_thread_on_libuv(move || Ok(crate::git::worktree_moved::ignores_all(&root, &paths)))
}

/// The Watchman watch that covers a checkout.
#[napi(object)]
pub struct WatchmanWatch {
    pub socket: String,
    pub watched: String,
    /// The checkout below the watched folder, absent when they are the same.
    pub relative: Option<String>,
    /// A moment before the call: what moved after it is still to be told.
    pub clock: String,
}

/// The watch over `root` on the server that runs here, `null` when there is none. No server is started and no watch is added.
#[napi(ts_return_type = "Promise<WatchmanWatch | null>")]
pub fn watchman_watch(root: String, index: String) -> AsyncTask<OffThread<Option<WatchmanWatch>>> {
    off_thread_on_libuv(move || Ok(watch(&root, &index)))
}

#[cfg(unix)]
fn watch(root: &str, index: &str) -> Option<WatchmanWatch> {
    use crate::watchman;
    let found = watchman::watch(&watchman::socket(&watchman::kept(index))?, root)?;
    Some(WatchmanWatch { socket: found.socket, watched: found.watched, relative: found.relative, clock: found.clock })
}

#[cfg(not(unix))]
fn watch(_: &str, _: &str) -> Option<WatchmanWatch> {
    None
}
