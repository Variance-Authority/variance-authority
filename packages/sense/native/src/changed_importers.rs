//! Which indexed modules could load a changed file the index has no edge to.
//!
//! The index resolves every request against the files that are there, so a file
//! the change took away has no edge left in it. The request itself is still
//! stored, and it is resolved here again: a pattern over the changed paths, by
//! the rule that resolved it then, and any other request over the tree with the
//! files that are gone put back. Only a record that says one of those paths
//! could change its answer (`witness.rs`) is resolved again, and a change that
//! took nothing away builds neither the tree nor a resolver.

// compass: variance-authority.reach.source-index

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::Arc;

use napi::bindgen_prelude::AsyncTask;
use napi_derive::napi;

use crate::chain_lookup::live_records;
use crate::emitted::{Emitted, Listing};
use crate::index_chain::OpenedChain;
use crate::off_thread::{off_thread, OffThread};
use crate::package_graph::{join_parses, Crossing};
use crate::package_owners::NO_OWNER;
use crate::parse_columns::GLOB_FLAG;
use crate::read_any::{language_of, Language};
use crate::resolve::{ResolutionKind, Resolvers, Tsconfig};
use crate::resolve_glob::bounded;
use crate::specifier::kind_for;
use crate::tree::{basename, stem_key};
use crate::world::World;

/// A module that could load a changed file, and how it loads it.
#[napi(object)]
pub struct ChangedImport {
    pub file: String,
    pub to: String,
    /// The kind the index gives such an edge: the request's own, or `asset`
    /// for a file that is not read as code.
    pub kind: String,
    /// Whether a pattern matched the file, rather than a request naming it.
    pub possible: bool,
}

/// The edges the index at `index` holds by a pattern, or would hold by any
/// request were each of `files` still in the tree at `root`; `None` when there
/// is no index.
///
/// bound: `files` is one change, and the answer is only the modules that load
/// one of them.
#[napi(ts_return_type = "Promise<ChangedImport[] | null>")]
pub fn changed_importers(root: String, index: String, files: Vec<String>, code_extensions: Vec<String>) -> AsyncTask<OffThread<Option<Vec<ChangedImport>>>> {
    off_thread(move || importing(Path::new(&root), &index, &files, &code_extensions.into_iter().collect()))
}

fn importing(root: &Path, index: &str, files: &[String], code: &HashSet<String>) -> napi::Result<Option<Vec<ChangedImport>>> {
    let Some(chain) = OpenedChain::read(index).map_err(napi::Error::from_reason)? else { return Ok(None) };
    let layers = chain.layers();
    let known: HashMap<String, u32> = files.iter().cloned().zip(0..).collect();
    let world = World::new(Some(&known), None);
    let live = live_records(layers);
    let mut gone: HashSet<&str> = files.iter().map(String::as_str).filter(|file| root.join(file).symlink_metadata().is_err()).collect();
    if !gone.is_empty() {
        live.iter().for_each(|(file, _)| drop(gone.remove(file)));
    }
    let before = if gone.is_empty() { None } else { Before::of(root, &gone) };
    let mut crossings: Vec<Crossing> = live
        .into_iter()
        .map(|(file, at)| Crossing { file, owner: NO_OWNER, others: Vec::new(), at, parse: None })
        .collect();
    crossings.sort_unstable_by(|a, b| crate::order::code_unit(a.file, b.file));
    join_parses(layers, &mut crossings);
    let mut found = Vec::new();
    for crossing in &crossings {
        let Some((layer, row)) = crossing.parse else { continue };
        let (text, parses) = (&layers[layer].stored, &layers[layer].parses);
        let (record_layer, record_row) = crossing.at;
        let before = before.as_ref().filter(|before| {
            let (stored, records) = (&layers[record_layer].stored, &layers[record_layer].records);
            records.witnesses_of(stored, record_row).any(|witness| before.keys.contains(witness))
        });
        for request in parses.requests.range(row) {
            let value = text.text(parses.request_value.at(request));
            let kind = text.text(parses.request_kind.at(request));
            let possible = parses.request_flags[request] & GLOB_FLAG != 0;
            let landed = if possible {
                bounded(&world, crossing.file, value, &mut Vec::new())
            } else {
                before.and_then(|before| before.lands(crossing.file, value, kind)).filter(|to| gone.contains(to.as_str())).into_iter().collect()
            };
            found.extend(landed.into_iter()
                .map(|to| ChangedImport { file: crossing.file.to_owned(), kind: kind_for(kind, &to, code).to_owned(), to, possible }));
        }
    }
    Ok(Some(found))
}

/// The tree with the files a change took away put back.
///
/// Only the files are put back: a manifest or a `tsconfig` the same change
/// edited answers as it reads now, and one it removed is not read.
struct Before {
    root: PathBuf,
    at: HashMap<String, u32>,
    resolvers: Resolvers,
    /// What a record names when a path put back could change its answer.
    keys: HashSet<String>,
}

impl Before {
    /// `None` where git lists no tree.
    fn of(root: &Path, gone: &HashSet<&str>) -> Option<Self> {
        let tree = crate::git_tree(root.to_str()?.to_owned())?;
        let (mut at, mut regular) = ((*tree.at).clone(), (*tree.regular).clone());
        let mut keys = HashSet::new();
        for file in gone {
            at.entry((*file).to_owned()).or_insert_with(|| {
                regular.push(true);
                (regular.len() - 1) as u32
            });
            // A directory that went with its files is an entry of its parent, as the file is.
            let mut entry = *file;
            loop {
                let directory = entry.rfind('/').map_or("", |at| &entry[..at]);
                keys.insert(stem_key(directory, basename(entry)));
                if directory.is_empty() {
                    break;
                }
                entry = directory;
            }
        }
        let root = crate::resolve::checkout_root(root);
        let listing = Listing::of(Arc::new(at.clone()), Arc::new(regular), &tree.unhashed);
        let resolvers = Resolvers::over(Tsconfig::Auto, None, Emitted::listed(&root, Some(Arc::new(listing))));
        Some(Self { root, at, resolvers, keys })
    }

    /// Where `request`, written in `file`, landed. The languages that resolve
    /// over the whole tree are not asked.
    fn lands(&self, file: &str, request: &str, kind: &str) -> Option<String> {
        let from = self.root.join(file);
        match language_of(file).unwrap_or(Language::Module) {
            Language::Module => {
                let requests = if kind == "type" { ResolutionKind::Type } else { ResolutionKind::Runtime }.for_file();
                self.resolvers.resolve_from(&self.root, &from, request, Some(&self.at), &requests, &mut Vec::new())
            }
            Language::Style => self.resolvers.resolve_style(&self.root, &from, request, Some(&self.at), &mut Vec::new()),
            _ => None,
        }
    }
}
