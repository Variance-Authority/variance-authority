//! Reuse checked answers and bind their provenance to the current source manifest.
// compass: variance-authority.report.agent-surface

use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;
use napi::bindgen_prelude::AsyncTask;
use napi_derive::napi;
use crate::help_store::{self, graph_digest, read_head};
use crate::off_thread::{off_thread, OffThread};
use crate::publication_inputs::{self, Input};
use crate::GitTree;

/// The questions store beside `index`, kept for checkout `root` when it holds there, and rebound to the index
/// whose manifest is `manifest` when it was published over another. A store a seed left beside the index
/// ([`SEEDED`]) is taken first, and only when it holds here as one published here would.
pub(crate) fn kept(root: &str, graph_root: &str, index: &str, source_index: &str, manifest: &str, source: &str, packages: &str) -> Option<(String, crate::source_query::SourceTree)> {
    let at = format!("{index}.help.bin");
    let seeded = format!("{index}{SEEDED}");
    if let Ok(mut file) = File::open(&seeded) {
        // A hard link never replaces: a store published here since the seed stands.
        if held(&mut file, root, graph_root, index, source, packages).is_some() { let _ = std::fs::hard_link(&seeded, &at); }
        let _ = std::fs::remove_file(&seeded);
    }
    let mut file = File::open(&at).ok()?;
    let (generation, previous, tree) = held(&mut file, root, graph_root, index, source, packages)?;
    if previous != manifest {
        let observed = crate::file_stamp::of(&file.metadata().ok()?)?;
        let _source = crate::log::Locked::at(source_index, crate::log::Over::Digest(manifest)).ok()??;
        if crate::file_stamp::stamp(Path::new(&at)).as_ref() != Some(&observed) { return None; }
        file.seek(SeekFrom::Start(0)).ok()?;
        let mut bytes = Vec::new();
        file.read_to_end(&mut bytes).ok()?;
        let rebound = help_store::restamped(&bytes, &generation, Some(manifest)).ok()?;
        crate::journey_output::replace(&at, &rebound).ok()?;
    }
    Some((generation, tree))
}

/// Where a seed leaves the questions store it took, beside the index it is for: no reader opens it, and
/// [`kept`] alone makes it the store.
pub(crate) const SEEDED: &str = ".help.seeded.bin";

/// The generation of the questions store in `file`, the manifest it was published over and the tree it names
/// beside `index`, when it answers for checkout `root` from the source facts `source` names, over the package
/// manifests `packages`, and every file it read stands.
fn held(file: &mut File, root: &str, graph_root: &str, index: &str, source: &str, packages: &str) -> Option<(String, String, crate::source_query::SourceTree)> {
    let [Some(owner), Some(graph_owner), Some(graph), Some(generation), Some(_), _, _, Some(previous), Some(package_inputs)] = read_head(file).ok()? else { return None };
    if owner != root || graph_owner != graph_root || package_inputs != packages || graph.len() != 64 || !graph.bytes().all(|byte| byte.is_ascii_hexdigit()) { return None; }
    let inputs = built_from(file, source)?;
    if !publication_inputs::all_hold(Path::new(graph_root), &inputs) { return None; }
    let tree = std::fs::read(format!("{index}.help-tree.{graph}.bin")).ok()?;
    if graph_digest(&tree) != graph { return None; }
    let tree = crate::source_query::SourceTree::read(&tree, "").ok()?;
    Some((generation, previous, tree))
}

/// The inputs the questions store in `file` was published over, when it was built from the source facts the
/// identity `source` names, and nothing when it was built from any other.
pub(crate) fn built_from(file: &mut (impl Read + Seek), source: &str) -> Option<Vec<Input>> {
    let [inputs, held_source] = crate::stored::read_sections(file, help_store::FORMAT, help_store::VERSION, [(publication_inputs::COLUMN, 1), (publication_inputs::SOURCE, 1)]).ok()?;
    if held_source != source.as_bytes() { return None; }
    serde_json::from_slice(&inputs).ok()
}

/// Keep or rebind a publication only when its source, package and README inputs stand.
#[napi(ts_return_type = "Promise<string | null>")]
pub fn reusable_help_publication(root: String, graph_root: String, index: String, source_index: String, manifest: String, source: String, packages: String) -> AsyncTask<OffThread<Option<String>>> {
    off_thread(move || Ok(kept(&root, &graph_root, &index, &source_index, &manifest, &source, &packages).map(|(generation, _)| generation)))
}

#[napi]
impl GitTree {
    /// Every manifest that may name a package and every `.gitattributes` as git listed them, each with its blob
    /// id — what the code map is folded from — as one digest: the members and their manifests, for a keep that
    /// reads none of them. `null` when git gave no blob id for one of them.
    #[napi]
    pub fn manifests_digest(&self) -> Option<String> {
        let listed = crate::orient_map::manifests(&self.paths, &self.oids, &self.unhashed)?;
        Some(graph_digest(&serde_json::to_vec(&listed).ok()?))
    }
}
