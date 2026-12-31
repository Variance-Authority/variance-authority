//! The walk of the closure: read a wave, resolve its requests, enter every
//! readable file they reach, until a wave reaches nothing new.

// compass: variance-authority.reach.source-index

use std::collections::{HashMap, HashSet};
use std::io::Read as _;
use std::path::Path;
use std::sync::Arc;

use rayon::prelude::*;
use rayon::ThreadPoolBuilder;

use super::GraphOptions;
use crate::acquire::{absent, read_all, read_git, Answer, Outcome, TreeObjects, LARGEST_FILE};
use crate::emitted::{Emitted, Listing};
use crate::git::{self, Oid};
use crate::parse_origin::FromBlob;
use crate::read_any::{language_of, Language};
use crate::resolve::{ResolutionKind, Resolvers};
use crate::world::World;

use super::neighbours::Neighbours;

#[path = "batch_walk_slices.rs"]
mod slices;
use slices::read_resolved;

/// Threads resolving a slice: every core. Resolving waits on the filesystem
/// as much as it computes, and on Kibana six threads left 0.5 s of a cold
/// index on the table that ten, twelve and sixteen all took back.
fn resolving_width() -> usize {
    std::thread::available_parallelism().map_or(6, usize::from)
}
/// Files a wave reads before it resolves them while reading the next.
const SLICE: usize = 16_384;

/// What a walk of the module closure read: one row per file, in the order the
/// waves reached them, with the digest each row is named by and the target of
/// each request.
pub(crate) struct Walked {
    pub files: Vec<String>,
    /// Git's object name for a file the tree holds, the read digest otherwise.
    pub identities: Vec<String>,
    pub read: Vec<Answer>,
    pub targets: Vec<Reached>,
    /// Whether each row was answered by a parse the caller kept, rather than read.
    pub kept: Vec<bool>,
}

/// Where one file's requests land: the target of each, in request order and
/// empty where it lands nowhere, and every further file a request reaches,
/// by the request's index. A Swift import is a whole target's directory, a
/// Java wildcard its package's, and an `import.meta.glob` every file it could load:
/// the first is the request's target and the rest are edges too.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub(crate) struct Reached {
    pub first: Vec<String>,
    pub more: Vec<(u32, String)>,
    /// Alias paths and missing package implementations that could change the file's answers.
    pub candidates: Vec<String>,
    /// Directories a glob searched: any name appearing in one could change the file's answers.
    pub listed: Vec<String>,
}

impl Reached {
    /// Every file reached, the targets first.
    pub(crate) fn all(&self) -> impl Iterator<Item = &String> {
        self.first.iter().chain(self.more.iter().map(|(_, file)| file))
    }
}

/// A parse the caller keeps for a file, by Git's name for its content and its path.
pub(crate) type Kept<'k> = &'k (dyn Fn(&str, &str) -> Option<crate::read::Read> + Sync);

/// [`walk_settled`], keeping every read: the batch that crosses as columns
/// (`batch.rs`) and the graph that stays on this side (`graph_index.rs`).
// FIXME: both hold every wave's answers, declarations included, until the
// parse segment is encoded after the walk; settling each slice as it is
// resolved, as a warm update does (`source_update_runs.rs`), would bound it.
#[allow(clippy::too_many_arguments)]
pub(crate) fn walk_beyond(
    options: GraphOptions,
    at: &HashMap<String, u32>,
    tree_oids: &[Oid],
    listing: Arc<Listing>,
    world: &World,
    read_by_world: &Neighbours,
    held: &dyn Fn(&str) -> bool,
    kept: Kept,
    from_blob: &FromBlob,
    store: &TreeObjects,
) -> Walked {
    let every = |slice: Slice| -> Vec<(String, Answer, bool, Reached)> {
        let Slice { identities, read, kept, targets, .. } = slice;
        identities.into_iter().zip(read).zip(kept).zip(targets).map(|(((identity, read), kept), targets)| (identity, read, *kept, targets)).collect()
    };
    let WalkedRows { files, rows } = walk_settled(options, at, tree_oids, listing, world, read_by_world, held, kept, from_blob, store, every);
    let mut walked = Walked { files, identities: Vec::new(), read: Vec::new(), targets: Vec::new(), kept: Vec::new() };
    for (identity, answer, kept, targets) in rows {
        walked.identities.push(identity);
        walked.read.push(answer);
        walked.kept.push(kept);
        walked.targets.push(targets);
    }
    walked
}

