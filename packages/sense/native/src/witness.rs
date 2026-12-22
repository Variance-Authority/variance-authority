//! Names within directories that lexical requests, resolver-owned candidates and settled edges asked for.

// compass: variance-authority.reach.source-index

use std::collections::{BTreeSet, HashSet};
use std::sync::OnceLock;

use crate::read_any::Language;
use crate::specifier::{is_relative, request_of};
use crate::style::style_requests;
use crate::tree::{basename, stem_key};

/// A member-list observation, distinct from any directory or file-stem witness.
pub(crate) fn workspace_key(directory: &str) -> String {
    format!("{directory}\0\0workspace")
}

/// What ends a candidate that names a directory read whole: no path holds it.
const WHOLE: char = '\0';

/// The candidate that has a record witness every name `directory` holds.
pub(crate) fn whole_directory(directory: &str) -> String {
    format!("{directory}{WHOLE}")
}

/// A module's requests can resolve through an ancestor member list, including
/// when a package's imports map rewrites the original request.
pub(crate) fn remember_workspaces(file: &str, witnesses: &mut Vec<String>) {
    let mut directory = dirname(file);
    while directory != "." {
        witnesses.push(workspace_key(directory));
        directory = dirname(directory);
    }
    witnesses.push(workspace_key(""));
    witnesses.sort_unstable_by(|a, b| crate::order::code_unit(a, b));
    witnesses.dedup();
}

/// What every request named, lexically, and where each settled edge landed —
/// sorted by code unit, once each.
///
/// A module or a stylesheet asks a directory for one name, so it witnesses
/// that name's stem there ([`stem_key`]) rather than the whole directory: only
/// an entry sharing the stem can answer it. A stylesheet's request witnesses
/// every spelling [`style_requests`] tries, its Sass partial too. A request
/// naming a directory asks it for the resolver's description file and main
/// file, and witnesses those stems; where a manifest there sends the lookup
/// further, the resolver's own tries arrive as `candidates`, and a glob's
/// directories as [`whole_directory`] ones. Other languages read a directory whole — a
/// Java package, a Swift target — and keep the directory, as a request naming
/// the repository root does.
pub fn witnesses_of<'a>(
    file: &str,
    language: Language,
    requests: impl IntoIterator<Item = &'a str>,
    edges: impl IntoIterator<Item = &'a str>,
    directories: &HashSet<String>,
    candidates: impl IntoIterator<Item = &'a str>,
) -> Vec<String> {
    let directory = parent(file);
    let stems = matches!(language, Language::Module | Language::Style);
    let named = |at: &str| -> String {
        if stems && !at.is_empty() { stem_key(&parent(at), basename(at)) } else { parent(at) }
    };
    let mut found = BTreeSet::new();
    let mut candidate = |path: &str| {
        // A glob's directory is asked for every name it holds, not for one.
        if let Some(whole) = path.strip_suffix(WHOLE) {
            found.insert(Ordered(whole.to_owned()));
            return;
        }
        let Some(at) = within(path) else { return };
        let at = at.as_str();
        // An explicit path into a workspace's installation consults that
        // directory's member list even when the importer is elsewhere.
        if stems {
            if let Some((workspace, _)) = at.split_once("/node_modules/") {
                found.insert(Ordered(workspace_key(workspace)));
            }
        }
        if at.is_empty() {
            found.insert(Ordered(String::new()));
            return;
        }
        if directories.contains(at) {
            if stems {
                found.extend(directory_names(language).iter().map(|name| Ordered(stem_key(at, name))));
            } else {
                found.insert(Ordered(at.to_owned()));
            }
        }
        found.insert(Ordered(named(at)));
    };
    for value in requests {
        let Some(request) = request_of(value) else { continue };
        let spellings = if language == Language::Style { style_requests(request) } else { vec![request.to_owned()] };
        for spelling in &spellings {
            let bare = spelling.strip_prefix('~').unwrap_or(spelling);
            if is_relative(bare) {
                candidate(&join(&[&directory, bare]));
            }
        }
    }
    for path in candidates {
        candidate(path);
    }
    for edge in edges {
        found.insert(Ordered(named(edge)));
        // A manifest appearing where an edge landed opens a scope there — its
        // `imports`, its `type` — that could change the answer.
        if stems {
            found.insert(Ordered(stem_key(&parent(edge), "package")));
        }
        // An edge on a directory's main file landed through that directory — asked
        // for it, or named by a manifest's `main` — so a file appearing under the
        // directory's own name, or a manifest appearing in it, could answer first.
        let landed = parent(edge);
        if stems && !landed.is_empty() && directory_names(language).iter().any(|name| stem_key("", name) == stem_key("", basename(edge))) {
            found.extend(directory_names(language).iter().map(|name| Ordered(stem_key(&landed, name))));
            found.insert(Ordered(named(&landed)));
        }
    }
    found.into_iter().map(|Ordered(value)| value).collect()
}

/// What a resolver asks a directory for: `package.json`, the one description
/// file OXC reads, and the main files every resolver in `resolve.rs` keeps at
/// OXC's default; for a stylesheet, each spelling [`style_requests`] gives a
/// main file too, Sass's `_index`.
fn directory_names(language: Language) -> &'static [String] {
    static MODULE: OnceLock<Vec<String>> = OnceLock::new();
    static STYLE: OnceLock<Vec<String>> = OnceLock::new();
    let names = |spell: fn(&str) -> Vec<String>| -> Vec<String> {
        let mains = oxc_resolver::ResolveOptions::default().main_files;
        std::iter::once("package".to_owned()).chain(mains.iter().flat_map(|main| spell(main))).collect()
    };
    if language == Language::Style {
        STYLE.get_or_init(|| names(style_requests))
    } else {
        MODULE.get_or_init(|| names(|main| vec![main.to_owned()]))
    }
}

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
