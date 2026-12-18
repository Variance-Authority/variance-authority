//! The package a file on a route belongs to, as its manifest says: the nearest `package.json` at or above it, the walk
//! stopping at the root, so a workspace never resolves to a manifest above the checkout. A package is called by its
//! manifest's `name`, or by its directory inside the root where it declares none. `cli/src/package-home.ts` answers
//! the same for the rest of the CLI.

// compass: variance-authority.reach.story

use std::path::{Component, Path, PathBuf};

use rustc_hash::FxHashMap;

/// `path.resolve(root, file)`: `file` against `root`, `.` and `..` taken out.
fn resolved(root: &Path, file: &str) -> PathBuf {
    let mut out = PathBuf::new();
    for part in root.join(file).components() {
        match part {
            Component::ParentDir => {
                out.pop();
            }
            Component::CurDir => {}
            other => out.push(other),
        }
    }
    out
}

/// Each directory's package by its manifest, remembered: one answer asks about the same directories over and over.
pub(crate) struct Packages {
    root: PathBuf,
    homes: FxHashMap<PathBuf, Option<PathBuf>>,
    names: FxHashMap<PathBuf, String>,
}

impl Packages {
    pub fn new(root: &str) -> Self {
        Packages { root: resolved(&std::env::current_dir().unwrap_or_default(), root), homes: FxHashMap::default(), names: FxHashMap::default() }
    }

    /// What a reader calls the package `file` is in, or none where no manifest is at or above it inside the root.
    pub fn name_of(&mut self, file: &str) -> Option<String> {
        let home = self.home_of(file)?;
        if let Some(name) = self.names.get(&home) {
            return Some(name.clone());
        }
        let declared = std::fs::read_to_string(home.join("package.json"))
            .ok()
            .and_then(|text| serde_json::from_str::<serde_json::Value>(&text).ok())
            .and_then(|manifest| manifest.get("name").and_then(serde_json::Value::as_str).map(str::to_owned))
            .filter(|name| !name.is_empty());
        let name = declared.unwrap_or_else(|| {
            let inside = pathdiff(&self.root, &home);
            if inside.is_empty() { ".".to_owned() } else { inside }
        });
        self.names.insert(home, name.clone());
        Some(name)
    }

    fn home_of(&mut self, file: &str) -> Option<PathBuf> {
        let mut walked = Vec::new();
        let mut at = resolved(&self.root, file);
        at.pop();
        let home = loop {
            if let Some(known) = self.homes.get(&at) {
                break known.clone();
            }
            walked.push(at.clone());
            if at.join("package.json").exists() {
                break Some(at.clone());
            }
            if at == self.root || !at.pop() {
                break None;
            }
        };
        for directory in walked {
            self.homes.insert(directory, home.clone());
        }
        home
    }
}

/// `path.relative(from, to)` for two absolute, resolved paths.
pub(crate) fn pathdiff(from: &Path, to: &Path) -> String {
    let (from, to): (Vec<_>, Vec<_>) = (from.components().collect(), to.components().collect());
    let shared = from.iter().zip(&to).take_while(|(one, two)| one == two).count();
    let mut parts: Vec<String> = vec!["..".to_owned(); from.len() - shared];
    parts.extend(to[shared..].iter().map(|part| part.as_os_str().to_string_lossy().into_owned()));
    parts.join("/")
}
