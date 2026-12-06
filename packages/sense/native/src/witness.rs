//! Directories named by lexical requests, resolver-owned candidates and settled edges.

// compass: variance-authority.reach.source-index

use std::collections::{BTreeSet, HashSet};

use crate::read_any::{language_of, Language};
use crate::specifier::{is_relative, request_of};
use crate::tree::stem_key;

/// What every request named, lexically, and where each settled edge landed —
/// sorted by code unit, once each.
///
/// A module or a stylesheet asks a directory for one name, so it witnesses
/// that name's stem there ([`stem_key`]) rather than the whole directory: only
/// an entry sharing the stem can answer it. A request naming a directory asks
/// it for its manifest and its index, Sass's partial index too, and witnesses
/// those stems. Other languages read a directory whole — a Java package, a
/// Swift target — and keep the directory, as the repository root does.
pub fn witnesses_of<'a>(
    file: &str,
    requests: impl IntoIterator<Item = &'a str>,
    edges: impl IntoIterator<Item = &'a str>,
    directories: &HashSet<String>,
    candidates: impl IntoIterator<Item = &'a str>,
) -> Vec<String> {
    let directory = parent(file);
    let stems = matches!(language_of(file), Some(Language::Module | Language::Style) | None);
    let named = |at: &str| -> String {
        if stems && !at.is_empty() { stem_key(&parent(at), basename(at)) } else { parent(at) }
    };
    let mut found = BTreeSet::new();
    let mut candidate = |path: &str| {
        let Some(at) = within(path) else { return };
        let at = at.as_str();
        if at.is_empty() {
            found.insert(Ordered(String::new()));
            return;
        }
        if directories.contains(at) {
            if stems {
                found.extend(DIRECTORY_STEMS.iter().map(|name| Ordered(stem_key(at, name))));
            } else {
                found.insert(Ordered(at.to_owned()));
            }
        }
        found.insert(Ordered(named(at)));
    };
    for value in requests {
        let Some(request) = request_of(value) else { continue };
        let bare = request.strip_prefix('~').unwrap_or(request);
        if is_relative(bare) {
            candidate(&join(&[&directory, bare]));
        }
    }
    for path in candidates {
        candidate(path);
    }
    for edge in edges {
        found.insert(Ordered(named(edge)));
    }
    found.into_iter().map(|Ordered(value)| value).collect()
}

/// What a module or stylesheet resolver asks a directory for: `package.json`,
/// `index` with an extension, and Sass's `_index`.
const DIRECTORY_STEMS: [&str; 3] = ["_index", "index", "package"];

/// A string ordered as JavaScript's default `sort` orders it.
#[derive(PartialEq, Eq)]
struct Ordered(String);

impl PartialOrd for Ordered {
    fn partial_cmp(&self, other: &Self) -> Option<std::cmp::Ordering> {
        Some(self.cmp(other))
    }
}

impl Ord for Ordered {
    fn cmp(&self, other: &Self) -> std::cmp::Ordering {
        crate::order::code_unit(&self.0, &other.0)
    }
}

/// A path's directory, with the repository root written as the empty string.
fn parent(path: &str) -> String {
    let at = dirname(path);
    if at == "." || at == "/" { String::new() } else { at.to_owned() }
}

/// A path's last segment.
fn basename(path: &str) -> &str {
    path.rsplit('/').next().unwrap_or(path)
}

/// A repository-relative path, or nothing when it names something outside.
/// `./button/` names the directory `./button` does.
fn within(path: &str) -> Option<String> {
    let normalized = normalize(path);
    let normalized = normalized.trim_end_matches('/');
    if normalized == "." || normalized.is_empty() {
        return Some(String::new());
    }
    (!(normalized.starts_with("../") || normalized == "..")).then(|| normalized.to_owned())
}

/// Node's `path.posix.dirname`.
pub(crate) fn dirname(path: &str) -> &str {
    let bytes = path.as_bytes();
    if bytes.is_empty() {
        return ".";
    }
    let root = bytes[0] == b'/';
    let mut end = None;
    let mut matched_slash = true;
    for at in (1..bytes.len()).rev() {
        if bytes[at] == b'/' {
            if !matched_slash {
                end = Some(at);
                break;
            }
        } else {
            matched_slash = false;
        }
    }
    match end {
        None if root => "/",
        None => ".",
        Some(1) if root => "//",
        Some(end) => &path[..end],
    }
}

/// Node's `path.posix.normalize`.
pub(crate) fn normalize(path: &str) -> String {
    if path.is_empty() {
        return ".".to_owned();
    }
    let absolute = path.starts_with('/');
    let trailing = path.ends_with('/');
    let mut kept: Vec<&str> = Vec::new();
    for segment in path.split('/') {
        match segment {
            "" | "." => {}
            ".." => {
                if kept.last().is_some_and(|last| *last != "..") {
                    kept.pop();
                } else if !absolute {
                    kept.push("..");
                }
            }
            segment => kept.push(segment),
        }
    }
    let mut out = kept.join("/");
    if out.is_empty() {
        return if absolute { "/" } else if trailing { "./" } else { "." }.to_owned();
    }
    if trailing {
        out.push('/');
    }
    if absolute { format!("/{out}") } else { out }
}

/// Node's `path.posix.join`.
pub(crate) fn join(parts: &[&str]) -> String {
    let joined = parts.iter().filter(|part| !part.is_empty()).copied().collect::<Vec<_>>().join("/");
    if joined.is_empty() { ".".to_owned() } else { normalize(&joined) }
}

#[cfg(all(test, unix))]
#[path = "witness_tests.rs"]
mod tests;
