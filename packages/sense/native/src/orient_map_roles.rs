//! What each counted file is for: production, test, support, or a loose end.
//!
//! The roles are walks over the import graph from roots, and a root is a
//! declaration, never a framework's convention: a package manifest's entries
//! (`manifest`), a pattern the root config's `entrypoints` declares under a
//! directory (`config`), or, for a package whose manifest offers nothing and
//! outside every directory `entrypoints` names, the files of it its own code
//! never imports (`graph`, computed). Production is what a root
//! reaches. Test is a test by its path that no root reaches. Support is what
//! tests reach and no root does. A loose end is what neither reaches: it is
//! settled by declaring its root in `entrypoints`, or by deleting it.

// compass: variance-authority.reach.relations

use napi_derive::napi;
use serde::{Deserialize, Serialize};

use crate::orient_map_read::Named;
use crate::orient_map_walk::{walk, BLOCK};

/// The patterns `entrypoints` declares under one directory, as the root config
/// spells them: relative to the directory, `*` within one segment, `**` any
/// number of them.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub(crate) struct Entrypoint {
    pub(crate) directory: String,
    pub(crate) patterns: Vec<String>,
}

/// `declared` in code-unit order of directory, so two readers of one config
/// note the same setting whatever order its keys were written in.
pub(crate) fn sorted(mut declared: Vec<Entrypoint>) -> Vec<Entrypoint> {
    declared.sort_unstable_by(|a, b| crate::order::code_unit(&a.directory, &b.directory));
    declared
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Role {
    Production,
    Test,
    Support,
    Loose,
}

impl Role {
    pub(crate) const ALL: [Role; 4] = [Role::Production, Role::Test, Role::Support, Role::Loose];

    pub(crate) fn word(self) -> &'static str {
        match self {
            Role::Production => "production",
            Role::Test => "test",
            Role::Support => "support",
            Role::Loose => "loose end",
        }
    }
}

/// Where a root came from.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Origin {
    Manifest,
    Config,
    Graph,
}

impl Origin {
    pub(crate) const ALL: [Origin; 3] = [Origin::Manifest, Origin::Config, Origin::Graph];

    pub(crate) fn word(self) -> &'static str {
        match self {
            Origin::Manifest => "manifest",
            Origin::Config => "config",
            Origin::Graph => "graph",
        }
    }
}

/// One root: a package by its manifest or computed, or one declared pattern.
#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct Root {
    pub(crate) from: Origin,
    /// The package, by position, for a manifest's root or a computed one.
    pub(crate) package: Option<u32>,
    /// `directory: pattern` for a declared one; empty otherwise.
    pub(crate) declared: String,
    /// How many files it starts at.
    pub(crate) starts: u32,
}

impl Root {
    /// The package's name as `packages` shows it, or `directory: pattern`.
    pub(crate) fn name(&self, packages: &[Named]) -> String {
        match self.package {
            Some(package) => packages.get(package as usize).map_or_else(String::new, |named| named.name.clone()),
            None => self.declared.clone(),
        }
    }
}

/// Every counted file's role, the roots, and which roots reach each file.
#[derive(Clone, Debug, PartialEq, Eq, Default)]
pub(crate) struct Roles {
    pub(crate) role: Vec<Role>,
    pub(crate) roots: Vec<Root>,
    /// Per file, the roots that reach it, by position in `roots`; empty unless production.
    pub(crate) reach: Vec<Vec<u32>>,
}

/// The counted files that import each of `files`, in the order `files` names them.
pub(crate) fn importers(out: &[Vec<usize>], files: &[usize]) -> Vec<Vec<u32>> {
    let mut importers: Vec<Vec<u32>> = vec![Vec::new(); files.len()];
    for (from, to) in out.iter().enumerate() {
        for &to in to {
            if let Some(at) = files.iter().position(|&file| file == to) {
                importers[at].push(from as u32);
            }
        }
    }
    importers
}

/// The regular expression [`glob`] spells for `pattern`, for JavaScript to
/// compile, so `coverage --from` and the code map read a declaration as one.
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

