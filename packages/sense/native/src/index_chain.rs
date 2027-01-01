//! The committed source-index chain, read on this side.
//!
//! `openImmutableLog` in `immutable-log.ts` is the reader the scan uses, and
//! this is the same protocol read again for a question that never goes through
//! JavaScript: the package graph (`package_graph.rs`) folds a chain of a
//! hundred megabytes on a repository the size of Kibana, and handing those
//! bytes over as buffers only for them to come straight back would be a round
//! trip with nothing to add. So the manifest is read here, and each segment is
//! checked against the length the manifest published for it. The digest is not
//! computed again: it names the file, the writer computed it from the bytes it
//! renamed into place, and hashing every byte was most of what one question's
//! open cost.
//!
//! The answers are the log's own. A missing manifest is no chain. A file
//! without the magic is one legacy segment. A malformed manifest is refused,
//! and a segment that is missing or of another length ends the chain there, with
//! `dropped` counting what that cost.

// compass: variance-authority.reach.source-index

use rayon::prelude::*;
use serde::Deserialize;

use crate::compact::Layer;

const MAGIC: &[u8] = b"VAIDXLSM";
const HEADER_BYTES: usize = MAGIC.len() + 4;

#[derive(Deserialize)]
struct Manifest {
    format: String,
    version: u32,
    segments: Vec<Reference>,
    /// How many of the last segments are the working layer (`log.rs`).
    #[serde(default)]
    working: usize,
    content: Option<String>,
}

#[derive(Deserialize)]
pub(crate) struct Reference {
    pub(crate) digest: String,
    pub(crate) length: u64,
}

/// What a reader holds of a segment once it is open: its bytes, for a chain
/// folded into answers, or the open file, for a store read in place. Either
/// says its length, which [`segment`] checks against the manifest's.
pub(crate) trait Segment: Sized + Send {
    fn open(file: &str) -> std::io::Result<Self>;
    fn length(&self) -> std::io::Result<u64>;
    /// A file without the magic, which is its own single segment when it is bytes.
    fn legacy(bytes: Vec<u8>) -> Option<Self>;
}

/// A segment's bytes: the published file mapped read-only, so the system can
/// drop its pages and read them again rather than the reader holding a copy,
/// or held, for a legacy file already read whole.
/// A published segment is never written again: it is renamed onto its digest
/// once (`log.rs`), so the mapping holds the bytes the manifest names.
pub(crate) enum Bytes {
    Mapped(memmap2::Mmap),
    Held(Vec<u8>),
}

impl std::ops::Deref for Bytes {
    type Target = [u8];
    fn deref(&self) -> &[u8] {
        match self {
            Bytes::Mapped(map) => map,
            Bytes::Held(bytes) => bytes,
        }
    }
}

impl Segment for Bytes {
    fn open(file: &str) -> std::io::Result<Self> {
        let file = std::fs::File::open(file)?;
        // SAFETY: a published segment is renamed into place once and never
        // written again, so the mapped bytes do not change under the reader.
        let map = unsafe { memmap2::Mmap::map(&file) }?;
        // Nearly every reader opens the layer, which checks every row and so
        // reads every page: asked for here, the system reads them together and
        // not at one fault each. A system that refuses answers the same, later.
        #[cfg(unix)]
        let _ = map.advise(memmap2::Advice::WillNeed);
        Ok(Bytes::Mapped(map))
    }
    fn length(&self) -> std::io::Result<u64> { Ok(self.len() as u64) }
    fn legacy(bytes: Vec<u8>) -> Option<Self> { Some(Bytes::Held(bytes)) }
}

impl Segment for std::fs::File {
    fn open(file: &str) -> std::io::Result<Self> { std::fs::File::open(file) }
    fn length(&self) -> std::io::Result<u64> { Ok(self.metadata()?.len()) }
    fn legacy(_: Vec<u8>) -> Option<Self> { None }
}

/// A segment's length alone, for a reader of the manifest that opens nothing: a writer, or a check of a head.
impl Segment for std::fs::Metadata {
    fn open(file: &str) -> std::io::Result<Self> { std::fs::metadata(file) }
    fn length(&self) -> std::io::Result<u64> { Ok(self.len()) }
    fn legacy(_: Vec<u8>) -> Option<Self> { None }
}

