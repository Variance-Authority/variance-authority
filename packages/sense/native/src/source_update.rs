//! A warm update of the source index, made on this side.
//!
//! `updateSourceIndex` opened the whole chain as objects (a second and a half
//! on Kibana), asked each file's record whether it still stood, and folded what
//! it reused back into a diff to publish. Every one of those steps is a
//! question the chain and the tree already answer: which records the tree still
//! vouches for, which files the walk has to open, and what differs from what is
//! held. So the chain is read in place, the records that stand are the ones
//! whose digest git names and whose witnessed directories did not move, the
//! walk (`batch.rs`) opens only the files past them, and one delta is written.
//!
//! What stays JavaScript's is what it owns: the configuration digest, which
//! `reuse.ts` derives from the resolver options. Every index is made here: one with no chain to stand on starts from
//! another checkout's or CI's (`source_update_seed.rs`), or the tree where none fits; what it cannot do is an error.
//!
// compass: variance-authority.reach.source-index

use std::borrow::Cow;
use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::sync::Arc;

use rayon::prelude::*;
use rustc_hash::{FxHashMap, FxHashSet};

use crate::acquire::{declined_for_size, still_too_large, LARGEST_FILE};
use crate::batch::{neighbours, texting, walk_settled, GraphOptions, Neighbours, WalkedRows};
use crate::chain_lookup::{fold, held_parses, At};
use crate::compact::{merged, Layer};
use crate::emitted::Listing;
use crate::generation::{encode_generation, encode_generation_carrying, Deleted, Generation};
use crate::git::Oid;
use crate::index::way;
use crate::log::{written, LogSegment, Over};
use crate::order::code_unit;
use crate::package_graph::names_object;
use crate::parse_store::{self, Parse};
use crate::read::Read;
use crate::record::{Indexed, Settling};
use crate::world::World;

#[path = "source_update_reach.rs"]
mod reach;
use reach::Reached;
#[path = "source_update_seed.rs"]
mod seed;
#[path = "source_update_open.rs"]
pub(crate) mod open;
#[path = "source_update_runs.rs"]
mod runs;
use runs::{Place, Runs};
#[path = "source_update_types.rs"]
mod types;
pub use types::{OtherIndex, UpdateOptions, Updated};

/// The tree an update is made against.
pub(crate) struct Tree<'t> {
    pub paths: &'t [String],
    pub at: &'t HashMap<String, u32>,
    pub oids: &'t [Oid],
    pub seeds: &'t [String],
    pub listing: Arc<Listing>,
    pub regular: &'t [bool],
    pub unhashed: &'t [String],
    /// The files a language that resolves over the tree asks about, sorted: git's
    /// listing, or the disk's for a directory git does not list.
    pub world: (&'t HashMap<String, u32>, &'t [String]),
    /// Told of each tracked file read, and asked which parses may be shared.
    pub from_blob: &'t crate::parse_origin::FromBlob,
    /// The object store every round's walk reads from.
    pub store: &'t crate::acquire::TreeObjects,
    /// The parse stores the tree holds, read through so the ones its listing opened are not read again.
    pub stores: &'t parse_store::TreeStores,
    /// What makes this tree carried by the segment the update writes, when a watch covers it.
    #[cfg(unix)]
    pub carry: Option<crate::held_listing::Meta>,
}

/// A file the walk opened, and what the index will hold of it.
struct Row {
    indexed: Indexed,
    identity: String,
    /// Where its parse lies among the runs, when it was parsed here.
    parse: Option<Place>,
    /// What `ask grep` rules the file out by, kept apart from the parse the run holds.
    signature: Option<Vec<u32>>,
    parsed: bool,
    /// Answered by a store rather than read.
    kept: bool,
}

