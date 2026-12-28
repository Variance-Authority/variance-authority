//! The source index and import tree a checkout has published, read back for
//! whoever asks over them.

// compass: variance-authority.reach.source-index

use std::io;
use std::path::{Path, PathBuf};

use crate::checkout_layers::{physical, root_config, tsconfig, Layers};
use crate::help_store::{graph_digest, read_head};
use crate::help_unread::node_said;
use crate::index_chain::OpenedChain;
use crate::source_query::{RuntimeTree, SourceTree};

/// What the head of a published help store says of the index it was made from.
pub(crate) struct Publication {
    pub(crate) graph_root: PathBuf,
    pub(crate) graph_digest: String,
    pub(crate) generated_at: String,
}

/// The published head of the help store beside `index`, with its rows opened, or why it is not this
/// checkout's readable publication, said as a name question prints it.
pub(crate) fn publication(root: &str, index: &Path) -> Result<(crate::help_store_files::Rows, Publication), String> {
    let index = index.to_str().ok_or_else(|| format!("variance: the source index path {} is not UTF-8\n", index.display()))?;
    let at = format!("{index}.help.bin");
    let unread = |why: &str| format!("The workspace snapshot at {at} does not read: {why}. Run `variance index` to publish it again.\n");
    let (_, mut head, file) = match crate::help_store_files::StoreFiles::opened(&at) {
        Err(error) if error.kind() == io::ErrorKind::InvalidData => return Err(unread(&error.to_string())),
        held => held.map_err(|error| unopened(&at, &error))?,
    };
    let head = read_head(&mut head).map_err(|why| unread(&why))?;
    let [Some(owner), Some(graph_root), Some(digest), Some(generated_at), Some(_), Some(_), ..] = head else { return Err(unread("its head is cut short")) };
    if owner != root {
        return Err(format!("The workspace snapshot at {at} was published for another checkout, {owner}. Run `variance index` here to publish this one's.\n"));
    }
    if digest.len() != 64 || !digest.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return Err(unread("its source tree digest is not one"));
    }
    Ok((file, Publication { graph_root: PathBuf::from(graph_root), graph_digest: digest, generated_at }))
}

/// Why the help store at `at` did not open.
fn unopened(at: &str, error: &io::Error) -> String {
    format!("no readable workspace snapshot at {at}: {}. Run `variance index` to publish one.\n", node_said(at, error))
}

/// The import tree published beside `index`, seen from the checkout at `root`.
pub(crate) fn published_tree(root: &Path, index: &Path, head: &Publication) -> Option<SourceTree> {
    let workspace = root.strip_prefix(&head.graph_root).ok()?.to_str()?.replace(std::path::MAIN_SEPARATOR, "/");
    let graph = std::fs::read(format!("{}.help-tree.{}.bin", index.to_str()?, head.graph_digest)).ok()?;
    if graph_digest(&graph) != head.graph_digest {
        return None;
    }
    SourceTree::read(&graph, &workspace).ok()
}

/// Where the source index of the checkout at `root` lies.
pub(crate) fn source_index(root: &Path) -> Option<PathBuf> {
    Some(Layers::at(root)?.top.join("source-index.bin"))
}

/// The import tree of the checkout at `root` as its tests run it, mocked imports cut.
pub(crate) fn runtime_tree(root: &Path) -> Option<RuntimeTree> {
    let root = physical(root);
    let index = source_index(&root)?;
    let (_, published) = publication(root.to_str()?, &index).ok()?;
    if root != published.graph_root { return None }
    let chain = OpenedChain::read(index.to_str()?).ok()??;
    let tree = published_tree(&root, &index, &published)?;
    let config = root_config(&root)?;
    let tsconfig = tsconfig(&root, config.as_ref())?;
    let mocking = crate::source_tree::Mocking::at(root.to_str()?, tsconfig, Vec::new());
    let cuts = crate::source_tree::mock_cuts(chain.layers(), &mocking);
    Some(RuntimeTree::new(tree, &cuts))
}
