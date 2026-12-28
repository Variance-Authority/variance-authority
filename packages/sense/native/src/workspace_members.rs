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
use std::path::{Path, PathBuf};

use serde_json::Value;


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
    listed(&Workspace { root: checkout.root(), view: checkout }).map_or(true, |listed| listed.is_some_and(|listed| !listed.entries.is_empty()))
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

fn listed(checkout: &Workspace<'_>) -> Result<Option<Listed>, String> {
    let path = checkout.root.join("package.json");
    if !checkout.view.is_file(&path) {
        return Ok(None);
    }
    let first = checkout.manifest(&path)?;
    let (entries, names, file) = match workspaces_of(&path, first.get("workspaces"))? {
        listed if !listed.is_empty() => (listed, NPM, path.clone()),
        _ => {
            let file = checkout.root.join("pnpm-workspace.yaml");
            (pnpm_members(checkout.view, &file)?.unwrap_or_default(), PNPM, file)
        }
    };
    Ok(Some(Listed { path, first, entries, names, file }))
}

/// The members of the workspace at `root`, or why its list is refused, naming
/// the file: a root manifest or a member's that is not readable, a
/// `pnpm-workspace.yaml` that is not, or a list that is not one of globs.
pub(crate) fn members(checkout: &Tracked) -> Result<Members, String> {
    members_in(checkout.root(), checkout)
}

/// The same workspace declarations over the file view chosen by the caller.
pub(crate) fn members_in(root: &Path, view: &dyn FileView) -> Result<Members, String> {
    let checkout = Workspace { root, view };
    let Some(Listed { path, first, entries, names, file }) = listed(&checkout)? else {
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
    let mut seen = HashSet::from([view.physical(root)]);
    let mut manifests = vec![(path, first)];
    for entry in entries.iter().filter(|entry| !entry.starts_with('!')) {
        for manifest in checkout.matched(&file, entry, names, false)? {
            let Some(directory) = manifest.parent() else { continue };
            if !excluded.contains(&manifest) && seen.insert(view.physical(directory)) {
                let value = checkout.manifest(&manifest)?;
                manifests.push((manifest, value));
            }
        }
    }
    Ok(Members { workspaces: true, manifests })
}

/// Each member's name and its directory spelled from `from` with `/`, in
/// the order the list holds them, the root's own manifest left out: the
/// names an install links beneath `node_modules`. A member outside `from`
/// is left out.
pub(crate) fn named(from: &Path, members: &Members) -> Vec<(String, String)> {
    let named = members.manifests.iter().skip(1).filter_map(|(manifest, value)| {
        let name = value.get("name")?.as_str()?;
        let directory = manifest.parent()?.strip_prefix(from).ok()?.to_str()?;
        Some((name.to_owned(), directory.replace(std::path::MAIN_SEPARATOR, "/")))
    });
    named.collect()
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
fn pnpm_members(checkout: &dyn FileView, file: &Path) -> Result<Option<Vec<String>>, String> {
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
pub(crate) fn yaml(bytes: &[u8]) -> Result<Value, String> {
    let bytes = bytes.strip_prefix("\u{feff}".as_bytes()).unwrap_or(bytes);
    if bytes.iter().all(u8::is_ascii_whitespace) {
        return Ok(Value::Null);
    }
    yaml_serde::from_slice(bytes).map_err(|why| why.to_string())
}

fn never(name: &str) -> bool {
    matches!(name, "node_modules" | "bower_components")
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

#[path = "workspace_members_view.rs"]
mod view;
pub(crate) use view::FileView;
use view::Workspace;

#[path = "workspace_members_tracked.rs"]
mod tracked;
pub(crate) use tracked::Tracked;
pub(crate) use staged::StagedWorkspace;

#[path = "workspace_members_staged.rs"]
mod staged;

#[cfg(test)]
#[path = "workspace_members_tests.rs"]
mod tests;
