//! Reuse checked answers and bind their provenance to the current source manifest.
// compass: variance-authority.report.agent-surface

use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;
use napi::bindgen_prelude::AsyncTask;
use napi_derive::napi;
use rayon::prelude::*;
use crate::help_store::{self, graph_digest, read_head};
use crate::off_thread::{off_thread, OffThread};
use crate::publication_inputs::{self, Input, State};

pub(crate) fn kept(root: &str, graph_root: &str, index: &str, source_index: &str, manifest: &str, source: &str, packages: &str) -> Option<(String, crate::source_query::SourceTree)> {
    let at = format!("{index}.help.bin");
    let mut file = File::open(&at).ok()?;
    let [Some(owner), Some(graph_owner), Some(graph), Some(generation), Some(_), _, _, Some(previous), Some(package_inputs)] = read_head(&mut file).ok()? else { return None };
    if owner != root || graph_owner != graph_root || package_inputs != packages || graph.len() != 64 || !graph.bytes().all(|byte| byte.is_ascii_hexdigit()) { return None; }
    let [inputs, held_source] = crate::stored::read_sections(&mut file, help_store::FORMAT, help_store::VERSION, [(publication_inputs::COLUMN, 1), (publication_inputs::SOURCE, 1)]).ok()?;
    if held_source != source.as_bytes() { return None; }
    let inputs: Vec<Input> = serde_json::from_slice(&inputs).ok()?;
    let check = || inputs.par_iter().all(|input| input.state != State::Unknown && publication_inputs::state(Path::new(graph_root), &input.path) == input.state);
    if !match crate::acquire::opening_pool(None, inputs.len()) { Ok(pool) => pool.install(check), Err(_) => check() } { return None; }
    let tree = std::fs::read(format!("{index}.help-tree.{graph}.bin")).ok()?;
    if graph_digest(&tree) != graph { return None; }
    let tree = crate::source_query::SourceTree::read(&tree, "").ok()?;
    if previous != manifest {
        let observed = crate::file_stamp::of(&file.metadata().ok()?)?;
        let lock = File::options().create(true).truncate(false).write(true).open(format!("{source_index}.lock")).ok()?;
        lock.lock().ok()?;
        if graph_digest(&std::fs::read(source_index).ok()?) != manifest || crate::file_stamp::stamp(Path::new(&at)).as_ref() != Some(&observed) { return None; }
        file.seek(SeekFrom::Start(0)).ok()?;
        let mut bytes = Vec::new();
        file.read_to_end(&mut bytes).ok()?;
        let rebound = help_store::restamped(&bytes, &generation, Some(manifest)).ok()?;
        crate::journey_output::replace(&at, &rebound).ok()?;
    }
    Some((generation, tree))
}

/// Keep or rebind a publication only when its source, package and README inputs stand.
#[napi(ts_return_type = "Promise<string | null>")]
pub fn reusable_help_publication(root: String, graph_root: String, index: String, source_index: String, manifest: String, source: String, packages: String) -> AsyncTask<OffThread<Option<String>>> {
    off_thread(move || Ok(kept(&root, &graph_root, &index, &source_index, &manifest, &source, &packages).map(|(generation, _)| generation)))
}
