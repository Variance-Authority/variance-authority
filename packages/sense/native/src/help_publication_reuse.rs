//! Reuse checked answers and bind their provenance to the current source manifest.
// compass: variance-authority.report.agent-surface

use std::fs::File;
use std::io::{Read, Seek};
use std::path::Path;
use napi::bindgen_prelude::AsyncTask;
use napi_derive::napi;
use crate::help_store::{self, graph_digest, read_head};
use crate::help_store_files::StoreFiles;
use crate::off_thread::{off_thread, OffThread};
use crate::publication_inputs::{self, Input};
use crate::GitTree;

/// The questions store beside `index`, kept for checkout `root` when it holds there, and rebound to the index
/// whose manifest is `manifest` when it was published over another: a rebind writes a head, and the rows stay
/// the file they were. A store a seed left beside the index ([`SEEDED`]) is taken first, and only when it holds
/// here as one published here would.
pub(crate) fn kept(root: &str, graph_root: &str, index: &str, source_index: &str, manifest: &str, source: &str, packages: &str) -> Option<(String, crate::source_query::SourceTree)> {
    let at = format!("{index}.help.bin");
    let seeded = format!("{index}{SEEDED}");
    if let Ok(files) = StoreFiles::read(&seeded) {
        // Published only where nothing is: a store published here since the seed stands.
        if held(&files, root, graph_root, index, source, packages).is_some() { let _ = adopted(&seeded, &files, &at); }
        let _ = std::fs::remove_dir_all(format!("{seeded}.segments"));
        let _ = std::fs::remove_file(format!("{seeded}.lock"));
        let _ = std::fs::remove_file(&seeded);
    }
    let files = StoreFiles::read(&at).ok()?;
    let (generation, previous, tree) = held(&files, root, graph_root, index, source, packages)?;
    if previous != manifest {
        let _source = crate::log::Locked::at(source_index, crate::log::Over::Digest(manifest)).ok()??;
        let rebound = help_store::restamped(&std::fs::read(files.head()).ok()?, &generation, Some(manifest)).ok()?;
        if !files.reheaded(&at, &rebound).ok()? { return None; }
    }
    Some((generation, tree))
}

/// The seeded store `files` published as the store at `at`, its segments linked beside it, when nothing is there.
/// A store published there first stands, and the links made for this one that it does not name are taken back,
/// under the store's writer lock: a writer that publishes the same segment holds it, so none can name a link
/// between the read of what is named and its removal.
fn adopted(seeded: &str, files: &StoreFiles, at: &str) -> std::io::Result<bool> {
    let directory = format!("{at}.segments");
    crate::cache_folder::made(Path::new(&directory))?;
    let mut linked = Vec::new();
    let mut outcome = Ok(false);
    for segment in files.segments() {
        let into = crate::log::file_name(&directory, &segment.digest);
        match std::fs::hard_link(crate::log::file_name(&format!("{seeded}.segments"), &segment.digest), &into) {
            Ok(()) => linked.push((segment.digest, into)),
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => {}
            Err(error) => { outcome = Err(error); break }
        }
    }
    if outcome.is_ok() { outcome = crate::log::written(at, crate::log::Over::Nothing, &files.segments(), &[], &[], 0) }
    if !matches!(outcome, Ok(true)) {
        if let Ok(Some(_writer)) = crate::log::Locked::at(at, crate::log::Over::Anything) {
            let named = std::fs::read(at).ok().and_then(|bytes| crate::index_chain::manifest_references_of(&bytes)).map(|(references, _)| references).unwrap_or_default();
            for (digest, link) in linked {
                if !named.iter().any(|reference| reference.digest == digest) { let _ = std::fs::remove_file(link); }
            }
            let _ = std::fs::remove_dir(&directory);
        }
    }
    outcome
}

/// Where a seed leaves the questions store it took, beside the index it is for: no reader opens it, and
/// [`kept`] alone makes it the store.
pub(crate) const SEEDED: &str = ".help.seeded.bin";

/// The generation of the questions store `files` names, the manifest it was published over and the tree it names
/// beside `index`, when it answers for checkout `root` from the source facts `source` names, over the package
/// manifests `packages`, and every file it read stands.
fn held(files: &StoreFiles, root: &str, graph_root: &str, index: &str, source: &str, packages: &str) -> Option<(String, String, crate::source_query::SourceTree)> {
    let [Some(owner), Some(graph_owner), Some(graph), Some(generation), Some(_), Some(previous), Some(package_inputs)] = read_head(&mut File::open(files.head()).ok()?).ok()? else { return None };
    if owner != root || graph_owner != graph_root || package_inputs != packages || graph.len() != 64 || !graph.bytes().all(|byte| byte.is_ascii_hexdigit()) { return None; }
    let inputs = built_from(&mut File::open(files.newest()).ok()?, source)?;
    if !publication_inputs::all_hold(Path::new(graph_root), &inputs) { return None; }
    let tree = std::fs::read(format!("{index}.help-tree.{graph}.bin")).ok()?;
    if graph_digest(&tree) != graph { return None; }
    let tree = crate::source_query::SourceTree::read(&tree, "").ok()?;
    Some((generation, previous, tree))
}

/// The inputs the questions' rows in `file` were published over, when it was built from the source facts the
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
