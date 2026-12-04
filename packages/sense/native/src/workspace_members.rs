//! Which manifests a workspace lists, read as pnpm reads its globs, over what
//! the checkout tracks: the disk, and what a sparse checkout leaves out of it.
//!
//! The one member list: `variance index` publishes from it, and
//! `@variance-authority/package` asks it through the addon. An entry names
//! directories, and the member is the manifest inside each one, as pnpm's
//! `normalizePatterns` rewrites every entry, negated or not: so a directory
//! that is a symbolic link is a member when its manifest is, a wildcard does
//! not match a name that starts with a dot, and `!packages/a` leaves out the
//! manifest in `packages/a` and nothing under it. A negated entry applies to
//! every other entry, and its wildcard matches dot names as well.
//!
//! Entries are read in the order they are written, and the directories one
//! entry matches in code-unit order. A directory two entries reach — twice by
//! name, or once through a link — is one member, listed where it was first
//! reached. The root is a member whatever the list says, and it is listed
//! first, as pnpm (`includeRoot`) and yarn berry read it: `npm publish` at the
//! root publishes it. A repository with no root manifest lists nothing, and one whose root
//! lists no entry is one package.
//!
//! A directory or a manifest a sparse checkout leaves out of the working tree
//! is listed from git's index, and read from its blob, as a full checkout of
//! the same commit lists and reads it from the disk.

// compass: variance-authority.reach.source-index

use std::collections::HashSet;
use std::fs;
use std::path::{Component, Path, PathBuf};

use serde_json::Value;

use crate::checkout_layers::physical;
use crate::conditions::normalize;
use crate::git_store::LeftOutLazily;

/// The manifest names a member directory is read by, the preferred first:
/// npm and yarn read only `package.json`, and pnpm also reads `package.yaml`.
// TODO: pnpm also reads a `package.json5` member; reading one needs a JSON5
// parser this crate does not depend on, so such a member is not listed.
const NPM: &[&str] = &["package.json"];
const PNPM: &[&str] = &["package.json", "package.yaml"];

/// What a workspace's root lists.
pub(crate) struct Members {
    /// Whether the root lists any entry.
    pub(crate) workspaces: bool,
    /// Each member's manifest and what it holds, the root first.
    pub(crate) manifests: Vec<(PathBuf, Value)>,
}

/// Whether the root lists any entry [`members`] would read. A list `members`
/// refuses is still a declaration, so this answers yes where it refuses; an
/// empty list and a `pnpm-workspace.yaml` of settings alone declare nothing.
pub(crate) fn declares(checkout: &Tracked) -> bool {
    listed(checkout).map_or(true, |listed| listed.is_some_and(|listed| !listed.entries.is_empty()))
}

/// The root manifest, what it holds, the entries the root lists, the manifest
/// names a member is read by, and the file the entries are written in; none
/// where the root holds no manifest.
struct Listed {
    path: PathBuf,
    first: Value,
    entries: Vec<String>,
    names: &'static [&'static str],
    file: PathBuf,
}

fn listed(checkout: &Tracked) -> Result<Option<Listed>, String> {
    let path = checkout.root.join("package.json");
    if !checkout.is_file(&path) {
        return Ok(None);
    }
    let first = checkout.manifest(&path)?;
    let (entries, names, file) = match workspaces_of(&path, first.get("workspaces"))? {
        listed if !listed.is_empty() => (listed, NPM, path.clone()),
        _ => {
            let file = checkout.root.join("pnpm-workspace.yaml");
            (pnpm_members(checkout, &file)?.unwrap_or_default(), PNPM, file)
        }
    };
    Ok(Some(Listed { path, first, entries, names, file }))
}

