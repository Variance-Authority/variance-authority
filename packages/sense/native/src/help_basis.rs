//! What a cold help store was read from, kept beside its rows so that the next publish reads only what moved
//! (`help_update.rs`): the source index it was read at, the question it answered, which files each published entry
//! was read through, and what no row says — a use that landed on no name, and a file that did not read.
//!
//! Only cold rows carry it: a layer is always taken against them. Its columns start with `publication.`, as the
//! inputs' do, so a reader's answers and the fold's weights leave them out.

// compass: variance-authority.report.agent-surface

use std::collections::{BTreeMap, BTreeSet, HashSet};

use serde::{Deserialize, Serialize};
use sha2::{Digest as _, Sha256};

use crate::help_names::{Consulted, HelpEntry, PublishedName};
use crate::help_publish::HelpPublish;
use crate::help_store_owners::feed;
use crate::help_usage::{Fault, NameUse};
use crate::order::code_unit;
use crate::package_owners::Ownership;
use crate::segment::{u32s, u8s, Column};
use crate::stored::{partition, Stored, U32s};

const SAID: &str = "publication.basis";
const PATH_OFF: &str = "publication.basisPathOff";
const PATH: &str = "publication.basisPath";
const READER_OFF: &str = "publication.basisReaderOff";
const READER: &str = "publication.basisReader";
const READMES: &str = "publication.basisReadmes";

#[derive(Serialize, Deserialize)]
pub(crate) struct Said {
    /// The digests of the source index's base segments, and the files its working layers held over them.
    pub(crate) source: Vec<String>,
    pub(crate) above: Vec<String>,
    /// [`question`]'s digest.
    pub(crate) question: String,
    /// The files whose names were read through a cycle: which entry was read first decides what they say.
    pub(crate) cyclic: HashSet<String>,
    /// By entry key and name, the files that ask for a name the entry does not hand out.
    pub(crate) unlanded: BTreeMap<String, BTreeMap<String, BTreeSet<String>>>,
    pub(crate) faults: Vec<Fault>,
}

/// Everything beside the source index that decides what a store says, READMEs apart: a changed one is read whole.
/// Of a manifest, only what it offers: `packages_digest` may cover the rest of its text too.
pub(crate) fn question(options: &HelpPublish, entries: &[HelpEntry], targets: [&[String]; 3], owners: &Ownership) -> String {
    let mut hasher = Sha256::new();
    let mut list = |texts: Vec<&str>| {
        hasher.update((texts.len() as u32).to_le_bytes());
        texts.into_iter().for_each(|text| feed(&mut hasher, text));
    };
    list(owners.layout().into_iter().flat_map(|(directory, name)| [directory, name]).collect());
    list(options.unreadable.iter().map(String::as_str).collect());
    list(entries.iter().flat_map(|entry| [entry.key.as_str(), entry.file.as_str()]).collect());
    for target in targets { list(target.iter().map(String::as_str).collect()); }
    for package in &options.packages {
        list(vec![&package.name, if package.entry { "entry" } else { "" }]);
        list(package.openings.iter().flat_map(|opening| [&opening.subpath, &opening.source, &opening.spec]).map(String::as_str).collect());
    }
    crate::digest::of_sha256(&hasher.finalize())
}

/// The uses that landed on no name their entry hands out; `*` asks for the module whole and names none.
pub(crate) fn unlanded(entries: &[HelpEntry], names: &[Vec<PublishedName>], uses: &[NameUse]) -> BTreeMap<String, BTreeMap<String, BTreeSet<String>>> {
    let published: HashSet<(&str, &str)> = entries.iter().zip(names).flat_map(|(entry, names)| names.iter().map(|name| (entry.key.as_str(), name.name.as_str()))).collect();
    let mut held: BTreeMap<String, BTreeMap<String, BTreeSet<String>>> = BTreeMap::new();
    for used in uses.iter().filter(|used| used.name != "*" && !published.contains(&(used.key.as_str(), used.name.as_str()))) {
        held.entry(used.key.clone()).or_default().entry(used.name.clone()).or_default().insert(used.at.clone());
    }
    held
}