/// The valid prefix of a committed chain, oldest segment first.
pub(crate) struct Chain<S = Bytes> {
    pub segments: Vec<S>,
    /// Segments the manifest names past the first one that could not be used.
    pub dropped: u32,
    /// Whether the manifest moved under every read: `dropped` then counts
    /// segments writers replaced, and the prefix is an older whole generation,
    /// not damage.
    pub moved: bool,
    /// The manifest as read, when the file is one; a legacy file is its own
    /// single segment.
    manifest: Option<Vec<u8>>,
    /// What the manifest names, whether or not each could be read: a writer
    /// appending to the chain keeps all of it.
    pub references: Vec<Reference>,
    /// How many of the last `references` are the working layer an update
    /// rewrites; the rest is the base the index was readied with.
    pub working: usize,
}

impl Chain {
    /// The bytes published at the chain's path, read once with the segments
    /// they name, so a digest of them describes exactly this chain.
    pub(crate) fn published(&self) -> &[u8] {
        self.manifest.as_deref().or_else(|| self.segments.first().map(|segment| &segment[..])).unwrap_or(&[])
    }
}

impl<S> Chain<S> {
    /// The manifest as read, when the file is one: the bytes a writer checks are still there.
    pub(crate) fn manifest(&self) -> Option<&[u8]> {
        self.manifest.as_deref()
    }

    /// Segments lost to damage: a manifest that held still while one it named
    /// was missing. A read that lost the race to writers lost none, unless it
    /// kept nothing, which is no answer, late or not.
    pub(crate) fn damaged(&self) -> u32 {
        if self.moved && !self.segments.is_empty() { 0 } else { self.dropped }
    }

    /// The digests of the base segments, oldest first, and how many there
    /// are, when every segment the manifest names was read: the working
    /// layer is then the segments from that count on.
    pub(crate) fn base(&self) -> Option<(Vec<String>, usize)> {
        let at = self.references.len().checked_sub(self.working)?;
        (self.dropped == 0 && self.segments.len() == self.references.len())
            .then(|| (self.references[..at].iter().map(|reference| reference.digest.clone()).collect(), at))
    }
}

/// How many manifests a reader follows while writers keep moving it, before it
/// keeps what it read: `MOVED_ATTEMPTS` in `immutable-log.ts`.
const MOVED_ATTEMPTS: usize = 8;

/// The chain at `path`, or `None` when nothing was ever published there. A
/// segment missing because a writer published past it is read again from the
/// manifest that writer left, so only damage costs segments; a read the
/// manifest moved under on every attempt keeps its prefix as `moved`.
pub(crate) fn read_chain(path: &str) -> Result<Option<Chain>, String> {
    open_chain(path)
}

/// [`read_chain`], holding each segment as `S`: the questions' store
/// (`help_store_files.rs`) opens its segments as files and reads them in place.
pub(crate) fn open_chain<S: Segment>(path: &str) -> Result<Option<Chain<S>>, String> {
    follow(|| read_chain_once(path), || match std::fs::read(path) {
        Ok(bytes) => Ok(Some(bytes)),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(format!("{path}: {error}")),
    })
}

type Layers<'a> = Vec<Layer<'a>>;

self_cell::self_cell!(
    /// The published chain and the layers that borrow its segments' bytes.
    pub(crate) struct OpenedChain {
        owner: Chain,
        #[covariant]
        dependent: Layers,
    }
);

impl OpenedChain {
    /// Open the valid prefix of the published chain for one question.
    pub(crate) fn read(path: &str) -> Result<Option<Self>, String> {
        let open = |chain: Chain| Self::try_new(chain, |chain| {
            chain.segments.par_iter().enumerate()
                .map(|(at, bytes)| Layer::open(bytes).map_err(|error| format!("segment {at}: {error}")))
                .collect()
        });
        read_chain(path).and_then(|chain| chain.map(open).transpose())
            .map_err(|error| format!("the source index at {path} did not read: {error}"))
    }

    /// `chain` with every segment open, when it holds each segment its manifest
    /// names: an update stands on nothing less. Any other comes back as read.
    pub(crate) fn whole(chain: Chain) -> Result<Self, Chain> {
        if chain.dropped > 0 || chain.references.is_empty() || chain.references.len() != chain.segments.len() {
            return Err(chain);
        }
        Self::try_new_or_recover(chain, |chain| chain.segments.par_iter().map(|bytes| Layer::open(bytes)).collect()).map_err(|(chain, _)| chain)
    }

    pub(crate) fn layers(&self) -> &[Layer<'_>] {
        self.borrow_dependent()
    }

