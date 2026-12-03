//! Each package's table: what its own files add to the package graph, summed.
//!
//! A counted file adds rows to its package's table: on the tests' side, one
//! per other package it imports into (`tested`); otherwise itself as source,
//! one per package it takes from (`edges`), and one per name it takes from a
//! shipped file of another package (`uses`); and, either way, whether its
//! requests were read against its parse (`unread`). The tables are integers
//! keyed by package, so the steps over the whole package graph read the sums
//! of them (`Sums`), and an update derives again only the tables of the
//! packages whose files moved: a table that comes out the same stops the
//! update there. The fold derives every table the same way, so a table
//! derived again is the one a fresh fold derives.

// compass: variance-authority.reach.relations

use std::collections::{HashMap, HashSet};

use crate::orient_map_read::File;

/// One package's table, every list in code-unit order of what it is keyed by.
#[derive(Clone, Default, PartialEq, Eq, Debug)]
pub(crate) struct Table {
    /// Its counted files that are not the tests' side.
    pub(crate) source: u32,
    /// Its counted files whose requests could not be read against their parse.
    pub(crate) unread: u32,
    /// Each package its source files take from, with how many take from it.
    pub(crate) edges: Vec<(u32, u32)>,
    /// Each package its test files import into, with how many do.
    pub(crate) tested: Vec<(u32, u32)>,
    /// Each name its source files take from a shipped file of another
    /// package, with that package and how many of its files take it.
    pub(crate) uses: Vec<(u32, String, u32)>,
}

/// What a file's rows are read against: the counted files and their side,
/// and the packages by directory and by declared name.
pub(crate) struct Context<'c> {
    /// Every counted file, in code-unit order.
    pub(crate) paths: &'c [String],
    pub(crate) owner: &'c [u32],
    pub(crate) test: &'c [bool],
    /// Each package's directory, `''` at the root.
    pub(crate) directories: HashMap<&'c str, u32>,
    /// The package a bare specifier names, by the name its manifest declares.
    pub(crate) named: HashMap<&'c str, u32>,
}

impl Context<'_> {
    /// The counted file at `path`.
    pub(crate) fn counted(&self, path: &str) -> Option<usize> {
        self.paths.binary_search_by(|probe| crate::order::code_unit(probe, path)).ok()
    }

    /// Any path's package, tracked or not: its nearest named directory.
    pub(crate) fn owner_of(&self, path: &str) -> Option<u32> {
        let mut directory = crate::package_owners::parent(path);
        loop {
            if let Some(&owner) = self.directories.get(directory) {
                return Some(owner);
            }
            if directory.is_empty() {
                return None;
            }
            directory = crate::package_owners::parent(directory);
        }
    }
}

pub(crate) fn code(path: &str) -> bool {
    let extension = path.rsplit('/').next().and_then(|name| name.rsplit_once('.')).map_or("", |(_, extension)| extension);
    matches!(extension, "js" | "jsx" | "ts" | "tsx" | "cjs" | "mjs" | "cts" | "mts")
}

pub(crate) fn bare(value: &str) -> bool {
    !value.starts_with('.') && !value.starts_with('/')
}

/// The package a bare specifier names: its first segment, two when scoped.
pub(crate) fn package_of(value: &str) -> &str {
    let cut = if value.starts_with('@') { value.match_indices('/').nth(1) } else { value.match_indices('/').next() };
    cut.map_or(value, |(at, _)| &value[..at])
}

