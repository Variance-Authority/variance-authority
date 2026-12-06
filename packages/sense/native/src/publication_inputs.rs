//! What a fresh publication saw of files outside source facts, absent nearer
//! READMEs included, and whether each of those observations still stands.
// compass: variance-authority.report.agent-surface

use std::ffi::OsString;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use dashmap::{DashMap, DashSet};
use rustc_hash::FxBuildHasher;

use rayon::prelude::*;
use serde::{Deserialize, Serialize};

use crate::file_stamp::{self, Stamp};
use crate::help_store::graph_digest;

/// What a probe found at a path that was there.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub(crate) enum Kind { File, Directory, Symlink }

/// One observation, as narrow as what the fresh path used: a probe keeps only
/// the kind, a read the bytes and a listing the names, each with its kind and,
/// for a link, where it points, or only the names its caller counts. A stamp is
/// taken before the read it vouches for, so a change racing the read is a miss,
/// never a keep.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub(crate) enum State {
    Missing,
    Kind(Kind),
    Read { stamp: Stamp, digest: String },
    /// A listing, of every name or of those not beginning with `without`, as [`names_without`] takes it. Only a
    /// listing that counts no directory there as one holding no such name has no stamp.
    Names {
        stamp: Option<Stamp>,
        digest: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        without: Option<String>,
    },
    /// Where a path resolves: relative to the root it was taken under when it lies there, absolute otherwise.
    Canonical(String),
    Unknown,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub(crate) struct Input { pub path: String, pub state: State }

/// What is at `path`: through a link when `follow`, the link itself otherwise.
pub(crate) fn probed(path: &Path, follow: bool) -> State {
    let found = if follow { fs::metadata(path) } else { fs::symlink_metadata(path) };
    match found {
        Ok(metadata) if metadata.file_type().is_symlink() => State::Kind(Kind::Symlink),
        Ok(metadata) if metadata.is_dir() => State::Kind(Kind::Directory),
        Ok(_) => State::Kind(Kind::File),
        Err(error) if error.kind() == io::ErrorKind::NotFound => State::Missing,
        Err(_) => State::Unknown,
    }
}

/// `path`'s bytes, and the observation that holds while they stay the same.
pub(crate) fn read(path: &Path) -> io::Result<(Vec<u8>, State)> {
    let stamp = file_stamp::stamp(path);
    let bytes = fs::read(path)?;
    let state = stamp.map_or(State::Unknown, |stamp| State::Read { stamp, digest: graph_digest(&bytes) });
    Ok((bytes, state))
}

/// The names in directory `path`, sorted, and the observation that holds
/// while the same names are there as the same kinds, each link pointing where
/// it pointed.
pub(crate) fn names(path: &Path) -> io::Result<(Vec<String>, State)> {
    let stamp = file_stamp::stamp(path);
    let (listed, digest) = listing(path)?;
    let state = stamp.map_or(State::Unknown, |stamp| State::Names { stamp: Some(stamp), digest, without: None });
    Ok((listed, state))
}

fn listing(path: &Path) -> io::Result<(Vec<String>, String)> {
    listing_where(path, |_| true)
}

/// [`listing`] of the names in directory `path` that `keep` accepts.
fn listing_where(path: &Path, keep: impl Fn(&std::ffi::OsStr) -> bool) -> io::Result<(Vec<String>, String)> {
    let mut entries = fs::read_dir(path)?.filter(|entry| entry.as_ref().map_or(true, |entry| keep(&entry.file_name()))).map(|entry| {
        let entry = entry?;
        let kind = entry.file_type()?;
        // A link renamed over another of the same name moves where a name resolves, and nothing else in the listing.
        let target = if kind.is_symlink() { Some(fs::read_link(entry.path())?.into_os_string()) } else { None };
        Ok((entry.file_name(), if kind.is_symlink() { b'l' } else if kind.is_dir() { b'd' } else { b'f' }, target))
    }).collect::<io::Result<Vec<_>>>()?;
    entries.sort();
    let mut joined = Vec::new();
    for (name, kind, target) in &entries {
        joined.extend_from_slice(name.as_encoded_bytes());
        joined.extend([0, *kind]);
        joined.extend(target.iter().flat_map(|target| target.as_encoded_bytes().iter().copied()));
        joined.push(0);
    }
    Ok((entries.iter().map(|(name, ..)| name.to_string_lossy().into_owned()).collect(), graph_digest(&joined)))
}

