//! The package layers and the cycles of files the checkout would have without
//! the imports a question names, for `variance layers --without`.
//!
//! The files that hold those imports are read again with the imports left out,
//! and put back into the kept state the way an update puts back a file that
//! moved (`orient_map_part.rs`). So the answer is the map the index would give
//! once the imports are gone, and nothing is written.

// compass: variance-authority.reach.relations

use std::collections::{HashMap, HashSet};

use rayon::prelude::*;

use super::*;
use crate::orient_map_cycles::{cycles_of, OrientFileCycle, CLOSED_BY};
use crate::orient_map_layers::OrientPackageLayer;
use crate::orient_map_read::{context, file, File, Request};
use crate::orient_map_state::State;
use crate::orient_map_tables::Context;

/// One import a question leaves out: each end a package as the map shows it,
/// or a counted file.
#[napi(object)]
pub struct OrientCut {
    pub from: String,
    pub to: String,
}

/// What a cut named in the checkout.
#[napi(object)]
pub struct OrientCutFound {
    /// The end that is neither a package nor a counted file.
    pub unknown: Option<String>,
    /// The package `from` is, or is in; absent when an end is unknown.
    pub package: Option<String>,
    /// The package `to` is, or is in; absent when an end is unknown.
    pub taken: Option<String>,
    /// How many files hold the import; 0 when there is none to leave out.
    pub files: u32,
}

/// A cycle of files that holds both ends of an import left out.
#[napi(object)]
pub struct OrientCutCycle {
    /// As `OrientFileCycle` says it.
    pub closed_by: String,
    /// The files in it now, and the first `most` of them.
    pub count: u32,
    pub files: Vec<String>,
    /// How many cycles those files would still form, and the first `limit` of
    /// them: the cycle itself when it stands, and every cycle inside it when
    /// it does not.
    pub left_total: u32,
    pub left: Vec<OrientFileCycle>,
}

#[napi(object)]
pub struct OrientWithout {
    /// One for each cut asked, in the order asked.
    pub cuts: Vec<OrientCutFound>,
    /// Every package as it would be; absent when a cut named nothing.
    pub packages: Option<Vec<OrientPackageLayer>>,
    /// How many cycles of files hold both ends of an import left out, and the
    /// first `limit` of them, in the order `orient_file_cycles` gives.
    pub total: u32,
    pub cycles: Vec<OrientCutCycle>,
}

/// One end of a cut.
enum End {
    File(usize),
    Package(u32),
}

impl End {
    fn of(state: &State, name: &str) -> Option<End> {
        let package = || state.shown.iter().position(|package| package.name == name);
        state.graph.file_index(name).map(End::File).or_else(|| package().map(|at| End::Package(at as u32)))
    }

    fn owner(&self, state: &State) -> u32 {
        match *self {
            End::File(at) => state.graph.owner[at],
            End::Package(package) => package,
        }
    }

    /// The files whose imports a cut from this end may leave out.
    fn files(&self, state: &State) -> Vec<usize> {
        match *self {
            End::File(at) => vec![at],
            End::Package(package) => (0..state.graph.paths.len()).filter(|&at| state.graph.owner[at] == package).collect(),
        }
    }

    /// Whether a request of a file in package `owner` is for this end. A file
    /// takes no package from inside it.
    fn takes(&self, request: &Request, owner: u32, context: &Context) -> bool {
        match *self {
            End::File(at) => request.to.and_then(|to| context.counted(to)) == Some(at),
            End::Package(package) => package != owner && context.taken(request) == Some(package),
        }
    }
}

/// The requests left out of each file, by position, and the counted files
/// those requests are for.
#[derive(Default)]
struct Out {
    requests: HashMap<String, HashSet<usize>>,
    imports: Vec<(usize, usize)>,
}

/// The layers and cycles of files there would be without the imports `cuts`
/// names, from the state kept beside the index at `index`. `undefined` when no
/// state answers for the index there now.
/// bound: one row per package, at most `limit` cycles with at most `limit` left of each, and at most `most` files of each
#[napi(catch_unwind)]
pub fn orient_layers_without(index: String, cuts: Vec<OrientCut>, limit: u32, most: u32) -> napi::Result<Option<OrientWithout>> {
    asking(&index, |state, layers, workspaces| without(state, layers, workspaces, &cuts, limit, most))
}

