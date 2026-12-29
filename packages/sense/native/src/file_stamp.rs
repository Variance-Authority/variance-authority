//! File identity shared by carried listings and snapshots of a changing index.
// compass: variance-authority.reach.source-index

use std::path::Path;
use serde::{Deserialize, Serialize};

/// What a file looked like when the listing was taken; `None` is a file not there.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub(crate) struct Stamp {
    size: u64,
    modified: i64,
    nanos: i64,
    changed: i64,
    inode: u64,
}

pub(crate) fn stamp(path: &Path) -> Option<Stamp> {
    let metadata = std::fs::metadata(path).ok()?;
    of(&metadata)
}

/// How each of `paths`, relative to `root`, looks now, a link as itself: text that is equal while the file is.
/// A folder git names is a submodule, and its own times do not tell what moved inside it: it looks like the commit it has checked out.
/// bound: git runs once for each submodule among them
pub(crate) fn looks(root: &Path, paths: &[String]) -> Vec<Option<String>> {
    let look = |path: &String| {
        let metadata = std::fs::symlink_metadata(root.join(path)).ok()?;
        if metadata.is_dir() {
            let commit = root.join(path).to_str().and_then(|at| crate::git::git(at, &["rev-parse", "HEAD"], None));
            return Some(commit.and_then(|said| String::from_utf8(said).ok()).unwrap_or_else(|| "folder".to_owned()));
        }
        let Stamp { size, modified, nanos, changed, inode } = of(&metadata)?;
        Some(format!("{inode} {size} {modified} {nanos} {changed}"))
    };
    paths.iter().map(look).collect()
}

pub(crate) fn of(metadata: &std::fs::Metadata) -> Option<Stamp> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        Some(Stamp { size: metadata.size(), modified: metadata.mtime(), nanos: metadata.mtime_nsec(), changed: metadata.ctime_nsec() + metadata.ctime() * 1_000_000_000, inode: metadata.ino() })
    }
    #[cfg(not(unix))]
    {
        let modified = metadata.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?;
        let created = metadata.created().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?;
        Some(Stamp { size: metadata.len(), modified: modified.as_secs() as i64, nanos: modified.subsec_nanos() as i64, changed: created.as_secs() as i64, inode: created.subsec_nanos() as u64 })
    }
}