/// The names in directory `path` that do not begin with `without`, the caller's rule for which names count, and
/// the observation that holds while the same such names are there as the same kinds. It lists only the names that
/// count, so a directory holding none of them and no directory there at all list the same nothing, and each stands
/// for the other.
pub(crate) fn names_without(path: &Path, without: &str) -> State {
    let stamp = file_stamp::stamp(path);
    listing_without(path, without).map_or(State::Unknown, |digest| State::Names { stamp, digest, without: Some(without.to_owned()) })
}

fn listing_without(path: &Path, without: &str) -> io::Result<String> {
    match listing_where(path, |name| !name.as_encoded_bytes().starts_with(without.as_bytes())) {
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(graph_digest(&[])),
        listed => listed.map(|(_, digest)| digest),
    }
}

/// What is at `path` as a read or a listing of it vouches for: a file's bytes, a directory's names, or that
/// nothing is there.
pub(crate) fn observed(path: &Path) -> State {
    match probed(path, true) {
        State::Kind(Kind::File) => read(path).map_or(State::Unknown, |(_, state)| state),
        State::Kind(Kind::Directory) => names(path).map_or(State::Unknown, |(_, state)| state),
        other => other,
    }
}

/// Where `path` resolves, links on the way followed.
pub(crate) fn canonical(path: &Path) -> State {
    match fs::canonicalize(path) {
        Ok(resolved) => State::Canonical(resolved.to_string_lossy().into_owned()),
        Err(error) if error.kind() == io::ErrorKind::NotFound => State::Missing,
        Err(_) => State::Unknown,
    }
}

/// Whether what `input` saw under `root` still stands. A stamp that moved is
/// settled by the bytes or names it vouched for; `Unknown` never holds.
pub(crate) fn holds(root: &Path, input: &Input) -> bool {
    let path = root.join(&input.path);
    match &input.state {
        // Spelled under the root it resolved within, so another checkout of the same tree holds it too.
        // Compared as paths, so the root itself, spelled empty under it, holds too.
        State::Canonical(under) if Path::new(under).is_relative() => fs::canonicalize(root).is_ok_and(|root| {
            matches!(canonical(&path), State::Canonical(at) if Path::new(&at) == root.join(under))
        }),
        state => stands(&path, state),
    }
}

/// What the reading of the manifests saw at one path, as it used it.
#[napi_derive::napi(object)]
pub struct Observed {
    pub path: String,
    /// `read` its text, `kind` what is there through links, `names` a directory's names, or `canonical` where it
    /// resolves; any other look is one no keep can repeat.
    pub look: String,
    /// The text, `file` or `directory`, the names joined by NUL, or the resolved path; absent when nothing was there.
    pub answer: Option<String>,
}

/// Each of `seen` as an observation under the first of `roots` it lies in, taken now, stamp first, and `Unknown` where the disk no longer
/// answers what the reading saw: a change racing the reading is a miss, never a keep.
pub(crate) fn vouched(roots: &[&Path], seen: Vec<Observed>) -> Vec<Input> {
    let real = roots.first().map(|root| fs::canonicalize(root).unwrap_or_else(|_| root.to_path_buf())).unwrap_or_default();
    let mut inputs: Vec<Input> = seen.into_par_iter().map(|seen| {
        let path = Path::new(&seen.path);
        let state = match (seen.look.as_str(), seen.answer.as_deref()) {
            ("read", Some(text)) => read(path).ok().filter(|(bytes, _)| bytes == text.as_bytes()).map(|(_, state)| state),
            ("names", Some(text)) => names(path).ok().filter(|(listed, _)| {
                let mut said: Vec<&str> = text.split('\0').filter(|name| !name.is_empty()).collect();
                said.sort_unstable();
                let mut listed: Vec<&str> = listed.iter().map(String::as_str).collect();
                listed.sort_unstable();
                said == listed
            }).map(|(_, state)| state),
            ("kind", said) => {
                let said = match said { Some("file") => State::Kind(Kind::File), Some("directory") => State::Kind(Kind::Directory), None => State::Missing, Some(_) => State::Unknown };
                Some(probed(path, true)).filter(|state| *state == said)
            }
            ("canonical", Some(at)) => match canonical(path) {
                State::Canonical(now) if now == at => Some(State::Canonical(crate::path::checkout_spelling(Path::new(&now), &[&real]))),
                _ => None,
            },
            ("read" | "names" | "canonical", None) => Some(probed(path, true)).filter(|state| *state == State::Missing),
            _ => None,
        };
        Input { path: crate::path::checkout_spelling(path, roots), state: state.unwrap_or(State::Unknown) }
    }).collect();
    inputs.sort_by(|a, b| crate::order::code_unit(&a.path, &b.path));
    inputs
}

