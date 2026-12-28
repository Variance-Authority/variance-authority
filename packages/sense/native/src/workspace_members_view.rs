//! Workspace manifest parsing and glob traversal over a checkout file view.
// compass: variance-authority.reach.source-index

use std::path::{Component, Path, PathBuf};

use serde_json::Value;

use super::{braces, kind, never, yaml};
use crate::conditions::normalize;

/// The file operations needed to read a workspace's declarations.
pub(crate) trait FileView {
    fn physical(&self, path: &Path) -> PathBuf;
    fn is_file(&self, path: &Path) -> bool;
    fn is_dir(&self, path: &Path) -> bool;
    fn held(&self, path: &Path) -> Result<Option<Vec<u8>>, String>;
    /// Checks exact spellings in this directory. The caller checks names in
    /// preference order and stops as soon as one is present.
    fn manifest_candidates<'a>(&'a self, directory: &'a Path, names: &[&str]) -> Box<dyn Fn(&str) -> bool + 'a>;

    /// Matching entries held by the view. A captured view can use the same
    /// predicate to detect required children missing from the capture.
    fn matching_entries(&self, directory: &Path, matches: &dyn Fn(&str) -> bool) -> Result<Vec<(String, bool)>, String>;

    fn read(&self, path: &Path) -> Result<Vec<u8>, String> {
        self.held(path)?.ok_or_else(|| format!("{} could not be read: it is not there", path.display()))
    }
}

pub(super) struct Workspace<'a> {
    pub(super) root: &'a Path,
    pub(super) view: &'a dyn FileView,
}

