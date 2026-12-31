//! The recordings a checkout keeps, found as every reader finds them: from
//! the checkout's cache layers and the suites its configuration declares.

// compass: variance-authority.reach

use std::path::{Path, PathBuf};

use rayon::prelude::*;
use serde_json::Value;

use crate::checkout_layers::{config_read, Layers};
use crate::help_symbol_line::Recorded;
use crate::help_unread::node_said;
use crate::journey_columns::FileFrame;
use crate::mainline_kept::kept_mainlines;
use crate::record_layout::LAYOUT;
use crate::story_regions::local_file;

/// One recording a reader reads: the suite it belongs to, none for a checkout that declares no suites.
pub(crate) struct Record {
    pub(crate) suite: Option<String>,
    pub(crate) file: PathBuf,
}

/// Every recording the checkout's configuration declares, nearest layer first;
/// `None` for a configuration whose suites this reading does not follow.
pub(crate) fn recordings(layers: &Layers, config: Option<&Value>) -> Option<Vec<Record>> {
    // This checkout's own record, else the mainline's as fetched for a suite
    // carried by `share`, else the primary checkout's unless this checkout's
    // read was handed on: the order `nearestRecord` reads them in.
    let nearest = |inside: &Path, suite: Option<&str>, shared: bool| -> Option<PathBuf> {
        let own = layers.top.join(inside);
        if own.try_exists().ok()? {
            return Some(own);
        }
        let handed_at = suite.and_then(|name| handed(&mainline_read_root(&layers.cache, name)));
        let handed = handed_at.is_some();
        if let Some(fetched) = suite.filter(|_| shared).and_then(|name| fetched(layers, name, handed_at.clone())) {
            return Some(fetched);
        }
        let base = layers.base.join(inside);
        if !handed && own != base && base.try_exists().ok()? {
            return Some(base);
        }
        // With no commits' record anywhere, the runs over uncommitted edits alone, as `recordWalked` reads them.
        let local = local_file(&own);
        Some(if local.try_exists().ok()? { local } else { own })
    };
    let Some(suites) = config.and_then(|config| config.get("suites")) else {
        return Some(vec![Record { suite: None, file: nearest(Path::new("coverage.bin"), None, false)? }]);
    };
    let suites = suites.as_object()?;
    if suites.is_empty() {
        return None;
    }
    let mut names: Vec<_> = suites.keys().collect();
    names.sort_unstable();
    // Each suite kept from a mainline asks git which commit is nearest, so the suites are asked side by side.
    names
        .into_par_iter()
        .map(|name| {
            let suite = suites.get(name)?.as_object()?;
            if !name.bytes().next()?.is_ascii_alphanumeric()
                || !name.bytes().all(|byte| byte.is_ascii_alphanumeric() || b"._-".contains(&byte))
                || suite.keys().any(|key| {
                    !matches!(key.as_str(), "before" | "carry" | "ignore" | "precision" | "kind" | "relations")
                })
                || !matches!(suite.get("kind")?.as_str()?, "unit" | "integration" | "e2e" | "visual" | "job")
            {
                return None;
            }
            let inside = Path::new("suites").join(name).join("coverage.bin");
            let shared = match suite.get("carry").map(Value::as_str) {
                None | Some(Some("actions-cache")) => false,
                Some(Some("share")) => true,
                _ => return None,
            };
            let relations = suite.get("relations").map(Value::as_bool);
            if relations == Some(None) {
                return None;
            }
            if let Some(precision) = suite.get("precision") {
                match precision.as_str()? {
                    "file" | "symbol" if relations != Some(Some(false)) => {}
                    "file-use" | "function-use" | "region-use" => {}
                    _ => return None,
                }
            }
            for key in ["before", "ignore"] {
                if let Some(paths) = suite.get(key) {
                    let paths = paths.as_array()?;
                    if paths.is_empty() || paths.iter().any(|path| path.as_str().is_none_or(str::is_empty)) {
                        return None;
                    }
                }
            }
            Some(Record { suite: Some(name.clone()), file: nearest(&inside, Some(name), shared)? })
        })
        .collect()
}

/// The read a run handed this checkout, beside its commit directories: the
/// commit it names, or none for a handed miss, which names no record.
fn handed(read: &Path) -> Option<Option<String>> {
    let value: Value = serde_json::from_slice(&std::fs::read(read.join("fetched.json")).ok()?).ok()?;
    (value.get("handed").and_then(Value::as_bool) == Some(true)).then(|| value.get("commit").and_then(Value::as_str).map(str::to_owned))
}

/// Where a cache keeps one suite's fetched mainline records.
pub(crate) fn mainline_read_root(cache: &Path, suite: &str) -> PathBuf {
    cache.join("share/read").join(suite)
}

