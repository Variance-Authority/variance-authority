//! Which files the code map counts after an update, when a file was added to
//! a package or deleted from one: the graph the last fold left
//! (`orient_map_state.rs`) is numbered again around the files that came and
//! went, rather than folded.
//!
//! A counted file is one the chain holds a record of, git lists, a package
//! owns, and git does not mark output (`counted_in` in `orient_map_inputs.rs`,
//! `finish` in `orient_map_read.rs`). Each moved file is asked the first three
//! again, by the fold's own rule, over the packages as they stand now
//! (`orient_map_packages.rs` moved them first when a manifest did). Only a file
//! new to both is asked git whether it is output; a file whose marks moved
//! because git began tracking it is not, and the keep before this update
//! decides it (left open in #2034).
//! A file whose record imports one that came or went is read again, since
//! whether its target is counted moved: the index names those
//! (`chain_lookup::importers`). And where a manifest offers files, the entries
//! are resolved again over the files counted now, as the fold resolves them,
//! with what that resolution read noted for the next keep.

// compass: variance-authority.reach.relations

use std::collections::{HashMap, HashSet};

use rayon::prelude::*;

use super::*;
use super::part::Refused;
use crate::order::{code_unit, index_of};
use crate::orient_map_inputs::{counted_in, Inputs, Notes};
use crate::orient_map_read::{kept_entries, ByPath};
use crate::orient_map_state::State;
use crate::package_owners::{nearest, NO_OWNER};

/// How the counted files moved.
pub(super) struct Recounted {
    /// Files counted now that were not, at their positions now.
    pub(super) added: Vec<usize>,
    /// The packages of the files counted before that are not now.
    pub(super) emptied: Vec<u32>,
    /// Whether a file no longer counted was shipped or a catalog showed it.
    pub(super) listed: bool,
    /// Counted files whose records import a file that came or went.
    pub(super) importers: Vec<usize>,
    /// Whether the counted files or a package's entries moved.
    pub(super) moved: bool,
    /// What the entries were resolved from again, when they were.
    pub(super) resolved: Option<Option<Inputs>>,
}

/// What the fold would resolve the entries with, and the inputs it noted.
pub(super) struct Resolving<'a> {
    pub(super) tsconfig: &'a Tsconfig,
    pub(super) unmarked: bool,
    pub(super) kept: Option<&'a Inputs>,
    /// The packages, by directory, whose entries read something that moved
    /// since the kept inputs were noted: git's listing answers one of their
    /// questions otherwise now, or a file they read off the disk changed.
    /// Their entries are resolved again and their reads noted anew.
    pub(super) again: &'a [String],
}