/// One slice of a wave, read and resolved, handed to the caller of
/// [`walk_settled`] before the next slice is: its files, the digest each row is
/// named by, what was read, whether `kept` answered it, and its targets.
pub(crate) struct Slice<'s> {
    pub files: &'s [String],
    pub identities: Vec<String>,
    pub read: Vec<Answer>,
    pub kept: &'s [bool],
    pub targets: Vec<Reached>,
}

/// What [`walk_settled`] walked: one row per file as the caller settled it.
pub(crate) struct WalkedRows<S> {
    pub files: Vec<String>,
    pub rows: Vec<S>,
}

/// The walk itself, shared by the batch that crosses as columns, the graph
/// that stays on this side (`graph_index.rs`) and a warm update, so none can
/// reach a different closure. Each slice's answers are handed to `settle` as
/// soon as they are resolved, and only what it returns is kept, one row per
/// file, so a caller that keeps less than the reads holds a slice of them at a
/// time rather than the closure's. It does not enter a target `held` names: the
/// seeds are read whatever they are, and the files the caller already holds a
/// record for are the boundary of what a warm update has to open
/// (`source_update.rs`). A file whose content `kept` answers reuses its parse
/// after validating the working bytes for a Git identity. `world` is the caller's, built once per run
/// over the same tree ([`neighbours`](super::neighbours)), so a warm update
/// that walks round after round builds Rust's module tree, and parses every
/// `.rs` file for it, once rather than every round. The tree is built before
/// the wave that needs it is read, and the wave takes the files it read from
/// `read`, so a cold walk parses each `.rs` file once.
#[allow(clippy::too_many_arguments)]
pub(crate) fn walk_settled<S: Send>(
    options: GraphOptions,
    at: &HashMap<String, u32>,
    tree_oids: &[Oid],
    listing: Arc<Listing>,
    world: &World,
    read_by_world: &Neighbours,
    held: &dyn Fn(&str) -> bool,
    kept: Kept,
    from_blob: &FromBlob,
    store: &TreeObjects,
    settle: impl Fn(Slice) -> Vec<S> + Sync,
) -> WalkedRows<S> {
    let GraphOptions {
        root,
        seeds,
        largest_file,
        readers,
        tsconfig,
        condition_names,
        include_parses: _,
    } = options;
    let root_path = crate::resolve::checkout_root(Path::new(&root));
    let root_path = root_path.as_path();
    // A hashed file checkout writes as committed is read from its blob, as a
    // source is for the walk past the crossover.
    let emitted = Emitted::walked(root_path, listing, store);
    let resolvers = Resolvers::over(tsconfig, condition_names, emitted.clone());
    let emitted = &emitted;
    std::thread::scope(|scope| {
        let mut files = Vec::new();
        let mut rows = Vec::new();
        let mut queue = Vec::new();
        let mut seen = HashSet::with_capacity(seeds.len() * 2);
        for file in seeds {
            if seen.insert(file.clone()) {
                queue.push(file);
            }
        }
        let mut head = 0;

        while head < queue.len() {
            let wave = queue[head..].to_vec();
            head = queue.len();
            // The wave's layouts are read across the cores while its first slice is.
            let warming = wave.clone();
            scope.spawn(move || emitted.prewarm(&warming));
            let oids: Vec<Option<Oid>> = wave
                .iter()
                .map(|file| at.get(file).map(|index| tree_oids[*index as usize]))
                .collect();
            let wave_identities = oids
                .iter()
                .map(|oid| oid.as_ref().map(git::spell))
                .collect::<Vec<_>>();
            // The wave's OIDs already name every tracked file's content, so once the
            // walk has read enough to open the store the blobs come out of the pack
            // rather than off the disk. `read_git` falls back to opening the file
            // whenever a blob is missing or unreadable, which is what answers for
            // the dirty and untracked members of the wave. Declarations
            // come out of the same parse: `ask symbol` reads them from the rows this
            // walk publishes, and a walk that left them out answered a checkout of
            // ten thousand modules as if it declared nothing.
            crate::stages::summed(crate::stages::Sum::Index, || world.prewarm(wave.iter().filter_map(|file| language_of(file))));
            let reading = |slice: &[String], oids| {
                read_by_world.first(slice, oids, |unread, oids| {
                    read_kept(&root, store, unread, oids, largest_file, Some(true), Some(readers.unwrap_or(6).max(1)), kept, from_blob)
                })
            };
            let resolving = |slice: &[String], read: &[Answer]| resolve_all(root_path, slice, read, &resolvers, world, Some(at));
            // The targets go to `settle` with the slice; the walk keeps only the readable files they reach.
            let settling = |start: usize, files: &[String], read: Vec<Answer>, kept: &[bool], targets: Vec<Reached>| {
                let reaches: Vec<String> = targets.iter().flat_map(Reached::all).filter(|target| language_of(target).is_some()).cloned().collect();
                let identities = wave_identities[start..start + files.len()]
                    .iter()
                    .zip(&read)
                    .map(|(identity, (_, digest, _))| identity.clone().unwrap_or_else(|| digest.clone()))
                    .collect();
                let rows = settle(Slice { files, identities, read, kept, targets });
                debug_assert_eq!(rows.len(), files.len(), "settle keeps one row per file");
                (rows, reaches)
            };
            for (settled, reaches) in read_resolved(&wave, SLICE, oids, reading, resolving, settling) {
                for target in reaches {
                    if !held(&target) && seen.insert(target.clone()) {
                        queue.push(target);
                    }
                }
                rows.extend(settled);
            }
            files.extend(wave);
        }
        WalkedRows { files, rows }
    })
}

