//! The emitted view as the resolver's file system: every question oxc asks of
//! a path is answered from where `Emitted::origin` puts it — the source it is
//! built from, the listing git holds, or the disk.

// compass: variance-authority.reach.source-scan

use std::collections::HashSet;
use std::ffi::{OsStr, OsString};
use std::io;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use dashmap::DashMap;
use oxc_resolver::{FileMetadata, FileSystem, FileSystemOs, ResolveError};
use rustc_hash::FxBuildHasher;

use super::{Emitted, Indexed, Known, Origin};
use crate::publication_inputs::Look;

pub(super) fn not_found() -> io::Error {
    io::Error::from(io::ErrorKind::NotFound)
}

type ProjectStamps = Arc<DashMap<PathBuf, String>>;

#[derive(Default)]
struct ProjectFiles {
    root: PathBuf,
    view: Emitted,
    stamps: ProjectStamps,
}

impl ProjectFiles {
    fn before(&self, path: &Path) -> &Emitted {
        // Canonicalization walks down from the filesystem root. The checkout already identifies its ancestors.
        if path == self.root || !self.root.starts_with(path) {
            self.stamps.entry(path.to_owned()).or_insert_with(|| self.view.project_stamp(&self.root, path));
        }
        &self.view
    }
}

impl FileSystem for ProjectFiles {
    fn new() -> Self { Self::default() }
    fn read(&self, path: &Path) -> io::Result<Vec<u8>> { self.before(path).read(path) }
    fn read_to_string(&self, path: &Path) -> io::Result<String> { self.before(path).read_to_string(path) }
    fn metadata(&self, path: &Path) -> io::Result<FileMetadata> { self.before(path).metadata(path) }
    fn symlink_metadata(&self, path: &Path) -> io::Result<FileMetadata> { self.before(path).symlink_metadata(path) }
    fn read_link(&self, path: &Path) -> Result<PathBuf, ResolveError> { self.before(path).read_link(path) }
    fn canonicalize(&self, path: &Path) -> io::Result<PathBuf> { self.before(path).canonicalize(path) }
}

impl Emitted {
    /// Retain the first stamp for each path before OXC reads it, through the same emitted view.
    pub(crate) fn observing_projects(root: &Path) -> (Self, ProjectStamps) {
        let view = Self::default();
        let stamps = ProjectStamps::default();
        let files = ProjectFiles { root: root.to_owned(), view: view.clone(), stamps: Arc::clone(&stamps) };
        (Self { project_files: Some(Arc::new(files)), ..view }, stamps)
    }

    /// What a retained project lookup can read at this spelling. The contents of a directory
    /// are probed by name, so its existence is enough. An emitted file is stamped at its source,
    /// as a publication input beside the checkout-relative name it resolves to: a stamp that moved
    /// with the bytes unchanged still holds, so another checkout of the same files holds it too.
    pub(crate) fn project_stamp(&self, root: &Path, path: &Path) -> String {
        match self.project_file(root, path) {
            Err(kind) => kind.to_owned(),
            Ok((file, name)) => {
                let state = crate::publication_inputs::read(&file).map_or(crate::publication_inputs::State::Unknown, |(_, state)| state);
                serde_json::to_string(&(state, name)).expect("an observation serializes")
            }
        }
    }

    /// Whether what `project_stamp` saw at `path` still stands, reading the bytes only once the file's stamp moved.
    pub(crate) fn project_holds(&self, root: &Path, path: &Path, held: &str) -> bool {
        match self.project_file(root, path) {
            Err(kind) => kind == held,
            Ok((file, name)) => serde_json::from_str::<(crate::publication_inputs::State, String)>(held)
                .is_ok_and(|(state, at)| at == name && crate::publication_inputs::stands(&file, &state)),
        }
    }

    /// Whether two stamps of one path saw the same thing: the same words, or the same bytes under the same name.
    pub(crate) fn same_project_reading(one: &str, other: &str) -> bool {
        use crate::publication_inputs::State;
        let read = |held: &str| match serde_json::from_str::<(State, String)>(held) {
            Ok((State::Read { digest, .. }, name)) => Some((digest, name)),
            _ => None,
        };
        one == other || read(one).is_some_and(|seen| read(other) == Some(seen))
    }

    /// The file a project lookup at `path` reads and the name it resolves to under `root`, or what is there instead.
    fn project_file(&self, root: &Path, path: &Path) -> Result<(PathBuf, String), &'static str> {
        let logical = root.join(path);
        let file = match self.origin(&logical) {
            Origin::Disk => logical,
            Origin::Source(source) => source,
            Origin::Directory => return Err("directory"),
            Origin::Nowhere => return Err("absent"),
        };
        let Ok(meta) = std::fs::metadata(&file) else { return Err("absent") };
        if meta.is_dir() { return Err("directory"); }
        let real = file.canonicalize().unwrap_or_else(|_| file.clone());
        let name = real.strip_prefix(root).unwrap_or(&real).to_string_lossy().replace('\\', "/");
        Ok((file, name))
    }
}

/// A listed path is no link: git keeps nothing beneath one, and lists one as
/// a path it does not vouch for.
pub(super) fn listed(known: Known) -> io::Result<FileMetadata> {
    match known {
        Known::File => Ok(FileMetadata::new(true, false, false)),
        Known::Directory => Ok(FileMetadata::new(false, true, false)),
        Known::Absent => Err(not_found()),
    }
}

