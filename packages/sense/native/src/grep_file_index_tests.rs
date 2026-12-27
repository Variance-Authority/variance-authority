use super::*;
use std::io::{BufRead, BufReader, Write};
use std::os::unix::net::UnixListener;
use std::sync::{Arc, atomic::{AtomicBool, AtomicUsize, Ordering}};
use crate::grep_fold::Folded;
use crate::segment::{Collected, Strings};

fn tree() -> SourceTree { tree_of(["a.ts", "dir/b.ts"]) }

fn tree_of(paths: [&str; 2]) -> SourceTree {
    let mut names = Collected::default();
    names.extend(paths);
    let mut names = Strings::of(names);
    let ids = vec![names.id(paths[0]), names.id(paths[1])];
    let [blob, off] = names.columns();
    let bytes = encode_as(crate::source_tree::FORMAT, crate::source_tree::VERSION, vec![
        blob, off, u32s("files.path", ids), u32s("files.unknown", vec![u32::MAX; 2]),
        u32s("edges.offset", vec![0; 3]), u32s("edges.target", vec![]), u8s("edges.kind", vec![]),
    ]);
    SourceTree::read(&bytes, "").unwrap()
}

fn regular_names(root: &Path, base: &Path, out: &mut Vec<String>) {
    for entry in std::fs::read_dir(base).unwrap() {
        let entry = entry.unwrap();
        let kind = entry.file_type().unwrap();
        if kind.is_file() { out.push(entry.path().strip_prefix(root).unwrap().to_string_lossy().replace('\\', "/")); }
        else if kind.is_dir() && entry.file_name() != "ignored" { regular_names(root, &entry.path(), out); }
    }
}

fn with_watch(fresh: bool, moved: &[&str], run: impl FnOnce(&Watch)) {
    with_watch_answering(fresh, moved.iter().map(|name| serde_json::json!(name)).collect(), |watch, _| run(watch));
}

/// A fake watch whose change history is `events`, and which counts the file
/// listings it is asked for: every query without `since`.
fn with_watch_answering(fresh: bool, events: Vec<serde_json::Value>, run: impl FnOnce(&Watch, &AtomicUsize)) {
    use serde_json::json;
    use std::time::{Duration, Instant};
    let root = tempfile::tempdir().unwrap();
    let root_name = std::fs::canonicalize(root.path()).unwrap().display().to_string();
    static NEXT: AtomicUsize = AtomicUsize::new(0);
    let socket = format!("/tmp/va-grep-watch-{}-{}.sock", std::process::id(), NEXT.fetch_add(1, Ordering::Relaxed));
    let _ = std::fs::remove_file(&socket);
    let listener = UnixListener::bind(&socket).unwrap();
    listener.set_nonblocking(true).unwrap();
    let stop = Arc::new(AtomicBool::new(false));
    let watch = Watch { socket: socket.clone(), watched: root_name.clone(), relative: None, clock: "c:old".into(), ignored: vec!["ignored".into()], vcs: vec![] };
    let changed = events;
    let listings = Arc::new(AtomicUsize::new(0));
    let listed = Arc::clone(&listings);
    let stopping = Arc::clone(&stop);
    let server = std::thread::spawn(move || {
        let deadline = Instant::now() + Duration::from_secs(5);
        while !stopping.load(Ordering::Relaxed) && Instant::now() < deadline {
            let Ok((mut stream, _)) = listener.accept() else { std::thread::sleep(Duration::from_millis(1)); continue };
            stream.set_read_timeout(Some(Duration::from_secs(1))).unwrap();
            let mut line = String::new();
            BufReader::new(&stream).read_line(&mut line).unwrap();
            let asked: serde_json::Value = serde_json::from_str(&line).unwrap();
            let answer = match asked[0].as_str().unwrap() {
                "watch-list" => json!({"roots": [root_name]}),
                "get-config" => json!({"config": {"ignore_dirs": ["ignored"], "ignore_vcs": []}}),
                "clock" => json!({"clock": "c:new"}),
                "query" if asked[2].get("since").is_some() => json!({"clock": "c:new", "is_fresh_instance": fresh, "files": changed}),
                "query" => {
                    listed.fetch_add(1, Ordering::Relaxed);
                    let mut files = Vec::new();
                    regular_names(Path::new(&root_name), Path::new(&root_name), &mut files);
                    json!({"files": files})
                },
                other => panic!("unexpected watch command {other}"),
            };
            writeln!(stream, "{answer}").unwrap();
        }
    });
    run(&watch, &listings);
    stop.store(true, Ordering::Relaxed);
    server.join().unwrap();
    std::fs::remove_file(socket).unwrap();
}

#[test]
fn signed_rows_skip_only_when_the_watch_still_covers_their_history() {
    let tree = tree();
    let reading = Folded::of("needlevalue").unwrap();
    for (fresh, moved, expected) in [(false, vec![], Some(vec![0])), (false, vec!["dir"], Some(vec![0, 1])), (true, vec![], None)] {
        with_watch(fresh, &moved, |watch| {
            let root = Path::new(&watch.watched);
            let at = root.join("grep.bin");
            let bytes = encode(root, &tree, watch.clone(), vec![Some(crate::grep_signatures::signature(b"needlevalue")), Some(vec![])]).unwrap();
            let framed = Stored::open_as(&bytes, FORMAT, VERSION).unwrap();
            framed.offsets("offsets", 2, framed.u32s("words").unwrap().len()).unwrap();
            let current = watchman::watch(&watch.socket, root.to_str().unwrap()).expect("fake watch is readable");
            assert_eq!(Watch { clock: watch.clock.clone(), ..current }, *watch);
            let changes = watchman::changed(watch).expect("fake change history is readable");
            assert_eq!(changes.fresh, fresh);
            std::fs::write(&at, bytes).unwrap();
            let index = Index::open(root, &at, &tree);
            assert_eq!(index.and_then(|index| index.candidates(&reading, &[0, 1])), expected);
        });
    }
}