/// Read `files` from Git, answering from `kept` every tracked one whose
/// content it holds, after checking the working bytes; with each answer, whether `kept` gave it.
/// `from_blob` is told of every tracked file read, and whether its bytes were the blob named.
#[allow(clippy::too_many_arguments)]
pub(super) fn read_kept(
    root: &str,
    store: &TreeObjects,
    files: &[String],
    oids: Vec<Option<Oid>>,
    largest_file: Option<u32>,
    digests: Option<bool>,
    readers: Option<u32>,
    kept: Kept,
    from_blob: &FromBlob,
) -> (Vec<Answer>, Vec<bool>) {
    let hits = checked(files.len(), readers, |at| {
        let identity = git::spell(oids[at].as_ref()?);
        let (read, left_out) = held(root, &files[at], &identity, largest_file, kept)?;
        Some((read, identity, left_out))
    });
    let hits = confirmed(root, store, files, hits);
    let (unread, unread_oids): (Vec<String>, Vec<Option<Oid>>) = files
        .iter()
        .zip(oids)
        .zip(&hits)
        .filter(|(_, hit)| hit.is_none())
        .map(|((file, oid), _)| (file.clone(), oid))
        .unzip();
    let (fresh, named) = if unread.is_empty() {
        (Vec::new(), Vec::new())
    } else {
        read_git(store, root.to_owned(), unread.clone(), unread_oids.clone(), largest_file, digests, readers, true)
    };
    for ((file, oid), named) in unread.iter().zip(&unread_oids).zip(named) {
        if let Some(oid) = oid {
            from_blob.saw(oid, file, named);
        }
    }
    around(hits, fresh)
}