/// The columns that carry `said`, and which files read which as `consulted` holds them.
pub(crate) fn columns(said: &Said, consulted: &Consulted) -> Result<Vec<Column>, String> {
    let mut paths: Vec<&str> = consulted.by.iter().flat_map(|(path, readers)| readers.iter().chain([path])).map(String::as_str).collect::<HashSet<_>>().into_iter().collect();
    paths.sort_unstable_by(|a, b| code_unit(a, b));
    let ids: rustc_hash::FxHashMap<&str, u32> = paths.iter().zip(0..).map(|(path, id)| (*path, id)).collect();
    let (mut off, mut readers) = (vec![0], Vec::new());
    for path in &paths {
        let from = readers.len();
        readers.extend(consulted.by.get(*path).into_iter().flatten().map(|reader| ids[reader.as_str()]));
        readers[from..].sort_unstable();
        off.push(readers.len() as u32);
    }
    let (path_off, blob) = crate::help_search::joined(paths.iter().copied(), "");
    let said = serde_json::to_vec(said).map_err(|error| error.to_string())?;
    Ok(vec![u8s(SAID, said), u32s(PATH_OFF, path_off), u8s(PATH, blob), u32s(READER_OFF, off), u32s(READER, readers)])
}

/// The column that says how many of the store's inputs, the first ones, are looks for a README: the rest are what
/// reading the manifests saw.
pub(crate) fn readmes(count: usize) -> Column {
    u32s(READMES, vec![count as u32])
}

/// The basis of a cold store, opened where it lies.
pub(crate) struct Basis<'s> {
    pub(crate) said: Said,
    /// [`readmes`]' count.
    pub(crate) readmes: usize,
    path_off: U32s<'s>,
    path: &'s str,
    reader_off: U32s<'s>,
    readers: U32s<'s>,
}

impl<'s> Basis<'s> {
    /// `None` when `stored` carries none: another writer's rows, or ones over an index that lost a segment.
    pub(crate) fn of(stored: &Stored<'s>) -> Option<Self> {
        let said = serde_json::from_slice(stored.maybe_u8s(SAID).ok()??).ok()?;
        let path = std::str::from_utf8(stored.u8s(PATH).ok()?).ok()?;
        let path_off = stored.u32s(PATH_OFF).ok()?;
        let readers = stored.u32s(READER).ok()?;
        let reader_off = stored.u32s(READER_OFF).ok()?;
        let readmes = stored.u32s(READMES).ok().filter(|count| count.len() == 1)?.at(0) as usize;
        let sound = reader_off.len() == path_off.len() && path_off.len() > 0
            && path_off.at(path_off.len() - 1) as usize == path.len() && reader_off.at(reader_off.len() - 1) as usize == readers.len();
        sound.then_some(Basis { said, readmes, path_off, path, reader_off, readers })
    }

    fn text(&self, id: u32) -> &'s str {
        &self.path[self.path_off.range(id as usize)]
    }

    fn from(&self, path: &str) -> usize {
        partition(self.path_off.len() - 1, |at| code_unit(self.text(at as u32), path).is_lt())
    }

    /// Every path the entries were read through beneath `directory`, a `""` one being all of them.
    pub(crate) fn beneath(&self, directory: &str) -> Vec<&'s str> {
        let prefix = if directory.is_empty() { String::new() } else { format!("{directory}/") };
        (self.from(&prefix)..self.path_off.len() - 1).map(|at| self.text(at as u32)).take_while(|path| path.starts_with(&prefix)).collect()
    }

    /// The files whose names were read through one of `seeds`, at any remove, and the seeds among them.
    pub(crate) fn reached<'a>(&self, seeds: impl Iterator<Item = &'a str>) -> HashSet<&'s str> {
        let last = self.path_off.len() - 1;
        let mut due: Vec<u32> = seeds.filter_map(|seed| Some(self.from(seed)).filter(|&at| at < last && self.text(at as u32) == seed)).map(|at| at as u32).collect();
        let mut seen: HashSet<u32> = due.iter().copied().collect();
        while let Some(id) = due.pop() {
            due.extend(self.reader_off.range(id as usize).map(|at| self.readers.at(at)).filter(|&reader| seen.insert(reader)));
        }
        seen.into_iter().map(|id| self.text(id)).collect()
    }
}