    pub(crate) fn chain(&self) -> &Chain {
        self.borrow_owner()
    }
}

/// `read_chain`'s retry, over a reader of the chain and of the manifest's
/// current bytes.
fn follow<S>(
    mut read: impl FnMut() -> Result<Option<Chain<S>>, String>,
    mut current: impl FnMut() -> Result<Option<Vec<u8>>, String>,
) -> Result<Option<Chain<S>>, String> {
    let mut attempt = 1;
    loop {
        let Some(mut chain) = read()? else { return Ok(None) };
        if chain.dropped == 0 || current()?.as_deref() == chain.manifest.as_deref() {
            return Ok(Some(chain));
        }
        if attempt == MOVED_ATTEMPTS {
            chain.moved = true;
            return Ok(Some(chain));
        }
        attempt += 1;
    }
}

fn read_chain_once<S: Segment>(path: &str) -> Result<Option<Chain<S>>, String> {
    let bytes = match std::fs::read(path) {
        Ok(bytes) => bytes,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(format!("{path}: {error}")),
    };
    if !bytes.starts_with(MAGIC) {
        return Ok(Some(Chain { segments: S::legacy(bytes).into_iter().collect(), dropped: 0, moved: false, manifest: None, references: Vec::new(), working: 0 }));
    }
    let (references, working) = manifest(&bytes).ok_or_else(|| format!("{path}: invalid immutable log manifest"))?;
    let directory = format!("{path}.segments");
    let read: Vec<Option<S>> = references.par_iter().map(|reference| segment(&directory, reference)).collect();
    let count = read.iter().position(Option::is_none).unwrap_or(read.len());
    let dropped = (references.len() - count) as u32;
    let segments = read.into_iter().take(count).map(Option::unwrap).collect();
    Ok(Some(Chain { segments, dropped, moved: false, manifest: Some(bytes), references, working }))
}

/// `decodeManifest` and `manifestIsValid`: the header's length is the rest of
/// the file, and every reference is a `v1:` digest with a length.
fn manifest(bytes: &[u8]) -> Option<(Vec<Reference>, usize)> {
    let parsed = decoded_manifest(bytes)?;
    let working = parsed.working.min(parsed.segments.len());
    Some((parsed.segments, working))
}

fn decoded_manifest(bytes: &[u8]) -> Option<Manifest> {
    let length = u32::from_le_bytes(bytes.get(MAGIC.len()..HEADER_BYTES)?.try_into().ok()?) as usize;
    if length != bytes.len() - HEADER_BYTES {
        return None;
    }
    let parsed: Manifest = serde_json::from_slice(&bytes[HEADER_BYTES..]).ok()?;
    let digests = parsed.segments.iter().all(|reference| {
        let hex = reference.digest.strip_prefix("v1:").unwrap_or("");
        hex.len() == 32 && hex.bytes().all(|byte| matches!(byte, b'0'..=b'9' | b'a'..=b'f'))
    });
    let content = parsed.content.as_ref().is_none_or(|value| value.len() == 64 && value.bytes().all(|byte| matches!(byte, b'0'..=b'9' | b'a'..=b'f')));
    (parsed.format == "variance-authority-immutable-log" && parsed.version == 1 && digests && content).then_some(parsed)
}

/// Legacy segments/manifests use their original byte identity. A current
/// manifest may carry a writer-proven equivalent identity; malformed logs refuse.
pub(crate) fn content_identity(bytes: &[u8]) -> Option<String> {
    if !bytes.starts_with(MAGIC) { return Some(crate::help_store::graph_digest(bytes)); }
    let parsed = decoded_manifest(bytes)?;
    Some(parsed.content.unwrap_or_else(|| crate::help_store::graph_digest(bytes)))
}

pub(crate) fn source_identity(path: &str) -> Option<String> { content_identity(&std::fs::read(path).ok()?) }

/// Identity of the source facts the manifest `manifest` names, retained only across writer-proven equivalent rewrites.
#[napi_derive::napi]
pub fn source_publication_identity(manifest: napi::bindgen_prelude::Buffer) -> Option<String> { content_identity(&manifest) }

/// The segments the manifest `bytes` name, oldest first: their digests are the chain's identity, read
/// without opening a segment, with how many of the last are the working layer. A legacy single-segment
/// file and a malformed manifest have none, and a refresh that finds none reads the chain.
pub(crate) fn manifest_references_of(bytes: &[u8]) -> Option<(Vec<Reference>, usize)> {
    if !bytes.starts_with(MAGIC) { return None; }
    manifest(bytes)
}

