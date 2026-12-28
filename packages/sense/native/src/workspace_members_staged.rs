//! Workspace member reads over one staged inventory and its blobs.
// compass: variance-authority.reach.source-index

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::Arc;

use super::FileView;
use crate::conditions::normalize;
use crate::emitted::Blobs;
use crate::git::Oid;

enum Entry {
    File,
    Directory,
    Link,
}

pub(crate) struct StagedWorkspace {
    root: PathBuf,
    files: Arc<HashMap<String, u32>>,
    oids: Arc<Vec<Oid>>,
    links: HashSet<PathBuf>,
    entries: HashMap<PathBuf, HashMap<String, Entry>>,
    blobs: Arc<Blobs>,
}

impl StagedWorkspace {
    pub(crate) fn new<'a>(
        root: PathBuf,
        files: Arc<HashMap<String, u32>>,
        oids: Arc<Vec<Oid>>,
        directories: impl IntoIterator<Item = &'a PathBuf>,
        links: impl IntoIterator<Item = &'a String>,
        blobs: Arc<Blobs>,
    ) -> Self {
        let links: HashSet<PathBuf> = links.into_iter().map(PathBuf::from).collect();
        let mut entries: HashMap<PathBuf, HashMap<_, _>> = HashMap::new();
        let mut note = |path: &Path, kind| {
            if let Some((parent, name)) = path.parent().zip(path.file_name().and_then(|name| name.to_str())) {
                entries.entry(parent.to_owned()).or_default().insert(name.to_owned(), kind);
            }
        };
        for directory in directories { note(directory, Entry::Directory); }
        for file in files.keys() { note(Path::new(file), Entry::File); }
        for link in &links { note(link, Entry::Link); }
        Self { root, files, oids, links, entries, blobs }
    }

    fn relative<'a>(&self, path: &'a Path) -> Option<&'a Path> {
        let relative = path.strip_prefix(&self.root).ok();
        match relative {
            Some(relative) if !relative.ancestors().any(|above| self.links.contains(above)) => Some(relative),
            _ => { self.blobs.missing(); None }
        }
    }

    fn id<'a>(&self, path: &'a Path) -> Option<(&Oid, &'a str)> {
        let relative = self.relative(path)?.to_str()?;
        let oid = self.oids.get(*self.files.get(relative)? as usize)?;
        Some((oid, relative))
    }

    /// The staged inventory omits ignored files. Discovering one that this
    /// workspace reader needs invalidates the prepared graph.
    fn absent_from_stage(&self, path: &Path) {
        match std::fs::symlink_metadata(path) {
            Ok(meta) if meta.is_dir() => {}
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            _ => self.blobs.missing(),
        }
    }
}

impl FileView for StagedWorkspace {
    fn physical(&self, path: &Path) -> PathBuf {
        normalize(path)
    }

    fn is_file(&self, path: &Path) -> bool {
        let held = self.id(path).is_some();
        if !held { self.absent_from_stage(path); }
        held
    }

    fn is_dir(&self, path: &Path) -> bool {
        let held = self.relative(path).is_some_and(|relative| self.entries.contains_key(relative));
        if !held && path.is_dir() { self.blobs.missing(); }
        held
    }

    fn held(&self, path: &Path) -> Result<Option<Vec<u8>>, String> {
        let Some((oid, relative)) = self.id(path) else {
            self.absent_from_stage(path);
            return Ok(None);
        };
        Ok(self.blobs.bytes(&self.root, relative, oid))
    }

    fn manifest_candidates<'a>(&'a self, directory: &'a Path, _names: &[&str]) -> Box<dyn Fn(&str) -> bool + 'a> {
        Box::new(move |name| self.is_file(&directory.join(name)))
    }

    fn matching_entries(&self, at: &Path, matches: &dyn Fn(&str) -> bool) -> Result<Vec<(String, bool)>, String> {
        let entries = self.relative(at).and_then(|relative| self.entries.get(relative));
        // A glob can reach a whole ignored subtree. When the observed directory
        // has a matching child outside the capture, the live reader must answer.
        match std::fs::read_dir(at) {
            Ok(on_disk) => {
                for child in on_disk {
                    match child {
                        Ok(child) if child.file_name().to_str().is_some_and(|name|
                            matches(name) && !entries.is_some_and(|entries| entries.contains_key(name))) => self.blobs.missing(),
                        Err(_) => self.blobs.missing(),
                        _ => {}
                    }
                }
            }
            Err(error) if matches!(error.kind(), std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory) => {}
            Err(_) => self.blobs.missing(),
        }
        Ok(entries.into_iter().flatten().filter(|(child, _)| matches(child))
            .filter_map(|(child, kind)| match kind {
                Entry::Directory => Some((child.clone(), true)),
                Entry::File => Some((child.clone(), false)),
                Entry::Link => {
                    self.blobs.missing();
                    None
                }
            }).collect())
    }
}
