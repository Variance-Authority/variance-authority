//! A prepared Git tree can outlive its daemon while selectors hold it.
// compass: variance-authority.reach.source-index

use std::fs::{self, File};
use std::path::{Path, PathBuf};

use tempfile::TempDir;

const OWNER: &str = "owner.lock";
const READERS: &str = "readers.lock";

/// The daemon's ownership of a directory it is preparing or has published.
pub(crate) struct PreparedStore {
    directory: Option<TempDir>,
    owner: File,
    readers: File,
}

impl PreparedStore {
    pub(crate) fn keep(directory: TempDir) -> Option<Self> {
        let owner = File::create(directory.path().join(OWNER)).ok()?;
        owner.try_lock().ok()?;
        let readers = File::create(directory.path().join(READERS)).ok()?;
        Some(Self { directory: Some(directory), owner, readers })
    }
}

impl Drop for PreparedStore {
    fn drop(&mut self) {
        // Release ownership before checking readers, so the last reader can
        // take cleanup even when it closes during daemon shutdown.
        let _ = self.owner.unlock();
        if self.readers.try_lock().is_err() {
            if let Some(directory) = self.directory.take() {
                let _ = directory.keep();
            }
        }
        // Without readers, TempDir removes the files while the exclusive lock still holds.
    }
}

/// A selector's shared hold on the staged objects and any accompanying graph.
pub(crate) struct BorrowedStore {
    path: PathBuf,
    readers: File,
}

impl BorrowedStore {
    pub(crate) fn open(path: PathBuf) -> Option<Self> {
        let readers = File::options().read(true).write(true).open(path.join(READERS)).ok()?;
        Self::borrow(path, readers)
    }

    fn borrow(path: PathBuf, readers: File) -> Option<Self> {
        readers.try_lock_shared().ok()?;
        let named = fs::metadata(path.join(READERS)).ok()?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::MetadataExt;
            let held = readers.metadata().ok()?;
            if (held.dev(), held.ino()) != (named.dev(), named.ino()) {
                return None;
            }
        }
        named.is_file().then(|| Self { path, readers })
    }

    pub(crate) fn path(&self) -> &Path {
        &self.path
    }
}

impl Drop for BorrowedStore {
    fn drop(&mut self) {
        let _ = self.readers.unlock();
        let Ok(owner) = File::open(self.path.join(OWNER)) else { return };
        if owner.try_lock_shared().is_ok() && self.readers.try_lock().is_ok() {
            let _ = fs::remove_dir_all(&self.path);
        }
    }
}


#[cfg(all(test, unix))]
mod tests {
    use super::*;

    #[test]
    fn a_reader_opened_before_shutdown_cannot_lease_a_removed_store() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().to_owned();
        let owner = PreparedStore::keep(directory).unwrap();
        let readers = File::options().read(true).write(true).open(path.join(READERS)).unwrap();
        drop(owner);
        assert!(BorrowedStore::borrow(path, readers).is_none());
    }
}