/// Whether `state`, observed at `path`, still stands.
pub(crate) fn stands(path: &Path, state: &State) -> bool {
    match state {
        State::Missing | State::Kind(Kind::File | Kind::Directory) => probed(path, true) == *state,
        State::Kind(Kind::Symlink) => probed(path, false) == *state,
        State::Read { stamp, digest } => file_stamp::stamp(path).as_ref() == Some(stamp) || fs::read(path).is_ok_and(|bytes| graph_digest(&bytes) == *digest),
        State::Names { stamp, digest, without } => stamp.is_some() && file_stamp::stamp(path) == *stamp || match without {
            None => listing(path).is_ok_and(|(_, listed)| listed == *digest),
            Some(without) => listing_without(path, without).is_ok_and(|listed| listed == *digest),
        },
        State::Canonical(_) => canonical(path) == *state,
        State::Unknown => false,
    }
}

/// Whether every one of `inputs` holds, checked on every core at once.
pub(crate) fn all_hold(root: &Path, inputs: &[Input]) -> bool {
    moved(root, inputs).is_none()
}

/// The first of `inputs`, in their order, that no longer holds, checked on
/// every core at once; `None` when every one holds.
pub(crate) fn moved<'a>(root: &Path, inputs: &'a [Input]) -> Option<&'a Input> {
    opening(inputs.len(), || inputs.par_iter().find_first(|input| !holds(root, input)))
}

/// `check` run on the pool sized for opening `opens` files, or on the current one when there is none.
pub(crate) fn opening<T: Send>(opens: usize, check: impl FnOnce() -> T + Send) -> T {
    match crate::acquire::opening_pool(None, opens) {
        Ok(pool) => pool.install(check),
        Err(_) => check(),
    }
}

/// The variables that say which index, configuration and repository git reads, as one digest: the `GIT_` ones,
/// `HOME` and `XDG_CONFIG_HOME`. What git answered under one digest is not taken for its answer under another.
pub(crate) fn env_digest(vars: impl IntoIterator<Item = (OsString, OsString)>) -> String {
    let mut read: Vec<(OsString, OsString)> = vars.into_iter().filter(|(name, _)| {
        let name = name.as_encoded_bytes();
        name.starts_with(b"GIT_") || name == b"HOME" || name == b"XDG_CONFIG_HOME"
    }).collect();
    read.sort();
    let joined: Vec<u8> = read.iter().flat_map(|(name, value)| [name.as_encoded_bytes(), &[0], value.as_encoded_bytes(), &[0]].concat()).collect();
    graph_digest(&joined)
}

/// [`env_digest`] of this process's variables.
pub(crate) fn env() -> String {
    env_digest(std::env::vars_os())
}

/// How a fresh path looked at a path on disk.
#[derive(Clone, Copy, PartialEq, Eq, Hash)]
pub(crate) enum Look {
    /// Read it, listed it, or asked what is there through links: [`observed`].
    Whole,
    /// Asked what is there without following a link: a link is where it resolves.
    Link,
    /// Asked where it resolves: [`canonical`].
    Canonical,
}

/// One question a fresh path asked of git's listing, as its answer was spelled.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub(crate) struct Asked { pub path: String, pub question: char, pub answer: String }

/// What a fresh path asked of the disk and of git's listing, each the first
/// time it asked and before it used the answer, so a keep can ask the same
/// again before it reads anything else.
#[derive(Default)]
pub(crate) struct Seen {
    disk: DashMap<(PathBuf, Look), State, FxBuildHasher>,
    listed: DashMap<(PathBuf, char), String, FxBuildHasher>,
    unlisted: DashSet<u64, FxBuildHasher>,
    above: DashSet<u64, FxBuildHasher>,
}