/// The mainline record of `suite` kept on this machine that this build opens,
/// asked of this checkout's cache and its primary's in the order
/// [`kept_mainlines`] gives every reader, `lastFetchedMainline`'s for one with
/// no selection, as every `ask` is. A read handed on here is taken alone, and
/// a handed miss reads none.
fn fetched(layers: &Layers, suite: &str, handed_at: Option<Option<String>>) -> Option<PathBuf> {
    let opens = |coverage: &PathBuf| matches!(FileFrame::open(coverage), Ok(Some(_)));
    let read = mainline_read_root(&layers.cache, suite);
    if let Some(commit) = handed_at {
        return Some(read.join(commit?).join("coverage.bin")).filter(opens);
    }
    let mut roots = vec![read];
    if layers.primary_cache != layers.cache {
        roots.push(mainline_read_root(&layers.primary_cache, suite));
    }
    let roots: Vec<String> = roots.iter().filter_map(|root| root.to_str().map(str::to_owned)).collect();
    kept_mainlines(&layers.top, &roots, None).into_iter().map(|one| Path::new(&one.read_root).join(one.commit).join("coverage.bin")).find(opens)
}

pub(crate) fn commit(file: &mut FileFrame) -> Result<Option<String>, String> {
    if !file.columns.iter().any(|section| section.name == "snapshot.commit") {
        if file.columns.iter().all(|section| LAYOUT.coverage.parts.iter().any(|(_, name)| *name == section.name)) {
            return Err("the record holds cases but no coverage".to_owned());
        }
        return Err("the record has no snapshot.commit section".to_owned());
    }
    let mut columns = file.selected(&["strings.blob", "strings.off", "snapshot.commit"])?;
    let commit = columns.take_words("snapshot.commit")?;
    let id = match commit.as_slice() {
        [] => return Ok(None),
        [id] => *id as usize,
        _ => return Err("the record names more than one commit".to_owned()),
    };
    let offsets = columns.take_words("strings.off")?;
    let blob = columns.held("strings.blob")?;
    let text = offsets
        .get(id)
        .zip(offsets.get(id + 1))
        .and_then(|(&start, &end)| blob.get(start as usize..end as usize))
        .ok_or("the record's commit string is out of bounds")?;
    let commit = std::str::from_utf8(text).map_err(|error| error.to_string())?;
    Ok(Some(commit.to_owned()))
}

/// The recordings `symbol --line` orders declarations by in the checkout at
/// `root`: each of [`recordings`] that keeps its cases, with the commit it ran
/// at or why it does not read; or why the recordings cannot be found.
pub(crate) fn recorded(root: &Path) -> Result<Vec<Recorded>, String> { found(root).map(|(kept, _)| kept) }

/// [`recorded`], and why each other recording a suite declares is not among them.
pub(crate) fn found(root: &Path) -> Result<(Vec<Recorded>, Vec<String>), String> {
    let layers = Layers::found(root)?;
    let config = config_read(root)?;
    let records = recordings(&layers, config.as_ref()).ok_or(UNFOLLOWED)?;
    let mut kept = Vec::new();
    let mut gone = Vec::new();
    for record in records {
        let at = record.file.to_str().ok_or_else(|| format!("the recording path {} is not UTF-8", record.file.display()))?.to_owned();
        let spelled = record.file.strip_prefix(root).ok().and_then(Path::to_str).unwrap_or(&at).to_owned();
        let unread = |why: &str| Some(format!("the recording at {spelled} does not read ({})", why.lines().next().unwrap_or_default()));
        let mut file = match std::fs::File::open(&record.file) {
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                // A checkout that declares no suite is not missing one.
                if record.suite.is_some() { gone.push(of_suite(record.suite.as_deref(), &format!("no recording at {spelled}"))); }
                continue;
            }
            Err(error) => {
                kept.push(Recorded { suite: record.suite, recording: at.clone(), commit: None, unread: unread(&node_said(&at, &error)) });
                continue;
            }
            Ok(_) => match FileFrame::open(&record.file) {
                Ok(Some(file)) => file,
                Ok(None) => {
                    gone.push(of_suite(record.suite.as_deref(), &format!("the recording at {spelled} is not one this reading knows")));
                    continue;
                }
                Err(why) => {
                    gone.push(of_suite(record.suite.as_deref(), &unread(&why.to_string()).unwrap_or_default()));
                    continue;
                }
            },
        };
        if !file.columns.iter().any(|section| section.name == LAYOUT.coverage.part("index")) {
            gone.push(of_suite(record.suite.as_deref(), &format!("the recording at {spelled} keeps no cases")));
            continue;
        }
        let (commit, unread) = match commit(&mut file) {
            Ok(Some(commit)) => (Some(commit), None),
            Ok(None) => (None, Some("the recording names no commit".to_owned())),
            Err(why) => (None, unread(&why)),
        };
        kept.push(Recorded { suite: record.suite, recording: at, commit, unread });
    }
    Ok((kept, gone))
}

/// `why` a recording is not read, after the suite whose it is.
pub(crate) fn of_suite(suite: Option<&str>, why: &str) -> String {
    suite.map_or_else(|| why.to_owned(), |suite| format!("suite {suite}: {why}"))
}

/// Why [`recordings`] found none to read.
pub(crate) const UNFOLLOWED: &str = "the suites variance.config.json declares are not ones this reading finds the recordings of: a suite holds a value this reading does not know";
