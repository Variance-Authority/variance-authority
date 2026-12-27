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

/// What `variance daemon` keeps beside an index.
#[napi(object)]
pub struct DaemonPlaces {
    /// Its own file, touched every second while it runs.
    pub heartbeat: String,
    /// The folder questions leave their files in.
    pub questions: String,
}

/// Where the daemon of the index at `index` keeps its files.
#[napi]
pub fn daemon_places(index: String) -> DaemonPlaces {
    DaemonPlaces { heartbeat: crate::cli::daemon::heartbeat(&index), questions: crate::cli::daemon::questions(&index) }
}

/// What git reads before it says what a checkout holds.
#[napi(object)]
pub struct GitInputs {
    /// The checkout's own git directory.
    pub directory: String,
    /// HEAD and the reference it names, the index, the exclude files and the configuration, there or not.
    pub files: Vec<String>,
}

/// What git reads before it says what the checkout at `root` holds; `null` outside a repository.
/// bound: the files git itself reads, a handful in any checkout
#[napi(ts_return_type = "Promise<GitInputs | null>")]
pub fn git_inputs(root: String) -> AsyncTask<OffThread<Option<GitInputs>>> {
    off_thread_on_libuv(move || {
        let text = |path: std::path::PathBuf| path.to_string_lossy().into_owned();
        Ok(crate::git_inputs::watched(&root).map(|(directory, files)| GitInputs { directory: text(directory), files: files.into_iter().map(text).collect() }))
    })
}

/// One text over `files` that differs once any of them is written, made or removed.
/// bound: the files of `gitInputs`
#[napi]
pub fn files_state(files: Vec<String>) -> String {
    files.iter().map(|file| format!("{:?}\n", crate::file_stamp::stamp(Path::new(file)))).collect()
}

/// Whether git ignores every one of `paths`, relative to `root`; false when it could not say.
///
/// bound: a thousand paths, the most `variance daemon` asks about at once
#[napi(ts_return_type = "Promise<boolean>")]
pub fn ignores_all(root: String, paths: Vec<String>) -> AsyncTask<OffThread<bool>> {
    off_thread_on_libuv(move || Ok(crate::git::worktree_moved::ignores_all(&root, &paths)))
}

/// Past this many the daemon updates without asking git about each.
const NAMED: usize = 1_000;

/// What Watchman says moved below a checkout.
#[napi(object)]
pub struct WatchmanMoved {
    /// Ask from here the next time.
    pub clock: String,
    /// The files, relative to the checkout; absent when Watchman cannot say which, or names over a thousand.
    pub files: Option<Vec<String>>,
}

/// What moved below `root` since the clock `since`, or the clock to ask from without one. `synced` waits for
/// Watchman to see every change made before the call. `null` when no server here watches all of the checkout:
/// none is started, no watch is added, and a watch told to ignore folders would miss an installed package,
/// as would one that takes a folder here for version control and never reports what is in it.
/// bound: a thousand files, `NAMED`
#[napi(ts_return_type = "Promise<WatchmanMoved | null>")]
pub fn watchman_moved(root: String, index: String, since: Option<String>, synced: bool) -> AsyncTask<OffThread<Option<WatchmanMoved>>> {
    off_thread_on_libuv(move || Ok(moved(&root, &index, since, synced)))
}

#[cfg(unix)]
fn moved(root: &str, index: &str, since: Option<String>, synced: bool) -> Option<WatchmanMoved> {
    use crate::watchman;
    let mut watch = watchman::watch(&watchman::socket(&watchman::kept(index))?, root)?;
    let unreported = |folder: &String| folder != ".git" && Path::new(&watch.watched).join(folder).is_dir();
    if !watch.ignored.is_empty() || watch.vcs.iter().any(unreported) {
        return None;
    }
    let now = watch.clock.clone();
    let Some(since) = since else { return Some(WatchmanMoved { clock: now, files: None }) };
    watch.clock = since;
    let answer = if synced { watchman::since(&watch, &[]) } else { watchman::seen(&watch) };
    Some(match answer {
        // The clock was taken before the question, so what this one could not name is asked for again or counts as moved.
        None => WatchmanMoved { clock: now, files: None },
        Some(answer) => WatchmanMoved { clock: answer.clock, files: (!answer.fresh && answer.files.len() <= NAMED).then_some(answer.files) },
    })
}

#[cfg(not(unix))]
fn moved(_: &str, _: &str, _: Option<String>, _: bool) -> Option<WatchmanMoved> {
    None
}
