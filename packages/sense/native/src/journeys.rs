//! Layer-2 journeys, prepared before anyone asks: every recorded case walked
//! once over the static call graph, kept as the call edges the walks placed and
//! each case's package flow, and written beside the source index.
//!
//! The prepared file is stamped with the digests of the recording and of the
//! index manifest it was built from, and with the walk that made it. Preparing
//! again with none of them changed keeps the file as it is; a question finding
//! one changed says the file is stale rather than answering from it
//! (`journeys_read.rs`).

// compass: variance-authority.reach.relations

use std::collections::{BTreeMap, HashMap};

use napi_derive::napi;
use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::compact::Layer;
use crate::index_chain::read_chain;
use crate::journey_read::Journey;
use crate::journeys_fold::{columns, fold, Packages};
use crate::journeys_graph::Graph;
use crate::journeys_record::{record, seeds};
use crate::journeys_roots::Helpers;
use crate::journeys_walk::{walk, Walked};
use crate::package_owners::{owner_of, owners, shown};
use crate::resolve::Tsconfig;
use crate::GitTree;

pub(crate) const FORMAT: u8 = 2;
/// The walk that prepared a file: the addon's version, and a revision moved
/// whenever the walk or the fold changes what it writes within one version.
/// A file another walk prepared is prepared again, never answered from.
pub(crate) const WALK: &str = concat!(env!("CARGO_PKG_VERSION"), "/walk.8");
/// The caller of a case's first placed function: the test itself.
pub(crate) const TEST: u32 = u32::MAX;
/// The package of a file no named manifest sits above.
pub(crate) const NO_PACKAGE: u32 = u32::MAX;
/// Each walk recurses once per placed call; a deep chain needs a deep stack.
const STACK: usize = 256 << 20;

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Meta {
    pub format: u8,
    /// The walk that prepared the file, as [`WALK`] names it.
    #[serde(default)]
    pub walk: String,
    /// sha256 of the recording's journey file.
    pub recording: String,
    /// sha256 of the index manifest.
    pub index: String,
    /// The commit the recording ran at, when it names one.
    pub commit: Option<String>,
    pub cases: u32,
    /// Functions outside the test files the cases entered, summed per case.
    pub functions_entered: u64,
    /// Of those, the ones a walk placed on a route.
    pub placed: u64,
    /// Cases whose walk found no start in the relations.
    pub unstarted: u32,
    /// How many cases started at their own body, a shared suite's, or the
    /// test file's top level.
    pub starts: BTreeMap<String, u32>,
    /// Placed steps by how they are known.
    pub steps: BTreeMap<String, u64>,
    pub calls: u32,
    pub flows: u32,
    /// Specifiers the index did not answer, which the graph resolved itself.
    pub fell_back: u32,
    /// Files the checkout leaves out that the walk could not read, and why
    /// the first of them is not.
    #[serde(default)]
    pub unread: u32,
    #[serde(default)]
    pub first_unread: Option<String>,
    /// The recording's and the index's size and modification time when they
    /// were digested, so a question finds them unmoved without hashing them.
    pub recording_stat: Option<Stat>,
    pub index_stat: Option<Stat>,
}

#[derive(Serialize, Deserialize, Clone, PartialEq, Eq)]
pub(crate) struct Stat {
    pub len: u64,
    /// Nanoseconds since the epoch.
    pub modified: u64,
}

impl Stat {
    pub(crate) fn of(path: &str) -> Option<Stat> {
        let metadata = std::fs::metadata(path).ok()?;
        let modified = metadata.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?.as_nanos() as u64;
        Some(Stat { len: metadata.len(), modified })
    }
}

pub(crate) fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

pub(crate) fn digest_of(path: &str) -> Option<String> {
    std::fs::read(path).ok().map(|bytes| hex(&Sha256::digest(&bytes)))
}

/// The file at `path` is the one stamped: by size and modification time when
/// neither moved since the stamp was taken, and by digest when either did.
/// The stat is taken before the bytes are read, so a file replaced while it
/// was digested carries the older stat and is hashed again.
pub(crate) fn same(path: &str, stat: Option<&Stat>, digest: &str) -> bool {
    stat.is_some_and(|stat| Stat::of(path).as_ref() == Some(stat)) || digest_of(path).as_deref() == Some(digest)
}

/// The stamp a kept file carries, read without the rest of it; absent when
/// nothing is kept or another walk prepared it.
pub(crate) fn kept_meta(path: &str) -> Option<Meta> {
    let bytes = std::fs::read(path).ok()?;
    let decoded = crate::journey_columns::decode(&bytes, FORMAT).ok()?;
    serde_json::from_slice::<Meta>(&decoded.bytes("meta.json").ok()?).ok().filter(|meta| meta.walk == WALK)
}