/// The members of the workspace at `root`, or why its list is refused, naming
/// the file: a root manifest or a member's that is not readable, a
/// `pnpm-workspace.yaml` that is not, or a list that is not one of globs.
pub(crate) fn members(checkout: &Tracked) -> Result<Members, String> {
    let root = checkout.root.as_path();
    let Some(Listed { path, first, entries, names, file }) = listed(checkout)? else {
        return Ok(Members { workspaces: false, manifests: Vec::new() });
    };
    if entries.is_empty() {
        return Ok(Members { workspaces: false, manifests: vec![(path, first)] });
    }
    let mut excluded = HashSet::new();
    for body in entries.iter().filter_map(|entry| entry.strip_prefix('!')) {
        // Every path matched is relative to the root, so an absolute one excludes nothing.
        if !Path::new(body).has_root() {
            excluded.extend(checkout.matched(&file, body, names, true)?);
        }
    }
    let mut seen = HashSet::from([physical(root)]);
    let mut manifests = vec![(path, first)];
    for entry in entries.iter().filter(|entry| !entry.starts_with('!')) {
        for manifest in checkout.matched(&file, entry, names, false)? {
            let Some(directory) = manifest.parent() else { continue };
            if !excluded.contains(&manifest) && seen.insert(physical(directory)) {
                let value = checkout.manifest(&manifest)?;
                manifests.push((manifest, value));
            }
        }
    }
    Ok(Members { workspaces: true, manifests })
}

/// The entries a root manifest's `workspaces` lists, as an array or as yarn's
/// `{ packages }`; none where it has no such field.
fn workspaces_of(file: &Path, workspaces: Option<&Value>) -> Result<Vec<String>, String> {
    let listed = match workspaces {
        None | Some(Value::Null) => return Ok(Vec::new()),
        Some(Value::Object(map)) => match map.get("packages") {
            None | Some(Value::Null) => return Ok(Vec::new()),
            Some(listed) => listed,
        },
        Some(listed) => listed,
    };
    globs_in(file, "`workspaces`", listed)
}

/// The globs a `pnpm-workspace.yaml` lists under `packages:`, or `None` where
/// there is no such file or it lists no `packages:`.
fn pnpm_members(checkout: &Tracked, file: &Path) -> Result<Option<Vec<String>>, String> {
    if !checkout.is_file(file) {
        return Ok(None);
    }
    let bytes = checkout.read(file)?;
    let held = yaml(&bytes).map_err(|why| format!("{} is not readable YAML: {why}", file.display()))?;
    match held {
        Value::Null => Ok(None),
        Value::Object(map) => match map.get("packages") {
            None | Some(Value::Null) => Ok(None),
            Some(listed) => globs_in(file, "`packages:`", listed).map(Some),
        },
        Value::Array(_) => Err(format!("{} holds a list, where pnpm reads a mapping", file.display())),
        other => Err(format!("{} holds a {}, where pnpm reads a mapping", file.display(), kind(&other))),
    }
}

/// `listed` as a list of globs, or why it is not one, naming `file`.
fn globs_in(file: &Path, field: &str, listed: &Value) -> Result<Vec<String>, String> {
    let Value::Array(entries) = listed else {
        return Err(format!("{} declares {field} as something other than a list of globs", file.display()));
    };
    entries
        .iter()
        .map(|entry| match entry {
            Value::String(entry) if entry.is_empty() => {
                Err(format!("{} lists an empty entry in {field}, which names no directory", file.display()))
            }
            Value::String(entry) => Ok(entry.clone()),
            other => Err(format!("{} lists {other} in {field}, which is a {} rather than a glob", file.display(), kind(other))),
        })
        .collect()
}

/// A value's kind, as JavaScript's `typeof` names it.
fn kind(value: &Value) -> &'static str {
    match value {
        Value::Bool(_) => "boolean",
        Value::Number(_) => "number",
        Value::String(_) => "string",
        _ => "object",
    }
}

