//! The parses a cache keeps for every root it indexes.
//!
//! A parse is a function of a file's bytes and the way they are read (`way` in
//! `index.rs`), so it is kept under that key and nothing else: no path, no
//! root, no generation. A checkout, a directory in it and a worktree cut from
//! it read the same bytes, and the first of them to parse a module answers the
//! rest. A root's own chain still holds the parses its records name; this is
//! where a root with no record for a file looks before it opens the file.
//!
//! The store is a parses-only immutable log (`log.rs`): segments named by
//! their content, behind a manifest one writer at a time publishes under the
//! log's lock. A key's value is a function of the key, so two writers that add
//! the same key add the same row, and a writer the chain moved under skips its
//! append rather than waits: the next update that parses the file adds it.
//!
//! What is kept is reclaimed by reachability, as `git gc` keeps what a ref
//! names: a key no root chain in the cache names is dropped once the segment
//! that added it is older than the grace a writer needs between appending here
//! and publishing the root that names it.

// compass: variance-authority.reach.source-index

use std::collections::HashSet;
use std::sync::{Arc, Mutex, PoisonError};
use std::time::{Duration, SystemTime};

use napi_derive::napi;

use rayon::prelude::*;
use rustc_hash::FxHashMap;

use crate::chain_lookup::parse_fold;
use crate::compact::{compacted, Layer, ParseView};
use crate::read::Read;
use crate::segment::{Collected, Strings};
use crate::index::parses_only;
use crate::index_chain::{read_chain, Chain};
use crate::log::{Store, SEGMENTS};
use crate::order::code_unit;
use crate::parse_columns::{ParseColumns, ParseRow};

/// The stores an update reads, opened: the first is the one it appends to.
pub(crate) struct Stores {
    chains: Vec<(String, Held)>,
}

/// One store as it was read.
enum Held {
    Read(Chain),
    Missing,
    /// A manifest that names no chain: its bytes, so a writer replaces only them.
    Unreadable(Vec<u8>),
}

/// Every key the stores hold, to the layer and row that hold it.
pub(crate) struct Opened<'c> {
    layers: Vec<Layer<'c>>,
    keys: FxHashMap<(&'c str, &'c str), (usize, usize)>,
}

impl Stores {
    /// The stores at `paths`; one that cannot be read holds nothing.
    pub(crate) fn read(paths: &[String]) -> Self {
        let held = |path: &String| match read_chain(path) {
            Ok(Some(chain)) => Held::Read(chain),
            Ok(None) => Held::Missing,
            Err(_) => std::fs::read(path).map_or(Held::Missing, Held::Unreadable),
        };
        Stores { chains: paths.iter().map(|path| (path.clone(), held(path))).collect() }
    }

    pub(crate) fn open(&self) -> Opened<'_> {
        Opened::answering(Some(self), None)
    }

    /// Add `rows` to the first store, as one segment; the store as one when it
    /// has grown past [`SEGMENTS`], lost a segment to damage or holds one that
    /// does not open, which heals it.
    /// `false`, and nothing written, when another
    /// writer published between the read and here.
    pub(crate) fn append<P: ParseRow>(&self, rows: &[(&str, &P)]) -> std::io::Result<bool> {
        let Some((path, chain)) = self.chains.first() else { return Ok(false) };
        if rows.is_empty() {
            return Ok(false);
        }
        let segment = parses_only(rows);
        // A manifest that cannot be read is written over, as long as it is still the one read:
        // left in place, it would refuse every append after, and every root would parse again.
        let chain = match chain {
            Held::Read(chain) => chain,
            Held::Missing => return Store { path, published: None, references: &[] }.appended(&segment),
            Held::Unreadable(bytes) => return Store { path, published: Some(bytes), references: &[] }.appended(&segment),
        };
        let store = Store { path, published: Some(chain.published()), references: &chain.references };
        // A store that is damaged, or holds a layer this build cannot open, is written whole from
        // what reads: appending past the gap would add what no reader reaches, and every root
        // after would parse it again.
        let readable = opened(chain).len();
        if chain.damaged() == 0 && readable == chain.segments.len() && (chain.references.len() < SEGMENTS || chain.dropped > 0) {
            return store.appended(&segment);
        }
        let mut layers: Vec<&[u8]> = chain.segments.iter().take(readable).map(|segment| &segment[..]).collect();
        layers.push(&segment);
        store.rewritten(&compacted(&layers).map_err(std::io::Error::other)?)
    }

    /// Add to the first store each of `read`, as `(digest, way, parse)`, that
    /// none of the stores holds. A store not written costs the next root a
    /// parse, never an answer, so a failed write is dropped.
    pub(crate) fn add_unheld<'r, P: ParseRow>(&self, opened: &Opened, read: impl Iterator<Item = (&'r str, String, P)>) {
        let mut rows: Vec<(String, P)> =
            read.filter(|(digest, way, _)| !opened.holds(digest, way)).map(|(digest, way, read)| (key(digest, &way), read)).collect();
        rows.sort_by(|left, right| code_unit(&left.0, &right.0));
        rows.dedup_by(|left, right| left.0 == right.0);
        let rows: Vec<(&str, &P)> = rows.iter().map(|(key, read)| (key.as_str(), read)).collect();
        let _ = self.append(&rows);
    }
}

