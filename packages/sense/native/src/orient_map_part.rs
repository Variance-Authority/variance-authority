//! Update the code map from what moved since its fold, rather than fold it.
//!
//! The change set is the working layer's files whose rows moved
//! (`orient_map_rows.rs`) and the manifests whose blob moved. Each file that
//! moved is read again and put back into the graph the last fold left
//! (`orient_map_state.rs`); the walks over that graph run again only when
//! what they read moved: the tests' side and the catalogs when a file's
//! imports moved, the closures when what it loads or its lines moved. Then
//! only the tables of the packages a moved file sits in, or imports a file
//! whose side flipped, are derived again (`orient_map_tables.rs`). The steps
//! over the whole package graph run over the tables, and only when a table or
//! a manifest's declared names moved; when none did, the pages stand and only
//! the closures each package's place carries are written again. The map is
//! one file, so any page that moved rewrites it; the state is rewritten only
//! when what it holds moved.
//!
//! What this does not carry folds: a file added, deleted or no longer counted,
//! a manifest added, removed or changing its name or what it offers, and a
//! `.gitattributes` that moved.

// compass: variance-authority.reach.relations

use std::collections::{HashMap, HashSet};
use std::path::Path;

use rayon::prelude::*;

use super::*;
use crate::index_chain::Chain;
use crate::orient_map_head::Head;
use crate::orient_map_state::State;
use crate::orient_map_read::{context, file, loads_of, out_of, Leaves};
use crate::orient_map_tables::{table, Table};

/// Every file the working layers from `at` on name, with what the map reads of it.
pub(super) fn rows(layers: &[Layer], at: usize, snapshot: &Listed) -> Rows {
    crate::chain_lookup::working_files(layers, at).into_par_iter().map(|path| {
        let row = crate::orient_map_rows::row(layers, &path, snapshot.lists(&path));
        (path, row)
    }).collect()
}

/// Each working file's path with what the map reads of it, its row.
type Rows = Vec<(String, String)>;

/// The working layer's rows, with every file whose reading moved since the
/// head's fold, when the map was folded over the same base: a file the head's
/// rows name against its row there, and any other against the base, which is
/// what the head's fold read of it.
fn moved(head: &Head, chain: &Chain, layers: &[Layer], snapshot: &Listed) -> Option<(Rows, Vec<String>)> {
    let (base, at) = chain.base()?;
    if head.base.as_ref() != Some(&base) {
        return None;
    }
    let now = rows(layers, at, snapshot);
    let before: HashMap<&str, &str> = head.rows.iter().map(|(path, row)| (path.as_str(), row.as_str())).collect();
    let named: HashSet<&str> = now.iter().map(|(path, _)| path.as_str()).collect();
    let based = |path: &str| crate::orient_map_rows::row(&layers[..at], path, snapshot.lists(path));
    let mut moved: Vec<String> = now
        .par_iter()
        .filter(|(path, row)| before.get(path.as_str()).map_or_else(|| based(path) != *row, |kept| kept != row))
        .map(|(path, _)| path.clone())
        .collect();
    moved.par_extend(head.rows.par_iter().filter(|(path, row)| !named.contains(path.as_str()) && based(path) != *row).map(|(path, _)| path.clone()));
    Some((now, moved))
}