#[napi(object)]
pub struct JourneysPrepared {
    /// The file was already stamped with this recording and this index.
    pub kept: bool,
    pub cases: u32,
    pub functions_entered: f64,
    pub placed: f64,
    pub calls: u32,
    pub flows: u32,
    pub fell_back: u32,
    /// Files the checkout leaves out that the walk could not read.
    pub unread: u32,
    /// Why the first of them, in the walk's order, is not read.
    pub first_unread: Option<String>,
    /// The commit the recording ran at, when it names one.
    pub commit: Option<String>,
    /// What `variance index` says of the walk, after the suite's label: the
    /// one wording of these counts, whichever CLI prints them.
    pub line: String,
}

impl From<(&Meta, bool)> for JourneysPrepared {
    fn from((meta, kept): (&Meta, bool)) -> Self {
        let mut prepared = JourneysPrepared {
            kept,
            cases: meta.cases,
            functions_entered: meta.functions_entered as f64,
            placed: meta.placed as f64,
            calls: meta.calls,
            flows: meta.flows,
            fell_back: meta.fell_back,
            unread: meta.unread,
            first_unread: meta.first_unread.clone(),
            commit: meta.commit.clone(),
            line: String::new(),
        };
        prepared.line = prepared.described();
        prepared
    }
}

impl JourneysPrepared {
    /// What share of the functions the recorded cases entered has a caller,
    /// each count in the one unit it is counted in. A function two cases
    /// entered is two entries: the share is over entries, and the calls and
    /// flows are distinct over every case.
    fn described(&self) -> String {
        let JourneysPrepared { kept, cases, functions_entered, placed, calls, flows, fell_back, unread, ref first_unread, .. } = *self;
        let count = |n: u32, unit: &str| format!("{n} {unit}{}", if n == 1 { "" } else { "s" });
        let percentage = if functions_entered == 0.0 {
            String::new()
        } else {
            let share = placed / functions_entered * 100.0;
            if share > 0.0 && share < 0.5 { " (<1%)".to_owned() } else { format!(" ({}%)", share.round()) }
        };
        let mut notes = vec![format!(
            "{} walked; a caller is placed for {placed} of the {functions_entered} functions the cases entered, counted once per case that entered each{percentage}; {}, {}",
            count(cases, "case"), count(calls, "distinct call"), count(flows, "distinct package flow")
        )];
        if kept {
            notes.push("kept, because the recording, the index and the walk are the ones they were made from".to_owned());
        }
        if fell_back > 0 {
            notes.push(format!("{} the index did not resolve were resolved by the walk", count(fell_back, "import specifier")));
        }
        if unread > 0 {
            let first = first_unread.as_ref().map_or_else(String::new, |why| format!(" (first: {why})"));
            notes.push(format!("{} not read{first}", count(unread, "left-out file")));
        }
        notes.join("; ")
    }
}

/// The journeys kept at `out`, when this walk prepared them from this
/// recording and this index and read every file it reached; `None` otherwise.
/// A walk that skipped a left-out file is never kept: the blob arriving, or the
/// checkout's configuration changing so the file reads, moves neither stamp.
#[napi(catch_unwind)]
pub fn journeys_kept(index: String, recording: String, out: String) -> Option<JourneysPrepared> {
    let meta = kept_meta(&out)?;
    let fresh = meta.unread == 0
        && same(&index, meta.index_stat.as_ref(), &meta.index)
        && same(&recording, meta.recording_stat.as_ref(), &meta.recording);
    fresh.then(|| (&meta, true).into())
}

fn listed(root: &str) -> Option<Vec<String>> {
    crate::git::git(root, &["-c", "core.quotePath=false", "ls-files", "-z"], None).map(|bytes| {
        bytes.split(|&byte| byte == 0).filter(|path| !path.is_empty()).map(|path| String::from_utf8_lossy(path).into_owned()).collect()
    })
}

/// The recording's commit as the caller read it, or why there is none.
#[napi(object)]
pub struct JourneysCommit {
    pub commit: Option<String>,
    /// Why the recording names no commit.
    pub unread: Option<String>,
}

/// Walks the recording at `recording` over the index at `index` and writes the
/// journeys to `out`, with git listing the checkout. `None` when there is no
/// source index. `tsconfig` is the config the scan that built the index
/// resolved under.
#[napi(catch_unwind)]
pub fn prepare_journeys(
    root: String,
    index: String,
    recording: String,
    at: JourneysCommit,
    out: String,
    tsconfig: Option<napi::Either<String, bool>>,
) -> napi::Result<Option<JourneysPrepared>> {
    let listing = listed(&root);
    prepare(&root, &index, &recording, at, &out, listing.as_deref(), Tsconfig::from_js(tsconfig))
}