impl Seen {
    /// Before the disk is asked about `path`.
    pub(crate) fn disk(&self, path: &Path, look: Look) {
        let key = (path.to_owned(), look);
        if self.disk.contains_key(&key) { return }
        self.disk.entry(key).or_insert_with(|| match look {
            Look::Whole => observed(path),
            Look::Link => match probed(path, false) {
                State::Kind(Kind::Symlink) => canonical(path),
                other => other,
            },
            Look::Canonical => canonical(path),
        });
    }

    /// The listing answered `answer` to `question` about `path`.
    pub(crate) fn listed(&self, path: &Path, question: char, answer: impl FnOnce() -> String) {
        let key = (path.to_owned(), question);
        if self.listed.contains_key(&key) { return }
        self.listed.entry(key).or_insert_with(answer);
    }

    /// The listing listed nothing at `spelled`, spelled from its root.
    pub(crate) fn unlisted(&self, spelled: &str) {
        self.unlisted.insert(Unlisted::of(spelled));
    }

    /// The listing listed nothing at `spelled`, spelled from its root, nor
    /// any file above it: a file it lists later above it answers otherwise too.
    pub(crate) fn unlisted_beneath(&self, spelled: &str) {
        self.unlisted(spelled);
        let mut at = spelled;
        // Paths are asked by the thousand in one directory, so its spellings above are noted once.
        while let Some((parent, _)) = at.rsplit_once('/') {
            if !self.above.insert(Unlisted::of(parent)) { break }
            at = parent;
        }
    }

    /// Every spelling the listing listed nothing at, as a keep compares them.
    pub(crate) fn taken_unlisted(&self) -> Unlisted {
        Unlisted::taken(&self.unlisted)
    }

    /// Every spelling above one the listing listed nothing at, as a keep compares them.
    pub(crate) fn taken_above(&self) -> Unlisted {
        Unlisted::taken(&self.above)
    }

    /// The paths read or listed whole, as they were asked for.
    pub(crate) fn read_whole(&self) -> Vec<PathBuf> {
        self.disk.iter().filter(|seen| seen.key().1 == Look::Whole).map(|seen| seen.key().0.clone()).collect()
    }

    /// Everything seen, each path spelled under `root` where it lies there, in code-unit order of path.
    pub(crate) fn taken(&self, root: &Path) -> (Vec<Input>, Vec<Asked>) {
        let spelled = |path: &Path| crate::path::checkout_spelling(path, &[root]);
        let real = fs::canonicalize(root).unwrap_or_else(|_| root.to_owned());
        // Where a path resolves within the root is spelled under it, as the path is.
        let rooted = |state: &State| match state {
            State::Canonical(at) => State::Canonical(crate::path::checkout_spelling(Path::new(at), &[&real])),
            other => other.clone(),
        };
        // Millions of questions on a large checkout, so they are spelled and sorted on the pool, under the same order as before.
        let mut disk: Vec<Input> = self.disk.par_iter().map(|seen| Input { path: spelled(&seen.key().0), state: rooted(seen.value()) }).collect();
        disk.par_sort_by(|a, b| crate::order::code_unit(&a.path, &b.path));
        let mut listed: Vec<Asked> = self.listed.par_iter().map(|seen| Asked { path: spelled(&seen.key().0), question: seen.key().1, answer: seen.value().clone() }).collect();
        listed.par_sort_by(|a, b| crate::order::code_unit(&a.path, &b.path).then(a.question.cmp(&b.question)));
        (disk, listed)
    }
}

/// The spellings a fresh path asked git's listing for and found nothing
/// listed at, each kept as a 64-bit digest ([`Unlisted::of`]), ascending. It is
/// the answer most questions get, so a keep asks whether the listing lists any
/// of them now rather than asking each again. A listed path that shares a
/// spelling's digest costs an update on each keep after git's paths move,
/// never a kept map that should have moved. Written as
/// one string of sixteen hex digits per spelling.
#[derive(Clone, Default, Debug, PartialEq)]
pub(crate) struct Unlisted(Vec<u64>);

