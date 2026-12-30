//! Watchman, asked what moved: the change source spec 0107 puts beside git.
//!
//! The update holds the tree it was made against and the Watchman clock taken
//! before git listed it. Asked again, Watchman answers what changed since that
//! clock, and an empty answer from the same server over the same watch vouches
//! for the tree as held. Anything else — no server, another server, a fresh
//! instance, an error — is no answer, and the update asks git as it always did.
//!
//! The client only reads. It never starts a server (`--no-spawn`) and never
//! adds a watch: a checkout somebody already watches is the one this helps.
//!
//! Git answers first, and Watchman only skips work. No command waits on a
//! watch longer than a settled one takes to answer: one still crawling, or
//! catching up after a switch, fails its sync within `SETTLED` and is no answer.

// compass: variance-authority.reach.source-index

use std::io::{BufRead, BufReader, Write};
use std::path::Path;
use std::os::unix::net::UnixStream;
use std::process::{Command, Stdio};

use serde_json::{json, Value};

/// The server, the watch that covers a root, and where that root sits in it.
#[derive(Clone, Debug, PartialEq, serde::Serialize, serde::Deserialize)]
pub(crate) struct Watch {
    pub socket: String,
    pub watched: String,
    /// The root below the watched one, or `None` when they are the same.
    pub relative: Option<String>,
    pub clock: String,
    /// `ignore_dirs` in the watch's configuration: paths Watchman never reports on.
    pub ignored: Vec<String>,
    /// `ignore_vcs`: directories at the watched root Watchman never reports into.
    pub vcs: Vec<String>,
}

impl Watch {
    /// Whether an `ignore_vcs` directory, which Watchman never reports into, covers the root or is a folder below it
    /// that `holds` something the asker reads. Each names a directory at the watched root.
    pub(crate) fn hides(&self, holds: impl Fn(&str) -> bool) -> bool {
        self.vcs.iter().any(|dir| {
            let below = match &self.relative {
                None => Some(dir.as_str()),
                Some(relative) => dir.strip_prefix(relative.as_str()).and_then(|rest| rest.strip_prefix('/')),
            };
            // A directory above the root, or beside it, holds nothing of it; one that is the root holds all of it.
            let covers = self.relative.as_ref().is_some_and(|relative| relative == dir || relative.starts_with(&format!("{dir}/")));
            covers || below.is_some_and(&holds)
        })
    }
}

/// What Watchman says moved since a clock.
pub(crate) struct Since {
    /// The server has no history back to the clock: everything may have moved.
    pub fresh: bool,
    /// When it was asked: what moved later is after this clock.
    pub clock: String,
    pub files: Vec<String>,
    /// Beside each of `files`, whether the answer says it is now a regular file
    /// the watch covers; `None` when the query did not ask for its type.
    pub regular: Vec<Option<bool>>,
}

/// The `watchman` command `PATH` names, and what its answer depends on.
#[derive(PartialEq, serde::Serialize, serde::Deserialize)]
struct Found {
    path: String,
    modified: i64,
    nanos: i64,
    home: Option<String>,
    state: Option<String>,
}

/// Where the command said its server listens, under the command that said it.
#[derive(serde::Serialize, serde::Deserialize)]
struct Named {
    command: Found,
    socket: Option<String>,
}

fn command() -> Option<Found> {
    use std::os::unix::fs::{MetadataExt, PermissionsExt};
    let path = std::env::var_os("PATH")?;
    std::env::split_paths(&path).map(|dir| dir.join("watchman")).find_map(|path| {
        let metadata = std::fs::metadata(&path).ok().filter(|metadata| metadata.is_file() && metadata.permissions().mode() & 0o111 != 0)?;
        let var = |name| std::env::var_os(name).map(|value| value.to_string_lossy().into_owned());
        Some(Found { path: path.to_string_lossy().into_owned(), modified: metadata.mtime(), nanos: metadata.mtime_nsec(), home: var("HOME"), state: var("XDG_STATE_HOME") })
    })
}

/// Where `socket` keeps the command's answer: beside the index at `index`.
pub(crate) fn kept(index: &str) -> std::path::PathBuf {
    format!("{index}.watchman.json").into()
}