/// Read `files` off the disk, answering from `kept` every one `identities`
/// names content it holds for, checking working bytes for Git identities; with each answer,
/// whether `kept` gave it. A file the disk does not hold is the blob its Git identity names.
#[allow(clippy::too_many_arguments)]
pub(super) fn read_held(
    root: &str,
    store: &TreeObjects,
    files: &[String],
    identities: &[String],
    largest_file: Option<u32>,
    digests: Option<bool>,
    readers: Option<u32>,
    kept: Kept,
) -> (Vec<Answer>, Vec<bool>) {
    let hits = checked(files.len(), readers, |row| {
        let identity = identities.get(row).filter(|identity| !identity.is_empty())?;
        let (read, left_out) = held(root, &files[row], identity, largest_file, kept)?;
        Some((read, identity.clone(), left_out))
    });
    let hits = confirmed(root, store, files, hits);
    let (unread, oids): (Vec<String>, Vec<Option<Oid>>) = files
        .iter()
        .enumerate()
        .zip(&hits)
        .filter(|(_, hit)| hit.is_none())
        .map(|((row, file), _)| (file.clone(), identities.get(row).and_then(|identity| git::parse_oid(identity.strip_prefix("git:")?.as_bytes()))))
        .unzip();
    let fresh = if unread.is_empty() {
        Vec::new()
    } else {
        let mut read: Vec<_> = read_all(root.to_owned(), unread.clone(), largest_file, digests, readers, true).into_iter().map(|answer| (answer, false)).collect();
        absent(store, root, &unread, |row| oids[row], &mut read, largest_file, digests, true);
        read.into_iter().map(|(answer, _)| answer).collect()
    };
    around(hits, fresh)
}

/// `check` of each of `rows` rows, in their order, on the threads that open
/// worktree files (`opening_pool`): a check opens and reads the file it is of.
fn checked<T: Send>(rows: usize, readers: Option<u32>, check: impl Fn(usize) -> Option<T> + Sync) -> Vec<Option<T>> {
    if rows == 0 {
        return Vec::new();
    }
    let work = || (0..rows).into_par_iter().map(&check).collect();
    crate::acquire::on_pool(&crate::acquire::opening_pool(readers, rows), work)
}

/// Every hit, but one for a file the disk does not hold whose blob a scan of
/// it would not parse — not held, not a regular blob, or one checkout would
/// rewrite: that one is read again, so its record never depends on what a
/// cache held.
fn confirmed(root: &str, store: &TreeObjects, files: &[String], hits: Vec<Option<(crate::read::Read, String, bool)>>) -> Vec<Option<(crate::read::Read, String)>> {
    let asked: Vec<(usize, Oid)> = hits
        .iter()
        .enumerate()
        .filter_map(|(row, hit)| {
            let (_, identity, true) = hit.as_ref()? else { return None };
            Some((row, git::parse_oid(identity.strip_prefix("git:")?.as_bytes())?))
        })
        .collect();
    let mut hits: Vec<_> = hits.into_iter().map(|hit| hit.map(|(read, identity, _)| (read, identity))).collect();
    if asked.is_empty() {
        return hits;
    }
    let at = Path::new(root);
    let pairs: Vec<(&str, gix_hash::ObjectId)> = asked.iter().map(|(row, oid)| (files[*row].as_str(), gix_hash::ObjectId::from_bytes_or_panic(oid))).collect();
    let read = match (store.held(at), store.rewrites(at)) {
        (Some(objects), Some(rewrites)) => crate::git_store::committed(&objects, rewrites, at, &pairs, u64::MAX),
        _ => Vec::new(),
    };
    for (at, (row, _)) in asked.iter().enumerate() {
        if !matches!(read.get(at), Some(crate::git_store::Committed::Blob(_))) {
            hits[*row] = None;
        }
    }
    hits
}

/// What `kept` holds for `file` under `identity`, when this scan would parse
/// it, and whether the disk does not hold the file.
fn held(root: &str, file: &str, identity: &str, largest_file: Option<u32>, kept: Kept) -> Option<(crate::read::Read, bool)> {
    let read = kept(identity, file)?;
    // A parse is kept whatever limit read it, so one over this scan's is read again, to be
    // declined; a reader that measured nothing leaves the size to the file on disk, and a
    // size neither tells is read again, which declines by the bytes'. No limit is the
    // default a fresh read applies (`acquire.rs`), not none.
    let limit = u64::from(largest_file.unwrap_or(LARGEST_FILE));
    let bytes = read.size.as_ref().map(|size| u64::from(size.bytes));
    let path = Path::new(root).join(file);
    let over = bytes.or_else(|| std::fs::metadata(&path).ok().map(|entry| entry.len())).is_none_or(|bytes| bytes > limit);
    if over {
        return None;
    }
    if let Some(hex) = identity.strip_prefix("git:") {
        let oid = git::parse_oid(hex.as_bytes())?;
        // A file the disk does not hold is the blob its identity names, where a
        // scan reads that blob (`confirmed`).
        let file = match std::fs::File::open(path) {
            Ok(file) => file,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Some((read, true)),
            Err(_) => return None,
        };
        let mut source = Vec::new();
        file.take(limit + 1).read_to_end(&mut source).ok()?;
        if source.len() as u64 > limit || !crate::parse_origin::names(&oid, &source) {
            return None;
        }
    }
    Some((read, false))
}

