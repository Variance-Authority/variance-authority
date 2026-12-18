//! What a handful of packages take from each other, read from the committed
//! source index without handing a record to JavaScript.
//!
//! The question comes from `variance ask orient`: an agent has a few files in
//! hand and wants to know what the packages owning them are made of.
//! The index already holds the answer — every record keeps one resolved target
//! per request of its parse, in the parse's order, and the parse keeps what each
//! request binds — so the join `uses.ts` makes per importer is made here for
//! every importer that crosses into or out of an asked package. On a repository
//! of a hundred thousand files that is a hundred megabytes of segments, and the
//! only thing worth sending back is a few rows of shares.
//!
//! A unit of use is one importing file taking one name from one other package,
//! counted once however many requests say it. Shares are units over a total,
//! never counts against a threshold: four names at twenty percent each and
//! twenty at one percent are different packages, and a count cannot say which
//! one it is looking at. A name's total is everything the package exporting it
//! gets from outside, so every importer of every package an asked one takes
//! from is read too (`package_flows.rs` says why). A relative import inside one
//! package is not an edge between packages, and neither is anything a record
//! resolved outside the tracked tree.

// compass: variance-authority.reach.relations

use std::collections::{HashMap, HashSet};

use napi_derive::napi;
use rayon::prelude::*;

use crate::chain_lookup::{live_records, At};
use crate::compact::Layer;
use crate::git::Oid;
use crate::index_chain::{read_chain, Chain};
use crate::package_owners::{owners, Owners, NO_OWNER};

use crate::package_flows::{flows, OrientFlows, Uses};

/// Where a file belongs: `undefined` for both when no package holds it.
#[napi(object)]
pub struct OrientOwner {
    pub package: Option<String>,
    pub directory: Option<String>,
    /// Whether the index holds a record for the file, which is what makes it a
    /// start point a question with `--from` can walk the imports from.
    pub indexed: bool,
}

/// One asked package, what it takes from the others and what they take from it.
#[napi(object)]
pub struct OrientPackage {
    pub package: String,
    pub directory: String,
    /// How many of its files the index holds a record for. With none, neither
    /// side was read, and an empty side is not a package nobody uses.
    pub indexed: u32,
    pub takes: OrientFlows,
    pub taken: OrientFlows,
}

#[napi(object)]
pub struct Orientation {
    /// One per asked file, in the order asked.
    pub owners: Vec<OrientOwner>,
    /// One per distinct package the asked files belong to, in the order first owned.
    pub packages: Vec<OrientPackage>,
    /// Records the committed chain holds.
    pub records: u32,
    /// Records whose file git no longer lists, or lists with other contents.
    pub stale: u32,
    /// Records the answer reads — crossing into or out of an asked package, or
    /// into a package one takes from — whose parse could not be joined to them.
    pub unread: u32,
    /// Segments lost to damage: those the manifest names past the first one
    /// that could not be used, or none when writers kept moving the manifest
    /// and the read kept a prefix — that answer is late, not damaged.
    pub dropped: u32,
}

/// The tracked tree: each path and the object git holds for it.
pub(crate) struct Listed<'a> {
    pub paths: &'a [String],
    pub oids: &'a [Oid],
}

/// How many provider or importer rows, and names in each, an answer keeps.
#[derive(Clone, Copy)]
pub(crate) struct Limits {
    pub rows: usize,
    pub names: usize,
}

/// The packages owning `files`, read from the index at `index`; `undefined`
/// when nothing was ever published there. A chain that cannot be read, or a
/// checkout git cannot list, throws: neither is a smaller answer.
#[napi(catch_unwind)]
pub fn orient_packages(root: String, index: String, files: Vec<String>, rows: u32, names: u32) -> napi::Result<Option<Orientation>> {
    let limits = Limits { rows: rows as usize, names: names as usize };
    let (chain, snapshot) = std::thread::scope(|scope| {
        let snapshot = scope.spawn(|| crate::git::snapshot(&root));
        (read_chain(&index), snapshot.join().ok().flatten())
    });
    let fail = |error: String| napi::Error::from_reason(format!("the source index at {index} did not read: {error}"));
    let Some(chain) = chain.map_err(fail)? else { return Ok(None) };
    let snapshot = snapshot.ok_or_else(|| napi::Error::from_reason(format!("git could not list the tree at {root}")))?;
    let listed = Listed { paths: &snapshot.paths, oids: &snapshot.oids };
    orientation(&root, &chain, &listed, &files, limits).map(Some).map_err(fail)
}

