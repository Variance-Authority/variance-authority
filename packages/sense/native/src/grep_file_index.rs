//! Signatures of the published graph's working files, vouched for by a live watch.
// compass: variance-authority.report.agent-surface

use std::path::{Path, PathBuf};
use serde::{Deserialize, Serialize};
use crate::help_grep::Reading;
use crate::segment::{encode_as, u32s, u8s};
use crate::source_query::SourceTree;
use crate::stored::Stored;
use crate::watchman::{self, Watch};

#[path = "grep_file_prepare.rs"]
mod prepare;
pub(crate) use prepare::prepare;

const FORMAT: &str = "variance-authority-grep-files";
const VERSION: u8 = 1;

#[derive(Serialize, Deserialize)]
struct Meta {
    root: String,
    paths_key: String,
    signature_magic: [u8; 8],
    watch: Watch,
}

pub(crate) struct Index {
    known: Vec<u8>,
    offsets: Vec<u32>,
    words: Vec<u32>,
    changed: Vec<bool>,
    /// The changed ids the change answer named itself, and whether each is now
    /// a regular file the watch covers. A changed id absent here was reached
    /// through a moved directory, and only Watchman's listing says what it is.
    named: std::collections::HashMap<usize, bool>,
    now: Watch,
}

pub(crate) fn path(index: &Path) -> PathBuf { PathBuf::from(format!("{}.grep.bin", index.display())) }

impl Index {
    pub(crate) fn open(root: &Path, path: &Path, tree: &SourceTree) -> Option<Self> {
        let bytes = std::fs::read(path).ok()?;
        let stored = Stored::open_as(&bytes, FORMAT, VERSION).ok()?;
        let meta: Meta = serde_json::from_slice(stored.u8s("meta").ok()?).ok()?;
        if Path::new(&meta.root) != root || meta.paths_key != tree.paths_key() || meta.signature_magic != *crate::grep_signatures::MAGIC { return None; }
        let now = watchman::watch(&meta.watch.socket, root.to_str()?)?;
        if (Watch { clock: meta.watch.clock.clone(), ..now.clone() }) != meta.watch { return None; }
        let moved = watchman::changed(&meta.watch)?;
        if moved.fresh { return None; }
        let known = stored.u8s("known").ok()?;
        if known.len() != tree.index_paths().count() || known.iter().any(|&known| known > 1) { return None; }
        let words = stored.u32s("words").ok()?;
        let offsets = stored.offsets("offsets", known.len(), words.len()).ok()?;
        Some(Self {
            known: known.to_vec(),
            offsets: (0..offsets.len()).map(|i| offsets.at(i)).collect(),
            words: (0..words.len()).map(|i| words.at(i)).collect(),
            changed: tree.changed_ids(&moved.files),
            named: moved.files.iter().zip(&moved.regular)
                .filter_map(|(file, regular)| Some((tree.index_id(file)? as usize, (*regular)?)))
                .collect(),
            now,
        })
    }

    pub(crate) fn candidates<R: Reading>(&self, reading: &R, ids: &[u32]) -> Option<Vec<usize>> {
        let mut candidates = Vec::new();
        for (at, &id) in ids.iter().enumerate() {
            let row = id as usize;
            if *self.known.get(row)? == 0 || self.changed[row]
                || reading.passes(&self.words[self.offsets[row] as usize..self.offsets[row + 1] as usize]) {
                candidates.push(at);
            }
        }
        Some(candidates)
    }
}

fn encode(root: &Path, tree: &SourceTree, watch: Watch, rows: Vec<Option<Vec<u32>>>) -> Option<Vec<u8>> {
    let meta = Meta { root: root.to_str()?.to_owned(), paths_key: tree.paths_key().to_owned(), signature_magic: *crate::grep_signatures::MAGIC, watch };
    let (mut offsets, mut words, mut known) = (vec![0], Vec::new(), Vec::with_capacity(rows.len()));
    for row in rows {
        known.push(u8::from(row.is_some()));
        words.extend(row.into_iter().flatten());
        offsets.push(u32::try_from(words.len()).ok()?);
    }
    Some(encode_as(FORMAT, VERSION, vec![
        u8s("strings.blob", vec![]), u32s("strings.off", vec![0]),
        u8s("meta", serde_json::to_vec(&meta).ok()?), u8s("known", known),
        u32s("offsets", offsets), u32s("words", words),
    ]))
}

#[cfg(test)]
#[path = "grep_file_index_tests.rs"]
mod tests;
