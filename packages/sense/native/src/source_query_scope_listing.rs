//! One scope listed file by file: what `variance coverage` names, one by one,
//! as the source no suite recorded. The walk is the one every package's count
//! takes, so `--from <dir>` and that directory's row of `--packages` hold the
//! same files.

// compass: variance-authority.reach.source-index

use std::path::Path;

use napi_derive::napi;

use super::super::SourceTree;
use super::{reach, seeds_of, size_at, EntryToScope};
use crate::product_source::product_source;
use crate::segment::NONE;

/// The scope to list: every file the tree holds, or what the directories' seeds reach together.
#[napi(object)]
pub struct ScopeToList {
    /// The checkout, absolute: a file under a `dist` or `node_modules` it sits in is no product source.
    pub root: String,
    /// None lists every file; several list the union of what each reaches.
    pub directories: Vec<EntryToScope>,
}

/// One product source file's size, as its parse stored it.
#[napi(object)]
#[derive(Debug, PartialEq)]
pub struct ListedSize {
    pub file: String,
    pub bytes: u32,
    /// Lines holding code: not blank, not only a comment.
    pub lines: u32,
    /// Regions the instrument would cut; absent when the parse had a diagnostic.
    pub blocks: Option<u32>,
    /// Names the file exports; absent when the parse was never asked.
    pub exports: Option<u32>,
}

/// One scope, file by file.
#[napi(object)]
#[derive(Debug, PartialEq)]
pub struct ListedScope {
    /// `everything`, `directory` or `entrypoints`: what the walk started from.
    pub seeds: String,
    /// Declared patterns that matched no file, over every directory asked.
    pub unmatched: Vec<String>,
    /// Why each directory the index holds nothing under was left out.
    pub missed: Vec<String>,
    /// Every file the directories reach, in code-unit order; absent for every file.
    pub files: Option<Vec<String>>,
    /// The product source files in scope that carry a size, in code-unit order.
    pub sizes: Vec<ListedSize>,
}

#[napi]
impl SourceTree {
    /// The files one scope reaches, and the size of each product file among them.
    /// bound: the files one scope reaches, each of which the answer lists by name
    #[napi(catch_unwind)]
    pub fn list_scope(&self, asked: ScopeToList) -> napi::Result<ListedScope> {
        let graph = &self.graph;
        let Some(index) = graph.index.as_ref() else {
            return Err(napi::Error::from_reason("the source tree was not drawn from a source index, so it holds no file's size"));
        };
        let (mut listed, ids) = walked(self, &asked.directories);
        let (layers, root) = (index.layers(), Path::new(&asked.root));
        let keys = crate::chain_lookup::ParseKeys::new(layers);
        listed.sizes = ids.iter().filter_map(|&id| {
            let file = graph.path(id);
            if !product_source(&root.join(file).to_string_lossy()) { return None }
            let ((bytes, lines, blocks), exports) = size_at(layers, &keys, file)?;
            Some(ListedSize { file: file.to_owned(), bytes, lines, blocks: (blocks != NONE).then_some(blocks), exports })
        }).collect();
        Ok(listed)
    }
}

/// The scope's files by id, in code-unit order, with what it started from; no sizes yet.
fn walked(tree: &SourceTree, directories: &[EntryToScope]) -> (ListedScope, Vec<u32>) {
    let graph = &tree.graph;
    let mut listed = ListedScope { seeds: "everything".to_owned(), unmatched: Vec::new(), missed: Vec::new(), files: None, sizes: Vec::new() };
    if directories.is_empty() { return (listed, (0..graph.nodes() as u32).collect()) }
    listed.seeds = "directory".to_owned();
    let mut queue = Vec::new();
    for entry in directories {
        match seeds_of(tree, entry, &mut queue) {
            Err(missed) => listed.missed.push(missed),
            Ok(None) => {}
            Ok(Some(unmatched)) => {
                listed.seeds = "entrypoints".to_owned();
                listed.unmatched.extend(unmatched);
            }
        }
    }
    let (mut seen, mut ids) = (vec![NONE; graph.nodes()], Vec::new());
    reach(graph, &queue, &mut seen, 0, |id| ids.push(id));
    ids.sort_unstable();
    listed.files = Some(ids.iter().map(|&id| graph.path(id).to_owned()).collect());
    (listed, ids)
}

#[cfg(test)]
#[path = "source_query_scope_listing_tests.rs"]
mod tests;
