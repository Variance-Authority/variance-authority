//! The one rewrite decision, as the search's store and the left-out reader
//! both take it: git is asked once for many files, never once a file.

use crate::git_fixture::{git, repository};
use crate::git_store::{Committed, LeftOutLazily, Store};

const A: &[u8] = b"export const a = 1;\n";

fn stored(store: &Store, file: &str) -> Option<Vec<u8>> {
    if store.rewritten(&[file.to_owned()]) != [false] {
        return None;
    }
    let blob = store.recorded(file).and_then(|record| store.fresh(record))?;
    store.reader().checkout_bytes(&blob).map(<[u8]>::to_vec)
}

/// Five files the checkout leaves out, read one by one as a resolver reads
/// them, ask git their attributes once.
#[test]
fn files_left_out_read_one_by_one_ask_git_their_attributes_once() {
    let files = ["out/a.ts", "out/b.ts", "out/c.ts", "out/d.ts", "out/e.ts"];
    let held: Vec<(&str, &[u8])> = [("in/a.ts", A)].into_iter().chain(files.iter().map(|file| (*file, A))).collect();
    let root = repository("rewrites-one-by-one", &held);
    git(&root, &["config", "core.sparseCheckout", "true"]);
    git(&root, &[&["update-index", "--skip-worktree"][..], &files].concat());
    for file in files {
        std::fs::remove_file(root.join(file)).unwrap();
    }

    let left_out = LeftOutLazily::new(&root);
    let read: Vec<bool> = files.iter().map(|file| matches!(left_out.read(file), Some(Committed::Blob(_)))).collect();
    let asks = left_out.asks();
    std::fs::remove_dir_all(&root).unwrap();

    assert_eq!(read, [true; 5]);
    assert_eq!(asks, 1, "one `git check-attr` for every file left out");
}

/// Under a sparse index the files below a directory the cone leaves out are
/// not in the index one by one; read together, they ask git once.
#[test]
fn files_below_a_sparse_directory_read_together_ask_git_their_attributes_once() {
    let files = ["out/a.ts", "out/b.ts", "out/c.ts"];
    let held: Vec<(&str, &[u8])> = [("in/a.ts", A)].into_iter().chain(files.iter().map(|file| (*file, A))).collect();
    let root = repository("rewrites-sparse-index", &held);
    git(&root, &["sparse-checkout", "set", "--cone", "--sparse-index", "in"]);

    let left_out = LeftOutLazily::new(&root);
    let read: Vec<bool> = left_out.read_all(&files, u64::MAX).into_iter().map(|read| matches!(read, Some(Committed::Blob(_)))).collect();
    let asks = left_out.asks();
    std::fs::remove_dir_all(&root).unwrap();

    assert_eq!(read, [true; 3]);
    assert_eq!(asks, 1, "one `git check-attr` for the files read together");
}

/// The store asks the same decision per file: an encoding one file carries
/// sends that file to the worktree, and the others still read from the store.
#[test]
fn a_working_tree_encoding_on_one_file_leaves_the_others_read_from_the_store() {
    let utf16: Vec<u8> = "中中a\n".encode_utf16().flat_map(u16::to_le_bytes).collect();
    let root = repository("rewrites-store-encoding", &[(".gitattributes", b"a.ts working-tree-encoding=UTF-16LE\n"), ("a.ts", &utf16), ("b.ts", A)]);

    let store = Store::open(&root).expect("an attribute that names one file leaves the store open");
    let read = [stored(&store, "a.ts"), stored(&store, "b.ts")];
    std::fs::remove_dir_all(&root).unwrap();

    assert_eq!(read, [None, Some(A.to_vec())]);
}

/// A full checkout whose configuration and attributes name nothing that
/// rewrites a checkout asks git nothing per file: its search reads every
/// blob, as before checkout rewrites were asked of git.
#[test]
fn a_checkout_that_names_no_rewrite_asks_git_no_attributes() {
    let files = ["a.ts", "src/b.ts", "src/deep/c.ts", "image.png"];
    let held: Vec<(&str, &[u8])> = [(".gitattributes", &b"# in case people do not set core.autocrlf\n* text=auto eol=lf\n*.png binary\n*.ts diff=typescript\n"[..])].into_iter().chain(files.iter().map(|file| (*file, A))).collect();
    let root = repository("rewrites-none-named", &held);

    let store = Store::open(&root).expect("a plain repository opens");
    let rewritten = store.rewritten(&files.map(String::from));
    let asks = store.asks();
    std::fs::remove_dir_all(&root).unwrap();

    assert_eq!(rewritten, [false; 4]);
    assert_eq!(asks, 0, "no `git check-attr` where nothing can rewrite");
}

/// An untracked attributes file below the root that names a rewrite is found
/// all the same, and only the file it names reads the worktree.
#[test]
fn an_untracked_attributes_file_that_names_a_rewrite_is_asked_of_git() {
    let root = repository("rewrites-untracked-named", &[("a.ts", A), ("src/b.ts", A), ("src/c.js", A)]);
    std::fs::write(root.join("src/.gitattributes"), "*.ts ident\n").unwrap();

    let store = Store::open(&root).unwrap();
    let rewritten = store.rewritten(&["a.ts", "src/b.ts", "src/c.js"].map(String::from));
    std::fs::remove_dir_all(&root).unwrap();

    assert_eq!(rewritten, [false, true, false]);
}