/// Count the moved files again and number the graph around those that came
/// or went; `None` when every moved file stays as counted as it was, unless
/// the packages moved (`repackaged`, the directories of those that came or
/// went or whose offers moved), when the entries are resolved again and every
/// walk runs whatever the count did.
pub(super) fn recount(state: &mut State, root: &str, layers: &[Layer], snapshot: &Listed, moved: &[String], resolving: Resolving, repackaged: Option<&[String]>) -> Result<Option<Recounted>, Refused> {
    let (mut removed, mut unmade, mut asked) = (Vec::new(), Vec::new(), Vec::new());
    {
        let directories = directories_of(&state.manifests);
        for path in moved {
            let listed = snapshot.lists(path).then(|| nearest(&directories, path).unwrap_or(NO_OWNER));
            let counted = counted_in(listed, crate::chain_lookup::record(layers, path).is_some());
            if let Some(at) = state.graph.file_index(path) {
                if counted.is_none() {
                    removed.push(at);
                }
            } else if let Some(at) = index_of(&state.made, path) {
                if counted.is_none() {
                    unmade.push(at);
                }
            } else if let Some(owner) = counted {
                asked.push((path.as_str(), owner));
            }
        }
    }
    if removed.is_empty() && unmade.is_empty() && asked.is_empty() && repackaged.is_none() && resolving.again.is_empty() {
        return Ok(None);
    }
    let paths: Vec<&str> = asked.iter().map(|&(path, _)| path).collect();
    let marked = if resolving.unmarked || asked.is_empty() { HashSet::new() } else { marked(root, &paths).ok_or(Refused::Unmarked)? };
    let added: Vec<(String, u32)> = asked.iter().filter(|(path, _)| !marked.contains(*path)).map(|&(path, owner)| (path.to_owned(), owner)).collect();
    let made_moved = !unmade.is_empty() || added.len() != asked.len();
    // Every path whose count moved, for the packages whose entries may resolve to it.
    let mut touched: Vec<String> = unmade.iter().map(|&at| state.made[at].clone()).chain(marked.iter().cloned()).collect();
    unmade.sort_unstable();
    for at in unmade.into_iter().rev() {
        state.made.remove(at);
    }
    state.made.extend(marked);
    state.made.sort_unstable_by(|a, b| code_unit(a, b));

    let came_or_went: Vec<String> = removed.iter().map(|&at| state.graph.paths[at].clone()).chain(added.iter().map(|(path, _)| path.clone())).collect();
    touched.extend(came_or_went.iter().cloned());
    let by_path = ByPath::new();
    let (emptied, listed) = renumber(state, &removed, &added, &by_path);
    let graph = &state.graph;
    let mut importers: Vec<usize> = came_or_went
        .par_iter()
        .flat_map_iter(|path| crate::chain_lookup::importers(layers, path).into_iter().map(|(file, _)| file))
        .filter_map(|file| graph.file_index(file))
        .collect();
    importers.sort_unstable();
    importers.dedup();
    let added: Vec<usize> = added.iter().filter_map(|(path, _)| graph.file_index(path)).collect();

    // Resolved when a package offers an entry, what the last resolve read moved, or a package came or went, so the reads noted are each package's now: none offering asks nothing, as the fold does.
    let resolves = !resolving.again.is_empty() || repackaged.is_some_and(|directories| !directories.is_empty()) || state.manifests.iter().any(|package| !package.offers.is_empty());
    let resolved = resolves.then(|| resolve(state, root, snapshot, &resolving, &by_path, &touched, repackaged.unwrap_or_default()));
    let mut entries_moved = false;
    match &resolved {
        Some(Some((entries, unfollowed, _))) => {
            entries_moved = *entries != state.graph.entries || *unfollowed != state.graph.unfollowed;
            state.graph.entries.clone_from(entries);
            state.graph.unfollowed.clone_from(unfollowed);
        }
        None if repackaged.is_some() => {
            state.graph.entries = vec![Vec::new(); state.manifests.len()];
            state.graph.unfollowed = vec![false; state.manifests.len()];
        }
        _ => {}
    }
    Ok(Some(Recounted {
        moved: !came_or_went.is_empty() || entries_moved || made_moved || repackaged.is_some(),
        added,
        emptied,
        listed,
        importers,
        resolved: resolved.flatten().map(|(_, _, inputs)| inputs),
    }))
}

/// The files git tracks and marks generated or vendored, NUL-separated, as
/// `ls-files` answers; of `paths` alone when given, else of every file. A
/// file git does not track is not marked, whatever its attributes say.
pub(super) fn marks(root: &str, paths: Option<&[&str]>) -> Option<Vec<u8>> {
    const ATTRIBUTES: [&str; 2] = ["linguist-generated", "linguist-vendored"];
    let Some(paths) = paths else {
        return crate::git::git(root, &["ls-files", "-z", ":(attr:linguist-generated)", ":(attr:linguist-vendored)"], None);
    };
    // An attribute pathspec costs git a lookup per indexed file per spec, so
    // paths are asked of `check-attr`, and git is asked which marked ones it tracks.
    let answered = crate::git::check_attr(std::path::Path::new(root), paths, ATTRIBUTES)?;
    let set: Vec<&str> = paths.iter().zip(&answered).filter(|(_, values)| values.iter().any(|value| value == "set")).map(|(path, _)| *path).collect();
    let mut marked = Vec::new();
    for chunk in set.chunks(512) {
        let specs: Vec<String> = chunk.iter().map(|path| format!(":(literal){path}")).collect();
        let mut args = vec!["ls-files", "-z", "--"];
        args.extend(specs.iter().map(String::as_str));
        marked.extend(crate::git::git(root, &args, None)?);
    }
    Some(marked)
}

