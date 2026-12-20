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
//! the closures each package's place carries, and whether its manifest offers
//! any of its files, are written again. The map is one file, so any page that
//! moved rewrites it; the state is rewritten only when what it holds moved.
//! The basis (`orient_map_head.rs`) takes the new working rows and blobs, and
//! the head is written last.
//!
//! A file added to a package or deleted from one moves the counted files: the
//! graph is numbered again around it, and the files whose records import it
//! are read again (`orient_map_counted.rs`). A manifest added, removed, or
//! naming or offering other than it did moves the packages themselves: they
//! are numbered again, and the files whose package or whose requests' package
//! may have moved are read again as moved files (`orient_map_packages.rs`).
//!
//! What this does not carry folds, and the line says which it was (`Refused`):
//! a `.gitattributes` that came, went or moved, and git starting or stopping
//! listing a file the index holds.

// compass: variance-authority.reach.relations

use std::collections::{HashMap, HashSet};

use rayon::prelude::*;

use super::*;
use crate::index_chain::Chain;
use super::written::Payloads;
use crate::orient_map_head::{Basis, Head};
use crate::orient_map_state::State;
use crate::orient_map_read::{context, file, loads_of, out_of, File, Leaves};
use crate::orient_map_tables::{table, Table};
use super::counted::{Recounted, Resolving};

/// Every file the working layers from `at` on name, with what the map reads of it.
pub(super) fn rows(layers: &[Layer], at: usize, snapshot: &Listed) -> Rows {
    crate::chain_lookup::working_files(layers, at).into_par_iter().map(|path| {
        let row = crate::orient_map_rows::row(layers, &path, snapshot.lists(&path));
        (path, row)
    }).collect()
}

/// The digest of every path git listed, in its order: a file git starts or
/// stops listing moves it, whatever the index holds.
pub(super) fn tracked(snapshot: &Listed) -> String {
    use sha2::{Digest, Sha256};
    let mut digest = Sha256::new();
    for path in snapshot.paths {
        digest.update(path.as_bytes());
        digest.update([0]);
    }
    crate::journeys::hex(&digest.finalize())
}

/// Every file the index holds that git does not list, in code-unit order:
/// the map counts none of them.
pub(super) fn unlisted(layers: &[Layer], snapshot: &Listed) -> Vec<String> {
    let mut files: Vec<String> = crate::chain_lookup::live_records(layers).into_par_iter()
        .filter(|(path, _)| !snapshot.lists(path))
        .map(|(path, _)| path.to_owned())
        .collect();
    files.par_sort_unstable_by(|left, right| crate::order::code_unit(left, right));
    files
}

/// Each working file's path with what the map reads of it, its row.
type Rows = Vec<(String, String)>;

/// The working layer's rows, with every file whose reading moved since the
/// basis's fold, when the map was folded over the same base: a file the
/// basis's rows name against its row there, and any other against the base,
/// which is what that fold read of it. And by how many the files the chain
/// holds a record of moved: a row is empty where it holds none.
fn moved(basis: &Basis, chain: &Chain, layers: &[Layer], snapshot: &Listed) -> Result<(Rows, Vec<String>, i64), Refused> {
    let (base, at) = chain.base().ok_or(Refused::Unbased)?;
    if basis.base.as_ref() != Some(&base) {
        return Err(Refused::Rebased);
    }
    let now = rows(layers, at, snapshot);
    let before: HashMap<&str, &str> = basis.rows.iter().map(|(path, row)| (path.as_str(), row.as_str())).collect();
    let named: HashSet<&str> = now.iter().map(|(path, _)| path.as_str()).collect();
    let based = |path: &str| crate::orient_map_rows::row(&layers[..at], path, snapshot.lists(path));
    let held = |row: &str| i64::from(!row.is_empty());
    let mut moved: Vec<(String, i64)> = now
        .par_iter()
        .filter_map(|(path, row)| {
            let was = before.get(path.as_str()).map_or_else(|| based(path), |kept| (*kept).to_owned());
            (was != *row).then(|| (path.clone(), held(row) - held(&was)))
        })
        .collect();
    moved.par_extend(basis.rows.par_iter().filter(|(path, _)| !named.contains(path.as_str())).filter_map(|(path, row)| {
        let now = based(path);
        (now != *row).then(|| (path.clone(), held(&now) - held(row)))
    }));
    let records = moved.iter().map(|(_, held)| held).sum();
    Ok((now, moved.into_iter().map(|(path, _)| path).collect(), records))
}

