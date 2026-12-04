//! A folded reading reads only the files a signature cannot rule out, and
//! answers what it answers reading every file.

use std::path::{Path, PathBuf};

use super::{Read, Reader};
use crate::checkout_layers::Layers;
use crate::git::parse_oid;
use crate::git_fixture::{git, repository, settle};
use crate::grep_fold::Folded;
use crate::grep_signatures::{self, beside, signature};
use crate::source_update::OtherIndex;

/// Each hit as `file:line:text`, with `~` after the line for one matched an
/// edit off; and what the reading read, the store opened whatever the count.
fn rows(root: &Path, query: &str, files: &[String], signatures: &[String]) -> (Vec<String>, Read) {
    let folded = Folded::of(query).expect("a name");
    let reader = Reader::new(root, 0);
    reader.signed_at.set(signatures.to_vec()).unwrap();
    let found = reader.folded(&folded, files, None);
    let hits = &found.lines;
    let lines = (0..hits.file.len())
        .map(|at| format!("{}:{}{}:{}", files[hits.file[at] as usize], hits.line[at], if found.edited[at] { "~" } else { "" }, hits.text[at]))
        .collect();
    (lines, found.read)
}

/// A signature store beside the repository, holding the blobs of `signed` as committed.
fn signed(root: &Path, name: &str, signed: &[&str]) -> String {
    let path: PathBuf = std::env::temp_dir().join(format!("sense-{name}-signatures-{}", std::process::id())).join("signatures.bin");
    let _ = std::fs::remove_dir_all(path.parent().unwrap());
    std::fs::create_dir_all(path.parent().unwrap()).unwrap();
    let rows: Vec<_> = signed
        .iter()
        .map(|file| {
            let oid = parse_oid(git(root, &["rev-parse", &format!("HEAD:{file}")]).as_bytes()).unwrap();
            (oid, signature(git(root, &["cat-file", "blob", &format!("HEAD:{file}")]).as_bytes()))
        })
        .collect();
    let path = path.to_str().unwrap().to_owned();
    grep_signatures::add(&path, rows.iter().map(|(blob, words)| (*blob, words.as_slice())).collect());
    path
}

#[test]
fn a_file_the_signature_rejects_is_never_read() {
    let root = repository("help-grep-signed", &[
        ("src/body.ts", b"export function profilePage(id) {\n  LoadUser(id);\n  const loadUsr = id;\n  load_user_by_id(id);\n  const user_loader = id;\n}\n"),
        ("src/other.ts", b"export const saveOrder = 1;\n"),
        ("src/unsigned.ts", b"export const nothing = 2;\n"),
    ]);
    let files: Vec<String> = ["src/body.ts", "src/other.ts", "src/unsigned.ts"].map(String::from).to_vec();
    let store = signed(&root, "help-grep-signed", &["src/body.ts", "src/other.ts"]);

    let (found, read) = rows(&root, "loaduser", &files, &[store]);
    let (every, all) = rows(&root, "loaduser", &files, &[]);

    assert_eq!(read, Read { stored: 2, disk: 0, ruled_out: 1 }, "the signed file that cannot hold the name is not read; the unsigned one is, out of the store");
    assert_eq!(all, Read { stored: 3, disk: 0, ruled_out: 0 });
    assert_eq!(found, every);
    assert_eq!(found, ["src/body.ts:2:  LoadUser(id);", "src/body.ts:3~:  const loadUsr = id;", "src/body.ts:4:  load_user_by_id(id);"]);
}

#[test]
fn a_file_changed_since_it_was_signed_is_read_whatever_its_signature_says() {
    let root = repository("help-grep-signed-changed", &[("src/a.ts", b"export const nothing = 1;\n")]);
    let files = vec!["src/a.ts".to_owned()];
    let store = signed(&root, "help-grep-signed-changed", &["src/a.ts"]);
    crate::git_fixture::write(&root, "src/a.ts", b"export const loadUser = 1;\n");

    let (found, read) = rows(&root, "load user", &files, &[store]);

    assert_eq!(read, Read { stored: 0, disk: 1, ruled_out: 0 }, "a file changed since it was recorded is not its blob");
    assert_eq!(found, ["src/a.ts:1:export const loadUser = 1;"]);
}

#[test]
fn a_checkout_ident_may_rewrite_is_read_whatever_its_blob_signature_says() {
    let root = repository("help-grep-signed-ident", &[(".gitattributes", b"*.ts ident\n"), ("src/a.ts", b"// $Id$\nexport const a = 1;\n")]);
    std::fs::remove_file(root.join("src/a.ts")).unwrap();
    git(&root, &["checkout", "--", "src/a.ts"]);
    settle(&root);
    git(&root, &["update-index", "--refresh"]);
    let files = vec!["src/a.ts".to_owned()];
    // The blob's signature holds `$Id$`; the checkout holds the blob's name in its place.
    let store = signed(&root, "help-grep-signed-ident", &["src/a.ts"]);
    let blob = git(&root, &["rev-parse", "HEAD:src/a.ts"]);

    let (found, read) = rows(&root, &blob[..12], &files, &[store]);

    assert_eq!(read.ruled_out, 0, "no blob is its file's bytes where `ident` may have rewritten them");
    assert_eq!(found, [format!("src/a.ts:1:// $Id: {} $", blob.trim())]);
}