/// A YAML document as JSON: `null` where it holds nothing.
fn yaml(bytes: &[u8]) -> Result<Value, String> {
    let bytes = bytes.strip_prefix("\u{feff}".as_bytes()).unwrap_or(bytes);
    if bytes.iter().all(u8::is_ascii_whitespace) {
        return Ok(Value::Null);
    }
    yaml_serde::from_slice(bytes).map_err(|why| why.to_string())
}

fn never(name: &str) -> bool {
    matches!(name, "node_modules" | "bower_components")
}

/// The checkout a member list reads: the disk, and the files a sparse
/// checkout leaves out of it, which git's index lists and its objects hold.
pub(crate) struct Tracked {
    root: PathBuf,
    left_out: LeftOutLazily,
}

impl Tracked {
    /// The checkout at `root`, held absolute: every path the list builds is
    /// joined under it, and the reader it is handed to joins a path to the
    /// root again unless it is absolute, so a relative root would be joined
    /// twice. Its `..` are resolved by name, as Node's `path.resolve` does, so
    /// a member's path is spelt as it is from the absolute root.
    pub(crate) fn new(root: &Path) -> Tracked {
        let root = normalize(&std::path::absolute(root).unwrap_or_else(|_| root.to_owned()));
        Tracked { left_out: LeftOutLazily::new(&root), root }
    }

    /// `path` relative to the root, with `/`, where it lies under it.
    fn relative(&self, path: &Path) -> Option<String> {
        let rest = normalize(path);
        let rest = rest.strip_prefix(&self.root).ok()?.to_str()?;
        Some(rest.replace(std::path::MAIN_SEPARATOR, "/"))
    }

    /// Whether a file is at `path`, on the disk or left out of it.
    pub(crate) fn is_file(&self, path: &Path) -> bool {
        path.is_file() || self.relative(path).is_some_and(|file| self.left_out.holds(&file))
    }

    fn left_out_in(&self, directory: &Path) -> Vec<(String, bool)> {
        self.relative(directory).map(|dir| self.left_out.listed(&dir)).unwrap_or_default()
    }

    /// Whether a directory is at `path`, on the disk or left out of it.
    pub(crate) fn is_dir(&self, path: &Path) -> bool {
        path.is_dir() || !self.left_out_in(path).is_empty()
    }

    /// The bytes of the file at `path`, or why they are not read: the disk
    /// refuses it, nothing is there, or git's blob is not the file checkout
    /// writes ([`crate::git_store::Committed::bytes`]).
    pub(crate) fn read(&self, path: &Path) -> Result<Vec<u8>, String> {
        self.held(path)?.ok_or_else(|| format!("{} could not be read: it is not there", path.display()))
    }

    /// As [`Tracked::read`], with nothing there answered as `None`.
    pub(crate) fn held(&self, path: &Path) -> Result<Option<Vec<u8>>, String> {
        self.left_out.file(&path.to_string_lossy()).map_err(|unread| unread.why())
    }