/// The roots, each with the files it starts at and whether its walk stops at a
/// test, and the files `entrypoints` declares in each package.
fn rooted(paths: &[String], owner: &[u32], out: &[Vec<usize>], named: &[bool], entries: &[Vec<usize>], entrypoints: &[Entrypoint]) -> (Vec<(Root, Vec<usize>, bool)>, Vec<Vec<usize>>) {
    let mut roots: Vec<(Root, Vec<usize>, bool)> = Vec::new();
    let packages = entries.len();
    for (package, entry) in entries.iter().enumerate().filter(|(_, entry)| !entry.is_empty()) {
        roots.push((Root { from: Origin::Manifest, package: Some(package as u32), declared: String::new(), starts: 0 }, entry.clone(), false));
    }
    let mut declared: Vec<Vec<usize>> = vec![Vec::new(); packages];
    // A directory `entrypoints` names starts only where its patterns say, as `coverage --from` reads it.
    let mut covered = vec![false; paths.len()];
    for entrypoint in entrypoints {
        let prefix = if entrypoint.directory.is_empty() { String::new() } else { format!("{}/", entrypoint.directory) };
        for (at, path) in paths.iter().enumerate() {
            covered[at] |= path.starts_with(&prefix);
        }
        for pattern in &entrypoint.patterns {
            // The config's reader refuses a pattern that is not one; this one spells no other.
            let Ok(matcher) = regex::Regex::new(&glob(pattern)) else { continue };
            // A test it matches stays a test: a declaration names where code starts, not what tests it.
            let starts: Vec<usize> = (0..paths.len()).filter(|&at| !named[at] && paths[at].strip_prefix(&prefix).is_some_and(|inside| matcher.is_match(inside))).collect();
            for &at in &starts {
                declared[owner[at] as usize].push(at);
            }
            roots.push((Root { from: Origin::Config, package: None, declared: format!("{}: {pattern}", entrypoint.directory), starts: 0 }, starts, true));
        }
    }
    // A package whose manifest offers nothing keeps the computed entries outside
    // the directories `entrypoints` names: the files its own code never imports
    // that are not tests; their walk stops at a test.
    let mut imported = vec![false; paths.len()];
    for (from, to) in out.iter().enumerate().filter(|&(from, _)| !named[from]) {
        for &to in to.iter().filter(|&&to| owner[to] == owner[from]) {
            imported[to] = true;
        }
    }
    let mut computed: Vec<Vec<usize>> = vec![Vec::new(); packages];
    for at in (0..paths.len()).filter(|&at| !named[at] && !imported[at] && !covered[at]) {
        let package = owner[at] as usize;
        if entries[package].is_empty() {
            computed[package].push(at);
        }
    }
    for (package, starts) in computed.iter().enumerate().filter(|(_, starts)| !starts.is_empty()) {
        roots.push((Root { from: Origin::Graph, package: Some(package as u32), declared: String::new(), starts: 0 }, starts.clone(), true));
    }
    let closure_roots = (0..packages)
        .map(|package| {
            let mut own = if entries[package].is_empty() { [&declared[package][..], &computed[package][..]].concat() } else { entries[package].clone() };
            own.sort_unstable();
            own.dedup();
            own
        })
        .collect();
    (roots, closure_roots)
}

/// Every counted file's role, and per package the files its runtime closure
/// starts at: the manifest's entries, else what `entrypoints` declares in it
/// and the computed ones outside the directories it names. `entries` is each
/// package's manifest entries, by position among `paths`; `named` says which
/// files are tests by their path. The roots are walked together by
/// [`walk`](crate::orient_map_walk::walk), and a declared or computed root
/// stops at a test.
pub(crate) fn roles(paths: &[String], owner: &[u32], out: &[Vec<usize>], named: &[bool], entries: &[Vec<usize>], entrypoints: &[Entrypoint]) -> (Roles, Vec<Vec<usize>>) {
    let files = paths.len();
    let (mut roots, closure_roots) = rooted(paths, owner, out, named, entries, entrypoints);
    let seeds: Vec<Vec<u32>> = roots
        .iter_mut()
        .map(|(root, starts, _)| {
            let mut seeds: Vec<u32> = starts.iter().map(|&at| at as u32).collect();
            seeds.sort_unstable();
            seeds.dedup();
            root.starts = seeds.len() as u32;
            seeds
        })
        .collect();
    // Per block, the bits of the roots that stop at a test.
    let stops: Vec<u64> = roots
        .chunks(BLOCK)
        .map(|block| block.iter().enumerate().filter(|(_, (.., stops))| *stops).fold(0, |bits, (bit, _)| bits | 1 << bit))
        .collect();
    let blocks = walk(files, &seeds, |at| out[at].iter().copied(), |first, to| if named[to] { !stops[first / BLOCK] } else { u64::MAX }, |first, _, reached| (first, reached.to_vec()));
    let mut reach: Vec<Vec<u32>> = vec![Vec::new(); files];
    for (first, reached) in blocks {
        for (at, mut bits) in reached {
            while bits != 0 {
                reach[at as usize].push((first + bits.trailing_zeros() as usize) as u32);
                bits &= bits - 1;
            }
        }
    }
    let production: Vec<bool> = reach.iter().map(|roots| !roots.is_empty()).collect();
    let mut supported = vec![false; files];
    let mut queue: Vec<usize> = (0..files).filter(|&at| named[at] && !production[at]).collect();
    while let Some(at) = queue.pop() {
        for &to in &out[at] {
            if !production[to] && !named[to] && !supported[to] {
                supported[to] = true;
                queue.push(to);
            }
        }
    }
    let role = (0..files)
        .map(|at| match (production[at], named[at], supported[at]) {
            (true, _, _) => Role::Production,
            (false, true, _) => Role::Test,
            (false, false, true) => Role::Support,
            (false, false, false) => Role::Loose,
        })
        .collect();
    (Roles { role, roots: roots.into_iter().map(|(root, ..)| root).collect(), reach }, closure_roots)
}

#[cfg(test)]
#[path = "orient_map_roles_tests.rs"]
mod tests;
