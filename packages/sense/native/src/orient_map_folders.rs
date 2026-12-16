//! Every package as its folders: the level of the code map below a package, so
//! a checkout whose files sit in a few large packages still has a shape.
//!
//! A folder stands for the files whose nearest listed folder it is, the rule a
//! package owns its files by, so a reader holding a path needs no list of files
//! to place it. A package starts as its own directory; the folder holding the
//! most files lists the folders below it, largest first, until there are
//! enough to look at or none left to open. What does not fit stays with the
//! folder it is in, which says how many below it are not listed.

// compass: variance-authority.reach.relations

use std::collections::{BTreeMap, BTreeSet, HashMap};

use napi_derive::napi;

use crate::orient_map_roles_ask::{counted, OrientRoleCount};

/// A package is opened until it lists this many folders.
const ENOUGH: usize = 24;
/// No package lists more, however many one folder holds.
const MOST: usize = 120;

/// One folder of a package, standing for the files no listed folder below it holds.
#[napi(object)]
pub struct OrientFolder {
    /// Its path below the package's directory, `''` for the package's own.
    pub folder: String,
    /// One more than the highest layer among the folders it takes, reading
    /// folders that import each other in a circle in their main direction.
    pub layer: u32,
    /// The folders of the same package it imports from, by position.
    pub takes: Vec<u32>,
    /// One count for each role, in the order `orient_roles` counts them.
    pub counts: Vec<OrientRoleCount>,
    /// The folders directly below it, with files, that are not listed.
    pub unlisted: u32,
}

#[napi(object)]
pub struct OrientPackageFolders {
    pub package: String,
    /// In code-unit order of path; none for a package with no counted file.
    pub folders: Vec<OrientFolder>,
}

/// Every package's folders with the files in each counted by role and the
/// imports between them, from the state kept beside the index at `index`, in
/// code-unit order of package. A file no package owns is in none.
/// `undefined` when no map with roles is kept there.
/// bound: one row per package, with at most 120 folders each
#[napi(catch_unwind)]
pub fn orient_package_folders(index: String) -> Option<Vec<OrientPackageFolders>> {
    let (_, state) = crate::orient_map_state::kept(&index)?;
    let graph = &state.graph;
    let mut files: Vec<Vec<usize>> = vec![Vec::new(); state.shown.len()];
    for (file, &owner) in graph.owner.iter().enumerate() {
        // A file no package owns stands at `NO_OWNER`, past the last row.
        if let Some(own) = files.get_mut(owner as usize) {
            own.push(file);
        }
    }
    let mut folder_of = vec![0u32; graph.paths.len()];
    Some(state.shown.iter().zip(files).enumerate().map(|(package, (named, own))| {
        let inside: Vec<&str> = own.iter().map(|&file| below(&named.directory, folder(&graph.paths[file]))).collect();
        let listed = listed(&inside);
        let at: HashMap<&str, usize> = listed.iter().enumerate().map(|(at, (path, _))| (*path, at)).collect();
        for (&file, path) in own.iter().zip(&inside) {
            folder_of[file] = nearest(&at, path) as u32;
        }
        let mut takes: Vec<BTreeMap<usize, u32>> = vec![BTreeMap::new(); listed.len()];
        let mut counts = vec![[0u32; 4]; listed.len()];
        for &file in &own {
            let from = folder_of[file] as usize;
            counts[from][graph.roles.role[file] as usize] += 1;
            let taken: BTreeSet<usize> = graph.out[file].iter().filter(|&&to| graph.owner[to] as usize == package).map(|&to| folder_of[to] as usize).collect();
            for to in taken.into_iter().filter(|&to| to != from) {
                *takes[from].entry(to).or_default() += 1;
            }
        }
        let layers = layered(&takes);
        let folders = listed.iter().zip(takes).zip(layers).zip(counts).map(|((((path, unlisted), takes), layer), counts)| OrientFolder {
            folder: (*path).to_owned(),
            layer,
            takes: takes.into_keys().map(|to| to as u32).collect(),
            counts: counted(&counts),
            unlisted: *unlisted,
        }).collect();
        OrientPackageFolders { package: named.name.clone(), folders }
    }).collect())
}

/// The layer of each node, given what it takes and by how many files.
///
/// The folders of one package commonly import each other in a circle, and one
/// layer for all of a circle says nothing. So the nodes are put in an order
/// that leaves few imports pointing back, and those are not read: what takes
/// nothing more goes last, what nothing more takes goes first, and in a circle
/// the one that takes most beyond what it is taken by goes first (Eades, Lin
/// and Smyth, 1993). Without a circle no import points back.
fn layered(takes: &[BTreeMap<usize, u32>]) -> Vec<u32> {
    let mut left: BTreeSet<usize> = (0..takes.len()).collect();
    let (mut first, mut last): (Vec<usize>, Vec<usize>) = (Vec::new(), Vec::new());
    while !left.is_empty() {
        let out = |at: usize| takes[at].iter().filter(|(to, _)| left.contains(to)).map(|(_, files)| i64::from(*files)).sum::<i64>();
        let taken = |at: usize| left.iter().filter_map(|&from| takes[from].get(&at)).map(|&files| i64::from(files)).sum::<i64>();
        let (at, end) = match left.iter().copied().find(|&at| out(at) == 0) {
            Some(at) => (at, true),
            // The first of equals, so the same folders get the same order.
            None => (left.iter().copied().min_by_key(|&at| if taken(at) == 0 { i64::MIN } else { taken(at) - out(at) }).expect("a node is left"), false),
        };
        left.remove(&at);
        if end { last.push(at) } else { first.push(at) }
    }
    let mut layers = vec![0; takes.len()];
    // A node not yet given a layer is one an import points back to.
    for at in last.into_iter().chain(first.into_iter().rev()) {
        layers[at] = 1 + takes[at].keys().map(|&to| layers[to]).max().unwrap_or(0);
    }
    layers
}