    /// The files under `dir` that `pattern` matches, relative to it with `/`,
    /// in code-unit order: a wildcard matches within one name and not a name
    /// that starts with a dot, and `{a,b}` is written out, as Node's
    /// `globSync` reads them.
    pub(crate) fn files(&self, dir: &Path, pattern: &str) -> Result<Vec<String>, String> {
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
                    vec![at.join(last)].into_iter().filter(|path| self.is_file(path)).collect::<Vec<_>>()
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
    fn manifest(&self, path: &Path) -> Result<Value, String> {
        let bytes = self.read(path)?;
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
    fn matched(&self, file: &Path, entry: &str, names: &[&'static str], dot: bool) -> Result<Vec<PathBuf>, String> {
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
        let mut directories = vec![self.root.clone()];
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

    /// The name of the manifest in `directory` that `names` prefers, as the
    /// directory spells it: a manifest at another casing is not one.
    fn manifest_in(&self, directory: &Path, names: &[&'static str]) -> Option<&'static str> {
        let mut held: HashSet<String> = HashSet::new();
        if names.iter().any(|name| directory.join(name).is_file()) {
            if let Ok(listing) = fs::read_dir(directory) {
                held.extend(listing.flatten().filter_map(|entry| entry.file_name().into_string().ok()));
            }
        }
        held.extend(self.left_out_in(directory).into_iter().filter(|(_, dir)| !dir).map(|(name, _)| name));
        names.iter().find(|name| held.contains(**name)).copied()
    }

    /// The directories in `at` whose name the glob `name` matches.
    fn children(&self, at: &Path, name: &str, dot: bool) -> Result<Vec<PathBuf>, String> {
        Ok(self.entries(at, name, dot)?.into_iter().filter(|(_, directory)| *directory).map(|(path, _)| path).collect())
    }

    /// The files and directories in `at` whose name the glob `name` matches,
    /// each with whether it is a directory.
    fn entries(&self, at: &Path, name: &str, dot: bool) -> Result<Vec<(PathBuf, bool)>, String> {
        let mut candidates: Vec<(String, bool)> = Vec::new();
        match fs::read_dir(at) {
            Ok(listing) => {
                for entry in listing {
                    let entry = entry.map_err(|why| format!("{} could not be listed: {why}", at.display()))?;
                    if let Ok(child) = entry.file_name().into_string() {
                        candidates.push((child, entry.path().is_dir()));
                    }
                }
            }
            Err(why) if matches!(why.kind(), std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory) => {}
            Err(why) => return Err(format!("{} could not be listed: {why}", at.display())),
        }
        let on_disk: HashSet<String> = candidates.iter().map(|(child, _)| child.clone()).collect();
        candidates.extend(self.left_out_in(at).into_iter().filter(|(child, _)| !on_disk.contains(child)));
        Ok(candidates
            .into_iter()
            .filter(|(child, _)| {
                !never(child) && (dot || !child.starts_with('.') || name.starts_with('.')) && fast_glob::glob_match(name.as_bytes(), child.as_bytes())
            })
            .map(|(child, directory)| (at.join(child), directory))
            .collect())
    }

    /// `dir` and every directory under it, following directory links, each
    /// spelling once per chain of ancestors so that a link cannot loop.
    fn descendants(&self, dir: PathBuf, dot: bool, found: &mut Vec<PathBuf>) -> Result<(), String> {
        // A link is followed within the root, or within the directory the entry
        // names, and not out of both: `**` beside a link to `/` walks no disk.
        let within = [physical(&self.root), physical(&dir)];
        let mut pending = vec![(dir, Vec::new())];
        while let Some((at, mut ancestors)) = pending.pop() {
            if !self.is_dir(&at) {
                continue;
            }
            let real = physical(&at);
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

/// `pattern` with each `{a,b}` written out, the alternatives in order; one
/// with no braces is itself.
fn braces(pattern: &str) -> Vec<String> {
    let Some(open) = pattern.find('{') else { return vec![pattern.to_owned()] };
    let mut depth = 0;
    let mut cuts = Vec::new();
    let mut close = None;
    for (at, char) in pattern[open..].char_indices().map(|(at, char)| (at + open, char)) {
        match char {
            '{' => depth += 1,
            '}' => {
                depth -= 1;
                if depth == 0 {
                    close = Some(at);
                    break;
                }
            }
            ',' if depth == 1 => cuts.push(at),
            _ => {}
        }
    }
    let Some(close) = close.filter(|_| !cuts.is_empty()) else { return vec![pattern.to_owned()] };
    let (before, after) = (&pattern[..open], &pattern[close + 1..]);
    let mut starts = vec![open + 1];
    starts.extend(cuts.iter().map(|cut| cut + 1));
    let mut ends = cuts.clone();
    ends.push(close);
    starts
        .into_iter()
        .zip(ends)
        .flat_map(|(start, end)| braces(&format!("{before}{}{after}", &pattern[start..end])))
        .collect()
}

#[cfg(test)]
#[path = "workspace_members_tests.rs"]
mod tests;