/// The map updated from the head's fold to the chain, when everything that
/// moved is something an update carries; `None` when the map is folded.
#[allow(clippy::too_many_arguments)]
pub(super) fn update(
    index: &str,
    root: &str,
    mut head: Head,
    chain: &Chain,
    layers: &[Layer],
    snapshot: &Listed,
    manifests: &[(String, String)],
    walked: bool,
    relisted: bool,
) -> Result<Option<OrientMapPrepared>, String> {
    let Some((now, moved)) = moved(&head, chain, layers, snapshot) else { return Ok(None) };
    let Some(before) = head.manifests.as_ref() else { return Ok(None) };
    let Some(manifested) = changed(before, manifests) else { return Ok(None) };
    let stamp = crate::help_store::graph_digest(chain.published());
    if moved.is_empty() && manifested.is_empty() {
        head.content = crate::index_chain::content_identity(chain.published());
        return super::publication::rebound(index, head, chain.published(), Some(now), walked, relisted);
    }
    let Some(mut state) = head.state.as_deref().and_then(|stamp| crate::orient_map_state::read(index, stamp)) else { return Ok(None) };
    let Some(declared) = redeclare(&mut state, root, &manifested) else { return Ok(None) };
    let Some(derived) = refile(&mut state, layers, snapshot, &moved) else { return Ok(None) };
    let tables = derived.tables;

    // The source index moved under this update: it is folded again, as the questions are.
    let Some(_source) = crate::log::Locked::at(index, crate::log::Over::Digest(&stamp)).map_err(|error| error.to_string())? else {
        return Ok(None);
    };
    let path = map_path(index);
    let Some(bytes) = kept_bytes(&path)? else { return Ok(None) };
    let mut stored: Stored = serde_json::from_slice(&bytes).map_err(|error| format!("the code map at {path} did not read: {error}"))?;
    let mut changed = 0;
    let mut rewritten = Vec::new();
    if tables || declared {
        let before: HashMap<String, Vec<u8>> = stored.pages.iter().map(|page| (page.id.clone(), serde_json::to_vec(page).unwrap_or_default())).collect();
        let (made, unmade, pages, placed) = match fold(&state.read(), head.workspaces) {
            Ok((made, pages, placed)) => (Some(made), None, pages, placed),
            Err(unmade) => (None, Some(unmade.to_owned()), Vec::new(), Vec::new()),
        };
        changed = pages.iter().filter(|page| before.get(&page.id) != Some(&serde_json::to_vec(page).unwrap_or_default())).count() as u32;
        (stored.made, stored.unmade, stored.pages, stored.placed) = (made, unmade, pages, placed);
    } else {
        for (placed, closure) in stored.placed.iter_mut().zip(&state.graph.closures) {
            (placed.lines, placed.own, placed.files, placed.unsized_files) = (closure.lines, closure.own, closure.files, closure.unsized_files);
        }
    }
    if tables || declared || derived.closures {
        crate::journey_output::replace(&path, &crate::orient_map_head::payload(Some(FORMAT), &stamp, &stored)?)?;
        head.folded = stamp.clone();
        rewritten.push("map".to_owned());
    }
    if derived.shipped {
        let shipped = state.read();
        crate::orient_map_shipped::write(index, &stamp, &shipped.shipped, &shipped.catalogued)?;
        head.shipped = stamp.clone();
        rewritten.push("shipped list".to_owned());
    }
    // A state nothing moved in stands under the stamp it was written with.
    if tables || declared || derived.graph {
        crate::orient_map_state::write(index, &stamp, &state)?;
        head.state = Some(stamp.clone());
        rewritten.push("state".to_owned());
    }
    rewritten.push("head".to_owned());
    // The head goes last: until it names these payloads, no keep stands on them.
    head.index = stamp;
    head.content = crate::index_chain::content_identity(chain.published());
    head.rows = now;
    head.manifests = Some(manifests.to_vec());
    (head.made, head.unmade) = (stored.made, stored.unmade.clone());
    crate::orient_map_head::write(index, &head)?;
    Ok(Some(OrientMapPrepared {
        map: stored.made.map(Into::into),
        unmade: stored.unmade,
        walked,
        unmarked: head.unmarked,
        relisted,
        kept: false,
        derived: Some(derived.packages),
        changed: Some(changed),
        rewritten: Some(rewritten),
        line: String::new(),
    }))
}

/// The manifests whose blob moved, when git lists the same ones and no
/// `.gitattributes` moved.
fn changed(before: &[(String, String)], now: &[(String, String)]) -> Option<Vec<String>> {
    if before.len() != now.len() {
        return None;
    }
    let mut changed = Vec::new();
    for ((path, oid), (now_path, now_oid)) in before.iter().zip(now) {
        if path != now_path || (oid != now_oid && !crate::package_owners::is_manifest(path)) {
            return None;
        }
        if oid != now_oid {
            changed.push(path.clone());
        }
    }
    Some(changed)
}