/// The update, and whether it lost the race: another writer published between
/// the read of the chain and this update's publication, which wrote nothing.
/// `opening` is the open stage, started by the caller before it read the carry;
/// `handed` the chain the listing opened, taken where it is the one this update would open.
pub(crate) fn update(o: UpdateOptions, tree: Tree, trusted: bool, opening: crate::stages::Stage, handed: Option<open::Handed>) -> napi::Result<(Updated, bool)> {
    let fail = |error: String| napi::Error::from_reason(format!("the source index at {} did not update: {error}", o.index));
    // A chain this update cannot stand on — unreadable, legacy, damaged, or one whose
    // read panicked (`trusted` false) — is replaced as a missing one is. One made under
    // another configuration is stood on with none of its records trusted: every file is
    // resolved again and only what differs is written, so its base stays.
    let mut own_index = None;
    let index = open::chain(handed.as_ref(), &mut own_index, &o.index, trusted);
    let (unreadable, found) = (index.is_err(), index.as_ref().ok().and_then(Option::as_ref).map(Result::as_ref));
    let read = found.map(|found| found.map_or_else(|chain| chain, crate::index_chain::OpenedChain::chain));
    let opened = found.and_then(Result::ok).map(crate::index_chain::OpenedChain::layers);
    let configured = opened.as_ref().is_some_and(|layers| layers.last().and_then(|layer| layer.config) == Some(o.config.as_str()));
    // A chain left behind for a segment that does not read is told apart from one
    // that only predates the manifest, and one another release wrote from both.
    let (rebuilt, version) = match (&read, &opened) {
        (None, _) if unreadable => (Some("damaged".to_string()), None),
        (Some(_), None) if !trusted => (Some("damaged".to_string()), None),
        (Some(chain), None) if chain.dropped > 0 || chain.segments.iter().any(|bytes| Layer::open(bytes).is_err()) => {
            let version = chain.segments.iter().find_map(|bytes| crate::stored::written(bytes));
            (Some(if version.is_some() { "other-version" } else { "damaged" }.to_string()), version)
        }
        _ => (None, None),
    };
    // An update with no chain starts from another's and writes what differs over it. Over a chain that
    // stands, CI's is handed only once the mainline's base moved past it, and becomes the new base.
    let (other, clean, beside) = match (&opened, trusted) {
        (None, true) => seed::chosen(&o),
        (Some(_), true) => seed::moved(&o),
        _ => (None, false, None),
    };
    let opened = if other.is_some() { None } else { opened };
    let chain = if opened.is_some() { read } else { None };
    let seeded = other.is_some();
    // `base`: how many of `segments` are the base, the rest the working layer.
    let other_layers: Vec<Layer>;
    let (layers, segments, base): (&[Layer], &[crate::index_chain::Bytes], usize) = match (opened, chain, &other) {
        (Some(layers), Some(chain), _) => (layers, &chain.segments, chain.segments.len() - chain.working),
        // `seed::other` opened every one of its segments: the same bytes open again.
        (_, _, Some((_, other))) => {
            other_layers = seed::opened(other).ok_or_else(|| fail("another checkout's index it had opened did not open again".into()))?;
            (&other_layers, &other.segments, other.segments.len() - other.working)
        }
        _ => (&[], &[], 0),
    };
    let configured = configured || (seeded && !layers.is_empty());
    // The other checkout's store, and the signatures beside it, are read after this one's and never written: its parses
    // prove its records here and answer a file read again. Listed before the update chose whose index it starts from, it
    // joins here and is recorded beside this one's store for every later reader; with none of its own, none is read after.
    let mut looked: Vec<String> = o.stores.clone().unwrap_or_default();
    if let Some(store) = beside.filter(|store| !looked.is_empty() && !looked.contains(store)) {
        crate::checkout_layers::started_from(&looked[0], &store);
        looked.push(store);
    }
    // A donor that was itself seeded holds its records' parses where its own record points, the
    // primary's donor among them, whose store the caller listed already.
    crate::checkout_layers::started_through(&mut looked);
    // Stores the listing opened come with every key folded; any others are folded here.
    let (held, own) = (tree.stores.at(looked.clone()), std::cell::OnceCell::new());
    let (stores, store) = (held.stores(), held.folded().unwrap_or_else(|| own.get_or_init(|| held.stores().open())));
    let unsigned = crate::grep_signatures::Unsigned::beside(&looked);
    let kept = |identity: &str, file: &str| store.view(identity, &way(file)).filter(|_| !unsigned.of(identity))?.read();

    let mut held_directories: HashMap<&str, &str> = HashMap::new();
    for layer in layers {
        let (stored, directories) = (&layer.stored, &layer.directories);
        for row in 0..directories.deleted.len() {
            held_directories.remove(stored.text(directories.deleted.at(row)));
        }
        for row in 0..directories.path.len() {
            held_directories.insert(stored.text(directories.path.at(row)), stored.text(directories.digest.at(row)));
        }
    }
    let mut directories = crate::tree::directories(tree.paths);
    let resolve_root = crate::resolve::checkout_root(Path::new(&o.root));
    let emitted = crate::emitted::Emitted::walked(&resolve_root, Arc::clone(&tree.listing), tree.store);
    directories.extend(emitted.workspace_answers());
    let mut moved: HashSet<&str> = directories
        .iter()
        .filter(|(path, digest)| held_directories.get(path.as_str()) != Some(&digest.as_str()))
        .map(|(path, _)| path.as_str())
        .collect();
    moved.extend(held_directories.keys().filter(|path| !directories.contains_key(**path)));

    let folded = fold(&layers);
    let (root, largest) = (Path::new(&o.root), u64::from(o.largest_file.unwrap_or(LARGEST_FILE)));
    let valid: FxHashMap<&str, At> = folded
        .par_iter()
        .filter(|_| configured)
        .filter(|(file, at)| {
            let (layer, row) = **at;
            let (stored, records) = (&layers[layer].stored, &layers[layer].records);
            let Some(digest) = stored.optional(records.digest.at(row)) else { return false };
            let Some(&index) = tree.at.get(**file) else { return false };
            names_object(digest, &tree.oids[index as usize])
                && (!seeded || clean || seed::proven(&layers, store, file, digest))
                // A file added or removed beside the ones a record listed can change what it resolves
                // to, so a record that listed a moved directory is resolved again, its parse kept.
                && (moved.is_empty() || !records.witnesses_of(stored, row).any(|directory| moved.contains(directory)))
                // Git's object is the cleaned bytes and a decline was decided on
                // the checked-out ones, so it holds while those are still over.
                && records
                    .unknown_of(stored, row)
                    .is_none_or(|unknown| !declined_for_size(file, unknown) || still_too_large(root, file, largest))
        })
        .map(|(file, at)| (*file, *at))
        .collect();

    let readable: FxHashSet<String> = o.readable.into_iter().collect();
    let mut walked: FxHashMap<String, Row> = FxHashMap::default();
    // The runs are written beside the index: a directory that refuses them refuses the index, and it is left as it was.
    let runs = Runs::beside(Path::new(&o.index));
    let mut reached = Reached::from(tree.seeds, valid.len());
    let mut settled: Option<(HashSet<String>, HashSet<String>, HashSet<String>)> = None;
    // One world for every round: what it builds over the tree (Rust's module
    // tree, read from every `.rs` file) is the same each round.
    let read_by_world = Neighbours::default();
    let parsing = neighbours(&o.root, tree.at, tree.oids, o.largest_file, o.readers, &kept, tree.from_blob, tree.store, &read_by_world);
    let live_text = texting(&o.root);
    let text = |file: &str| {
        let oid = tree.at.get(file).map(|row| &tree.oids[*row as usize]);
        tree.store.staged_text(root, file, oid).unwrap_or_else(|| live_text(file))
    };
    let world = World::new(Some(tree.world.0), Some(tree.world.1)).reading(&parsing, &text);
    opening.end();
    let walking = crate::stages::start("walk", &crate::stages::WALK);
    loop {
        reached.walk(&layers, &valid, &walked, &readable);
        if reached.need.is_empty() {
            break;
        }
        let need = std::mem::take(&mut reached.need);
        let (builtins, code, dirs) = settled.get_or_insert_with(|| {
            (
                o.builtins.iter().cloned().collect(),
                o.code_extensions.iter().cloned().collect(),
                directories.keys().cloned().collect(),
            )
        });
        let settling = Settling { builtins, code, remembering: true, directories: dirs };
        let WalkedRows { files, rows } = walk_settled(
            GraphOptions {
                root: o.root.clone(),
                seeds: need.clone(),
                largest_file: o.largest_file,
                readers: o.readers,
                tsconfig: crate::resolve::Tsconfig::from_js(o.tsconfig.clone()),
                condition_names: o.condition_names.clone(),
                include_parses: false,
            },
            tree.at,
            tree.oids,
            Arc::clone(&tree.listing),
            &world,
            &read_by_world,
            &|file| valid.contains_key(file) || walked.contains_key(file),
            &kept,
            tree.from_blob,
            tree.store,
            |slice| runs::settled(slice, &settling, &runs),
        );
        let before = walked.len();
        walked.extend(files.into_iter().zip(rows));
        // What was needed is walked on from: a file the walk did not build would be walked for again, forever.
        if let Some(file) = need.iter().find(|file| !walked.contains_key(file.as_str())).or(need.first().filter(|_| walked.len() == before)) {
            return Err(fail(format!("{file} was reached and not read")));
        }
        reached.stack.extend(need.into_iter().map(Cow::Owned));
    }

    walking.end();
    let files = (reached.old.len() + reached.new.len()) as u32;
    let reread = reached.new.len() as u32;
    let parsed = reached.new.iter().filter(|file| walked[file.as_str()].parsed && !walked[file.as_str()].kept).count() as u32;
    let runs = match runs.into_inner() {
        Ok(runs) => runs,
        Err(error) => {
            let from = other.as_ref().map(|(path, _)| path.clone());
            return Ok((Updated { files, reread, parsed, published: false, refused: Some(format!("{}: the walk's parse runs: {error}", o.index)), rebuilt, written: version, from }, false));
        }
    };
    let recording = crate::stages::start("records", &crate::stages::NONE);
    // The runs, opened in place: every parse this update writes is copied from them.
    let opened = crate::compact::opened(&runs.runs(), "parse run").map_err(fail)?;

    // Records: what the walk built and the index does not already say, and what nothing reaches.
    let mut puts: Vec<(&str, &Indexed)> = Vec::new();
    let mut retired: Vec<(&str, Option<&str>)> = Vec::new();
    for file in &reached.new {
        let row = &walked[file.as_str()];
        match folded.get(file.as_str()) {
            Some(&(layer, at)) => {
                let (stored, records) = (&layers[layer].stored, &layers[layer].records);
                if records.indexed(stored, at) != row.indexed {
                    puts.push((file, &row.indexed));
                }
                let digest = stored.optional(records.digest.at(at));
                if digest != row.indexed.record.digest.as_deref() {
                    retired.push((file, digest));
                }
            }
            None => puts.push((file, &row.indexed)),
        }
    }
    let mut deleted_records: Vec<String> = Vec::new();
    for (&file, &(layer, at)) in &folded {
        if reached.old.contains(file) || reached.new.contains(file) {
            continue;
        }
        deleted_records.push(file.to_owned());
        let (stored, records) = (&layers[layer].stored, &layers[layer].records);
        retired.push((file, stored.optional(records.digest.at(at))));
    }

    // Parses: a key is kept while some reached record names it. Only the digests
    // that moved can have lost their last user, so those are the ones looked at.
    // A row with a place was parsed anew here (`runs::settled` decides which);
    // one without is the store's, when the store answered it.
    let fresh: Vec<(String, Parse)> = reached
        .new
        .iter()
        .map(|file| (file, &walked[file.as_str()]))
        .filter_map(|(file, row)| match row.parse {
            Some(place) => Parse::of(Some(store), &row.identity, file, false, Some(Parse::View(runs::view(&opened, place)))),
            None if row.kept && row.parsed && !row.identity.is_empty() => Parse::of(Some(store), &row.identity, file, true, None),
            None => None,
        })
        .collect();
    // What this update parsed of the blob it is named by that no store holds, for every root after it.
    let parsed_here = reached.new.iter().map(|file| (file, &walked[file.as_str()]));
    // A row with a place was parsed anew here (`runs::settled`).
    let parsed_here = parsed_here.filter(|(file, row)| row.parse.is_some() && tree.from_blob.shares(&row.identity, &way(file)));
    // The store serves the next root and the index this one. Neither reads the other, but each encodes all it holds at once: written side by side, their peaks add, so the store is written first.
    recording.end();
    crate::stages::timed("store", || {
        stores.add_unheld(store, parsed_here.clone().filter_map(|(file, row)| Some((row.identity.as_str(), way(file), runs::view(&opened, row.parse?)))));
        crate::grep_signatures::add_parsed(o.stores.as_deref(), parsed_here.map(|(_, row)| (row.identity.as_str(), row.signature.as_deref())));
    });
    let recording = crate::stages::start("records", &crate::stages::NONE);
    // A closure, so its early returns and `?` land here and the walk is still dropped below.
    let updated = (|| {
        let mut interest: HashSet<&str> = retired.iter().filter_map(|(_, digest)| *digest).collect();
        interest.extend(reached.new.iter().map(|file| walked[file.as_str()].identity.as_str()).filter(|digest| !digest.is_empty()));
        let held = if interest.is_empty() { HashSet::new() } else { held_parses(&layers, &interest) };
        let users: HashSet<String> = if retired.is_empty() {
            HashSet::new()
        } else {
            let wanted: HashSet<&str> = retired.iter().filter_map(|(_, digest)| *digest).collect();
            let mut users: HashSet<String> = valid
                .par_iter()
                .filter(|(file, _)| reached.old.contains(**file))
                .filter_map(|(file, &(layer, at))| {
                    let (stored, records) = (&layers[layer].stored, &layers[layer].records);
                    let digest = stored.optional(records.digest.at(at))?;
                    wanted.contains(digest).then(|| parse_store::key(digest, &way(file)))
                })
                .collect();
            users.extend(fresh.iter().map(|(key, _)| key.clone()));
            users
        };
        let mut deleted_parses: Vec<String> = retired
            .iter()
            .filter_map(|(file, digest)| Some(parse_store::key((*digest)?, &way(file))))
            .filter(|key| {
                let (digest, way) = crate::generation::key_parts(key);
                held.contains(&(digest.to_owned(), way.to_owned())) && !users.contains(key)
            })
            .collect();
        // Over another checkout's layers, a parse held may be of bytes it edited:
        // the one read here is written over it.
        let mut parses: Vec<(String, Parse)> = fresh
            .into_iter()
            .filter(|(key, _)| {
                let (digest, way) = crate::generation::key_parts(key);
                seeded || !held.contains(&(digest.to_owned(), way.to_owned()))
            })
            .collect();

        let mut put_directories: Vec<(String, String)> = directories
            .iter()
            .filter(|(path, digest)| held_directories.get(path.as_str()) != Some(&digest.as_str()))
            .map(|(path, digest)| (path.clone(), digest.clone()))
            .collect();
        let mut deleted_directories: Vec<String> =
            held_directories.keys().filter(|path| !directories.contains_key(**path)).map(|path| (*path).to_owned()).collect();

        // A configuration that changed alone is still published, or every update after it resolves again.
        let unchanged = configured && puts.is_empty()
            && deleted_records.is_empty()
            && parses.is_empty()
            && deleted_parses.is_empty()
            && put_directories.is_empty()
            && deleted_directories.is_empty();
        #[cfg(unix)]
        let listing = tree.carry.map(|mut meta| {
            meta.config = Some(o.config.clone());
            meta.files = files;
            crate::held_listing::columns(tree.paths, tree.oids, tree.regular, tree.unhashed, &meta)
        });
        #[cfg(not(unix))]
        let listing: Option<Vec<crate::segment::Column>> = None;
        let carried = |segment: Vec<u8>, listing: Option<Vec<crate::segment::Column>>| -> Result<Vec<u8>, String> {
            #[cfg(unix)]
            if let Some(listing) = listing {
                return crate::held_listing::carried(&segment, listing);
            }
            let _ = &listing;
            Ok(segment)
        };
        let segment = |reference: &crate::index_chain::Reference| LogSegment { digest: reference.digest.clone(), length: reference.length as i64 };
        let (references, published): (Vec<LogSegment>, Over) = match chain {
            Some(chain) => (chain.references.iter().map(segment).collect(), Over::Published(chain.published())),
            // A chain rebuilt is replaced only while it is still the one read;
            // a first build only where nothing was published.
            None => (Vec::new(), match &read {
                Some(read) => Over::Published(read.published()),
                None if unreadable => Over::Anything,
                None => Over::Nothing,
            }),
        };
        // A chain rebuilt rather than updated leaves nothing of its own behind.
        let stale: Vec<LogSegment> = match (chain, &read) {
            (None, Some(read)) => read.references.iter().map(segment).collect(),
            _ => Vec::new(),
        };
        // The working layer and this delta become the next working layer: an update
        // rewrites what changed since the index was readied, and never the base.
        // Over another checkout's layers, its base is copied, and none of the references is this one's.
        let own = if seeded { 0 } else { base };
        let beneath: Vec<&[u8]> = segments[..base].iter().map(|segment| &segment[..]).collect();
        let mut writing: Vec<&[u8]> = if seeded { beneath.clone() } else { Vec::new() };
        // A first update has no base to carry a working layer over: what it writes
        // is the base, and readying finds nothing to fold.
        let layered = usize::from(chain.is_some() || (seeded && base > 0));
        let replaced: Vec<LogSegment> = references[own..].iter().chain(&stale).cloned().collect();
        // Another checkout's listing is of its own tree, never carried here.
        let listing = if seeded { Some(listing.unwrap_or_default()) } else { listing };
        let from = other.as_ref().map(|(path, _)| path.clone());
        recording.end();
        let encoding = crate::stages::start("encode", &crate::stages::NONE);
        if unchanged {
            let Some(listing) = listing else {
                encoding.end();
                return Ok((Updated { files, reread, parsed, published: false, refused: None, rebuilt, written: version, from }, false));
            };
            // Nothing to publish, and a listing to carry: the working layer is written
            // again with it, so the next update can ask Watchman from here. Over
            // another checkout's layers, its segments are this index, and no record is encoded.
            let working: Vec<&[u8]> = segments[base..].iter().map(|segment| &segment[..]).collect();
            let working = match working.as_slice() {
                [] => encode_generation_carrying::<Read>(&Generation { config: Some(&o.config), directories: &[], parses: &[], records: &[], deleted: Deleted::default() }, listing),
                [only] => carried(only.to_vec(), Some(listing)).map_err(fail)?,
                _ => carried(merged(&beneath, &working).map_err(fail)?, Some(listing)).map_err(fail)?,
            };
            encoding.end();
            writing.push(&working);
            return match crate::stages::timed("write", || match (seeded, &published) {
                (false, Over::Published(expected)) => crate::log::written_same_content(&o.index, expected, &references[..own], &writing, &replaced, layered),
                // Another checkout's facts, none read again: its identity is this index's.
                (true, _) => crate::log::written_as(&o.index, published, other.as_ref().map_or(&[][..], |(_, chain)| chain.published()), &references[..own], &writing, &replaced, layered),
                _ => written(&o.index, published, &references[..own], &writing, &replaced, layered),
            }) {
                Ok(still) => Ok((Updated { files, reread, parsed, published: seeded && still, refused: None, rebuilt, written: version, from }, !still)),
                Err(error) => Ok((Updated { files, reread, parsed, published: false, refused: Some(format!("{}: {error}", o.index)), rebuilt, written: version, from }, false)),
            };
        }

        puts.sort_by(|left, right| code_unit(left.0, right.0));
        parses.sort_by(|left, right| code_unit(&left.0, &right.0));
        parses.dedup_by(|left, right| left.0 == right.0);
        put_directories.sort_by(|left, right| code_unit(&left.0, &right.0));
        for keys in [&mut deleted_records, &mut deleted_parses, &mut deleted_directories] {
            keys.sort_by(|left, right| code_unit(left, right));
            keys.dedup();
        }
        let parse_rows: Vec<(&str, &Parse)> = parses.iter().map(|(key, parse)| (key.as_str(), parse)).collect();
        let generation = Generation {
            config: Some(&o.config),
            directories: &put_directories,
            parses: &parse_rows,
            records: &puts,
            deleted: Deleted { parses: &deleted_parses, records: &deleted_records, directories: &deleted_directories },
        };

        // With no working layer, the delta is the working layer: its listing is
        // encoded with it, rather than carried into a copy of it.
        let working = if segments.len() == base {
            encode_generation_carrying(&generation, listing.unwrap_or_default())
        } else {
            let delta = encode_generation(&generation);
            let mut working: Vec<&[u8]> = segments[base..].iter().map(|segment| &segment[..]).collect();
            working.push(&delta);
            carried(merged(&beneath, &working).map_err(fail)?, listing).map_err(fail)?
        };
        encoding.end();
        writing.push(&working);
        // Another writer between the read and here: its chain is not the one this delta is against.
        let outcome = crate::stages::timed("write", || written(&o.index, published, &references[..own], &writing, &replaced, layered));
        let refused = match &outcome {
            Ok(false) => Some(format!("{}: another writer published it after this update read it", o.index)),
            Ok(true) => None,
            Err(error) => Some(format!("{}: {error}", o.index)),
        };
        let lost = matches!(outcome, Ok(false));
        Ok((Updated { files, reread, parsed, published: refused.is_none(), refused, rebuilt, written: version, from }, lost))
    })();
    // Freeing every row the walk read takes a third of a second on a large tree, and nothing waits for it.
    std::thread::spawn(move || drop(walked));
    updated
}