/// Every key of the stores, when they were read to answer an update.
type Folded<'c> = Option<Opened<'c>>;

self_cell::self_cell!(
    /// Stores as read, with every key they hold when the read was for an update.
    pub(crate) struct OpenStores {
        owner: Stores,
        #[covariant]
        dependent: Folded,
    }
);

impl OpenStores {
    /// The stores at `paths`; with `fold`, every key they hold too, as an update asks them.
    pub(crate) fn read(paths: &[String], fold: bool) -> Self {
        Self::new(Stores::read(paths), |stores| fold.then(|| stores.open()))
    }

    pub(crate) fn stores(&self) -> &Stores {
        self.borrow_owner()
    }

    /// Every key, when it was folded as the stores were read.
    pub(crate) fn folded(&self) -> Option<&Opened<'_>> {
        self.borrow_dependent().as_ref()
    }
}

/// The parse stores a tree last read, under the paths they were read at: a
/// scan reads them once for every frontier, and an update takes the ones its
/// listing read beside git.
#[derive(Default)]
pub(crate) struct TreeStores(Mutex<Option<(Vec<String>, Arc<OpenStores>)>>);

impl TreeStores {
    /// The stores at `paths`, read now unless they are the ones held. None named
    /// leaves the ones held in place.
    pub(crate) fn at(&self, paths: Vec<String>) -> Arc<OpenStores> {
        if paths.is_empty() {
            return Arc::new(OpenStores::read(&paths, false));
        }
        let mut held = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        match held.as_ref() {
            Some((named, stores)) if *named == paths => Arc::clone(stores),
            _ => Arc::clone(&held.insert((paths.clone(), Arc::new(OpenStores::read(&paths, false)))).1),
        }
    }

    /// Hold `stores`, read at `paths`.
    pub(crate) fn hold(&self, paths: Vec<String>, stores: OpenStores) {
        *self.0.lock().unwrap_or_else(PoisonError::into_inner) = Some((paths, Arc::new(stores)));
    }

    /// Hold nothing: the stores were written to since they were read.
    pub(crate) fn forget(&self) {
        *self.0.lock().unwrap_or_else(PoisonError::into_inner) = None;
    }
}

/// A parse an index is written with: read now, or copied as it lies in an
/// encoded segment — a store's, or a run an update encoded as it read.
pub(crate) enum Parse<'r, 's, 'a> {
    Read(&'r Read),
    View(ParseView<'s, 'a>),
}

macro_rules! either {
    ($self:ident, $row:ident => $body:expr) => {
        match $self {
            Parse::Read($row) => $body,
            Parse::View($row) => $body,
        }
    };
}

impl ParseRow for Parse<'_, '_, '_> {
    fn strings<'s>(&'s self, into: &mut Collected<'s>) { either!(self, row => row.strings(into)) }
    fn write(&self, strings: &Strings, into: &mut ParseColumns) { either!(self, row => row.write(strings, into)) }
    fn exports_present(&self) -> bool { either!(self, row => row.exports_present()) }
    fn declares_present(&self) -> bool { either!(self, row => row.declares_present()) }
    fn unknown(&self) -> Option<&str> { either!(self, row => row.unknown()) }
    fn harvested(&self) -> bool { either!(self, row => row.harvested()) }
    fn size(&self) -> Option<crate::source_size::Size> { either!(self, row => row.size()) }
    fn doc(&self) -> Option<(u32, u32, Option<&str>)> { either!(self, row => row.doc()) }
    fn words(&self, item: crate::name_table::Item, at: usize) -> Option<Option<std::borrow::Cow<'_, str>>> { either!(self, row => row.words(item, at)) }
}

impl<'c> Opened<'c> {
    /// What a scan answers a parse from before it reads the file: `held`, a
    /// parse-only segment of the caller's cache, ahead of the `stores`, as one
    /// store whose last layer `held` is. A segment that does not open holds nothing.
    pub(crate) fn answering(stores: Option<&'c Stores>, held: Option<&'c [u8]>) -> Self {
        let mut layers = Vec::new();
        for (_, chain) in stores.iter().flat_map(|stores| &stores.chains) {
            let Held::Read(chain) = chain else { continue };
            layers.extend(opened(chain));
        }
        layers.extend(held.and_then(|bytes| Layer::open(bytes).ok()));
        let keys = parse_fold(&layers);
        Opened { layers, keys }
    }

    /// The row the stores hold under `digest` and `way`.
    pub(crate) fn view(&self, digest: &str, way: &str) -> Option<ParseView<'_, 'c>> {
        let &(layer, row) = self.keys.get(&(digest, way))?;
        Some(ParseView::of(&self.layers[layer], row))
    }