#[test]
fn an_unknown_row_is_always_a_candidate_and_a_different_path_table_is_refused() {
    let tree = tree();
    with_watch(false, &[], |watch| {
        let root = Path::new(&watch.watched);
        let at = root.join("grep.bin");
        let bytes = encode(root, &tree, watch.clone(), vec![Some(vec![]), None]).unwrap();
        std::fs::write(&at, bytes).unwrap();
        let index = Index::open(root, &at, &tree).unwrap();
        assert_eq!(index.candidates(&Folded::of("needlevalue").unwrap(), &[0, 1]), Some(vec![1]));
        assert!(Index::open(Path::new("/another/root"), &at, &tree).is_none());
        let different = tree_of(["a.ts", "other.ts"]);
        assert!(Index::open(root, &at, &different).is_none());
    });
}

#[test]
fn preparing_real_files_builds_a_queryable_index_without_a_parser() {
    let tree = tree_of(["a.json", "dir/b.svg"]);
    with_watch(false, &[], |watch| {
        let root = Path::new(&watch.watched);
        std::fs::create_dir(root.join("dir")).unwrap();
        std::fs::write(root.join("a.json"), br#"{ "name": "NEEDLEVALUE" }"#).unwrap();
        std::fs::write(root.join("dir/b.svg"), b"").unwrap();
        let source = root.join("source-index.bin");
        let ready = super::prepare::prepare_entries(root, &source, &tree, None, watch.clone()).unwrap();
        assert_eq!((ready.ready, ready.files), (2, 2));
        let index = Index::open(root, &path(&source), &tree).unwrap();
        assert_eq!(index.candidates(&Folded::of("needlevalue").unwrap(), &[0, 1]), Some(vec![0]));
    });
}

#[test]
fn files_outside_watch_coverage_are_never_pruned() {
    let tree = tree_of(["alias/a.json", "ignored/b.json"]);
    with_watch(false, &[], |watch| {
        let root = Path::new(&watch.watched);
        let outside = tempfile::tempdir().unwrap();
        std::fs::write(outside.path().join("a.json"), b"old content").unwrap();
        std::os::unix::fs::symlink(outside.path(), root.join("alias")).unwrap();
        std::fs::create_dir(root.join("ignored")).unwrap();
        std::fs::write(root.join("ignored/b.json"), b"old content").unwrap();
        let source = root.join("source-index.bin");
        let prepared = super::prepare::prepare_entries(root, &source, &tree, None, watch.clone()).unwrap();
        assert_eq!(prepared.ready, 0);
        let index = Index::open(root, &path(&source), &tree).unwrap();
        assert_eq!(index.candidates(&Folded::of("needlevalue").unwrap(), &[0, 1]), Some(vec![0, 1]));
    });
}

fn rows(at: &Path) -> (Vec<u8>, Vec<u32>, Vec<u32>) {
    let bytes = std::fs::read(at).unwrap();
    let stored = Stored::open_as(&bytes, FORMAT, VERSION).unwrap();
    let known = stored.u8s("known").unwrap().to_vec();
    let words = stored.u32s("words").unwrap();
    let offsets = stored.offsets("offsets", known.len(), words.len()).unwrap();
    (known, (0..words.len()).map(|i| words.at(i)).collect(), (0..offsets.len()).map(|i| offsets.at(i)).collect())
}

#[test]
fn an_update_lists_only_the_files_a_moved_directory_widened_to_and_matches_a_cold_prepare() {
    use serde_json::json;
    let tree = tree_of(["a.json", "dir/b.json"]);
    let file = json!({"name": "a.json", "type": "f", "exists": true, "new": false});
    let directory = json!({"name": "dir", "type": "d", "exists": true, "new": true});
    for (events, changes, expected_listings) in [(vec![file.clone()], vec!["a.json"], 0), (vec![directory.clone()], vec!["dir/b.json"], 1), (vec![file, directory], vec!["a.json", "dir/b.json"], 1)] {
        with_watch_answering(false, events, |watch, listings| {
            let root = Path::new(&watch.watched);
            std::fs::create_dir(root.join("dir")).unwrap();
            std::fs::write(root.join("a.json"), b"old content").unwrap();
            std::fs::write(root.join("dir/b.json"), b"old content").unwrap();
            let source = root.join("source-index.bin");
            super::prepare::prepare_entries(root, &source, &tree, None, watch.clone()).unwrap();
            for change in &changes { std::fs::write(root.join(change), br#"{ "name": "NEEDLEVALUE" }"#).unwrap(); }
            let old = Index::open(root, &path(&source), &tree).unwrap();
            let before = listings.load(Ordering::Relaxed);
            let updated = super::prepare::prepare_entries(root, &source, &tree, Some(old), watch.clone()).unwrap();
            assert_eq!(listings.load(Ordering::Relaxed) - before, expected_listings);
            let cold = root.join("cold-index.bin");
            let fresh = super::prepare::prepare_entries(root, &cold, &tree, None, watch.clone()).unwrap();
            assert_eq!((updated.ready, updated.files), (fresh.ready, fresh.files));
            assert_eq!(rows(&path(&source)), rows(&path(&cold)));
        });
    }
}
