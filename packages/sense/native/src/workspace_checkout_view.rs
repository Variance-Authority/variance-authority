//! A workspace's checkout, as the config reader asks a file system: the disk,
//! and the files a sparse checkout leaves out of it.

// compass: variance-authority.reach.source-index

use std::io;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use oxc_resolver::{FileMetadata, FileSystem, FileSystemOs, ResolveError};

use crate::conditions::Configs;
use crate::workspace_members::{FileView, Tracked};

struct Held(Arc<Tracked>);

/// The configs of `checkout`, each read through it, so a handle that notes its
/// looks notes these.
pub(crate) fn configs(checkout: &Arc<Tracked>) -> Configs {
    Configs::through(Arc::new(Held(Arc::clone(checkout))))
}

impl FileSystem for Held {
    fn new() -> Self {
        Held(Arc::new(Tracked::new(Path::new("/"))))
    }

    fn read(&self, path: &Path) -> io::Result<Vec<u8>> {
        // Every other file system leaves naming the file to the caller.
        let named = format!("{} could not be read: ", path.display());
        let held = self.0.held(path).map_err(|why| io::Error::other(why.strip_prefix(&named).unwrap_or(&why).to_owned()))?;
        held.ok_or_else(|| io::ErrorKind::NotFound.into())
    }

    fn read_to_string(&self, path: &Path) -> io::Result<String> {
        FileSystemOs::validate_string(self.read(path)?)
    }

    fn metadata(&self, path: &Path) -> io::Result<FileMetadata> {
        if self.0.is_file(path) {
            Ok(FileMetadata::new(true, false, false))
        } else if self.0.is_dir(path) {
            Ok(FileMetadata::new(false, true, false))
        } else {
            Err(io::ErrorKind::NotFound.into())
        }
    }

    fn symlink_metadata(&self, path: &Path) -> io::Result<FileMetadata> {
        self.metadata(path)
    }

    fn read_link(&self, _path: &Path) -> Result<PathBuf, ResolveError> {
        Err(io::Error::from(io::ErrorKind::InvalidInput).into())
    }

    fn canonicalize(&self, path: &Path) -> io::Result<PathBuf> {
        Ok(path.to_owned())
    }

    fn tsconfig_file_system(&self) -> Option<Arc<dyn FileSystem>> {
        None
    }

    fn package_directories(&self, _directory: &Path, _name: &str) -> Option<Vec<PathBuf>> {
        None
    }
}
