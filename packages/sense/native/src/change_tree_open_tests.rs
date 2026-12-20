//! The chains and stores an update stands on open while git lists, and the first update
//! made against the tree takes them opened.

// compass: variance-authority.reach.source-index

use std::path::{Path, PathBuf};

use crate::git_fixture::{repository, update_options};

/// A repository of two files, its index built once beside it, and the index's path.
fn indexed(name: &str) -> (PathBuf, PathBuf) {
    let root = repository(name, &[("a.ts", b"import { b } from './b';\nexport const a = b;\n"), ("b.ts", b"export const b = 1;\n")]);
    let index = root.with_extension("index").join("index.bin");
    let _ = std::fs::remove_dir_all(index.parent().unwrap());
    std::fs::create_dir_all(index.parent().unwrap()).unwrap();
    let built = listed(&root, &index, None).update_index(update_options(&root, &index)).unwrap();
    assert_eq!((built.files, built.rebuilt), (2, None));
    (root, index)
}

/// The tree of `root`, with the index at `index` and the parse stores at `stores` opening as git lists.
fn listed(root: &Path, index: &Path, stores: Option<Vec<String>>) -> crate::GitTree {
    super::change_tree_with(root.to_string_lossy().into_owned(), index.to_string_lossy().into_owned(), vec![".".to_owned()], stores).unwrap()
}

fn removed(root: &Path, index: &Path) {
    let _ = std::fs::remove_dir_all(index.parent().unwrap());
    let _ = std::fs::remove_dir_all(root);
}

/// The update reads none of the index's segments itself: with them gone once the
/// listing opened them, it still stands on the chain and reads no file again.
#[test]
fn the_update_stands_on_the_chain_the_listing_opened() {
    let (root, index) = indexed("open-while-listing");
    let tree = listed(&root, &index, None);
    tree.opening.wait();
    std::fs::remove_dir_all(format!("{}.segments", index.to_string_lossy())).unwrap();
    let updated = tree.update_index(update_options(&root, &index)).unwrap();
    removed(&root, &index);
    assert_eq!((updated.files, updated.reread, updated.rebuilt), (2, 0, None));
}

/// A chain the listing could not open is handed over as one that did not open,
/// and the update rebuilds the index from the tree.
#[test]
fn a_chain_the_listing_could_not_open_is_rebuilt() {
    let (root, index) = indexed("open-while-listing-damaged");
    let segments = PathBuf::from(format!("{}.segments", index.to_string_lossy()));
    let segment = std::fs::read_dir(&segments).unwrap().next().unwrap().unwrap().path();
    let bytes = std::fs::read(&segment).unwrap();
    std::fs::write(&segment, &bytes[..bytes.len() / 2]).unwrap();
    let tree = listed(&root, &index, None);
    tree.opening.wait();
    let updated = tree.update_index(update_options(&root, &index)).unwrap();
    removed(&root, &index);
    assert_eq!((updated.files, updated.rebuilt.as_deref()), (2, Some("damaged")));
}

/// An open that panicked already found a chain it cannot stand on: the
/// update rebuilds the index from the tree rather than read the chain again.
#[test]
fn an_open_that_panicked_sends_the_update_to_the_rebuild() {
    let (root, index) = indexed("open-while-listing-panicked");
    let mut tree = listed(&root, &index, None);
    tree.opening = crate::source_update::open::Opening::running(|| panic!("a segment that panics its read"));
    let updated = tree.update_index(update_options(&root, &index)).unwrap();
    removed(&root, &index);
    assert_eq!((updated.files, updated.rebuilt.as_deref()), (2, Some("damaged")));
}

/// The update reads none of the parse stores the listing opened: with the store
/// gone once it was opened, a file whose parse it holds is answered from it.
#[test]
fn the_update_reads_the_stores_the_listing_opened() {
    let (root, index) = indexed("open-stores-while-listing");
    let store = index.with_file_name("parses.bin").to_string_lossy().into_owned();
    let with_store = || crate::source_update::UpdateOptions { stores: Some(vec![store.clone()]), ..update_options(&root, &index) };
    let version = |b: &str| {
        crate::git_fixture::write(&root, "b.ts", format!("export const b = {b};\n").as_bytes());
        crate::git_fixture::commit(&root);
    };
    // Two versions go through the store, so it holds the first when the file comes back to it.
    for b in ["22", "333"] {
        version(b);
        assert_eq!(listed(&root, &index, None).update_index(with_store()).unwrap().parsed, 1);
    }
    version("22");
    let tree = listed(&root, &index, Some(vec![store.clone()]));
    tree.opening.wait();
    std::fs::remove_file(&store).unwrap();
    std::fs::remove_dir_all(format!("{store}.segments")).unwrap();
    let updated = tree.update_index(with_store()).unwrap();
    removed(&root, &index);
    assert_eq!((updated.files, updated.reread, updated.parsed), (2, 1, 0));
}

#[test]
fn a_changed_nested_member_list_reopens_the_importer() {
    use crate::git_fixture::{commit, write};

    let root = repository("nested-members-kept", &[
        ("package.json", br#"{ "private": true, "workspaces": ["app"] }"#),
        ("app/package.json", br##"{ "name": "app", "imports": { "#tool": "@example/tool/sub" } }"##),
        ("root.ts", b"export { tool } from './app/node_modules/@example/tool/sub';"),
        ("app/src/main.ts", b"export { tool } from '@example/tool/sub';"),
        ("app/src/aliased.ts", b"export { tool } from '#tool';"),
        ("app/packages/tool/package.json", br#"{ "name": "@example/tool", "exports": { "./sub": "./sub.ts" } }"#),
        ("app/packages/tool/sub.ts", b"export const tool = 1;"),
    ]);
    let cache = tempfile::tempdir().unwrap();
    let index = cache.path().join("source-index.bin");
    let update = || {
        listed(&root, &index, None).update_index(update_options(&root, &index)).unwrap();
        let held = crate::index_chain::OpenedChain::read(index.to_str().unwrap()).unwrap().unwrap();
        let layers = held.layers();
        let records = crate::chain_lookup::fold(layers);
        ["app/src/main.ts", "app/src/aliased.ts", "root.ts"].map(|file| {
            let (layer, row) = records[file];
            let layer = &layers[layer];
            layer.records.edges_of(&layer.stored, row).into_iter().flatten().map(|(target, _)| target.to_owned()).collect::<Vec<_>>()
        })
    };

    assert_eq!(update(), [vec![], vec![], vec![]] as [Vec<String>; 3]);
    write(&root, "app/package.json", br##"{ "name": "app", "imports": { "#tool": "@example/tool/sub" }, "workspaces": ["packages/*"] }"##);
    commit(&root);
    assert_eq!(update(), ["app/src/main.ts", "app/src/aliased.ts", "root.ts"].map(|_| vec!["app/packages/tool/sub.ts"]));
    write(&root, "app/package.json", br##"{ "name": "app", "imports": { "#tool": "@example/tool/sub" } }"##);
    commit(&root);
    assert_eq!(update(), [vec![], vec![], vec![]] as [Vec<String>; 3]);
    std::fs::remove_dir_all(&root).unwrap();
}