    /// The rows held under each `(digest, way)` of `wanted`, as one parse-only
    /// segment keyed as `keyFor` spells it; a key no store holds is left out.
    pub(crate) fn segment(&self, wanted: impl Iterator<Item = (String, String)>) -> Vec<u8> {
        let mut rows: Vec<(String, ParseView)> =
            wanted.filter_map(|(digest, way)| Some((key(&digest, &way), self.view(&digest, &way)?))).collect();
        rows.sort_by(|left, right| code_unit(&left.0, &right.0));
        rows.dedup_by(|left, right| left.0 == right.0);
        let rows: Vec<(&str, &ParseView)> = rows.iter().map(|(key, view)| (key.as_str(), view)).collect();
        parses_only(&rows)
    }

    pub(crate) fn holds(&self, digest: &str, way: &str) -> bool {
        self.keys.contains_key(&(digest, way))
    }
}

/// The layers of `chain` up to the first that does not open, which ends what
/// it answers, as it ends a chain.
fn opened(chain: &Chain) -> Vec<Layer<'_>> {
    chain.segments.iter().map_while(|bytes| Layer::open(bytes).ok()).collect()
}

impl<'r, 's, 'c> Parse<'r, 's, 'c> {
    /// The keyed parse a walk's row of `file` puts in the index it publishes:
    /// the store's, whole, when the store answered it (`kept`), else `fresh`,
    /// the one parsed now. `None` when the store no longer holds a kept row.
    pub(crate) fn of(store: Option<&'s Opened<'c>>, digest: &str, file: &str, kept: bool, fresh: Option<Self>) -> Option<(String, Self)> {
        let way = crate::index::way(file);
        let parse = if kept { Parse::View(store?.view(digest, &way)?) } else { fresh? };
        Some((key(digest, &way), parse))
    }
}

/// The row key the encoder writes for `digest` and `way`.
pub(crate) use crate::compact::joined as key;

/// The parse keys the chain at `path` holds, as `(digest, way)`; `None` when it
/// cannot be read, which says nothing of what it names. No chain names nothing.
fn named(path: &str) -> Option<HashSet<(String, String)>> {
    match read_chain(path) {
        Ok(Some(chain)) => Some(parse_fold(&opened(&chain)).into_keys().map(|(digest, way)| (digest.to_owned(), way.to_owned())).collect()),
        Ok(None) => Some(HashSet::new()),
        Err(_) => None,
    }
}

/// The git blob a parse key reads, when its identity is one.
fn blob_of(key: &str) -> Option<crate::git::Oid> {
    crate::git::parse_oid(key.strip_prefix("git:")?.split('\0').next()?.as_bytes())
}

/// Drop from the store at `store` every key no chain in `chains` names, unless
/// the segment that holds it was written less than `grace_ms` ago; how many
/// keys went. The store is written again as one segment, and only when a key
/// goes; the signatures beside it are pruned in the same pass, keeping the blobs
/// of the parses kept (`grep_signatures.rs`).
#[napi(catch_unwind)]
pub fn prune_parse_store(store: String, chains: Vec<String>, grace_ms: f64) -> napi::Result<u32> {
    let fail = |error: String| napi::Error::from_reason(format!("the parse store at {store} was not pruned: {error}"));
    let Some(chain) = read_chain(&store).map_err(fail)? else { return Ok(0) };
    // A chain that cannot be read may name any key, so nothing is dropped on its word.
    let Some(live) = chains.par_iter().map(|path| named(path)).reduce(
        || Some(HashSet::new()),
        |all, one| {
            let (mut all, one) = (all?, one?);
            all.extend(one);
            Some(all)
        },
    ) else {
        return Ok(0);
    };
    let grace = Duration::from_millis(grace_ms.max(0.0) as u64);
    let now = SystemTime::now();
    let log = Store { path: &store, published: Some(chain.published()), references: &chain.references };
    let layers = opened(&chain);
    let young: Vec<bool> = chain.references.iter().take(layers.len()).map(|reference| log.young(reference, grace, now)).collect();
    let keys = parse_fold(&layers);
    let mut kept: Vec<(String, ParseView)> = Vec::new();
    for (&(digest, way), &(layer, row)) in &keys {
        if young[layer] || live.contains(&(digest.to_owned(), way.to_owned())) {
            kept.push((key(digest, way), ParseView::of(&layers[layer], row)));
        }
    }
    // The signatures beside the store keep the blobs these parses read, by the same grace.
    let blobs: HashSet<crate::git::Oid> = kept.iter().filter_map(|(key, _)| blob_of(key)).collect();
    let _ = crate::grep_signatures::prune(&store, |blob| blobs.contains(blob), grace);
    let dropped = (keys.len() - kept.len()) as u32;
    if dropped == 0 {
        return Ok(0);
    }
    kept.sort_by(|left, right| code_unit(&left.0, &right.0));
    let rows: Vec<(&str, &ParseView)> = kept.iter().map(|(key, view)| (key.as_str(), view)).collect();
    match log.rewritten(&parses_only(&rows)) {
        Ok(true) => Ok(dropped),
        // Another writer appended meanwhile; the next prune sees what it added.
        Ok(false) => Ok(0),
        Err(error) => Err(fail(error.to_string())),
    }
}