/// One folded record as the answer sees it.
struct Record<'a> {
    file: &'a str,
    at: At,
    /// `None` when git no longer lists the file.
    owner: Option<u32>,
    stale: bool,
    /// The packages other than its own that its targets belong to, once each.
    others: Vec<u32>,
}

/// One record the answer reads: it crosses into or out of an asked package, or
/// into a package an asked one takes from.
pub(crate) struct Crossing<'a> {
    pub file: &'a str,
    pub owner: u32,
    pub others: Vec<u32>,
    pub at: At,
    pub parse: Option<At>,
}

/// The packages an answer is about: the asked ones, and with them every
/// package one of them takes from, whose whole outside use is read so a name's
/// share can be over it.
struct Parties {
    asked: Vec<u32>,
    counted: Vec<bool>,
    unowned: bool,
}

impl Parties {
    fn new(asked: Vec<u32>, packages: usize) -> Parties {
        let mut parties = Parties { counted: vec![false; packages], unowned: false, asked: Vec::new() };
        for &owner in &asked {
            parties.count(owner);
        }
        parties.asked = asked;
        parties
    }

    fn asked(&self, owner: u32) -> Option<usize> {
        self.asked.iter().position(|&asked| asked == owner)
    }

    fn count(&mut self, owner: u32) {
        match self.counted.get_mut(owner as usize) {
            Some(counted) => *counted = true,
            None => self.unowned = true,
        }
    }

    fn counted(&self, owner: u32) -> bool {
        self.counted.get(owner as usize).copied().unwrap_or(self.unowned)
    }

    /// Whether a use from `owner` into `other` is one the answer counts.
    fn crosses(&self, owner: u32, other: u32) -> bool {
        other != owner && (self.asked(owner).is_some() || self.counted(other))
    }
}

pub(crate) fn orientation(root: &str, chain: &Chain, listed: &Listed, files: &[String], limits: Limits) -> Result<Orientation, String> {
    let (layers, owners) = opened(root, chain, listed)?;
    Ok(orientation_over(chain, &layers, &owners, listed, files, limits))
}

/// The chain's layers, each opened and checked on every core, beside the
/// packages that own the listed files: what every orient reading reads.
pub(crate) fn opened<'a>(root: &str, chain: &'a Chain, listed: &Listed<'a>) -> Result<(Vec<Layer<'a>>, Owners<'a>), String> {
    let (layers, owners) = rayon::join(
        || {
            chain
                .segments
                .par_iter()
                .enumerate()
                .map(|(at, bytes)| Layer::open(bytes).map_err(|error| format!("segment {at}: {error}")))
                .collect::<Result<Vec<_>, _>>()
        },
        || owners(root, listed.paths),
    );
    Ok((layers?, owners))
}