#[test]
fn a_reading_from_below_a_linked_worktrees_top_rules_files_out_on_its_primary_checkouts_signatures() {
    // Each checkout names its own cache, as the default inside each checkout does.
    let primary = repository("help-grep-signed-worktree", &[
        ("variance.config.json", b"{ \"cacheRoot\": \".cache\" }\n"),
        ("src/body.ts", b"export function profilePage(id) {\n  LoadUser(id);\n}\n"),
        ("src/other.ts", b"export const saveOrder = 1;\n"),
    ]);
    let worktree = primary.with_extension("second");
    let _ = std::fs::remove_dir_all(&worktree);
    git(&primary, &["worktree", "add", "--quiet", worktree.to_str().unwrap()]);
    settle(&worktree);
    git(&worktree, &["update-index", "--refresh"]);
    // The primary checkout's index signed both files beside its parses; the worktree's took its parses and signed nothing.
    let parses = primary.join(".cache/test-selection/.parses/parses.bin");
    let signatures = beside(parses.to_str().unwrap()).unwrap();
    let rows: Vec<_> = ["src/body.ts", "src/other.ts"]
        .iter()
        .map(|file| {
            let oid = parse_oid(git(&primary, &["rev-parse", &format!("HEAD:{file}")]).as_bytes()).unwrap();
            (oid, signature(git(&primary, &["cat-file", "blob", &format!("HEAD:{file}")]).as_bytes()))
        })
        .collect();
    grep_signatures::add(&signatures, rows.iter().map(|(blob, words)| (*blob, words.as_slice())).collect());

    let below = worktree.join("src");
    let found = Reader::new(&below, 0).folded(&Folded::of("loaduser").expect("a name"), &["body.ts".to_owned(), "other.ts".to_owned()], None);

    assert_eq!(found.read, Read { stored: 1, disk: 0, ruled_out: 1 }, "the file the primary checkout's signature rules out is not read");
    assert_eq!(found.lines.text, ["  LoadUser(id);"]);
}

#[test]
fn a_worktree_seeded_from_another_rules_files_out_on_the_signatures_of_the_parses_it_took() {
    // Each checkout names its own cache, as the default inside each checkout does, and the primary holds no index.
    let primary = repository("help-grep-signed-seeded", &[
        ("variance.config.json", b"{ \"cacheRoot\": \".cache\" }\n"),
        ("src/body.ts", b"export function profilePage(id) {\n  LoadUser(id);\n}\n"),
        ("src/other.ts", b"export const saveOrder = 1;\n"),
    ]);
    let checkout = |name: &str| {
        let at = primary.with_extension(name);
        let _ = std::fs::remove_dir_all(&at);
        git(&primary, &["worktree", "add", "--quiet", "--detach", at.to_str().unwrap()]);
        settle(&at);
        git(&at, &["update-index", "--refresh"]);
        at
    };
    let (first, second) = (checkout("first"), checkout("second"));
    let update = |root: &Path, others: Option<Vec<OtherIndex>>| {
        let index = root.join(".cache/index/source-index.bin");
        let mut options = crate::git_fixture::update_options(root, &index);
        options.stores = Layers::found(root).unwrap().parse_store_paths();
        options.others = others;
        crate::git_tree_for(root.to_string_lossy().into_owned(), vec![".".to_owned()], None).unwrap().update_index(options).unwrap()
    };
    update(&first, None);
    let store = Layers::found(&first).unwrap().parse_store_paths().unwrap().remove(0);
    let index = first.join(".cache/index/source-index.bin").to_string_lossy().into_owned();

    let seeded = update(&second, Some(vec![OtherIndex { index, store: Some(store) }]));
    let found = Reader::new(&second, 0).folded(&Folded::of("loaduser").expect("a name"), &["src/body.ts".to_owned(), "src/other.ts".to_owned()], None);

    assert_eq!((seeded.files, seeded.parsed), (2, 0), "the worktree took both parses from the other one's store");
    assert_eq!(found.read, Read { stored: 1, disk: 0, ruled_out: 1 }, "the file the other worktree's signature rules out is not read");
    assert_eq!(found.lines.text, ["  LoadUser(id);"]);
}

/// Every tracked JavaScript and TypeScript file of the checkout at `root`.
fn tracked(root: &Path) -> Vec<String> {
    let listed = git(root, &["ls-files", "-z", "--", "*.ts", "*.tsx", "*.js", "*.jsx", "*.mjs", "*.cjs", "*.mts", "*.cts"]);
    listed.split('\0').filter(|file| !file.is_empty()).map(str::to_owned).collect()
}

#[test]
#[ignore = "manual measurement; FOLDED_ROOT, FOLDED_SIGNATURES and FOLDED_QUERIES, run with --release --ignored --nocapture"]
fn folded_search_cost() {
    let root = PathBuf::from(std::env::var("FOLDED_ROOT").expect("FOLDED_ROOT"));
    let signatures = vec![std::env::var("FOLDED_SIGNATURES").expect("FOLDED_SIGNATURES")];
    let files = tracked(&root);
    let runs: usize = std::env::var("FOLDED_RUNS").ok().and_then(|runs| runs.parse().ok()).unwrap_or(3);
    for query in std::env::var("FOLDED_QUERIES").expect("FOLDED_QUERIES").split(',') {
        let folded = Folded::of(query).expect("a name");
        // Both read out of the store, opened beforehand; only one looks signatures up.
        for (way, signed) in [("signed", &signatures[..]), ("unsigned", &[][..])] {
            for run in 0..runs {
                let reader = Reader::new(&root, 0);
                reader.signed_at.set(signed.to_vec()).unwrap();
                reader.store(&files);
                let began = std::time::Instant::now();
                let found = reader.folded(&folded, &files, None);
                let Read { stored, disk, ruled_out } = found.read;
                println!(
                    "query={query} way={way} run={run} files={} lines={} ruled_out={ruled_out} stored={stored} disk={disk} total_ms={}",
                    files.len(),
                    found.lines.file.len(),
                    began.elapsed().as_millis(),
                );
            }
        }
    }
}
