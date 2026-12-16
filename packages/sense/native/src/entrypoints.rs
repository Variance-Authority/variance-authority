//! The root config's `entrypoints`: where each part of a repository starts.
//!
//! One reader for every caller. The code map's fold and the Rust-only `variance
//! index` read it here directly; JavaScript hands the value over and words the
//! refusal this reader returns, so `coverage --from`, the CLI's config parser
//! and the code map refuse one value by one set of rules. Which files a
//! declaration starts at is answered here too, once, for the fold and for
//! `coverage --from`.

// compass: variance-authority.reach.relations

use std::fmt;

use napi_derive::napi;
use serde::de::{Deserializer, MapAccess, Visitor};
use serde::{Deserialize, Serialize};
use serde_json::Value;

/// The patterns `entrypoints` declares under one directory, as the root config
/// spells them: relative to the directory, `*` within one segment, `**` any
/// number of them.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub(crate) struct Entrypoint {
    pub(crate) directory: String,
    pub(crate) patterns: Vec<String>,
}

impl Entrypoint {
    /// Whether `path` lies in the directory named, so its patterns say what starts there.
    pub(crate) fn covers(&self, path: &str) -> bool {
        self.directory.is_empty() || path.strip_prefix(self.directory.as_str()).is_some_and(|rest| rest.starts_with('/'))
    }
}

/// `declared` in code-unit order of directory, so two readers of one config
/// note the same setting whatever order its keys were written in.
pub(crate) fn sorted(mut declared: Vec<Entrypoint>) -> Vec<Entrypoint> {
    declared.sort_unstable_by(|a, b| crate::order::code_unit(&a.directory, &b.directory));
    declared
}

/// Why a value is refused: the field it is about, and what is wrong with it.
#[derive(Debug, PartialEq, Eq)]
pub(crate) struct Refusal {
    pub(crate) field: String,
    pub(crate) said: String,
}

/// A path as `entrypoints` names a directory: repository-relative, without
/// `./` or a trailing `/`, `""` for the root; `None` when it climbs out.
pub(crate) fn directory_of(path: &str) -> Option<String> {
    let parts: Vec<&str> = path.split('/').filter(|part| !part.is_empty() && *part != ".").collect();
    (!path.starts_with('/') && !parts.contains(&"..")).then(|| parts.join("/"))
}

/// The declaration `pairs` spells, in the order it was written, or why it is
/// refused. `shown` is the whole value as JSON, for the refusal of a value
/// that is no object.
pub(crate) fn read<'a>(pairs: Option<impl IntoIterator<Item = (&'a str, &'a Value)>>, shown: impl FnOnce() -> String) -> Result<Vec<Entrypoint>, Refusal> {
    let Some(pairs) = pairs else {
        return Err(Refusal { field: "entrypoints".to_owned(), said: format!("must be an object from a directory to its entry points, not {}", shown()) });
    };
    let mut declared: Vec<Entrypoint> = Vec::new();
    for (key, patterns) in pairs {
        let refused = |said: String| Refusal { field: format!("entrypoints.{key}"), said };
        let read: Option<Vec<String>> = patterns
            .as_array()
            .filter(|patterns| !patterns.is_empty())
            .and_then(|patterns| patterns.iter().map(|pattern| pattern.as_str().filter(|pattern| !pattern.is_empty() && !pattern.starts_with('/') && !pattern.split('/').any(|part| part == "..")).map(str::to_owned)).collect());
        let Some(patterns) = read else {
            return Err(refused(format!("must be a non-empty array of paths relative to \"{key}\", with \"*\" and \"**\" as a glob spells them, not {patterns}")));
        };
        let Some(directory) = directory_of(key) else {
            return Err(refused("is not a directory inside the repository: spell it from the repository root, without \"..\"".to_owned()));
        };
        if declared.iter().any(|one| one.directory == directory) {
            return Err(refused(format!("names the directory \"{directory}\" a second time")));
        }
        declared.push(Entrypoint { directory, patterns });
    }
    if declared.is_empty() {
        return Err(Refusal { field: "entrypoints".to_owned(), said: "declares no directory; remove it, or name each part of the repository and where it starts".to_owned() });
    }
    Ok(declared)
}

/// An object's members as the text writes them, a name written twice included:
/// `Value`'s map keeps one of the two, and the second has to be refused.
pub(crate) struct Members(pub(crate) Vec<(String, Value)>);