fn folder(path: &str) -> &str {
    path.rsplit_once('/').map_or("", |(folder, _)| folder)
}

/// `path` as read from `directory`, which holds it; the root is `''` or `.`.
fn below<'p>(directory: &str, path: &'p str) -> &'p str {
    if directory.is_empty() || directory == "." { path } else { path.strip_prefix(directory).map_or(path, |rest| rest.trim_start_matches('/')) }
}

/// The position of the folder in `at` nearest above `path`, itself included.
fn nearest(at: &HashMap<&str, usize>, mut path: &str) -> usize {
    loop {
        match at.get(path) {
            Some(&found) => return found,
            None if path.is_empty() => unreachable!("a package that owns files lists the folders they are in"),
            None => path = folder(path),
        }
    }
}

/// The folders to list for files in the folders `inside`, in code-unit order,
/// each with how many directly below it are not listed.
fn listed<'p>(inside: &[&'p str]) -> Vec<(&'p str, u32)> {
    // Every folder with a file anywhere below it: its own files, and all of them.
    let mut held: BTreeMap<&str, (usize, usize)> = BTreeMap::new();
    for &path in inside {
        held.entry(path).or_default().0 += 1;
        let mut up = path;
        loop {
            held.entry(up).or_default().1 += 1;
            if up.is_empty() { break }
            up = folder(up);
        }
    }
    let mut children: HashMap<&str, Vec<&str>> = HashMap::new();
    for &path in held.keys().filter(|path| !path.is_empty()) {
        children.entry(folder(path)).or_default().push(path);
    }
    let largest = |a: &&str, b: &&str| held[b].1.cmp(&held[a].1).then_with(|| crate::order::code_unit(a, b));
    let mut whole: Vec<&str> = held.contains_key("").then_some("").into_iter().collect();
    let mut opened: Vec<(&str, u32)> = Vec::new();
    while whole.len() + opened.len() < ENOUGH {
        let Some(at) = (0..whole.len()).filter(|&at| children.contains_key(whole[at])).min_by(|&a, &b| largest(&whole[a], &whole[b])) else { break };
        let open = whole.swap_remove(at);
        let mut below = children[open].clone();
        below.sort_by(largest);
        // Its own place is kept back, for the files left in it.
        let room = MOST - 1 - whole.len() - opened.len();
        let left = below.len().saturating_sub(room);
        below.truncate(room);
        if held[open].0 > 0 || left > 0 {
            opened.push((open, left as u32));
        }
        whole.extend(below);
    }
    opened.extend(whole.into_iter().map(|path| (path, children.get(path).map_or(0, |below| below.len() as u32))));
    opened.sort_by(|a, b| crate::order::code_unit(a.0, b.0));
    opened
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeMap;

    use super::{below, layered, listed, MOST};

    #[test]
    fn a_package_opens_past_the_folders_that_only_hold_others_and_keeps_one_with_files_of_its_own() {
        assert_eq!(listed(&["src/a", "src/a/deep", "src/b", "src/b"]), [("src/a", 0), ("src/a/deep", 0), ("src/b", 0)]);
        assert_eq!(listed(&["", "src"]), [("", 0), ("src", 0)]);
        assert_eq!(listed(&[]), []);
    }

    #[test]
    fn a_folder_of_too_many_lists_the_largest_and_keeps_the_rest_with_their_number() {
        let names: Vec<String> = (0..200).map(|at| format!("src/f{at:03}")).collect();
        let mut inside: Vec<&str> = names.iter().map(String::as_str).collect();
        // The last by name holds the most, so it is listed though it comes last.
        inside.push("src/f199");
        let listed = listed(&inside);
        assert_eq!(listed.len(), MOST);
        assert_eq!(listed[0], ("src", 81));
        assert!(listed.iter().any(|(path, _)| *path == "src/f199"));
    }

    #[test]
    fn a_folder_stands_above_what_it_takes_and_a_circle_is_read_in_its_main_direction() {
        let takes = |edges: &[&[(usize, u32)]]| edges.iter().map(|to| to.iter().copied().collect::<BTreeMap<_, _>>()).collect::<Vec<_>>();
        assert_eq!(layered(&takes(&[&[(1, 1), (2, 1)], &[(2, 1)], &[]])), [3, 2, 1]);
        // One file of the lowest imports the highest, which nine files import down from.
        assert_eq!(layered(&takes(&[&[(1, 9)], &[(2, 9)], &[(0, 1)]])), [3, 2, 1]);
        assert_eq!(layered(&[]), Vec::<u32>::new());
    }

    #[test]
    fn a_path_is_read_from_its_package_and_from_the_root_as_it_is() {
        assert_eq!(below("packages/a", "packages/a/src"), "src");
        assert_eq!(below("packages/a", "packages/a"), "");
        assert_eq!((below("", "src"), below(".", "src")), ("src", "src"));
    }
}