/// `manifest_references_of` and `content_identity` of the same bytes: the chain a reader follows and the
/// identity it records are one manifest's, however the file moves between reads. A file with no chain has
/// neither.
pub(crate) fn sourced_references_of(bytes: &[u8]) -> Option<(Vec<Reference>, usize, String)> {
    let (references, working) = manifest_references_of(bytes)?;
    Some((references, working, content_identity(bytes)?))
}

/// The segments of `chain` past its first `known`, for a reader that already holds the first `known`, each
/// checked against the length it is named with, as [`read_chain_once`] checks them. `None` says one was
/// missing or of another length, so the caller reads it all.
pub(crate) fn read_tail(path: &str, chain: &[Reference], known: usize) -> Option<Vec<Bytes>> {
    let directory = format!("{path}.segments");
    chain.get(known..)?.par_iter().map(|reference| segment(&directory, reference)).collect()
}

/// The segment `reference` names in `directory`, if it is there at the length the manifest gives. Reading
/// is what is left of an open once nothing is hashed, half of it on Kibana, so the readers above read
/// every segment at once.
pub(crate) fn segment<S: Segment>(directory: &str, reference: &Reference) -> Option<S> {
    let segment = S::open(&crate::log::file_name(directory, &reference.digest)).ok()?;
    (segment.length().ok()? == reference.length).then_some(segment)
}

#[cfg(test)]
mod tests {
    use super::*;
    use sha2::{Digest, Sha256};

    /// The segments' bytes, to compare with what a test wrote.
    fn bytes_of(segments: &[Bytes]) -> Vec<Vec<u8>> {
        segments.iter().map(|segment| segment.to_vec()).collect()
    }

    fn chain(manifest: &[u8], dropped: u32) -> Chain {
        Chain { segments: vec![Bytes::Held(Vec::new())], dropped, moved: false, manifest: Some(manifest.to_vec()), references: Vec::new(), working: 0 }
    }

    #[test]
    fn a_manifest_moving_under_every_read_is_late_not_damaged() {
        let mut generation = 0u8;
        let read = follow(
            || { generation += 1; Ok(Some(chain(&[generation], 1))) },
            || Ok(Some(vec![u8::MAX])),
        ).unwrap().unwrap();
        assert_eq!((read.moved, read.dropped, read.damaged()), (true, 1, 0));
    }

    #[test]
    fn a_missing_segment_under_a_manifest_that_held_still_is_damage() {
        let mut reads = 0;
        let read = follow(|| { reads += 1; Ok(Some(chain(b"m", 1))) }, || Ok(Some(b"m".to_vec()))).unwrap().unwrap();
        assert_eq!((reads, read.moved, read.damaged()), (1, false, 1));
    }

    #[test]
    fn a_read_after_the_manifest_settles_is_whole() {
        let mut reads = 0u32;
        let read = follow(
            || { reads += 1; Ok(Some(chain(b"m", if reads < 3 { 1 } else { 0 }))) },
            || Ok(Some(b"next".to_vec())),
        ).unwrap().unwrap();
        assert_eq!((reads, read.moved, read.damaged()), (3, false, 0));
    }

