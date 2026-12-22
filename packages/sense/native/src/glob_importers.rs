//! Which indexed modules' `import.meta.glob` patterns match files the tree no
//! longer holds.
//!
//! The index resolves a pattern against the files that are there, so a deleted
//! match has no edge left in it. The pattern itself is still stored, as the
//! request that carries it, and it is matched here over the deleted paths by
//! the rules that resolved it.

// compass: variance-authority.reach.source-index

use std::collections::HashMap;

use napi::bindgen_prelude::AsyncTask;
use napi_derive::napi;
use rayon::prelude::*;

use crate::chain_lookup::live_records;
use crate::compact::Layer;
use crate::index_chain::read_chain;
use crate::off_thread::{off_thread, OffThread};
use crate::package_graph::{join_parses, Crossing};
use crate::package_owners::NO_OWNER;
use crate::resolve_glob::{is_glob, matched};
use crate::world::World;

/// A module whose pattern matches a deleted file, and how it loads what it matches.
#[napi(object)]
pub struct GlobImport {
    pub file: String,
    pub to: String,
    /// `imports` for an eager call, `dynamic` for a lazy one.
    pub kind: String,
}

/// The edges the index at `index` would hold were `files` still in the tree,
/// for the modules that load them by a pattern; `None` when there is no index.
///
/// bound: `files` is the deleted part of one change, and the answer is only the
/// modules that glob one of them.
#[napi(ts_return_type = "Promise<GlobImport[] | null>")]
pub fn glob_importers(index: String, files: Vec<String>) -> AsyncTask<OffThread<Option<Vec<GlobImport>>>> {
    off_thread(move || importing(&index, &files))
}

fn importing(index: &str, files: &[String]) -> napi::Result<Option<Vec<GlobImport>>> {
    let fail = |error: String| napi::Error::from_reason(format!("the source index at {index} did not read: {error}"));
    let Some(chain) = read_chain(index).map_err(fail)? else { return Ok(None) };
    let layers = chain.segments.par_iter().enumerate()
        .map(|(at, bytes)| Layer::open(bytes).map_err(|error| format!("segment {at}: {error}")))
        .collect::<Result<Vec<_>, _>>()
        .map_err(fail)?;
    let known: HashMap<String, u32> = files.iter().cloned().zip(0..).collect();
    let world = World::new(Some(&known), None);
    let mut crossings: Vec<Crossing> = live_records(&layers)
        .into_iter()
        .map(|(file, at)| Crossing { file, owner: NO_OWNER, others: Vec::new(), at, parse: None })
        .collect();
    crossings.sort_unstable_by(|a, b| crate::order::code_unit(a.file, b.file));
    join_parses(&layers, &mut crossings);
    let mut found = Vec::new();
    for crossing in &crossings {
        let Some((layer, row)) = crossing.parse else { continue };
        let (text, parses) = (&layers[layer].stored, &layers[layer].parses);
        for request in parses.requests.range(row) {
            let value = text.text(parses.request_value.at(request));
            if !is_glob(value) {
                continue;
            }
            let kind = text.text(parses.request_kind.at(request));
            found.extend(matched(&world, crossing.file, value, &mut Vec::new()).into_iter()
                .map(|to| GlobImport { file: crossing.file.to_owned(), to, kind: kind.to_owned() }));
        }
    }
    Ok(Some(found))
}