/// Why an update was refused and the map folded whole, said as a clause.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum Refused {
    Unbased,
    Rebased,
    Tracked,
    Unlisted,
    Listing,
    Attributes,
    Stateless,
    Unread,
    Unmarked,
    Unparsed,
    Moving,
    Map,
}

impl std::fmt::Display for Refused {
    fn fmt(&self, to: &mut std::fmt::Formatter) -> std::fmt::Result {
        to.write_str(match self {
            Refused::Unbased => "the index has no base under its working layer",
            Refused::Rebased => "the index's working layer was folded into its base",
            Refused::Tracked => "git started or stopped listing a file the index holds",
            Refused::Unlisted => "the last fold had no listing of the manifests",
            Refused::Listing => "a .gitattributes was added or removed",
            Refused::Attributes => "a .gitattributes moved",
            Refused::Stateless => "the last fold left no state",
            Refused::Unread => "a manifest did not read",
            Refused::Unmarked => "git did not say whether an added file is generated",
            Refused::Unparsed => "a file did not read from the index",
            Refused::Moving => "the index moved during the update",
            Refused::Map => "the kept map did not read",
        })
    }
}

/// What stops an update: a refusal, which folds the map whole, or a failure.
enum Stop {
    Refused(Refused),
    Failed(String),
}

impl From<Refused> for Stop {
    fn from(why: Refused) -> Self {
        Stop::Refused(why)
    }
}

impl From<String> for Stop {
    fn from(error: String) -> Self {
        Stop::Failed(error)
    }
}

/// The map updated from the head's fold to the chain, when everything that
/// moved is something an update carries; otherwise why not, and the map is
/// folded whole. `again` names the packages, by directory, whose entries
/// read something that moved since: theirs are resolved again.
#[allow(clippy::too_many_arguments)]
pub(super) fn update(
    index: &str,
    root: &str,
    head: Head,
    basis: Basis,
    again: &[String],
    chain: &Chain,
    layers: &[Layer],
    snapshot: &Listed,
    manifests: &[(String, String)],
    walked: bool,
    relisted: bool,
    tsconfig: &Tsconfig,
) -> Result<Result<OrientMapPrepared, Refused>, String> {
    match updated(index, root, head, basis, again, chain, layers, snapshot, manifests, walked, relisted, tsconfig) {
        Ok(Some(prepared)) => Ok(Ok(prepared)),
        // The index moved again since it was read: it is folded, as the questions are.
        Ok(None) => Ok(Err(Refused::Moving)),
        Err(Stop::Refused(why)) => Ok(Err(why)),
        Err(Stop::Failed(error)) => Err(error),
    }
}

