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
    let changed: Vec<String> = moved.iter().map(|name| (*name).to_owned()).collect();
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
                "query" if asked[2].get("since").is_some() => json!({"is_fresh_instance": fresh, "files": changed}),
                "query" => {
                    let mut files = Vec::new();
                    regular_names(Path::new(&root_name), Path::new(&root_name), &mut files);
                    json!({"files": files})
                },
                other => panic!("unexpected watch command {other}"),
            };
            writeln!(stream, "{answer}").unwrap();
        }
    });
    run(&watch);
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
            let changes = watchman::changed(watch, &[], false).expect("fake change history is readable");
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
