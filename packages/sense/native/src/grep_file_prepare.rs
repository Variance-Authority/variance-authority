//! Preparing the graph's file signatures is index work; queries only read them.
// compass: variance-authority.report.agent-surface

use std::fs::File;
use std::io::Read;
use std::path::Path;
use rayon::prelude::*;
use crate::acquire::opening_pool;
use crate::checkout_layers::Layers;
use crate::file_stamp::stamp;
use crate::git_store::Store;
use crate::grep_signatures::{beside, Signature, Signatures};
use crate::source_query::SourceTree;
use crate::watchman::{self, Watch};
use super::{encode, path, Index};

pub(crate) struct Prepared { pub ready: usize, pub files: usize, pub kept: bool }

pub(crate) fn prepare(root: &Path, index: &Path, tree: &SourceTree) -> Option<Prepared> {
    let _stage = crate::stages::start("grep/prepare", &crate::stages::NONE);
    let old = Index::open(root, &path(index), tree);
    if let Some(old) = &old {
        if !old.changed.iter().any(|&moved| moved) {
            return Some(Prepared { ready: old.known.iter().filter(|&&known| known != 0).count(), files: old.known.len(), kept: true });
        }
    }
    let watch = match &old {
        Some(old) => old.now.clone(),
        None => {
            let socket = watchman::socket(Path::new(&format!("{}.watchman.json", index.display())))?;
            let watch = watchman::watch(&socket, root.to_str()?)?;
            if !watchman::settled(&watch) { return None; }
            watch
        }
    };
    prepare_entries(root, index, tree, old, watch)
}

pub(super) fn prepare_entries(root: &Path, index: &Path, tree: &SourceTree, old: Option<Index>, watch: Watch) -> Option<Prepared> {
    let files: Vec<&str> = tree.index_paths().collect();
    let moved: Option<Vec<String>> = old.as_ref().map(|old| {
        files.iter().enumerate().filter(|&(id, _)| old.changed[id]).map(|(_, file)| (*file).to_owned()).collect()
    });
    // The change answer already says what each file it named now is; only the
    // files a moved directory widened to are listed again.
    let unnamed: Option<Vec<String>> = old.as_ref().map(|old| {
        files.iter().enumerate().filter(|&(id, _)| old.changed[id] && !old.named.contains_key(&id)).map(|(_, file)| (*file).to_owned()).collect()
    });
    let covered = match unnamed.as_deref() {
        Some([]) => std::collections::HashSet::new(),
        names => watchman::regular_files(&watch, names)?,
    };
    let regular = |id: usize, file: &str| old.as_ref().and_then(|old| old.named.get(&id).copied()).unwrap_or_else(|| covered.contains(file));
    let store = Store::open(root);
    let inspect = moved.clone().unwrap_or_else(|| files.iter().map(|file| (*file).to_owned()).collect());
    // A blob's signature is its file's only where checkout writes the blob as committed.
    let rewritten: std::collections::HashSet<&str> = store.as_ref().map_or_else(Default::default, |store| {
        inspect.iter().zip(store.rewritten(&inspect)).filter(|(_, rewritten)| *rewritten).map(|(file, _)| file.as_str()).collect()
    });
    let signed = store.is_some().then(|| {
        let paths = Layers::found(root).ok()?.parse_store_paths()?;
        Signatures::open(&paths.iter().filter_map(|path| beside(path)).collect::<Vec<_>>())
    }).flatten();
    let build = || files.par_iter().enumerate().map_init(|| store.as_ref().map(Store::reader), |reader, (id, file)| {
        if let Some(old) = &old {
            if !old.changed[id] {
                return (old.known[id] != 0).then(|| old.words[old.offsets[id] as usize..old.offsets[id + 1] as usize].to_vec());
            }
        }
        if !regular(id, file) { return None; }
        if let (Some(store), Some(signed), Some(reader), false) = (&store, &signed, reader.as_mut(), rewritten.contains(*file)) {
            if let Some((blob, size)) = store.recorded(file) {
                if reader.size(&blob) == Some(size) {
                    if let Some(words) = signed.of(blob.as_slice().try_into().ok()?) { return Some(words); }
                }
            }
        }
        raw_signature(&root.join(file))
    }).collect::<Vec<_>>();
    let rows = match opening_pool(None, files.len()) { Ok(pool) => pool.install(build), Err(_) => build() };
    let ready = rows.iter().filter(|row| row.is_some()).count();
    let bytes = encode(root, tree, watch, rows)?;
    crate::journey_output::replace(path(index).to_str()?, &bytes).ok()?;
    Some(Prepared { ready, files: files.len(), kept: false })
}

fn raw_signature(path: &Path) -> Option<Vec<u32>> {
    if !std::fs::symlink_metadata(path).ok()?.is_file() { return None; }
    let before = stamp(path)?;
    let mut file = File::open(path).ok()?;
    let mut prefix = [0; 4];
    let mut size = 0;
    while size < prefix.len() {
        let read = file.read(&mut prefix[size..]).ok()?;
        if read == 0 { break; }
        size += read;
    }
    let utf16 = prefix.starts_with(&[0xff, 0xfe]) || prefix.starts_with(&[0xfe, 0xff]);
    let mut signature = Signature::new();
    let mut bytes = &prefix[..size];
    let mut buffer = [0; 64 * 1024];
    let words = loop {
        if !utf16 && memchr::memchr(0, bytes).is_some() { break Vec::new(); }
        signature.saw(bytes);
        let read = file.read(&mut buffer).ok()?;
        if read == 0 { break signature.finish(); }
        bytes = &buffer[..read];
    };
    (stamp(path).as_ref() == Some(&before)).then_some(words)
}

#[cfg(test)]
#[path = "grep_file_prepare_tests.rs"]
mod tests;
