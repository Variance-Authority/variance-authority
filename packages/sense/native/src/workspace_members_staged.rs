//! Workspace member reads over one staged inventory and its blobs.
// compass: variance-authority.reach.source-index

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::Arc;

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
    entries: HashMap<PathBuf, Vec<(String, Entry)>>,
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
        let mut entries: HashMap<PathBuf, Vec<_>> = HashMap::new();
        let mut note = |path: &Path, kind| {
            if let Some((parent, name)) = path.parent().zip(path.file_name().and_then(|name| name.to_str())) {
                entries.entry(parent.to_owned()).or_default().push((name.to_owned(), kind));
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

    pub(crate) fn is_file(&self, path: &Path) -> bool { self.id(path).is_some() }

    pub(crate) fn is_dir(&self, path: &Path) -> bool {
        self.relative(path).is_some_and(|relative| self.entries.contains_key(relative))
    }

    pub(crate) fn read(&self, path: &Path) -> Option<Vec<u8>> {
        let (oid, relative) = self.id(path)?;
        self.blobs.bytes(&self.root, relative, oid)
    }

    pub(crate) fn entries(&self, at: &Path, matches: impl Fn(&str) -> bool) -> Vec<(String, bool)> {
        self.relative(at).and_then(|relative| self.entries.get(relative)).into_iter().flatten()
            .filter(|(child, _)| matches(child))
            .filter_map(|(child, kind)| match kind {
                Entry::Directory => Some((child.clone(), true)),
                Entry::File => Some((child.clone(), false)),
                Entry::Link => { self.blobs.missing(); None }
            }).collect()
    }
}