/// Read each changed manifest again; whether what it declares it takes moved.
/// `None` when one names no package where it named one, or one other than
/// it named, or offers other files: the packages themselves moved.
fn redeclare(state: &mut State, root: &str, changed: &[String]) -> Option<bool> {
    let mut moved = false;
    for path in changed {
        let directory = crate::package_owners::parent(path);
        let at = state.manifests.iter().position(|package| package.directory == directory)?;
        let bytes = std::fs::read(Path::new(root).join(path)).ok()?;
        let read = crate::package_owners::package(path, &bytes)?;
        let kept = &mut state.manifests[at];
        if read.name != kept.name || read.offers != kept.offers {
            return None;
        }
        moved |= read.depends != kept.depends || read.develops != kept.develops;
        (kept.depends, kept.develops) = (read.depends, read.develops);
    }
    Some(moved)
}

/// What putting the moved files back into the graph moved.
struct Derived {
    /// Packages whose table was derived again.
    packages: u32,
    /// Whether what a moved file imports, loads, counts or parses came out
    /// other than the graph held it.
    graph: bool,
    /// Whether a table came out other than it was.
    tables: bool,
    closures: bool,
    /// Whether the shipped files or the catalogued ones moved.
    shipped: bool,
}

/// Read each moved file again and put it back into the graph, walk what its
/// reading moved, and derive again the tables that read it. `None` when a
/// moved file is not a counted file that stays counted.
fn refile(state: &mut State, layers: &[Layer], snapshot: &Listed, moved: &[String]) -> Option<Derived> {
    let graph = &mut state.graph;
    let mut leaves = Leaves::of(std::mem::take(&mut graph.leaves));
    let mut read = Vec::with_capacity(moved.len());
    {
        let context = context(&graph.paths, &graph.owner, &graph.test, &state.manifests);
        for path in moved {
            let at = context.counted(path).filter(|_| snapshot.lists(path))?;
            let now = file(layers, path, graph.owner[at])?;
            read.push((at, out_of(&now, at, &context), loads_of(&now, &context, &mut leaves), now.lines, now.parsed));
        }
    }
    graph.leaves = leaves.keys;
    let (mut imports, mut loads, mut parses) = (false, false, false);
    for (at, out, load, lines, parsed) in read {
        imports |= graph.out[at] != out;
        loads |= graph.loads[at] != load || graph.lines[at] != lines;
        parses |= graph.parsed[at] != parsed;
        (graph.out[at], graph.loads[at], graph.lines[at], graph.parsed[at]) = (out, load, lines, parsed);
    }
    if loads {
        graph.renumber();
    }
    let (test, catalogued, closures) = (graph.test.clone(), graph.catalogued.clone(), graph.closures.clone());
    if imports {
        graph.walk();
    } else if loads {
        graph.close();
    }
    let flipped: HashSet<usize> = (0..test.len()).filter(|&at| test[at] != graph.test[at]).collect();
    let mut owners: HashSet<u32> = moved.iter().filter_map(|path| graph.paths.binary_search_by(|probe| crate::order::code_unit(probe, path)).ok()).map(|at| graph.owner[at]).collect();
    owners.extend(flipped.iter().map(|&at| graph.owner[at]));
    if !flipped.is_empty() {
        owners.extend((0..graph.out.len()).filter(|&at| graph.out[at].iter().any(|to| flipped.contains(to))).map(|at| graph.owner[at]));
    }
    let mut files: HashMap<u32, Vec<usize>> = owners.iter().map(|&owner| (owner, Vec::new())).collect();
    for (at, owner) in graph.owner.iter().enumerate() {
        if let Some(own) = files.get_mut(owner) {
            own.push(at);
        }
    }
    let context = context(&graph.paths, &graph.owner, &graph.test, &state.manifests);
    let derived: Vec<(u32, Table)> = files
        .par_iter()
        .map(|(&a, own)| {
            let read: Vec<_> = own.iter().map(|&at| Some((at, file(layers, &graph.paths[at], a)?))).collect::<Option<_>>()?;
            Some((a, table(a, read.iter().map(|(at, file)| (*at, file)), &context)))
        })
        .collect::<Option<_>>()?;
    let mut tables = false;
    for (a, table) in derived {
        tables |= state.tables[a as usize] != table;
        state.tables[a as usize] = table;
    }
    Some(Derived {
        packages: owners.len() as u32,
        graph: imports || loads || parses,
        tables,
        closures: closures != graph.closures,
        shipped: !flipped.is_empty() || catalogued != graph.catalogued,
    })
}
