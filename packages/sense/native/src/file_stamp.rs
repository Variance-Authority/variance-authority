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

/// How a path looks: equal while it is not written, replaced or moved.
#[derive(Clone, Debug, PartialEq)]
pub(crate) enum Look {
    File(Stamp),
    /// The commit a submodule has checked out, absent where git names none.
    Folder(Option<Vec<u8>>),
}

/// How `path`, relative to `root`, looks now, a link as itself; `None` when it is not there.
/// A folder git names is a submodule, and its own times do not tell what moved inside it: it looks like the commit it has checked out.
/// bound: git runs once for a submodule
pub(crate) fn look(root: &Path, path: &str) -> Option<Look> {
    let at = root.join(path);
    let metadata = std::fs::symlink_metadata(&at).ok()?;
    if metadata.is_dir() {
        return Some(Look::Folder(at.to_str().and_then(|at| crate::git::git(at, &["rev-parse", "HEAD"], None))));
    }
    of(&metadata).map(Look::File)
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