impl<'de> Deserialize<'de> for Members {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        struct Ordered;
        impl<'de> Visitor<'de> for Ordered {
            type Value = Members;
            fn expecting(&self, formatter: &mut fmt::Formatter) -> fmt::Result {
                formatter.write_str("an object")
            }
            fn visit_map<A: MapAccess<'de>>(self, mut map: A) -> Result<Members, A::Error> {
                let mut members = Vec::new();
                while let Some(member) = map.next_entry::<String, Value>()? {
                    members.push(member);
                }
                Ok(Members(members))
            }
        }
        deserializer.deserialize_map(Ordered)
    }
}

/// One directory's declaration, for JavaScript.
#[napi(object)]
pub struct DeclaredEntrypoint {
    pub directory: String,
    pub patterns: Vec<String>,
}

/// What [`read_entrypoints`] answers: the declaration, or the field refused
/// and what is wrong with it, for JavaScript to word with the file it is in.
#[napi(object)]
pub struct EntrypointsRead {
    pub entrypoints: Option<Vec<DeclaredEntrypoint>>,
    pub field: Option<String>,
    pub said: Option<String>,
}

/// The `entrypoints` value `json` spells, read by the one reader, in the order
/// it was written.
/// bound: the directories the root config's `entrypoints` declares
#[napi]
pub fn read_entrypoints(json: String) -> EntrypointsRead {
    let members = serde_json::from_str::<Members>(&json).ok();
    let read = read(members.as_ref().map(|members| members.0.iter().map(|(key, value)| (key.as_str(), value))), || json.clone());
    match read {
        Ok(declared) => EntrypointsRead { entrypoints: Some(declared.into_iter().map(|one| DeclaredEntrypoint { directory: one.directory, patterns: one.patterns }).collect()), field: None, said: None },
        Err(refusal) => EntrypointsRead { entrypoints: None, field: Some(refusal.field), said: Some(refusal.said) },
    }
}

/// [`directory_of`], for JavaScript to read a `--from` as a declaration names it.
#[napi]
pub fn entrypoint_directory(path: String) -> Option<String> {
    directory_of(&path)
}

/// Per pattern, the positions among `paths` of the files it starts at under
/// `directory`, tests included: whether a test may start is the caller's.
pub(crate) fn starts<S: AsRef<str>>(directory: &str, patterns: &[String], paths: &[S]) -> Vec<Vec<usize>> {
    let prefix = if directory.is_empty() { String::new() } else { format!("{directory}/") };
    let inside: Vec<(usize, &str)> = paths.iter().enumerate().filter_map(|(at, path)| path.as_ref().strip_prefix(prefix.as_str()).map(|inside| (at, inside))).collect();
    patterns
        .iter()
        .map(|pattern| match regex::Regex::new(&glob(pattern)) {
            Ok(matcher) => inside.iter().filter(|(_, inside)| matcher.is_match(inside)).map(|&(at, _)| at).collect(),
            // The reader refuses a pattern that is not one; this one spells no other.
            Err(_) => Vec::new(),
        })
        .collect()
}

/// [`starts`] for `coverage --from`: per pattern, the positions among `files`
/// it starts at under `directory`.
/// bound: the files under the one directory `coverage --from` asks about
#[napi]
pub fn entrypoint_starts(directory: String, patterns: Vec<String>, files: Vec<String>) -> Vec<Vec<u32>> {
    starts(&directory, &patterns, &files).into_iter().map(|at| at.into_iter().map(|at| at as u32).collect()).collect()
}

/// The regular expression [`glob`] spells for `pattern`, for JavaScript to
/// compile where a rule matches one path against it.
#[napi]
pub fn entrypoint_glob(pattern: String) -> String {
    glob(&pattern)
}

/// The regular expression an `entrypoints` pattern spells, anchored at both
/// ends: `**/` any number of directories, `**` at the end anything, `*` a run
/// within one segment and `?` one character. Nothing else is special.
pub(crate) fn glob(pattern: &str) -> String {
    let mut source = String::from("^");
    let mut at = 0;
    while at < pattern.len() {
        let rest = &pattern[at..];
        if rest.starts_with("**/") {
            source.push_str("(?:[^/]*/)*");
            at += 3;
        } else if rest == "**" {
            source.push_str(".*");
            at += 2;
        } else {
            let char = rest.chars().next().expect("not at the end");
            match char {
                '*' => source.push_str("[^/]*"),
                '?' => source.push_str("[^/]"),
                // Escaped only where a JavaScript regex with `u` allows it too.
                _ if ".+^${}()|[]\\".contains(char) => {
                    source.push('\\');
                    source.push(char);
                }
                _ => source.push(char),
            }
            at += char.len_utf8();
        }
    }
    source.push('$');
    source
}

#[cfg(test)]
#[path = "entrypoints_tests.rs"]
mod tests;