/// The socket a server listens on: `$WATCHMAN_SOCK`, else where the `watchman`
/// command names it, without starting one. `None` when there is no command.
///
/// The command takes about 100 ms to start, and its answer is a path its
/// version and environment decide whether or not a server runs, so it is asked
/// once and the answer kept in `kept`, beside the index, until either changes.
/// Whether a server listens there is the connection's to say.
pub(crate) fn socket(kept: &Path) -> Option<String> {
    if let Some(socket) = std::env::var_os("WATCHMAN_SOCK") {
        return socket.into_string().ok();
    }
    let command = command()?;
    if let Some(held) = held(kept).filter(|held| held.command == command) {
        return held.socket;
    }
    let output = Command::new(&command.path).args(["--no-spawn", "--no-pretty", "get-sockname"]).stdin(Stdio::null()).stderr(Stdio::null()).output().ok();
    let socket = output.filter(|output| output.status.success()).and_then(|output| {
        let answer: Value = serde_json::from_slice(&output.stdout).ok()?;
        answer.get("unix_domain").or_else(|| answer.get("sockname"))?.as_str().map(str::to_owned)
    });
    // Written aside and renamed, so an update beside this one reads all of it or none.
    if let Ok(bytes) = serde_json::to_vec(&Named { command, socket: socket.clone() }) {
        let aside = kept.with_extension(format!("{}.tmp", std::process::id()));
        if std::fs::write(&aside, bytes).is_ok() && std::fs::rename(&aside, kept).is_err() {
            let _ = std::fs::remove_file(&aside);
        }
    }
    socket
}

fn held(kept: &Path) -> Option<Named> {
    serde_json::from_slice(&std::fs::read(kept).ok()?).ok()
}

/// Have `socket` ask the command again if `kept` says it named no server. A sandbox can refuse the command, and that
/// answer would hold outside it too. Every question in a sandbox would pay 100 ms if it were never kept.
pub(crate) fn ask_again(kept: &Path) {
    if held(kept).is_some_and(|held| held.socket.is_none()) {
        let _ = std::fs::remove_file(kept);
    }
}

/// How long, in ms, a synced command may wait for Watchman to see its cookie.
/// A settled watch answers one in well under a second, on a loaded machine and
/// a checkout of half a million files alike; a watch that cannot is not settled.
pub(crate) const SETTLED: u32 = 1_000;

/// One command over a fresh connection, and its answer; `None` on any error.
fn ask(socket: &str, command: &Value) -> Option<Value> {
    let mut stream = UnixStream::connect(socket).ok()?;
    // A server that stops answering is no answer, not an update that waits on it.
    stream.set_read_timeout(Some(std::time::Duration::from_millis(u64::from(SETTLED) + 2_000))).ok()?;
    let mut line = serde_json::to_vec(command).ok()?;
    line.push(b'\n');
    stream.write_all(&line).ok()?;
    let mut answer = String::new();
    BufReader::new(stream).read_line(&mut answer).ok()?;
    let answer: Value = serde_json::from_str(&answer).ok()?;
    answer.get("error").is_none().then_some(answer)
}

/// The watch over `root` on the server at `socket`, at a clock taken now
/// without a sync: what the watch has not seen yet gets a later tick, so it is
/// reported after this clock, never lost. Whether the watch has caught up is
/// `settled`'s to say.
pub(crate) fn watch(socket: &str, root: &str) -> Option<Watch> {
    let roots = ask(socket, &json!(["watch-list"]))?;
    let watched = roots
        .get("roots")?
        .as_array()?
        .iter()
        .filter_map(Value::as_str)
        .filter(|watched| root == *watched || root.strip_prefix(*watched).is_some_and(|rest| rest.starts_with('/')))
        .max_by_key(|watched| watched.len())?
        .to_owned();
    let relative = root.strip_prefix(&watched).map(|rest| rest.trim_start_matches('/')).filter(|rest| !rest.is_empty()).map(str::to_owned);
    // No answer is not an empty list: a watch whose configuration is unknown vouches for nothing.
    let config = ask(socket, &json!(["get-config", watched]))?;
    let named = |key: &str| -> Option<Vec<String>> {
        Some(config.pointer(&format!("/config/{key}"))?.as_array()?.iter().filter_map(Value::as_str).map(str::to_owned).collect())
    };
    let ignored = named("ignore_dirs").unwrap_or_default();
    // Unset is Watchman's default.
    let vcs = named("ignore_vcs").unwrap_or_else(|| [".git", ".svn", ".hg"].map(str::to_owned).to_vec());
    let clock = ask(socket, &json!(["clock", watched]))?.get("clock")?.as_str()?.to_owned();
    Some(Watch { socket: socket.to_owned(), watched, relative, clock, ignored, vcs })
}