#[allow(clippy::too_many_arguments)]
fn updated(
    index: &str,
    root: &str,
    mut head: Head,
    mut basis: Basis,
    again: &[String],
    chain: &Chain,
    layers: &[Layer],
    snapshot: &Listed,
    manifests: &[(String, String)],
    walked: bool,
    relisted: bool,
    tsconfig: &Tsconfig,
) -> Result<Option<OrientMapPrepared>, Stop> {
    let (now, moved, records) = moved(&basis, chain, layers, snapshot)?;
    let before = basis.manifests.as_ref().ok_or(Refused::Unlisted)?;
    let manifested = changed(before, manifests)?;
    // Git's listing moved: the map stands only if no file the index holds was listed or unlisted by it.
    let tracked = tracked(snapshot);
    if basis.tracked.as_ref() != Some(&tracked) && (basis.tracked.is_none() || unlisted(layers, snapshot) != basis.unlisted) {
        return Err(Refused::Tracked.into());
    }
    let digest = crate::help_store::graph_digest(chain.published());
    (basis.rows, basis.manifests, basis.tracked) = (now, Some(manifests.to_vec()), Some(tracked));
    if moved.is_empty() && manifested.is_empty() && again.is_empty() {
        head.content = crate::index_chain::content_identity(chain.published());
        return Ok(super::written::rebound(index, head, chain.published(), Some(basis), walked, relisted)?);
    }
    let mut state = head.state.as_deref().and_then(|stamp| crate::orient_map_state::read(index, stamp)).ok_or(Refused::Stateless)?;
    let redeclared = super::packages::redeclare(&mut state, root, layers, snapshot, &manifested)?;
    let (mut moved, left) = (moved, redeclared.packages.as_ref().map(|packages| packages.left.clone()).unwrap_or_default());
    let repackaged = redeclared.packages.as_ref().map(|packages| packages.offering.clone());
    if let Some(packages) = redeclared.packages {
        moved.extend(packages.paths);
        moved.sort_unstable_by(|a, b| crate::order::code_unit(a, b));
        moved.dedup();
    }
    let declared = redeclared.declared;
    let resolving = Resolving { tsconfig, unmarked: head.unmarked, kept: basis.inputs.as_ref(), again };
    let mut recounted = super::counted::recount(&mut state, root, layers, snapshot, &moved, resolving, repackaged.as_deref())?;
    if let Some(inputs) = recounted.as_mut().and_then(|recounted| recounted.resolved.take()) {
        basis.inputs = inputs;
    }
    let held = state.records;
    state.records = u32::try_from((i64::from(state.records) + records).max(0)).unwrap_or(u32::MAX);
    let derived = refile(&mut state, |path, owner| file(layers, path, owner), &moved, recounted.as_ref(), &left)?;
    // No record left, or the first again: the fold says why there is no map, or folds one.
    let tables = derived.tables || (held == 0) != (state.records == 0);

    // The source index moved under this update: it is folded again, as the questions are.
    let Some(_source) = crate::log::Locked::at(index, crate::log::Over::Digest(&digest)).map_err(|error| error.to_string())? else {
        return Ok(None);
    };
    let path = map_path(index);
    let bytes = kept_bytes(&path)?.ok_or(Refused::Map)?;
    let mut stored: Stored = serde_json::from_slice(&bytes).map_err(|error| format!("the code map at {path} did not read: {error}"))?;
    let (mut changed, mut undeclared) = (0, false);
    if tables || declared {
        let (made, unmade, pages, placed) = match fold(&state.read(), head.workspaces) {
            Ok((made, pages, placed)) => (Some(made), None, pages, placed),
            Err(unmade) => (None, Some(unmade.to_owned()), Vec::new(), Vec::new()),
        };
        changed = pages_changed(&stored.pages, &pages);
        (stored.made, stored.unmade, stored.pages, stored.placed) = (made, unmade, pages, placed);
    } else {
        // An entry can move with no manifest: the row says again whether its manifest offers any file.
        for ((placed, closure), now) in stored.placed.iter_mut().zip(&state.graph.closures).zip(state.graph.undeclared()) {
            undeclared |= placed.undeclared != now;
            (placed.lines, placed.own, placed.files, placed.unsized_files, placed.undeclared) = (closure.lines, closure.own, closure.files, closure.unsized_files, now);
        }
    }
    let shipped = derived.shipped.then(|| state.read());
    // A state nothing moved in stands under the stamp it was written with; the
    // working rows or a manifest's blob moved, or nothing would have been updated.
    let payloads = Payloads {
        map: (tables || declared || derived.closures || undeclared).then_some(&stored),
        shipped: shipped.as_ref().map(|read| (read.shipped.as_slice(), read.catalogued.as_slice())),
        state: (tables || declared || derived.graph || state.records != held).then_some(&state),
        basis: Some(&basis),
    };
    head.content = crate::index_chain::content_identity(chain.published());
    (head.made, head.unmade) = (stored.made, stored.unmade.clone());
    let rewritten = super::written::publish(index, &digest, &mut head, payloads)?;
    Ok(Some(OrientMapPrepared {
        map: stored.made.map(Into::into),
        unmade: stored.unmade,
        walked,
        unmarked: head.unmarked,
        relisted,
        kept: false,
        derived: Some(derived.packages),
        changed: Some(changed),
        rewritten: Some(rewritten.join(", ")),
        refused: None,
        line: String::new(),
    }))
}

/// How many pages came out other than they were: added, moved, or gone.
pub(super) fn pages_changed(before: &[Page], after: &[Page]) -> u32 {
    let bytes = |page: &Page| serde_json::to_vec(page).unwrap_or_default();
    let before: HashMap<&str, Vec<u8>> = before.iter().map(|page| (page.id.as_str(), bytes(page))).collect();
    let now: HashSet<&str> = after.iter().map(|page| page.id.as_str()).collect();
    let moved = after.iter().filter(|page| before.get(page.id.as_str()) != Some(&bytes(page))).count();
    (moved + before.keys().filter(|id| !now.contains(*id)).count()) as u32
}