/// Which of `paths` git marks generated or vendored, asked as the fold asks
/// it of every file (`marks`), of these paths alone.
fn marked(root: &str, paths: &[&str]) -> Option<HashSet<String>> {
    let listed = marks(root, Some(paths))?;
    Some(listed.split(|&byte| byte == 0).filter(|path| !path.is_empty()).map(|path| String::from_utf8_lossy(path).into_owned()).collect())
}

/// Number the graph again with the files at `removed` gone and `added` in
/// place, each at its code-unit position in the package it was counted in. A node past the counted files is a
/// leaf, and keeps its number past the new count; what an added file and an
/// importer read is the caller's to read. Returns the packages that lost a
/// file, and whether a file gone was shipped or catalogued.
fn renumber(state: &mut State, removed: &[usize], added: &[(String, u32)], by_path: &ByPath) -> (Vec<u32>, bool) {
    let graph = &mut state.graph;
    let gone: HashSet<usize> = removed.iter().copied().collect();
    let catalogued: HashSet<usize> = graph.catalogued.iter().copied().collect();
    let emptied: Vec<u32> = removed.iter().map(|&at| graph.owner[at]).filter(|&owner| owner != NO_OWNER).collect();
    let listed = removed.iter().any(|&at| !graph.test[at] || catalogued.contains(&at));
    let old = graph.paths.len();
    let mut paths: Vec<String> = graph.paths.iter().enumerate().filter(|(at, _)| !gone.contains(at)).map(|(_, path)| path.clone()).chain(added.iter().map(|(path, _)| path.clone())).collect();
    paths.sort_unstable_by(|a, b| code_unit(a, b));
    let counted = paths.len();
    let remap: Vec<Option<usize>> =
        graph.paths.iter().enumerate().map(|(at, path)| (!gone.contains(&at)).then(|| index_of(&paths, path)).flatten()).collect();
    let node = |n: u32| if (n as usize) < old { remap[n as usize].map(|to| to as u32) } else { Some(n - old as u32 + counted as u32) };
    let position = |at: &usize| remap[*at];

    let mut owner = vec![0; counted];
    let mut lines = vec![None; counted];
    let (mut parsed, mut named, mut test) = (vec![false; counted], vec![false; counted], vec![false; counted]);
    let (mut out, mut loads) = (vec![Vec::new(); counted], vec![Vec::new(); counted]);
    for (at, to) in remap.iter().enumerate() {
        let Some(to) = *to else { continue };
        (owner[to], lines[to], parsed[to], named[to], test[to]) = (graph.owner[at], graph.lines[at], graph.parsed[at], graph.named[at], graph.test[at]);
        out[to] = graph.out[at].iter().filter_map(position).collect();
        loads[to] = graph.loads[at].iter().filter_map(|&n| node(n)).collect();
    }
    for (path, package) in added {
        let at = index_of(&paths, path).expect("an added file is among the counted");
        owner[at] = *package;
        named[at] = by_path.named(path, &state.manifests[owner[at] as usize].directory);
    }
    let entries = graph.entries.iter().map(|entries| entries.iter().filter_map(position).collect()).collect();
    let roots = graph.roots.iter().filter_map(position).collect();
    let catalogued = graph.catalogued.iter().filter_map(position).collect();
    let graph = &mut state.graph;
    (graph.paths, graph.owner, graph.lines, graph.parsed, graph.named, graph.test) = (paths, owner, lines, parsed, named, test);
    (graph.out, graph.loads, graph.entries, graph.roots, graph.catalogued) = (out, loads, entries, roots, catalogued);
    (emptied, listed)
}

/// Each package's directory, `''` at the root, by its position.
fn directories_of(manifests: &[crate::package_owners::Package]) -> HashMap<&str, u32> {
    manifests.iter().enumerate().map(|(at, package)| (package.directory.as_str(), at as u32)).collect()
}