/// Whether the watch has seen everything up to now, within `SETTLED`: a watch
/// still crawling or catching up fails the sync. The clock taken before it is
/// safe either way; one kept from mid-crawl would make the next update's
/// `since` report most of the checkout, so only a settled watch keeps it.
pub(crate) fn settled(watch: &Watch) -> bool {
    ask(&watch.socket, &json!(["clock", watch.watched, { "sync_timeout": SETTLED }])).is_some()
}

/// What moved below the watch's root since its clock, leaving out `excluded`:
/// directories relative to that root whose writes are the update's or git's.
pub(crate) fn since(watch: &Watch, excluded: &[String]) -> Option<Since> {
    // A directory is in no listing; a file that moved in one is reported on its own.
    let mut expression = vec![json!("allof"), json!(["not", ["type", "d"]])];
    expression.extend(excluded.iter().map(|excluded| json!(["not", ["dirname", excluded]])));
    moved(watch, json!(["name"]), Some(Value::Array(expression)), SETTLED)
}

/// A directory can replace a tracked file without Watchman marking its name new.
/// Keep those names for Git. Sync cookies change .git itself on every question.
/// `own` is the folder an update writes, relative to the watch's root; `sync` is how long the watch may take to catch up.
pub(crate) fn seen(watch: &Watch, own: Option<&str>, sync: u32) -> Option<Since> {
    let mut expression = vec![json!("allof"), json!(["not", ["name", ".git", "wholename"]])];
    if let Some(own) = own {
        expression.extend([json!(["not", ["name", own, "wholename"]]), json!(["not", ["dirname", own]])]);
    }
    moved(watch, json!(["name"]), Some(Value::Array(expression)), sync)
}

/// What moved below the watch's root since its clock, directories included: a
/// renamed or replaced ancestor invalidates its subtree.
pub(crate) fn changed(watch: &Watch) -> Option<Since> {
    moved(watch, json!(["name", "type", "exists", "new"]), None, SETTLED)
}

/// The names a `since` query of `fields`, narrowed by `expression`, answers once Watchman has caught up, within `sync` ms; 0 does not wait.
fn moved(watch: &Watch, fields: Value, expression: Option<Value>, sync: u32) -> Option<Since> {
    // Watchman's default sync and lock waits are a minute each: a watch that cannot answer within `SETTLED` answers nothing.
    let mut query = json!({ "since": watch.clock, "fields": fields, "empty_on_fresh_instance": true, "sync_timeout": sync, "lock_timeout": SETTLED });
    if let Some(relative) = &watch.relative {
        query["relative_root"] = json!(relative);
    }
    if let Some(expression) = expression {
        query["expression"] = expression;
    }
    let answer = ask(&watch.socket, &json!(["query", watch.watched, query]))?;
    let fresh = answer.get("is_fresh_instance").and_then(Value::as_bool).unwrap_or(true);
    let clock = answer.get("clock")?.as_str()?.to_owned();
    let (files, regular) = answer
        .get("files")?
        .as_array()?
        .iter()
        .filter_map(|file| Some((changed_name(file)?.to_owned(), regular(file))))
        .unzip();
    Some(Since { fresh, clock, files, regular })
}

/// What a change event says of its file now: a regular file that exists, or not.
fn regular(file: &Value) -> Option<bool> {
    let kind = file.get("type")?.as_str()?;
    Some(kind == "f" && file.get("exists").and_then(Value::as_bool) == Some(true))
}

