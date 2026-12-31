//! The packages an update reads from the manifests that moved, rather than
//! from every manifest: a manifest added, removed, or naming or offering
//! other than it did, moves the packages themselves.
//!
//! The packages are numbered again as the fold numbers them, and the graph's
//! owners, tables and entries move to the new numbers. What a moved package
//! can change is read again as a moved file (`orient_map_part.rs`): every
//! path git lists under a package that came or went, whose package may be
//! another now; every file whose record imports a path there, whose target's
//! package may be; and every file whose parse requests a name that came or
//! went, which a bare specifier the index left unresolved is answered by.
//! The last two are found through the index's dictionaries, which are in
//! code-unit order, so a directory or a name is one run of ids.

// compass: variance-authority.reach.relations

use std::collections::{HashMap, HashSet};
use std::ops::Range;
use std::path::Path;

use super::*;
use super::part::Refused;
use crate::order::code_unit;
use crate::orient_map_read::ByPath;
use crate::orient_map_state::State;
use crate::orient_map_tables::Table;
use crate::package_owners::{nearest, parent, Package, NO_OWNER};

/// What the manifests that moved did to the packages.
pub(super) struct Redeclared {
    /// Whether what a package declares it takes moved.
    pub(super) declared: bool,
    /// When the packages themselves moved, what the update reads again.
    pub(super) packages: Option<Repackaged>,
}

pub(super) struct Repackaged {
    /// Paths whose package, or the package a request of theirs lands in,
    /// may have moved: each is counted and read again as a moved file.
    pub(super) paths: Vec<String>,
    /// Packages, at their positions now, that lost a file to another.
    pub(super) left: Vec<u32>,
    /// The directories of the packages that came or went, or offer other
    /// than they did: what each package's entries resolve to may move under them.
    pub(super) offering: Vec<String>,
}

/// Read the package of each directory a manifest moved in, `(path, listed
/// now)`, again; renumber the packages when one came, went, or names or
/// offers other than it did.
pub(super) fn redeclare(state: &mut State, root: &str, layers: &[Layer], snapshot: &Listed, changed: &[(String, bool)]) -> Result<Redeclared, Refused> {
    let position: HashMap<String, usize> = state.manifests.iter().enumerate().map(|(at, package)| (package.directory.clone(), at)).collect();
    let mut kept: Vec<Option<Package>> = std::mem::take(&mut state.manifests).into_iter().map(Some).collect();
    let (mut came, mut directories, mut names) = (Vec::new(), Vec::new(), HashSet::new());
    let (mut declared, mut offering) = (false, Vec::new());
    let mut asked = HashSet::new();
    for directory in changed.iter().map(|(path, _)| parent(path)).filter(|directory| asked.insert(*directory)) {
        let mut named = Vec::new();
        for manifest in crate::package_owners::manifests_in(directory).filter(|manifest| snapshot.lists(manifest)) {
            named.extend(crate::package_owners::package(Path::new(root), &manifest, &std::fs::read(Path::new(root).join(&manifest)).map_err(|_| Refused::Unread)?));
        }
        let read = crate::package_owners::per_directory(named).into_iter().next();
        match (position.get(directory), read) {
            (None, None) => {}
            (None, Some(read)) => {
                directories.push(directory.to_owned());
                names.insert(read.name.clone());
                came.push(read);
            }
            (Some(&at), None) => {
                directories.push(directory.to_owned());
                names.insert(kept[at].take().expect("each package once").name);
            }
            (Some(&at), Some(read)) => {
                let was = kept[at].as_mut().expect("each package once");
                if read.name != was.name {
                    names.insert(read.name.clone());
                    names.insert(std::mem::take(&mut was.name));
                }
                if read.offers != was.offers {
                    offering.push(directory.to_owned());
                }
                declared |= read.depends != was.depends || read.develops != was.develops;
                *was = read;
            }
        }
    }
    if directories.is_empty() && names.is_empty() && offering.is_empty() {
        state.manifests = kept.into_iter().map(|package| package.expect("no package went")).collect();
        return Ok(Redeclared { declared, packages: None });
    }
    offering.extend(directories.iter().cloned());
    let left = renumber(state, kept, came, &directories);
    let mut paths: Vec<String> = Vec::new();
    for directory in &directories {
        let under = under(directory);
        paths.extend(snapshot.paths.iter().filter(|path| path.starts_with(&under)).cloned());
    }
    paths.extend(importing(layers, &directories));
    paths.extend(naming(layers, &names));
    paths.sort_unstable_by(|a, b| code_unit(a, b));
    paths.dedup();
    Ok(Redeclared { declared: true, packages: Some(Repackaged { paths, left, offering }) })
}

/// `directory` as the prefix of every path under it; `''` at the root.
fn under(directory: &str) -> String {
    if directory.is_empty() { String::new() } else { format!("{directory}/") }
}