/// Each package's entries over the files counted now, resolved as the fold
/// resolves them (`declared` in `orient_map_entries.rs`, over the counted
/// files and the ones git marks output, then those dropped), and the inputs
/// the fold would note: `None` where it would vouch for none. Only a package
/// whose entries may have moved is resolved again: one whose reads moved
/// (`resolving.again`), one the kept inputs hold no reads of, the owner of a
/// path in `touched`, whose count moved, and, for a directory in
/// `repackaged`, where a package came, went or moved its offers, the package
/// there and the nearest one above it: a file changes owner only between
/// those two. Every
/// other package resolves to what it did, since a file it does not hold is
/// never its entry and its reads stand; it keeps its entries and its reads.
/// `None` when no package is resolved again and none went.
fn resolve(state: &State, root: &str, snapshot: &Listed, resolving: &Resolving, by_path: &ByPath, touched: &[String], repackaged: &[String]) -> Option<(Vec<Vec<usize>>, Vec<bool>, Option<Inputs>)> {
    let kept_reads: HashMap<&str, &crate::orient_map_inputs::Reads> =
        resolving.kept.and_then(|kept| kept.packages.as_ref()).map(|packages| packages.iter().map(|reads| (reads.directory.as_str(), reads)).collect()).unwrap_or_default();
    let directories = directories_of(&state.manifests);
    let holding: HashSet<u32> = touched
        .iter()
        .filter_map(|path| nearest(&directories, path))
        .chain(repackaged.iter().flat_map(|directory| [directories.get(directory.as_str()).copied(), nearest(&directories, directory)]).flatten())
        .collect();
    let again: HashSet<&str> = resolving.again.iter().map(String::as_str).collect();
    let wanted: Vec<bool> = state.manifests.iter().enumerate().map(|(at, package)| {
        let directory = package.directory.as_str();
        again.contains(directory) || holding.contains(&(at as u32)) || !kept_reads.contains_key(directory)
    }).collect();
    // Every package has its reads kept, so a package the kept reads hold and the manifests do not went: they are noted again without it.
    if !wanted.contains(&true) && kept_reads.len() == state.manifests.len() { return None }

    let graph = &state.graph;
    let mut all: Vec<&str> = graph.paths.iter().chain(&state.made).map(String::as_str).collect();
    all.sort_unstable_by(|a, b| code_unit(a, b));
    let counted: HashMap<&str, usize> = all.iter().enumerate().map(|(at, path)| (*path, at)).collect();
    let owner: Vec<u32> = all.iter().map(|path| graph.file_index(path).map_or_else(|| nearest(&directories, path).expect("a file git marks output is held only where a package owns it"), |at| graph.owner[at])).collect();
    let kept: Vec<bool> = all.iter().map(|path| graph.file_index(path).is_some()).collect();

    let checkout = crate::resolve::checkout_root(std::path::Path::new(root));
    let notes = Notes::new(&checkout, true, Some(Arc::clone(&snapshot.files)), resolving.tsconfig.clone());
    let attributes = notes.attributes(root);
    let packages: Vec<&crate::package_owners::Package> = state.manifests.iter().collect();
    let declared = crate::orient_map_entries::declared(root, &packages, &counted, &owner, &notes, |at| wanted[at]);
    let (mut resolved, mut unfollowed, mut reads) = (Vec::new(), Vec::new(), Vec::new());
    for (at, declared) in declared.into_iter().enumerate() {
        unfollowed.push(declared.as_ref().map_or_else(|| graph.unfollowed[at], |declared| declared.unfollowed));
        let (entries, read) = declared.map_or((Vec::new(), None), |declared| (declared.entries, declared.reads));
        resolved.push(entries);
        reads.push(read);
    }
    let mut entries = kept_entries(resolved, &kept, &state.shown, by_path);
    for (at, entry) in entries.iter_mut().enumerate().filter(|&(at, _)| !wanted[at]) {
        entry.clone_from(&graph.entries[at]);
    }
    let packages = state.manifests.iter().zip(reads).map(|(package, reads)| reads.or_else(|| kept_reads.get(package.directory.as_str()).map(|&reads| reads.clone()))).collect::<Option<Vec<_>>>();
    let inputs = resolving.kept.zip(packages).and_then(|(kept, packages)| notes.inputs(attributes.filter(|_| !resolving.unmarked), kept.env.clone(), kept.tsconfig.clone(), &kept.entrypoints, packages));
    Some((entries, unfollowed, inputs))
}
