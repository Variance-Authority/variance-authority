//! The folded search reads only the files a signature cannot rule out, and
//! answers what it answers reading every file.

use std::path::{Path, PathBuf};

use super::search;
use crate::git::parse_oid;
use crate::git_fixture::{git, repository};
use crate::grep_fold::{signature, Folded};
use crate::grep_signatures;

/// Each hit as `file:line:text`, with `~` after the line for one matched an
/// edit off; and the files read out of the store and off the disk.
fn rows(root: &Path, query: &str, files: &[String], signatures: &[String]) -> (Vec<String>, (usize, usize)) {
    let folded = Folded::of(query).expect("a name");
    let (found, tally) = search(root, &folded, files, 0, signatures).unwrap();
    let hits = &found.hits;
    let lines = (0..hits.file.len())
        .map(|at| format!("{}:{}{}:{}", files[hits.file[at] as usize], hits.line[at], if found.edited[at] { "~" } else { "" }, hits.text[at]))
        .collect();
    (lines, (tally.stored.0, tally.disk.0))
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
            (oid, signature(&std::fs::read(root.join(file)).unwrap()))
        })
        .collect();
    let path = path.to_str().unwrap().to_owned();
    grep_signatures::add(&path, rows.iter().map(|(blob, words)| (*blob, words.as_slice())).collect());
    path
}

#[test]
fn a_file_the_signature_rejects_is_never_read() {
    let root = repository("help-grep-folded", &[
        ("src/body.ts", b"export function profilePage(id) {\n  LoadUser(id);\n  const loadUsr = id;\n  load_user_by_id(id);\n  const user_loader = id;\n}\n"),
        ("src/other.ts", b"export const saveOrder = 1;\n"),
        ("src/unsigned.ts", b"export const nothing = 2;\n"),
    ]);
    let files: Vec<String> = ["src/body.ts", "src/other.ts", "src/unsigned.ts"].map(String::from).to_vec();
    let store = signed(&root, "help-grep-folded", &["src/body.ts", "src/other.ts"]);

    let (found, read) = rows(&root, "loaduser", &files, &[store]);
    let (every, all) = rows(&root, "loaduser", &files, &[]);

    assert_eq!(read, (2, 0), "the signed file that cannot hold the name is not read; the unsigned one is, out of the store");
    assert_eq!(all, (3, 0));
    assert_eq!(found, every);
    assert_eq!(found, ["src/body.ts:2:  LoadUser(id);", "src/body.ts:3~:  const loadUsr = id;", "src/body.ts:4:  load_user_by_id(id);"]);
}

#[test]
fn a_file_changed_since_it_was_signed_is_read_whatever_its_signature_says() {
    let root = repository("help-grep-folded-changed", &[("src/a.ts", b"export const nothing = 1;\n")]);
    let files = vec!["src/a.ts".to_owned()];
    let store = signed(&root, "help-grep-folded-changed", &["src/a.ts"]);
    crate::git_fixture::write(&root, "src/a.ts", b"export const loadUser = 1;\n");

    let (found, read) = rows(&root, "load user", &files, &[store]);

    assert_eq!(read, (0, 1), "a file changed since it was recorded is not its blob");
    assert_eq!(found, ["src/a.ts:1:export const loadUser = 1;"]);
}

/// The source files git tracks under `root`.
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
        // Both read out of the store; only one looks signatures up.
        for (way, signed) in [("signed", &signatures[..]), ("unsigned", &[][..])] {
            for run in 0..runs {
                let began = std::time::Instant::now();
                let (found, tally) = search(&root, &folded, &files, 0, signed).unwrap();
                println!(
                    "query={query} way={way} run={run} files={} lines={} ruled_out={} open_ms={} filter_ms={} stored={} stored_bytes={} disk={} disk_bytes={} read_ms={} total_ms={}",
                    files.len(), found.hits.file.len(), tally.ruled_out, tally.opening.as_millis(), tally.filtering.as_millis(), tally.stored.0, tally.stored.1,
                    tally.disk.0, tally.disk.1, tally.reading.as_millis(), began.elapsed().as_millis(),
                );
            }
        }
    }
}

#[test]
#[ignore = "manual measurement; FOLDED_ROOT, run with --release --ignored --nocapture"]
fn signing_cost() {
    let root = PathBuf::from(std::env::var("FOLDED_ROOT").expect("FOLDED_ROOT"));
    let texts: Vec<Vec<u8>> = tracked(&root).iter().filter_map(|file| std::fs::read(root.join(file)).ok()).collect();
    let began = std::time::Instant::now();
    // A blob's row in the store: its name, where its words end, then the words.
    let stored: usize = texts.iter().map(|text| 24 + signature(text).len() * 4).sum();
    println!(
        "files={} text_bytes={} signature_bytes={stored} sign_ms_one_thread={}",
        texts.len(),
        texts.iter().map(Vec::len).sum::<usize>(),
        began.elapsed().as_millis(),
    );
}