impl Workspace<'_> {
    /// The files under `dir` that `pattern` matches, relative to it with `/`,
    /// in code-unit order: a wildcard matches within one name and not a name
    /// that starts with a dot, and `{a,b}` is written out, as Node's
    /// `globSync` reads them.
    pub(super) fn files(&self, dir: &Path, pattern: &str) -> Result<Vec<String>, String> {
        let mut found = Vec::new();
        for pattern in braces(pattern) {
            let names: Vec<&str> = pattern.split('/').filter(|name| !name.is_empty() && *name != ".").collect();
            let Some((last, within)) = names.split_last() else { continue };
            let mut directories = vec![dir.to_owned()];
            for name in within {
                directories = if name.contains(['*', '?', '[']) {
                    directories.iter().map(|at| self.children(at, name, false)).collect::<Result<Vec<_>, _>>()?.concat()
                } else {
                    directories.into_iter().map(|at| at.join(name)).collect()
                };
            }
            for at in directories {
                let files = if last.contains(['*', '?', '[']) {
                    self.entries(&at, last, false)?.into_iter().filter(|(_, directory)| !directory).map(|(path, _)| path).collect()
                } else {
                    vec![at.join(last)].into_iter().filter(|path| self.view.is_file(path)).collect::<Vec<_>>()
                };
                found.extend(files.iter().filter_map(|path| Some(path.strip_prefix(dir).ok()?.to_str()?.replace(std::path::MAIN_SEPARATOR, "/"))));
            }
        }
        found.sort_unstable_by(|a, b| crate::order::code_unit(a, b));
        found.dedup();
        Ok(found)
    }

    /// What a manifest holds: JSON, or YAML for a `package.yaml`; `{}` for a
    /// document that holds nothing.
    pub(super) fn manifest(&self, path: &Path) -> Result<Value, String> {
        let bytes = self.view.read(path)?;
        let value = if path.extension().is_some_and(|extension| extension == "yaml") {
            yaml(&bytes).map_err(|why| format!("{} is not readable YAML: {why}", path.display()))?
        } else {
            serde_json::from_slice(&bytes).map_err(|why| format!("{} is not readable JSON: {why}", path.display()))?
        };
        match value {
            Value::Null => Ok(Value::Object(serde_json::Map::new())),
            Value::Object(_) => Ok(value),
            other => Err(format!("{} holds a {}, where a manifest is a mapping", path.display(), kind(&other))),
        }
    }

    /// The manifests in the directories `entry` names, one per directory, the
    /// name `names` prefers first, the directories in code-unit order.
    pub(super) fn matched(&self, file: &Path, entry: &str, names: &[&'static str], dot: bool) -> Result<Vec<PathBuf>, String> {
        if entry.contains(['(', ')', '\\']) {
            return Err(format!("{} lists `{entry}`, whose pattern this list does not read: write it without an extglob or an escape", file.display()));
        }
        if Path::new(entry).has_root() {
            return Err(format!("{} lists `{entry}`, an absolute path, where an entry is relative to the root", file.display()));
        }
        let mut directories = Vec::new();
        for pattern in braces(entry) {
            directories.extend(self.directories(&pattern, dot)?);
        }
        directories.sort_unstable_by(|a, b| crate::order::code_unit(&a.to_string_lossy(), &b.to_string_lossy()));
        directories.dedup();
        Ok(directories.into_iter().filter_map(|directory| Some(directory.join(self.manifest_in(&directory, names)?))).collect())
    }

    /// The directories one pattern without braces names.
    fn directories(&self, pattern: &str, dot: bool) -> Result<Vec<PathBuf>, String> {
        let mut directories = vec![self.root.to_owned()];
        for component in Path::new(pattern).components() {
            let name = match component {
                Component::Normal(name) => name.to_str().unwrap_or_default(),
                Component::ParentDir => {
                    directories = directories.iter().map(|directory| normalize(&directory.join(".."))).collect();
                    continue;
                }
                _ => continue,
            };
            if never(name) {
                return Ok(Vec::new());
            }
            if name == "**" {
                let mut expanded = Vec::new();
                for directory in directories {
                    self.descendants(directory, dot, &mut expanded)?;
                }
                directories = expanded;
            } else if name.contains(['*', '?', '[', '{']) {
                let mut next = Vec::new();
                for at in directories {
                    next.extend(self.children(&at, name, dot)?);
                }
                directories = next;
            } else {
                for path in &mut directories {
                    path.push(name);
                }
            }
        }
        Ok(directories)
    }

    /// The preferred manifest name, using the spelling held by the view.
    fn manifest_in(&self, directory: &Path, names: &[&'static str]) -> Option<&'static str> {
        let held = self.view.manifest_candidates(directory, names);
        names.iter().copied().find(|name| held(name))
    }

    /// The directories in `at` whose name the glob `name` matches.
    fn children(&self, at: &Path, name: &str, dot: bool) -> Result<Vec<PathBuf>, String> {
        Ok(self.entries(at, name, dot)?.into_iter().filter(|(_, directory)| *directory).map(|(path, _)| path).collect())
    }

    /// The files and directories in `at` whose name the glob `name` matches,
    /// each with whether it is a directory.
    fn entries(&self, at: &Path, name: &str, dot: bool) -> Result<Vec<(PathBuf, bool)>, String> {
        let matches = |child: &str| !never(child)
            && (dot || !child.starts_with('.') || name.starts_with('.'))
            && fast_glob::glob_match(name.as_bytes(), child.as_bytes());
        let candidates = self.view.matching_entries(at, &matches)?;
        Ok(candidates.into_iter().map(|(child, directory)| (at.join(child), directory)).collect())
    }

    /// `dir` and every directory under it, following directory links, each
    /// spelling once per chain of ancestors so that a link cannot loop.
    fn descendants(&self, dir: PathBuf, dot: bool, found: &mut Vec<PathBuf>) -> Result<(), String> {
        // A link is followed within the root, or within the directory the entry
        // names, and not out of both: `**` beside a link to `/` walks no disk.
        let within = [self.view.physical(self.root), self.view.physical(&dir)];
        let mut pending = vec![(dir, Vec::new())];
        while let Some((at, mut ancestors)) = pending.pop() {
            if !self.view.is_dir(&at) {
                continue;
            }
            let real = self.view.physical(&at);
            if ancestors.contains(&real) || !within.iter().any(|inside| real.starts_with(inside)) {
                continue;
            }
            ancestors.push(real);
            pending.extend(self.children(&at, "*", dot)?.into_iter().map(|child| (child, ancestors.clone())));
            found.push(at);
        }
        Ok(())
    }
}