/// The table of package `a` over its counted files, each with its position.
pub(crate) fn table<'f>(a: u32, files: impl Iterator<Item = (usize, &'f File<'f>)>, context: &Context) -> Table {
    let mut table = Table::default();
    let (mut edges, mut tested): (HashMap<u32, u32>, HashMap<u32, u32>) = (HashMap::new(), HashMap::new());
    let mut uses: HashMap<(u32, &str), u32> = HashMap::new();
    for (at, file) in files {
        table.unread += u32::from(!file.parsed);
        let targets: Vec<Option<u32>> = file.requests.iter().map(|request| request.to.and_then(|to| context.owner_of(to))).collect();
        if context.test[at] {
            let mut seen: HashSet<u32> = HashSet::new();
            for &b in targets.iter().flatten() {
                if b != a && seen.insert(b) {
                    *tested.entry(b).or_default() += 1;
                }
            }
            continue;
        }
        table.source += 1;
        let mut taken: HashSet<u32> = HashSet::new();
        let mut names: HashSet<(u32, &str)> = HashSet::new();
        for (request, &target) in file.requests.iter().zip(&targets) {
            let b = target.or_else(|| request.value.filter(|value| bare(value)).and_then(|value| context.named.get(package_of(value)).copied()));
            let Some(b) = b else { continue };
            if b == a || request.to.is_some_and(|to| !code(to)) {
                continue;
            }
            taken.insert(b);
            // What a package is taken for is read from shipped code taking
            // shipped code, through a request that takes rather than republishes.
            let Some(provider) = request.to.and_then(|to| context.counted(to)) else { continue };
            if !code(file.path) || provider == at || context.test[provider] || request.republishes || context.owner[provider] != b {
                continue;
            }
            for &name in &request.names {
                if names.insert((b, name)) {
                    *uses.entry((b, name)).or_default() += 1;
                }
            }
        }
        for b in taken {
            *edges.entry(b).or_default() += 1;
        }
    }
    table.edges = edges.into_iter().collect();
    table.edges.sort_unstable();
    table.tested = tested.into_iter().collect();
    table.tested.sort_unstable();
    table.uses = uses.into_iter().map(|((b, name), files)| (b, name.to_owned(), files)).collect();
    table.uses.sort_unstable_by(|x, y| x.0.cmp(&y.0).then_with(|| crate::order::code_unit(&x.1, &y.1)));
    table
}

/// What the steps over the whole package graph read of the tables, summed.
pub(crate) struct Sums {
    pub(crate) edges: Vec<(u32, u32, u32)>,
    pub(crate) source: Vec<u32>,
    pub(crate) tested: Vec<u32>,
    pub(crate) head: Vec<Vec<String>>,
    pub(crate) unread: u32,
}

pub(crate) fn sums(tables: &[Table]) -> Sums {
    let n = tables.len();
    let mut tested = vec![0u32; n];
    let mut uses: HashMap<(u32, &str), (u32, u32)> = HashMap::new();
    let mut edges = Vec::new();
    for (a, table) in tables.iter().enumerate() {
        edges.extend(table.edges.iter().map(|&(b, files)| (a as u32, b, files)));
        for &(b, files) in &table.tested {
            tested[b as usize] += files;
        }
        for (b, name, files) in &table.uses {
            let entry = uses.entry((*b, name.as_str())).or_default();
            entry.0 += files;
            entry.1 += 1;
        }
    }
    Sums {
        edges,
        source: tables.iter().map(|table| table.source).collect(),
        tested,
        head: heads(n, uses),
        unread: tables.iter().map(|table| table.unread).sum(),
    }
}

/// A package's head: the names taken more than an equal share would give
/// them, or all of them when it is taken evenly; the first four. Each name
/// carries the files that take it and the packages they are in.
fn heads(n: usize, uses: HashMap<(u32, &str), (u32, u32)>) -> Vec<Vec<String>> {
    let mut by: Vec<Vec<(&str, u32, u32)>> = vec![Vec::new(); n];
    for ((b, name), (files, packages)) in uses {
        by[b as usize].push((name, files, packages));
    }
    by.into_iter()
        .map(|mut names| {
            names.sort_by(|x, y| y.1.cmp(&x.1).then(y.2.cmp(&x.2)).then_with(|| crate::order::code_unit(x.0, y.0)));
            let total: u64 = names.iter().map(|name| name.1 as u64).sum();
            let count = names.len() as u64;
            let over: Vec<&str> = names.iter().filter(|name| name.1 as u64 * count > total).map(|name| name.0).collect();
            let head = if over.is_empty() { names.iter().map(|name| name.0).collect() } else { over };
            head.into_iter().take(4).map(str::to_owned).collect()
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::{code, package_of};

    #[test]
    fn code_is_a_script_extension() {
        assert!(code("a/b.tsx") && code("x.mjs") && !code("a.json") && !code("a.d/readme"));
    }

    #[test]
    fn a_bare_specifier_names_its_package() {
        assert_eq!(package_of("@kbn/core/server"), "@kbn/core");
        assert_eq!(package_of("lodash/get"), "lodash");
        assert_eq!(package_of("react"), "react");
    }
}