/// Every row in order: a hit as `kept` gave it, a miss as `fresh` read it.
fn around(hits: Vec<Option<(crate::read::Read, String)>>, fresh: Vec<Answer>) -> (Vec<Answer>, Vec<bool>) {
    let mut fresh = fresh.into_iter();
    let mut read = Vec::with_capacity(hits.len());
    let mut answered = Vec::with_capacity(hits.len());
    for hit in hits {
        answered.push(hit.is_some());
        match hit {
            Some((held, identity)) => read.push((held, identity, Outcome::Parsed)),
            None => read.extend(fresh.next()),
        }
    }
    (read, answered)
}

/// Where every request of every parsed file lands. A module's and a
/// stylesheet's go through `resolvers`, landing against `known`; a language
/// that resolves over the tree asks `world`, whose indexes are built here,
/// before the pool, for the languages this slice holds.
pub(super) fn resolve_all(
    root: &Path,
    files: &[String],
    read: &[Answer],
    resolvers: &Resolvers,
    world: &World,
    known: Option<&HashMap<String, u32>>,
) -> Vec<Reached> {
    let mut languages: Vec<Language> = files.iter().filter_map(|file| language_of(file)).collect();
    languages.sort_unstable_by_key(|language| *language as u8);
    languages.dedup();
    crate::stages::summed(crate::stages::Sum::Index, || world.prewarm(languages));
    let resolving = ThreadPoolBuilder::new()
        .num_threads(resolving_width().min(files.len().max(1)))
        .build();
    let work = || {
        files
            .par_iter()
            .zip(read.par_iter())
            .map(|(file, (held, _, outcome))| crate::stages::summed(crate::stages::Sum::Resolve, || {
                let mut reached = Reached::default();
                if !outcome.parsed() {
                    return reached;
                }
                let from = root.join(file);
                let listing = known.map(|paths| paths as &dyn crate::repo_path::Listing);
                let language = language_of(file).unwrap_or(Language::Module);
                let runtime = ResolutionKind::Runtime.for_file();
                let compiler = ResolutionKind::Type.for_file();
                for (index, request) in held.requests.iter().enumerate() {
                    // A component's request is its own block's.
                    let language = match language {
                        Language::Component if request.kind == crate::read::Kind::Asset => Language::Style,
                        Language::Component => Language::Module,
                        language => language,
                    };
                    let landed: Vec<String> = match language {
                        Language::Style => {
                            resolvers.resolve_style(root, &from, &request.value, listing, &mut reached.candidates).into_iter().collect()
                        },
                        Language::Module if request.glob => {
                            crate::resolve_glob::bounded(world, file, &request.value, &mut reached.listed)
                        },
                        Language::Module => {
                            let requests = if request.kind == crate::read::Kind::Type { &compiler } else { &runtime };
                            resolvers.resolve_from(root, &from, &request.value, listing, requests, &mut reached.candidates).into_iter().collect()
                        },
                        _ => world.resolve(language, file, &request.value, request.item, request.prefix, &mut reached.candidates),
                    };
                    let mut landed = landed.into_iter();
                    reached.first.push(landed.next().unwrap_or_default());
                    reached.more.extend(landed.map(|file| (index as u32, file)));
                }
                reached.candidates.sort_unstable();
                reached.candidates.dedup();
                reached.listed.sort_unstable();
                reached.listed.dedup();
                reached
            }))
            .collect()
    };
    crate::acquire::on_pool(&resolving, work)
}

#[cfg(test)]
#[path = "batch_walk_tests.rs"]
mod tests;