impl Unlisted {
    /// The digest of `spelled`: the first eight bytes of its SHA-256, so a set
    /// one build wrote is read alike by the next.
    pub(crate) fn of(spelled: &str) -> u64 {
        use sha2::Digest;
        let digest = sha2::Sha256::digest(spelled.as_bytes());
        u64::from_be_bytes(digest[..8].try_into().expect("a SHA-256 holds eight bytes"))
    }

    /// The digests a fold noted in `noted`, as a keep compares them.
    fn taken(noted: &DashSet<u64, FxBuildHasher>) -> Self {
        let mut digests: Vec<u64> = noted.iter().map(|digest| *digest).collect();
        digests.sort_unstable();
        Self(digests)
    }

    /// Whether `spelled` is one the set was asked for, or shares its digest.
    pub(crate) fn holds(&self, spelled: &str) -> bool {
        self.holds_digest(Self::of(spelled))
    }

    fn holds_digest(&self, digest: u64) -> bool {
        self.0.binary_search(&digest).is_ok()
    }
}

/// For each pair of sets in `sets`, whether git lists now anything at a
/// spelling its `unlisted` holds, or a file at one its `above` holds: what
/// moves an answer either set stands for. One pass over the listing answers
/// every pair; `None` when git did not answer for the tree.
pub(crate) fn listed_since(listing: &crate::listing::Listing, sets: &[(&Unlisted, &Unlisted)]) -> Option<Vec<bool>> {
    use std::sync::atomic::{AtomicBool, Ordering};
    let mut unlisted: std::collections::HashMap<u64, Vec<usize>, FxBuildHasher> = Default::default();
    let mut above: std::collections::HashMap<u64, Vec<usize>, FxBuildHasher> = Default::default();
    for (at, (inside, over)) in sets.iter().enumerate() {
        inside.0.iter().for_each(|&digest| unlisted.entry(digest).or_default().push(at));
        over.0.iter().for_each(|&digest| above.entry(digest).or_default().push(at));
    }
    let moved: Vec<AtomicBool> = sets.iter().map(|_| AtomicBool::new(false)).collect();
    if unlisted.is_empty() && above.is_empty() { return Some(vec![false; sets.len()]) }
    let unanswered = listing.lists_any(|path, file| {
        let digest = Unlisted::of(path);
        let held = unlisted.get(&digest).into_iter().chain(above.get(&digest).filter(|_| file));
        held.flatten().for_each(|&at| moved[at].store(true, Ordering::Relaxed));
        false
    });
    (!unanswered).then(|| moved.into_iter().map(AtomicBool::into_inner).collect())
}

impl Serialize for Unlisted {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        struct Hex<'a>(&'a [u64]);
        impl std::fmt::Display for Hex<'_> {
            fn fmt(&self, out: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
                self.0.iter().try_for_each(|digest| write!(out, "{digest:016x}"))
            }
        }
        serializer.collect_str(&Hex(&self.0))
    }
}

impl<'de> Deserialize<'de> for Unlisted {
    fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        struct Digests;
        impl serde::de::Visitor<'_> for Digests {
            type Value = Unlisted;
            fn expecting(&self, out: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
                out.write_str("sixteen hex digits per digest")
            }
            fn visit_str<E: serde::de::Error>(self, text: &str) -> Result<Unlisted, E> {
                let digit = |byte: &u8| byte.is_ascii_hexdigit();
                if text.len() % 16 != 0 || !text.as_bytes().iter().all(digit) {
                    return Err(E::custom("the unlisted spellings are not sixteen hex digits each"));
                }
                // Every byte is a hex digit, so each chunk is one digest.
                let digests: Vec<u64> = text.as_bytes().chunks(16).map(|chunk| u64::from_str_radix(std::str::from_utf8(chunk).expect("ascii"), 16).expect("hex")).collect();
                // `holds` searches by halves, so a set out of order would miss a digest it holds.
                if digests.windows(2).any(|pair| pair[0] >= pair[1]) {
                    return Err(E::custom("the unlisted spellings are not in ascending order"));
                }
                Ok(Unlisted(digests))
            }
        }
        deserializer.deserialize_str(Digests)
    }
}

pub(crate) const COLUMN: &str = "publication.inputs";
pub(crate) const SOURCE: &str = "publication.source";

#[cfg(test)]
#[path = "publication_inputs_tests.rs"]
mod tests;
