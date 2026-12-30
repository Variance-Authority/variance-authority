//! Which indexed modules could load a changed file by an `import.meta.glob`.
//!
//! The index resolves a pattern against the files that are there, so a file the
//! change took away has no edge left in it. The pattern itself is still stored,
//! as a request of its own, and it is resolved here over the changed
//! paths by the rule that resolved it then.

// compass: variance-authority.reach.source-index

use std::collections::{HashMap, HashSet};

use napi::bindgen_prelude::AsyncTask;
use napi_derive::napi;

use crate::chain_lookup::live_records;
use crate::compact::Layer;
use crate::index_chain::OpenedChain;
use crate::off_thread::{off_thread, OffThread};
use crate::package_graph::{join_parses, Crossing};
use crate::package_owners::NO_OWNER;
use crate::parse_columns::GLOB_FLAG;
use crate::resolve_glob::bounded;
use crate::specifier::kind_for;
use crate::world::World;

/// A module that could load a file by a pattern, and how it loads what it matches.
#[napi(object)]
pub struct GlobImport {
    pub file: String,
    pub to: String,
    /// The kind the index gives such an edge: `imports` for an eager call and
    /// `dynamic` for a lazy one, or `asset` for a file that is not read as code.
    pub kind: String,
}

/// The edges the index at `index` holds, or would hold were each of `files` in
/// the tree, for the modules that load them by a pattern; `None` when there is
/// no index.
///
/// bound: `files` is one change, and the answer is only the modules that glob
/// one of them.
#[napi(ts_return_type = "Promise<GlobImport[] | null>")]
pub fn glob_importers(index: String, files: Vec<String>, code_extensions: Vec<String>) -> AsyncTask<OffThread<Option<Vec<GlobImport>>>> {
    off_thread(move || importing(&index, &files, &code_extensions.into_iter().collect()))
}

/// [`glob_importers`], read here.
pub(crate) fn importing(index: &str, files: &[String], code: &HashSet<String>) -> napi::Result<Option<Vec<GlobImport>>> {
    let Some(chain) = OpenedChain::read(index).map_err(napi::Error::from_reason)? else { return Ok(None) };
    Ok(Some(matching(chain.layers(), files, code)))
}

/// [`importing`], over layers already open.
pub(crate) fn matching(layers: &[Layer], files: &[String], code: &HashSet<String>) -> Vec<GlobImport> {
    let known: HashMap<String, u32> = files.iter().cloned().zip(0..).collect();
    let world = World::new(Some(&known), None);
    let mut crossings: Vec<Crossing> = live_records(layers)
        .into_iter()
        .map(|(file, at)| Crossing { file, owner: NO_OWNER, others: Vec::new(), at, parse: None })
        .collect();
    crossings.sort_unstable_by(|a, b| crate::order::code_unit(a.file, b.file));
    join_parses(layers, &mut crossings);
    let mut found = Vec::new();
    for crossing in &crossings {
        let Some((layer, row)) = crossing.parse else { continue };
        let (text, parses) = (&layers[layer].stored, &layers[layer].parses);
        for request in parses.requests.range(row) {
            if parses.request_flags[request] & GLOB_FLAG == 0 {
                continue;
            }
            let pattern = text.text(parses.request_value.at(request));
            let kind = text.text(parses.request_kind.at(request));
            found.extend(bounded(&world, crossing.file, pattern, &mut Vec::new()).into_iter()
                .map(|to| GlobImport { file: crossing.file.to_owned(), kind: kind_for(kind, &to, code).to_owned(), to }));
        }
    }
    found
}