/// Ask `question` of the state kept beside the index at `index`, with the
/// chain its files are read from and whether the checkout declares workspaces;
/// `None` when no state answers for the index there now. The state is the
/// question's own copy, so what it moves in it is written nowhere.
pub(super) fn asking<T>(index: &str, question: impl FnOnce(State, &[Layer], bool) -> Result<T, String>) -> napi::Result<Option<T>> {
    let Some((true, state)) = crate::orient_map_state::kept(index) else { return Ok(None) };
    let Some(head) = crate::orient_map_head::read(index).map_err(napi::Error::from_reason)? else { return Ok(None) };
    let unread = |error: String| napi::Error::from_reason(format!("the source index at {index} did not read: {error}"));
    let Some(chain) = read_chain(index).map_err(unread)? else { return Ok(None) };
    let segments: Vec<&[u8]> = chain.segments.iter().map(|segment| &segment[..]).collect();
    let layers = crate::compact::opened(&segments, "segment").map_err(unread)?;
    question(state, &layers, head.workspaces).map(Some).map_err(unread)
}

/// Every package as the map would show it, folded from a state a question moved.
pub(super) fn packages(state: &State, workspaces: bool) -> Result<Vec<OrientPackageLayer>, String> {
    let (_, _, placed) = fold(&state.read(), workspaces)?;
    Ok(placed.into_iter().map(|placed| OrientPackageLayer::of(placed, None)).collect())
}

fn without(mut state: State, layers: &[Layer], workspaces: bool, cuts: &[OrientCut], limit: u32, most: u32) -> Result<OrientWithout, String> {
    let mut out = Out::default();
    let found: Vec<OrientCutFound> = cuts.iter().map(|cut| leave_out(&state, layers, cut, &mut out)).collect();
    if found.iter().any(|cut| cut.files == 0) {
        return Ok(OrientWithout { cuts: found, packages: None, total: 0, cycles: Vec::new() });
    }

    let before = cycles_of(&state.graph, |path, owner| file(layers, path, owner));
    let without = |path: &str, owner: u32| -> Option<File> {
        let mut file = file(layers, path, owner)?;
        if let Some(gone) = out.requests.get(path) {
            let mut at = 0;
            file.requests.retain(|_| { at += 1; !gone.contains(&(at - 1)) });
        }
        Some(file)
    };
    let moved: Vec<String> = out.requests.keys().cloned().collect();
    super::part::refile(&mut state, without, &moved, None, &[]).map_err(|why| why.to_string())?;
    let packages = packages(&state, workspaces)?;
    let after = cycles_of(&state.graph, without);

    let told = |&(closed_by, ref files): &(usize, Vec<usize>)| OrientFileCycle {
        closed_by: CLOSED_BY[closed_by].to_owned(),
        count: files.len() as u32,
        files: files.iter().take(most as usize).map(|&at| state.graph.paths[at].clone()).collect(),
    };
    let (mut total, mut cycles) = (0, Vec::new());
    for cycle in &before {
        let holds = |at: &usize| cycle.1.binary_search(at).is_ok();
        if !out.imports.iter().any(|(from, to)| holds(from) && holds(to)) {
            continue;
        }
        total += 1;
        if cycles.len() < limit as usize {
            let stands = after.contains(cycle);
            let left: Vec<_> = after.iter().filter(|now| if stands { *now == cycle } else { now.1.iter().all(holds) }).collect();
            let OrientFileCycle { closed_by, count, files } = told(cycle);
            let left_total = left.len() as u32;
            cycles.push(OrientCutCycle { closed_by, count, files, left_total, left: left.into_iter().take(limit as usize).map(told).collect() });
        }
    }
    Ok(OrientWithout { cuts: found, packages: Some(packages), total, cycles })
}

/// Find the imports `cut` names and add them to what is left out.
fn leave_out(state: &State, layers: &[Layer], cut: &OrientCut, out: &mut Out) -> OrientCutFound {
    let unknown = |name: &str| OrientCutFound { unknown: Some(name.to_owned()), package: None, taken: None, files: 0 };
    let Some(from) = End::of(state, &cut.from) else { return unknown(&cut.from) };
    let Some(to) = End::of(state, &cut.to) else { return unknown(&cut.to) };
    let graph = &state.graph;
    let context = context(&graph.paths, &graph.owner, &graph.test, &state.manifests);
    let held: Vec<(usize, Vec<(usize, Option<usize>)>)> = from
        .files(state)
        .into_par_iter()
        .filter_map(|at| {
            let read = file(layers, &graph.paths[at], graph.owner[at])?;
            let requests: Vec<_> = read.requests.iter().enumerate()
                .filter(|(_, request)| to.takes(request, read.owner, &context))
                .map(|(position, request)| (position, request.to.and_then(|to| context.counted(to))))
                .collect();
            (!requests.is_empty()).then_some((at, requests))
        })
        .collect();
    let files = held.len() as u32;
    for (at, requests) in held {
        out.imports.extend(requests.iter().filter_map(|&(_, to)| Some((at, to?))));
        out.requests.entry(graph.paths[at].clone()).or_default().extend(requests.iter().map(|(position, _)| *position));
    }
    let package = |end: &End| Some(state.shown[end.owner(state) as usize].name.clone());
    OrientCutFound { unknown: None, package: package(&from), taken: package(&to), files }
}