#[napi]
impl GitTree {
    /// Walk the recording over the index and write the journeys to `out`,
    /// carrying this listing of the checkout rather than asking git again.
    #[napi(catch_unwind)]
    #[allow(clippy::too_many_arguments, reason = "stable positional N-API contract")]
    pub fn prepare_journeys(
        &self,
        root: String,
        index: String,
        recording: String,
        at: JourneysCommit,
        out: String,
        tsconfig: Option<napi::Either<String, bool>>,
    ) -> napi::Result<Option<JourneysPrepared>> {
        prepare(&root, &index, &recording, at, &out, Some(self.listed()), Tsconfig::from_js(tsconfig))
    }
}

#[cfg(feature = "standalone-cli")]
pub(crate) fn prepare_listed(
    root: &str, index: &str, recording: &str, at: JourneysCommit, out: &str, tree: Option<&GitTree>, tsconfig: Tsconfig,
) -> napi::Result<Option<JourneysPrepared>> {
    prepare(root, index, recording, at, out, tree.map(GitTree::listed), tsconfig)
}

#[allow(clippy::too_many_arguments, reason = "the two N-API entries' arguments, carried")]
fn prepare(
    root: &str,
    index: &str,
    recording: &str,
    at: JourneysCommit,
    out: &str,
    listing: Option<&[String]>,
    tsconfig: Tsconfig,
) -> napi::Result<Option<JourneysPrepared>> {
    let fail = napi::Error::from_reason;
    // Stat before reading, so a file replaced while it is read is stamped as
    // the older one and found moved.
    let (recording_stat, index_stat) = (Stat::of(recording), Stat::of(index));
    let Some(chain) = read_chain(index).map_err(fail)? else { return Ok(None) };
    let index_digest = hex(&Sha256::digest(chain.published()));
    let bytes = std::fs::read(recording).map_err(|error| fail(format!("the recording at {} did not read: {error}", std::path::Path::new(recording).strip_prefix(root).unwrap_or(std::path::Path::new(recording)).display())))?;
    let recording_digest = hex(&Sha256::digest(&bytes));
    let layers: Vec<Layer> = chain
        .segments
        .iter()
        .enumerate()
        .map(|(at, bytes)| Layer::open(bytes).map_err(|error| format!("segment {at}: {error}")))
        .collect::<Result<_, _>>()
        .map_err(fail)?;
    let journey = Journey::of(recording, bytes).map_err(fail)?;
    let seeds = seeds(&journey).map_err(fail)?;
    // Git's listing owns which package each file is in. Without it, the files
    // the graph read are the listing.
    let known = listing.map(|listing| owners(root, listing));
    // A recording's lines are coordinates in the tree it ran over: without
    // that tree the walk has nothing to run over, and the working tree is a
    // different answer.
    let Some(commit) = at.commit.as_deref() else {
        return Err(fail(at.unread.unwrap_or_else(|| "the recording names no commit".to_owned())));
    };
    let graph = Graph::build(root, &layers, commit, &seeds, tsconfig).map_err(fail)?;
    let record = record(&journey, &graph).map_err(fail)?;
    let owners = known.unwrap_or_else(|| owners(root, &graph.files));
    let directories: HashMap<&str, u32> =
        owners.packages.iter().enumerate().map(|(at, package)| (package.directory.as_str(), at as u32)).collect();
    let package: Vec<u32> = graph.files.iter().map(|file| owner_of(&owners, &directories, file).unwrap_or(NO_PACKAGE)).collect();
    let pool = rayon::ThreadPoolBuilder::new().stack_size(STACK).build().map_err(|error| fail(error.to_string()))?;
    let helpers = Helpers::default();
    let walked: Vec<Walked> =
        pool.install(|| (0..record.tests.len()).into_par_iter().map(|case| walk(&graph, &record, &helpers, case)).collect());

    let (_, names) = shown(&owners.packages);
    let directories: Vec<String> = owners.packages.iter().map(|package| package.directory.clone()).collect();

    let mut folded = fold(&record, &walked, &package);
    let meta = Meta {
        format: FORMAT,
        walk: WALK.to_owned(),
        recording: recording_digest,
        index: index_digest,
        commit: at.commit,
        cases: record.tests.len() as u32,
        functions_entered: walked.iter().map(|walked| walked.entered as u64).sum(),
        placed: walked.iter().map(|walked| walked.placed as u64).sum(),
        unstarted: walked.iter().filter(|walked| walked.start.is_none()).count() as u32,
        starts: std::mem::take(&mut folded.starts),
        steps: std::mem::take(&mut folded.steps),
        calls: folded.calls.len() as u32,
        flows: folded.flows.len() as u32,
        fell_back: graph.fell_back,
        unread: graph.unread,
        first_unread: graph.first_unread.clone(),
        recording_stat,
        index_stat,
    };
    let packages = Packages { names: &names, directories: &directories, of: &package };
    let bytes = columns(&meta, &record, &graph, &folded, &packages).map_err(fail)?;
    let written = format!("{out}.{}", std::process::id());
    std::fs::write(&written, bytes)
        .and_then(|()| std::fs::rename(&written, out))
        .map_err(|error| fail(format!("{out} was not written: {error}")))?;
    Ok(Some((&meta, false).into()))
}

