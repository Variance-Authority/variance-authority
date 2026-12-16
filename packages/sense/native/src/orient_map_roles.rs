//! What each counted file is for: production, test, support, or a loose end.
//!
//! The roles are walks over the import graph from roots, and a root is a
//! declaration, never a framework's convention: a package manifest's entries
//! (`manifest`), a pattern the root config's `entrypoints` declares under a
//! directory (`config`), or, for a package whose manifest offers nothing and
//! outside every directory `entrypoints` names, the files of it its own code
//! never imports (`graph`, computed). Production is what a root
//! reaches. Test is a test by its path that no root reaches; a declared file is
//! one only by its own name or a test tool's folder, not by a folder called
//! `e2e`. Support is what tests reach and no root does. A loose end is what
//! neither reaches: it is settled by declaring its root in `entrypoints`, or by
//! deleting it.

// compass: variance-authority.reach.relations

use crate::entrypoints::{starts, Entrypoint};
use crate::orient_map_read::{ByPath, Named};
use crate::orient_map_walk::{walk, BLOCK};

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

/// `named`, less the files a declaration matches that only a folder's name
/// calls tests; `None` when nothing is declared.
fn declared_over(paths: &[String], named: &[bool], matched: &[Vec<Vec<usize>>]) -> Option<Vec<bool>> {
    if matched.is_empty() {
        return None;
    }
    let by_path = ByPath::new();
    let mut named = named.to_vec();
    for &at in matched.iter().flatten().flatten() {
        named[at] = named[at] && by_path.surely(&paths[at]);
    }
    Some(named)
}

/// The roots, each with the files it starts at and whether its walk stops at a
/// test, and the files `entrypoints` declares in each package; `matched` is what each pattern of each matches.
fn rooted(paths: &[String], owner: &[u32], out: &[Vec<usize>], named: &[bool], entries: &[Vec<usize>], entrypoints: &[Entrypoint], matched: Vec<Vec<Vec<usize>>>) -> (Vec<(Root, Vec<usize>, bool)>, Vec<Vec<usize>>) {
    let mut roots: Vec<(Root, Vec<usize>, bool)> = Vec::new();
    let packages = entries.len();
    for (package, entry) in entries.iter().enumerate().filter(|(_, entry)| !entry.is_empty()) {
        roots.push((Root { from: Origin::Manifest, package: Some(package as u32), declared: String::new(), starts: 0 }, entry.clone(), false));
    }
    let mut declared: Vec<Vec<usize>> = vec![Vec::new(); packages];
    // A directory `entrypoints` names starts only where its patterns say, as `coverage --from` reads it.
    let mut covered = vec![false; paths.len()];
    for (entrypoint, matched) in entrypoints.iter().zip(matched) {
        let prefix = if entrypoint.directory.is_empty() { String::new() } else { format!("{}/", entrypoint.directory) };
        for (at, path) in paths.iter().enumerate() {
            covered[at] |= path.starts_with(&prefix);
        }
        for (pattern, matched) in entrypoint.patterns.iter().zip(matched) {
            // What is still a test here says so itself (`declared_over`): a declaration names where code starts, not what tests it.
            let starts: Vec<usize> = matched.into_iter().filter(|&at| !named[at]).collect();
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
/// files are tests by their path, before what is declared. The roots are walked together by
/// [`walk`](crate::orient_map_walk::walk), and a declared or computed root
/// stops at a test.
pub(crate) fn roles(paths: &[String], owner: &[u32], out: &[Vec<usize>], named: &[bool], entries: &[Vec<usize>], entrypoints: &[Entrypoint]) -> (Roles, Vec<Vec<usize>>) {
    let files = paths.len();
    let matched: Vec<Vec<Vec<usize>>> = entrypoints.iter().map(|one| starts(&one.directory, &one.patterns, paths)).collect();
    let declared = declared_over(paths, named, &matched);
    let named = declared.as_deref().unwrap_or(named);
    let (mut roots, closure_roots) = rooted(paths, owner, out, named, entries, entrypoints, matched);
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
    // Support is what the tests no root reaches lead to, short of a test or
    // production: one more root for the same walk.
    let tests: Vec<Vec<u32>> = vec![(0..files).filter(|&at| named[at] && !production[at]).map(|at| at as u32).collect()];
    let mut supported = vec![false; files];
    for reached in walk(files, &tests, |at| out[at].iter().copied(), |_, to| if production[to] || named[to] { 0 } else { u64::MAX }, |_, _, reached| reached.iter().map(|&(at, _)| at as usize).collect::<Vec<_>>()) {
        for at in reached.into_iter().filter(|&at| !named[at]) {
            supported[at] = true;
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