/// The orientation of `files`, over layers and owners already read.
pub(crate) fn orientation_over(chain: &Chain, layers: &[Layer], owners: &Owners, listed: &Listed, files: &[String], limits: Limits) -> Orientation {
    let owner_of = |file: &str| owners.files.get(file).map_or(NO_OWNER, |&(owner, _)| owner);

    let mut asked: Vec<u32> = Vec::new();
    for file in files {
        let owner = owner_of(file);
        if owner != NO_OWNER && !asked.contains(&owner) {
            asked.push(owner);
        }
    }

    let folded = live_records(layers);
    let live: rustc_hash::FxHashSet<&str> = folded.iter().map(|&(file, _)| file).collect();
    let indexed: Vec<bool> = files.iter().map(|file| live.contains(file.as_str())).collect();

    let read: Vec<Record> = folded.par_iter().map(|&(file, at)| record(layers, owners, listed, file, at)).collect();
    let stale = read.iter().filter(|record| record.stale).count() as u32;
    let mut parties = Parties::new(asked, owners.packages.len());
    let mut indexed_in = vec![0u32; parties.asked.len()];
    for record in &read {
        if let Some(at) = record.owner.and_then(|owner| parties.asked(owner)) {
            indexed_in[at] += 1;
            for &other in &record.others {
                parties.count(other);
            }
        }
    }
    let mut crossings: Vec<Crossing> = read
        .into_iter()
        .filter_map(|record| {
            let owner = record.owner?;
            record.others.iter().any(|&other| parties.crosses(owner, other)).then_some(Crossing {
                file: record.file,
                owner,
                others: record.others,
                at: record.at,
                parse: None,
            })
        })
        .collect();
    join_parses(layers, &mut crossings);

    let used: Vec<Option<Vec<(u32, &str)>>> =
        crossings.par_iter().map(|crossing| units(layers, owners, &parties, crossing)).collect();
    let mut takes: Vec<(Uses, u32)> = parties.asked.iter().map(|_| (Uses::new(), 0)).collect();
    let mut taken: Vec<(Uses, u32)> = parties.asked.iter().map(|_| (Uses::new(), 0)).collect();
    // Every unit each counted package gets from outside it: a name's total.
    let mut into: HashMap<u32, u32> = HashMap::new();
    let mut unread = 0;
    for (crossing, used) in crossings.iter().zip(used) {
        let from = parties.asked(crossing.owner);
        let Some(used) = used else {
            unread += 1;
            if let Some(at) = from {
                takes[at].1 += 1;
            }
            for at in crossing.others.iter().filter_map(|&other| parties.asked(other)) {
                taken[at].1 += 1;
            }
            continue;
        };
        for (other, name) in used {
            if let Some(at) = from {
                *takes[at].0.entry(other).or_default().entry(name).or_default() += 1;
            }
            if let Some(at) = parties.asked(other) {
                *taken[at].0.entry(crossing.owner).or_default().entry(name).or_default() += 1;
            }
            if parties.counted(other) {
                *into.entry(other).or_default() += 1;
            }
        }
    }

    let named = |owner: u32| owners.packages.get(owner as usize);
    let outside = |owner: u32| into.get(&owner).copied().unwrap_or(0);
    let packages = parties
        .asked
        .iter()
        .zip(takes.iter().zip(&taken).zip(indexed_in))
        .map(|(&owner, (((takes, takes_unread), (taken, taken_unread)), indexed))| OrientPackage {
            package: owners.packages[owner as usize].name.clone(),
            directory: owners.packages[owner as usize].directory.clone(),
            indexed,
            // A name taken from another package is over that package's outside
            // use; a name another package takes from this one is over its own.
            takes: flows(takes, &named, limits, *takes_unread, &outside),
            taken: flows(taken, &named, limits, *taken_unread, &|_| outside(owner)),
        })
        .collect();
    let owners_asked = files
        .iter()
        .zip(indexed)
        .map(|(file, indexed)| {
            let package = named(owner_of(file));
            OrientOwner {
                package: package.map(|package| package.name.clone()),
                directory: package.map(|package| package.directory.clone()),
                indexed,
            }
        })
        .collect();
    Orientation {
        owners: owners_asked,
        packages,
        records: folded.len() as u32,
        stale,
        unread,
        dropped: chain.damaged(),
    }
}

/// Whether the record at `at` is of the content git's tree holds for `file`
/// today; false for a file git no longer lists.
pub(crate) fn current(layers: &[Layer], owners: &Owners, listed: &Listed, file: &str, (layer, row): At) -> bool {
    let (stored, records) = (&layers[layer].stored, &layers[layer].records);
    owners.files.get(file).is_some_and(|&(_, listing)| {
        stored.optional(records.digest.at(row)).is_some_and(|digest| names_object(digest, &listed.oids[listing as usize]))
    })
}