#[cfg(test)]
mod tests {
    use super::JourneysPrepared;

    fn walk() -> JourneysPrepared {
        JourneysPrepared {
            kept: false,
            cases: 12,
            functions_entered: 40.0,
            placed: 30.0,
            calls: 55,
            flows: 3,
            fell_back: 0,
            unread: 0,
            first_unread: None,
            commit: None,
            line: String::new(),
        }
    }

    #[test]
    fn the_line_names_the_unit_of_every_count() {
        assert_eq!(
            walk().described(),
            "12 cases walked; a caller is placed for 30 of the 40 functions the cases entered, counted once per case that entered each (75%); 55 distinct calls, 3 distinct package flows"
        );
    }

    #[test]
    fn the_line_counts_one_in_the_singular_and_the_specifiers_the_walk_resolved() {
        let one = JourneysPrepared { cases: 1, functions_entered: 1.0, placed: 1.0, calls: 1, flows: 1, fell_back: 2, ..walk() };
        assert_eq!(
            one.described(),
            "1 case walked; a caller is placed for 1 of the 1 functions the cases entered, counted once per case that entered each (100%); 1 distinct call, 1 distinct package flow; 2 import specifiers the index did not resolve were resolved by the walk"
        );
    }

    /// A walk stamped over a recording and an index, `unread` left-out files
    /// skipped, kept at `out` in `directory`.
    fn kept(directory: &std::path::Path, unread: u32) -> (String, String, String) {
        use super::{digest_of, Meta, Stat, FORMAT, WALK};
        let path = |name: &str| directory.join(name).to_str().unwrap().to_owned();
        let (recording, index, out) = (path("recording"), path("index"), path("journeys"));
        std::fs::write(&recording, b"recorded").unwrap();
        std::fs::write(&index, b"indexed").unwrap();
        let meta = Meta {
            format: FORMAT,
            walk: WALK.to_owned(),
            recording: digest_of(&recording).unwrap(),
            index: digest_of(&index).unwrap(),
            commit: None,
            cases: 1,
            functions_entered: 1,
            placed: 0,
            unstarted: 0,
            starts: Default::default(),
            steps: Default::default(),
            calls: 0,
            flows: 0,
            fell_back: 0,
            unread,
            first_unread: (unread > 0).then(|| "b.ts is not held: no blob".to_owned()),
            recording_stat: Stat::of(&recording),
            index_stat: Stat::of(&index),
        };
        let columns = vec![crate::journey_columns::Column::Bytes("meta.json", serde_json::to_vec(&meta).unwrap())];
        std::fs::write(&out, crate::journey_columns::encode(columns, FORMAT).unwrap()).unwrap();
        (index, recording, out)
    }

    #[test]
    fn a_walk_that_read_every_file_is_kept_while_the_recording_and_the_index_are_unmoved() {
        let directory = tempfile::tempdir().unwrap();
        let (index, recording, out) = kept(directory.path(), 0);
        assert!(super::journeys_kept(index, recording, out).is_some_and(|kept| kept.kept));
    }

    #[test]
    fn a_walk_that_skipped_unread_files_is_walked_again_though_nothing_stamped_moved() {
        // A blob that arrives, or a checkout that now writes the file, moves
        // neither stamp: only a walk again finds the callers it left out.
        let directory = tempfile::tempdir().unwrap();
        let (index, recording, out) = kept(directory.path(), 2);
        assert!(super::journeys_kept(index, recording, out).is_none(), "a walk that skipped files is not kept");
    }

    #[test]
    fn the_line_counts_the_left_out_files_not_read_and_why_the_first_is_not() {
        let unread = JourneysPrepared { unread: 2, first_unread: Some("b.ts is not held: no blob".to_owned()), ..walk() };
        assert_eq!(
            unread.described(),
            "12 cases walked; a caller is placed for 30 of the 40 functions the cases entered, counted once per case that entered each (75%); 55 distinct calls, 3 distinct package flows; 2 left-out files not read (first: b.ts is not held: no blob)"
        );
    }
}