impl FileSystem for Emitted {
    fn tsconfig_file_system(&self) -> Option<Arc<dyn FileSystem>> {
        self.project_files.clone()
    }

    fn package_directories(&self, directory: &Path, package_name: &str) -> Option<Vec<PathBuf>> {
        Emitted::package_directories(self, directory, package_name)
    }

    fn new() -> Self {
        Self::default()
    }

    fn read(&self, path: &Path) -> io::Result<Vec<u8>> {
        if let Some(real) = self.linked(path) { return self.read(&real) }
        match self.origin(path) {
            Origin::Disk if self.known(path).map_or_else(|| self.absent(path), |known| known != Known::File) => Err(not_found()),
            Origin::Disk => {
                self.see(path, Look::Whole);
                if let Some(bytes) = self.blob(path) {
                    return Ok(bytes);
                }
                match &self.left_out {
                    Some(left_out) => left_out.bytes(path),
                    None => std::fs::read(path),
                }
            }
            Origin::Source(source) => {
                self.see(&source, Look::Whole);
                std::fs::read(source)
            }
            Origin::Directory | Origin::Nowhere => Err(not_found()),
        }
    }

    fn read_to_string(&self, path: &Path) -> io::Result<String> {
        FileSystemOs::validate_string(self.read(path)?)
    }

    fn metadata(&self, path: &Path) -> io::Result<FileMetadata> {
        if let Some(real) = self.linked(path) { return self.metadata(&real) }
        match self.origin(path) {
            Origin::Disk => self.stat(path),
            Origin::Directory => Ok(FileMetadata::new(false, true, false)),
            Origin::Source(_) => Ok(FileMetadata::new(true, false, false)),
            Origin::Nowhere => Err(not_found()),
        }
    }

    fn symlink_metadata(&self, path: &Path) -> io::Result<FileMetadata> {
        match self.linked_now(path) {
            Some(Indexed::Link(_)) => return Ok(FileMetadata::new(false, false, true)),
            Some(Indexed::Through(real)) => return self.symlink_metadata(&real),
            _ => {}
        }
        match self.origin(path) {
            Origin::Disk => match self.known(path) {
                Some(known) => listed(known),
                None if self.absent(path) => Err(not_found()),
                None => {
                    self.see(path, Look::Link);
                    FileSystemOs::symlink_metadata(path)
                }
            },
            _ => self.metadata(path),
        }
    }

    fn read_link(&self, path: &Path) -> Result<PathBuf, ResolveError> {
        match self.linked_now(path) {
            Some(Indexed::Link(real)) => return Ok(real),
            Some(Indexed::Through(real)) => return self.read_link(&real),
            _ => {}
        }
        match self.origin(path) {
            Origin::Disk => match self.known(path) {
                None if self.absent(path) => Err(not_found().into()),
                None => {
                    self.see(path, Look::Link);
                    FileSystemOs::read_link(path)
                }
                Some(Known::Absent) => Err(not_found().into()),
                Some(_) => Err(io::Error::from(io::ErrorKind::InvalidInput).into()),
            },
            _ => Err(io::Error::from(io::ErrorKind::InvalidInput).into()),
        }
    }

    fn canonicalize(&self, path: &Path) -> io::Result<PathBuf> {
        if let Some(real) = self.linked(path) { return self.canonicalize(&real) }
        match self.origin(path) {
            // A listed path is spelled under the canonical root with no link in it.
            Origin::Disk => match self.known(path) {
                None if self.absent(path) => Err(not_found()),
                None => {
                    self.see(path, Look::Canonical);
                    FileSystemOs::canonicalize(path)
                }
                Some(Known::Absent) => Err(not_found()),
                Some(_) => Ok(path.to_owned()),
            },
            Origin::Nowhere => Err(not_found()),
            Origin::Directory | Origin::Source(_) => self.canonical(path),
        }
    }
}

/// The names one directory holds, and each folded to lower case, for a disk
/// that may ignore it. A name outside ASCII may be held, unless held exactly:
/// a disk may open it through another Unicode spelling, as APFS opens a
/// decomposed name through the composed one, and the disk is asked.
pub(super) struct Names {
    pub(super) exact: HashSet<OsString, FxBuildHasher>,
    folded: HashSet<String, FxBuildHasher>,
}

impl Names {
    /// A directory that is not there, or is a file, holds nothing.
    pub(super) fn of(directory: &Path) -> Option<Arc<Self>> {
        let entries = match std::fs::read_dir(directory) {
            Ok(entries) => entries,
            Err(error) if matches!(error.kind(), io::ErrorKind::NotFound | io::ErrorKind::NotADirectory) => {
                return Some(Arc::new(Self { exact: HashSet::default(), folded: HashSet::default() }));
            }
            Err(_) => return None,
        };
        let mut exact = HashSet::default();
        for entry in entries {
            exact.insert(entry.ok()?.file_name());
        }
        let folded = exact.iter().map(|name: &OsString| name.to_string_lossy().to_lowercase()).collect();
        Some(Arc::new(Self { exact, folded }))
    }

    pub(super) fn may_hold(&self, name: &OsStr) -> bool {
        self.exact.contains(name) || !name.is_ascii() || self.folded.contains(&name.to_string_lossy().to_lowercase())
    }
}