/// Number the packages `kept` at their old positions and those that `came`
/// as the fold numbers them, and move the graph to the new numbers. A file
/// under one of `directories` takes its nearest package now, or none, which
/// the recount drops. Returns the packages that lost a file to another.
fn renumber(state: &mut State, kept: Vec<Option<Package>>, came: Vec<Package>, directories: &[String]) -> Vec<u32> {
    let mut all: Vec<(Option<usize>, Package)> =
        kept.into_iter().enumerate().filter_map(|(at, package)| package.map(|package| (Some(at), package))).chain(came.into_iter().map(|package| (None, package))).collect();
    all.sort_by(|a, b| code_unit(&a.1.directory, &b.1.directory));
    let (old, packages): (Vec<Option<usize>>, Vec<Package>) = all.into_iter().unzip();
    let (_, shown) = crate::package_owners::shown(&packages);
    let by_name = crate::orient_map_inputs::by_name(&shown);
    let mut to: Vec<Option<u32>> = vec![None; state.tables.len()];
    for (now, &at) in by_name.iter().enumerate() {
        if let Some(was) = old[at as usize] {
            to[was] = Some(now as u32);
        }
    }
    (state.manifests, state.shown) = crate::orient_map_inputs::numbered(packages, &shown, &by_name);

    let n = state.manifests.len();
    let moved = |b: &u32| to[*b as usize];
    let mut tables = vec![Table::default(); n];
    let mut entries = vec![Vec::new(); n];
    let mut unfollowed = vec![false; n];
    for (was, table) in std::mem::take(&mut state.tables).into_iter().enumerate() {
        let Some(now) = to[was] else { continue };
        let mut edges: Vec<(u32, u32)> = table.edges.iter().filter_map(|(b, files)| Some((moved(b)?, *files))).collect();
        let mut tested: Vec<(u32, u32)> = table.tested.iter().filter_map(|(b, files)| Some((moved(b)?, *files))).collect();
        let mut uses: Vec<(u32, String, u32)> = table.uses.into_iter().filter_map(|(b, name, files)| Some((moved(&b)?, name, files))).collect();
        edges.sort_unstable();
        tested.sort_unstable();
        uses.sort_unstable_by(|x, y| x.0.cmp(&y.0).then_with(|| code_unit(&x.1, &y.1)));
        tables[now as usize] = Table { source: table.source, unread: table.unread, edges, tested, uses };
        entries[now as usize] = std::mem::take(&mut state.graph.entries[was]);
        unfollowed[now as usize] = state.graph.unfollowed[was];
    }
    state.tables = tables;

    let directory_of: HashMap<&str, u32> = state.manifests.iter().enumerate().map(|(at, package)| (package.directory.as_str(), at as u32)).collect();
    let prefixes: Vec<String> = directories.iter().map(|directory| under(directory)).collect();
    let by_path = ByPath::new();
    let mut left: HashSet<u32> = HashSet::new();
    let graph = &mut state.graph;
    for at in 0..graph.paths.len() {
        let path = &graph.paths[at];
        let was = moved(&graph.owner[at]);
        let now = if prefixes.iter().any(|prefix| path.starts_with(prefix.as_str())) { nearest(&directory_of, path) } else { was };
        graph.owner[at] = now.unwrap_or(NO_OWNER);
        if now == was {
            continue;
        }
        left.extend(was);
        if let Some(now) = now {
            graph.named[at] = by_path.named(path, &state.manifests[now as usize].directory);
        }
    }
    graph.entries = entries;
    graph.unfollowed = unfollowed;
    graph.closures = vec![Default::default(); n];
    let mut left: Vec<u32> = left.into_iter().collect();
    left.sort_unstable();
    left
}

/// Every file whose record, in any layer, imports a path under one of `directories`.
fn importing(layers: &[Layer], directories: &[String]) -> Vec<String> {
    directories.iter().flat_map(|directory| crate::chain_lookup::importers_under(layers, &under(directory))).map(str::to_owned).collect()
}

/// Every file whose record, in any layer, has a parse that requests one of
/// `names` or a path inside it: what a bare specifier of it is answered by.
fn naming(layers: &[Layer], names: &HashSet<String>) -> Vec<String> {
    if names.is_empty() {
        return Vec::new();
    }
    let mut digests: HashSet<&str> = HashSet::new();
    for layer in layers {
        let (stored, parses) = (&layer.stored, &layer.parses);
        let runs: Vec<Range<u32>> = names
            .iter()
            .flat_map(|name| [stored.id_of(name).map_or(0..0, |id| id..id + 1), stored.ids_starting(&format!("{name}/"))])
            .filter(|ids| !ids.is_empty())
            .collect();
        if runs.is_empty() {
            continue;
        }
        let rows = parses.key.len();
        for request in 0..parses.request_value.len() {
            let value = parses.request_value.at(request);
            if runs.iter().any(|ids| ids.contains(&value)) {
                let row = crate::stored::partition(rows, |row| parses.requests.at(row + 1) as usize <= request);
                digests.insert(stored.text(parses.key.at(row)));
            }
        }
    }
    let mut files = Vec::new();
    for (at, layer) in layers.iter().enumerate().filter(|_| !digests.is_empty()) {
        let (stored, records) = (&layer.stored, &layer.records);
        let ids: HashSet<u32> = digests.iter().filter_map(|digest| stored.id_of(digest)).collect();
        let rows = (0..records.file.len()).filter(|&row| ids.contains(&records.digest.at(row)) && crate::chain_lookup::newest(layers, (at, row)));
        files.extend(rows.map(|row| stored.text(records.file.at(row)).to_owned()));
    }
    files
}