/// Whether the record is stale, and which other packages its targets land in.
fn record<'a>(layers: &'a [Layer<'a>], owners: &Owners, listed: &Listed, file: &'a str, at: At) -> Record<'a> {
    let (layer, row) = at;
    let (stored, records) = (&layers[layer].stored, &layers[layer].records);
    let Some(&(owner, _)) = owners.files.get(file) else {
        return Record { file, at, owner: None, stale: true, others: Vec::new() };
    };
    let stale = !current(layers, owners, listed, file, at);
    let mut others: Vec<u32> = Vec::new();
    if records.targets_present[row] == 1 {
        // TODO: a target outside the tracked tree — an installed package, which
        // the record keeps under `packages` rather than as a path — is not an edge
        // here yet, so what a package takes from npm is left out of its shares.
        for target in records.targets.range(row) {
            let other = stored.optional(records.target_path.at(target)).and_then(|path| owners.files.get(path));
            if let Some(&(other, _)) = other {
                if other != owner && !others.contains(&other) {
                    others.push(other);
                }
            }
        }
    }
    Record { file, at, owner: Some(owner), stale, others }
}

/// `git:<hex>` names exactly this object.
pub(crate) fn names_object(digest: &str, oid: &Oid) -> bool {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let Some(hex) = digest.strip_prefix("git:") else { return false };
    hex.len() == 40
        && oid
            .iter()
            .zip(hex.as_bytes().chunks(2))
            .all(|(byte, pair)| pair[0] == HEX[(byte >> 4) as usize] && pair[1] == HEX[(byte & 0x0f) as usize])
}

/// Each crossing's parse, found the way the fold would find it: the key is the
/// record's digest and its file's way (`keyFor` in `files.ts`), and the newest
/// layer that puts or deletes the key decides. Only the wanted keys are looked
/// up, so a question about three packages reads three packages' parses.
pub(crate) fn join_parses(layers: &[Layer], crossings: &mut [Crossing]) {
    let keys = crate::chain_lookup::ParseKeys::new(layers);
    crossings.par_iter_mut().for_each(|crossing| {
        crossing.parse = keys.of(crossing.at, crossing.file);
    });
}

/// One name an `export … from` passes on: `imported` is `*` for a star, and
/// `exported` is absent for a bare `export *`. `type_only` for `export type`
/// and `export { type … }`, which a walk over runtime edges does not follow
/// and every other walk does.
pub(crate) struct Passed<'a> {
    pub imported: &'a str,
    pub exported: Option<&'a str>,
    pub type_only: bool,
}

/// What the republishing requests of the parse at `row` pass on, read from its
/// exports, not the requests' bindings, for the reason `uses.ts` gives. The
/// exports are grouped once by the module they come from, so each request reads
/// only its own. `None` when the parse never recorded its export list, which
/// reads as the whole module.
pub(crate) fn republished<'a>(layer: &'a Layer<'a>, row: usize) -> Option<Republished<'a>> {
    let parses = &layer.parses;
    if parses.exports_present[row] != 1 {
        return None;
    }
    #[cfg(test)]
    read::add(parses.requests.range(row).len() + parses.exports.range(row).len());
    let mut from: HashMap<u32, Vec<usize>> = HashMap::new();
    for export in parses.exports.range(row) {
        from.entry(parses.export_from.at(export)).or_default().push(export);
    }
    let mut kinds: HashMap<u32, Vec<u32>> = HashMap::new();
    for request in parses.requests.range(row).filter(|&request| parses.request_republishes[request] == 1) {
        kinds.entry(parses.request_value.at(request)).or_default().push(parses.request_kind.at(request));
    }
    Some(Republished { layer, from, kinds })
}

/// A parse's exports by the module each comes from, and its republishing
/// requests' kinds by the module each names: [`republished`]'s answer.
pub(crate) struct Republished<'a> {
    layer: &'a Layer<'a>,
    from: HashMap<u32, Vec<usize>>,
    kinds: HashMap<u32, Vec<u32>>,
}