    #[test]
    fn a_republish_of_the_manifest_a_reader_held_is_late_not_damaged() {
        use crate::log::{written, LogSegment, Over};
        let directory = std::env::temp_dir().join(format!("va-chain-republish-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&directory);
        std::fs::create_dir_all(&directory).unwrap();
        let path = directory.join("index.bin");
        let path = path.to_str().unwrap();
        let named = |bytes: &[u8]| LogSegment {
            digest: crate::digest::of_sha256(Sha256::digest(bytes).as_slice()),
            length: bytes.len() as i64,
        };
        assert!(written(path, Over::Nothing, &[], &[b"a"], &[], 0).unwrap());
        let held = std::fs::read(path).unwrap();
        // Writer B replaces segment a, then writer A publishes a again: the
        // manifest names what the reader held, and a is back where it was.
        assert!(written(path, Over::Published(&held), &[], &[b"b"], &[named(b"a")], 0).unwrap());
        let between = std::fs::read(path).unwrap();
        assert!(written(path, Over::Published(&between), &[], &[b"a"], &[named(b"b")], 0).unwrap());
        // The reader read the held manifest before B, and found a gone.
        let mut first = true;
        let read = follow(
            || if std::mem::take(&mut first) { Ok(Some(Chain { segments: Vec::new(), ..chain(&held, 1) })) } else { read_chain_once(path) },
            || Ok(std::fs::read(path).ok()),
        ).unwrap().unwrap();
        assert_eq!((read.damaged(), bytes_of(&read.segments)), (0, vec![b"a".to_vec()]));
        std::fs::remove_dir_all(directory).unwrap();
    }

    /// A chain of one index segment written as the writer writes it, in a fresh directory.
    fn published(name: &str) -> (std::path::PathBuf, String, Vec<u8>) {
        let directory = std::env::temp_dir().join(format!("va-chain-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&directory);
        std::fs::create_dir_all(&directory).unwrap();
        let path = directory.join("index.bin").to_str().unwrap().to_owned();
        let segment = crate::graph_index::merged(&[], &crate::generation::Delta::of(vec![
            r#"{"config":"v1:c","directories":[],"records":[],"parses":[]}"#.to_owned(),
        ]).unwrap());
        assert!(crate::log::written(&path, crate::log::Over::Nothing, &[], &[&segment], &[], 0).unwrap());
        (directory, path, segment)
    }

    fn segment_file(path: &str) -> std::path::PathBuf {
        let (references, _) = manifest_references_of(&std::fs::read(path).unwrap()).unwrap();
        std::path::PathBuf::from(crate::log::file_name(&format!("{path}.segments"), &references[0].digest))
    }

    #[test]
    fn the_chain_and_the_identity_read_from_one_manifests_bytes_are_that_manifests() {
        let (directory, path, _) = published("sourced");
        let first = std::fs::read(&path).unwrap();
        crate::log::publish(&path, &[], &[b"replaced".as_slice()], &[]).unwrap();
        assert_ne!(source_identity(&path), content_identity(&first), "the file moved on after its bytes were read");
        let named = |references: Vec<Reference>| references.into_iter().map(|reference| reference.digest).collect::<Vec<_>>();
        let (references, working) = manifest_references_of(&first).unwrap();
        let sourced = sourced_references_of(&first).map(|(references, working, identity)| (named(references), working, identity));
        assert_eq!(sourced, Some((named(references), working, content_identity(&first).unwrap())));
        assert!(sourced_references_of(b"a legacy single segment").is_none(), "a file with no chain has no identity for one");
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn a_segment_of_the_published_length_is_read_without_hashing_it() {
        let (directory, path, segment) = published("unhashed");
        let mut changed = segment.clone();
        *changed.last_mut().unwrap() ^= 1;
        std::fs::write(segment_file(&path), &changed).unwrap();
        let (references, _) = manifest_references_of(&std::fs::read(&path).unwrap()).unwrap();
        let read = read_chain_once::<Bytes>(&path).unwrap().unwrap();
        assert_eq!((read.dropped, bytes_of(&read.segments)), (0, vec![changed.clone()]));
        assert_eq!(read_tail(&path, &references, 0).as_deref().map(bytes_of), Some(vec![changed]));
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn a_segment_of_another_length_ends_the_chain() {
        let (directory, path, segment) = published("short");
        std::fs::write(segment_file(&path), &segment[1..]).unwrap();
        let (references, _) = manifest_references_of(&std::fs::read(&path).unwrap()).unwrap();
        assert_eq!(read_chain_once::<Bytes>(&path).unwrap().unwrap().dropped, 1);
        assert!(read_tail(&path, &references, 0).is_none());
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn a_segment_whose_header_was_damaged_is_refused_not_a_crash() {
        let (directory, path, mut segment) = published("damaged");
        for byte in &mut segment[4..12] {
            *byte = 0xff;
        }
        std::fs::write(segment_file(&path), &segment).unwrap();
        let read = read_chain_once::<Bytes>(&path).unwrap().unwrap();
        assert!(crate::compact::Layer::open(&read.segments[0]).is_err());
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn a_moved_read_that_kept_nothing_is_damage() {
        let mut generation = 0u8;
        let read = follow(
            || { generation += 1; Ok(Some(Chain { segments: Vec::new(), ..chain(&[generation], 2) })) },
            || Ok(Some(vec![u8::MAX])),
        ).unwrap().unwrap();
        assert_eq!((read.moved, read.damaged()), (true, 2));
    }
}