/// The manifests added, removed or whose blob moved, each with whether git
/// lists it now, when no `.gitattributes` came, went or moved.
fn changed(before: &[(String, String)], now: &[(String, String)]) -> Result<Vec<(String, bool)>, Refused> {
    let was: HashMap<&str, &str> = before.iter().map(|(path, oid)| (path.as_str(), oid.as_str())).collect();
    let is: HashSet<&str> = now.iter().map(|(path, _)| path.as_str()).collect();
    let moved = now.iter().filter(|(path, oid)| was.get(path.as_str()) != Some(&oid.as_str())).map(|(path, _)| (path, true));
    let gone = before.iter().filter(|(path, _)| !is.contains(path.as_str())).map(|(path, _)| (path, false));
    let mut changed = Vec::new();
    for (path, listed) in moved.chain(gone) {
        if !crate::package_owners::is_manifest(path) {
            return Err(if listed && was.contains_key(path.as_str()) { Refused::Attributes } else { Refused::Listing });
        }
        changed.push((path.clone(), listed));
    }
    Ok(changed)
}

/// What putting the moved files back into the graph moved.
pub(super) struct Derived {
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

/// Read again each moved file that is counted, and each that imports a file
/// that came or went, and put it back into the graph; walk what its reading
/// moved, and derive again the tables that read it. `read` reads the file at a
/// path in a package: the fold's own reading, or one that leaves imports out
/// (`orient_map_without.rs`).
pub(super) fn refile<'f>(state: &mut State, read: impl Fn(&str, u32) -> Option<File<'f>> + Sync, moved: &[String], recounted: Option<&Recounted>, left: &[u32]) -> Result<Derived, Refused> {
    let graph = &mut state.graph;
    let mut reread: Vec<usize> = moved.iter().filter_map(|path| graph.file_index(path)).collect();
    if let Some(recounted) = recounted {
        reread.extend(recounted.importers.iter().chain(&recounted.added));
    }
    reread.sort_unstable();
    reread.dedup();
    let mut leaves = Leaves::of(std::mem::take(&mut graph.leaves));
    let mut again = Vec::with_capacity(reread.len());
    {
        let context = context(&graph.paths, &graph.owner, &graph.test, &state.manifests);
        for &at in &reread {
            let now = read(&graph.paths[at], graph.owner[at]).ok_or(Refused::Unparsed)?;
            again.push((at, out_of(&now, at, &context), loads_of(&now, &context, &mut leaves), now.lines, now.parsed));
        }
    }
    graph.leaves = leaves.keys;
    // Files came or went, or an entry moved: every walk runs again, and the leaves are numbered again.
    let recount = recounted.is_some_and(|recounted| recounted.moved);
    let (mut imports, mut loads, mut parses) = (recount, recount, false);
    for (at, out, load, lines, parsed) in again {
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
    let added: HashSet<usize> = recounted.map(|recounted| recounted.added.iter().copied().collect()).unwrap_or_default();
    let flipped: HashSet<usize> = (0..test.len()).filter(|&at| !added.contains(&at) && test[at] != graph.test[at]).collect();
    let mut owners: HashSet<u32> = reread.iter().map(|&at| graph.owner[at]).collect();
    owners.extend(flipped.iter().map(|&at| graph.owner[at]));
    owners.extend(recounted.iter().flat_map(|recounted| recounted.emptied.iter().copied()));
    owners.extend(left);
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
            let files: Vec<_> = own.iter().map(|&at| Some((at, read(&graph.paths[at], a)?))).collect::<Option<_>>()?;
            Some((a, table(a, files.iter().map(|(at, file)| (*at, file)), &context)))
        })
        .collect::<Option<_>>()
        .ok_or(Refused::Unparsed)?;
    let mut tables = false;
    for (a, table) in derived {
        tables |= state.tables[a as usize] != table;
        state.tables[a as usize] = table;
    }
    Ok(Derived {
        packages: owners.len() as u32,
        graph: imports || loads || parses || recounted.is_some(),
        tables,
        closures: closures != graph.closures,
        shipped: !flipped.is_empty()
            || catalogued != graph.catalogued
            || recounted.is_some_and(|recounted| recounted.listed)
            || added.iter().any(|&at| !graph.test[at]),
    })
}
