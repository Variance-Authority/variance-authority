use super::*;

#[test]
fn a_run_asks_git_itself_soon_after_a_daemon_that_holds_its_lock_and_never_answers() {
    let folder = tempfile::tempdir().unwrap();
    let index = folder.path().join("index");
    let named = index.to_str().unwrap();
    fs::create_dir(questions(named, Kind::Selection)).unwrap();
    let suspended = File::create(runs(named)).unwrap();
    suspended.lock().unwrap();

    let started = Instant::now();
    assert!(changes(&index).is_none());
    assert!(started.elapsed() < Duration::from_secs(5), "{:?}", started.elapsed());
    assert_eq!(fs::read_dir(questions(named, Kind::Selection)).unwrap().count(), 0, "the question is taken away");
}
