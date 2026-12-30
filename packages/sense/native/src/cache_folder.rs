//! Folders made for the index.
//!
//! The daemon starts its updates with `KEPT` naming the folder of the index. While that folder is deleted, making it
//! is the daemon's to decide: an update that made it again would stop the deletion of the checkout it is in.

// compass: variance-authority.reach.source-index

use std::io;
use std::path::Path;

use napi_derive::napi;

const KEPT: &str = "VARIANCE_AUTHORITY_INDEX_FOLDER";

/// Make `folder` and what it is in, but never the folder the daemon keeps: with that one deleted, this is refused.
pub(crate) fn made(folder: &Path) -> io::Result<()> {
    within(folder, std::env::var_os(KEPT).as_deref().map(Path::new))
}

/// `made`, for the writers in TypeScript. `kept` names the folder this may not make, in place of the one in `KEPT`.
#[napi(catch_unwind)]
pub fn make_cache_folder(folder: String, kept: Option<String>) -> napi::Result<()> {
    let made = match kept {
        Some(kept) => within(Path::new(&folder), Some(Path::new(&kept))),
        None => made(Path::new(&folder)),
    };
    made.map_err(|error| napi::Error::from_reason(format!("{folder}: {error}")))
}

fn within(folder: &Path, kept: Option<&Path>) -> io::Result<()> {
    let Some((kept, below)) = kept.and_then(|kept| Some((kept, folder.strip_prefix(kept).ok()?))) else { return std::fs::create_dir_all(folder) };
    std::fs::metadata(kept)?;
    let mut at = kept.to_path_buf();
    for name in below {
        at.push(name);
        // One level at a time, so a folder deleted since it was looked at is refused by the system.
        match std::fs::create_dir(&at) {
            Err(error) if error.kind() != io::ErrorKind::AlreadyExists || !at.is_dir() => return Err(error),
            _ => {}
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::within;

    #[test]
    fn makes_what_is_below_the_folder_the_daemon_keeps_and_never_that_folder() {
        let root = tempfile::tempdir().unwrap();
        let kept = root.path().join("node_modules/cache");
        assert_eq!(within(&kept, Some(&kept)).unwrap_err().kind(), std::io::ErrorKind::NotFound);
        assert_eq!(within(&kept.join("a/b"), Some(&kept)).unwrap_err().kind(), std::io::ErrorKind::NotFound);
        assert!(!root.path().join("node_modules").exists());
        std::fs::create_dir_all(&kept).unwrap();
        for _ in 0..2 { within(&kept.join("a/b"), Some(&kept)).unwrap(); }
        assert!(kept.join("a/b").is_dir());
    }

    #[test]
    fn refuses_a_file_where_the_folder_goes() {
        let kept = tempfile::tempdir().unwrap();
        std::fs::write(kept.path().join("a"), "").unwrap();
        assert_eq!(within(&kept.path().join("a"), Some(kept.path())).unwrap_err().kind(), std::io::ErrorKind::AlreadyExists);
    }

    #[test]
    fn makes_any_folder_elsewhere() {
        let root = tempfile::tempdir().unwrap();
        within(&root.path().join("primary/.work"), Some(&root.path().join("kept"))).unwrap();
        within(&root.path().join("plain/cache"), None).unwrap();
        assert!(root.path().join("primary/.work").is_dir() && root.path().join("plain/cache").is_dir());
    }
}