fn changed_name(file: &Value) -> Option<&str> {
    // Sync cookies change directory metadata. Existing directories alone say
    // nothing about descendants; Watchman reports their changed children.
    // New/deleted directories and type changes still invalidate the subtree.
    if file.get("type").and_then(Value::as_str) == Some("d")
        && file.get("exists").and_then(Value::as_bool) == Some(true)
        && file.get("new").and_then(Value::as_bool) == Some(false) { return None; }
    file.get("name").and_then(Value::as_str).or_else(|| file.as_str())
}

/// Exact regular-file names the watch covers; symlink aliases and ignored trees are absent.
pub(crate) fn regular_files(watch: &Watch, names: Option<&[String]>) -> Option<std::collections::HashSet<String>> {
    let answer = ask(&watch.socket, &json!(["query", watch.watched, files_query(watch, names)]))?;
    answer.get("files")?.as_array()?.iter().map(|name| Some(name.as_str()?.to_owned())).collect()
}

/// Named files are looked up by path: an expression alone makes Watchman test
/// every file in the watch, so one moved file would cost the whole checkout.
fn files_query(watch: &Watch, names: Option<&[String]>) -> Value {
    let mut query = json!({ "fields": ["name"], "sync_timeout": SETTLED, "lock_timeout": SETTLED });
    if let Some(relative) = &watch.relative { query["relative_root"] = json!(relative); }
    query["expression"] = names.map_or_else(|| json!(["type", "f"]), |names| json!(["allof", ["type", "f"], ["name", names, "wholename"]]));
    if let Some(names) = names { query["path"] = names.iter().map(|name| json!({ "path": name, "depth": 0 })).collect(); }
    query
}

#[cfg(test)]
mod change_tests {
    use super::*;

    #[test]
    fn directory_metadata_noise_does_not_invalidate_descendants_but_replacements_do() {
        let noise = json!({"name":"src", "type":"d", "exists":true, "new":false});
        assert_eq!(changed_name(&noise), None);
        for event in [
            json!({"name":"src", "type":"d", "exists":true, "new":true}),
            json!({"name":"src", "type":"d", "exists":false, "new":false}),
            json!({"name":"src", "type":"l", "exists":true, "new":false}),
            json!({"name":"src/file.ts", "type":"f", "exists":true, "new":false}),
            json!({"name":"src", "type":"d"}),
        ] { assert!(changed_name(&event).is_some()); }
    }

    #[test]
    fn asking_after_named_files_looks_up_those_paths_and_never_walks_the_watch() {
        let watch = Watch { socket: String::new(), watched: "/repo".into(), relative: Some("app".into()), clock: "c:1".into(), ignored: vec![], vcs: vec![] };
        let named = files_query(&watch, Some(&["src/a.ts".to_owned(), "b.json".to_owned()]));
        assert_eq!(named["path"], json!([{"path": "src/a.ts", "depth": 0}, {"path": "b.json", "depth": 0}]));
        assert_eq!(named["relative_root"], json!("app"));
        assert_eq!(named["expression"], json!(["allof", ["type", "f"], ["name", ["src/a.ts", "b.json"], "wholename"]]));
        let every = files_query(&watch, None);
        assert!(every.get("path").is_none());
        assert_eq!(every["expression"], json!(["type", "f"]));
    }

    #[test]
    fn an_unreported_directory_is_looked_for_where_it_sits_below_the_root() {
        let watch = |relative: Option<&str>, dir: &str| Watch {
            socket: String::new(), watched: "/repo".to_owned(), relative: relative.map(str::to_owned), clock: String::new(),
            ignored: Vec::new(), vcs: vec![dir.to_owned()],
        };
        let vendor = |folder: &str| folder == "vendor";
        assert!(watch(None, "vendor").hides(vendor));
        assert!(!watch(None, "app/vendor").hides(vendor));
        assert!(watch(Some("app"), "app/vendor").hides(vendor));
        // The watched root's own, beside the checkout, and a folder whose name only starts as the checkout's does.
        assert!(!watch(Some("app"), "vendor").hides(vendor));
        assert!(!watch(Some("app"), "app2/vendor").hides(vendor));
        // The checkout itself, or a folder it is in.
        assert!(watch(Some("app"), "app").hides(|_| false));
        assert!(watch(Some("app/web"), "app").hides(|_| false));
    }
}