impl<'a> Republished<'a> {
    /// What the request `request` passes on.
    pub(crate) fn passed_on(&self, request: usize) -> Vec<Passed<'a>> {
        let (text, parses) = (&self.layer.stored, &self.layer.parses);
        self.exports(request)
            .map(|export| Passed {
                imported: text.optional(parses.export_imported.at(export)).unwrap_or("*"),
                exported: text.optional(parses.export_exported.at(export)),
                type_only: parses.export_type[export] == 1,
            })
            .collect()
    }

    /// The exports carried by the request `request`, including stars that bind no name, in the order the parse
    /// wrote them.
    pub(crate) fn exports(&self, request: usize) -> impl Iterator<Item = usize> + '_ {
        let (text, parses) = (&self.layer.stored, &self.layer.parses);
        let value = parses.request_value.at(request);
        let kind = parses.request_kind.at(request);
        let erased = text.text(kind) == "type";
        // A type and a value request of one module split its exports between them.
        let split = self.kinds.get(&value).is_some_and(|kinds| kinds.iter().any(|other| *other != kind));
        // A named export belongs to the group whose binding gives it that name.
        // Bare stars bind no name, and their type flag is the statement keyword.
        let names = split.then(|| parses.request_bindings.range(request).map(|binding| parses.binding_local.at(binding)).collect::<HashSet<_>>());
        let exports = self.from.get(&value).map_or(&[][..], Vec::as_slice);
        #[cfg(test)]
        read::add(exports.len());
        exports.iter().copied().filter(move |&export| {
            names.as_ref().is_none_or(|names| {
                let name = parses.export_exported.at(export);
                match text.optional(name) {
                    Some(_) => names.contains(&name),
                    None => (parses.export_type[export] == 1) == erased,
                }
            })
        })
    }
}

/// The names one crossing record takes across a package line, once each per
/// other package; `None` when its parse is not there or does not line up with
/// its targets, which `usesByTarget` refuses in the same way.
fn units<'a>(layers: &'a [Layer<'a>], owners: &Owners, parties: &Parties, crossing: &Crossing) -> Option<Vec<(u32, &'a str)>> {
    let (record_layer, record_row) = crossing.at;
    let (parse_layer, parse_row) = crossing.parse?;
    let (stored, records) = (&layers[record_layer].stored, &layers[record_layer].records);
    let (text, parses) = (&layers[parse_layer].stored, &layers[parse_layer].parses);
    let (targets, requests) = (records.targets.range(record_row), parses.requests.range(parse_row));
    // Read once, and only for a file that republishes.
    let passes = std::cell::OnceCell::new();
    if targets.len() != requests.len() {
        return None;
    }
    let mut seen: HashSet<(u32, &str)> = HashSet::new();
    for (local, (target, request)) in targets.zip(requests.clone()).enumerate() {
        let Some(&(other, _)) = stored.optional(records.target_path.at(target)).and_then(|path| owners.files.get(path)) else {
            continue;
        };
        if !parties.crosses(crossing.owner, other) {
            continue;
        }
        let mut names: Vec<&str> = Vec::new();
        // The map answers a question about source, so a name passed on
        // type-only is taken, as an `import type` binding is.
        if parses.request_republishes[request] == 1 {
            match passes.get_or_init(|| republished(&layers[parse_layer], parse_row)) {
                Some(republished) => names.extend(republished.passed_on(request).into_iter().map(|passed| passed.imported)),
                None => names.push("*"),
            }
        } else {
            for binding in parses.request_bindings.range(request) {
                let imported = text.text(parses.binding_imported.at(binding));
                if imported != "*" {
                    names.push(imported);
                    continue;
                }
                // A namespace is charged with the members read off it, when
                // the parse saw any; otherwise it is the whole module.
                let before = names.len();
                for member in parses.members.range(parse_row) {
                    if parses.member_request.at(member) as usize == local && parses.member_through_default[member] == 0 {
                        names.push(text.text(parses.member_name.at(member)));
                    }
                }
                if names.len() == before {
                    names.push("*");
                }
            }
            if parses.request_bindings.range(request).is_empty() {
                names.push("*");
            }
        }
        seen.extend(names.into_iter().map(|name| (other, name)));
    }
    Some(seen.into_iter().collect())
}

/// The rows of a file's requests and exports read to answer what its requests pass on, counted on this thread.
#[cfg(test)]
pub(crate) mod read {
    thread_local!(static READ: std::cell::Cell<usize> = const { std::cell::Cell::new(0) });

    pub(crate) fn add(count: usize) {
        READ.with(|read| read.set(read.get() + count));
    }

    pub(crate) fn take() -> usize {
        READ.with(|read| read.replace(0))
    }
}

#[cfg(all(test, unix))]
#[path = "package_graph_tests.rs"]
mod tests;
