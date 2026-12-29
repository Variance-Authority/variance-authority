use std::path::{Path, PathBuf};
use std::sync::mpsc::{channel, Receiver};
use std::time::Duration;

use super::{Asked, Heard, Told, TreeWatch, Wake};
use crate::cli::daemon::Kind;

struct Fixture {
    _held: tempfile::TempDir,
    root: PathBuf,
    questions: PathBuf,
}

fn fixture(questions: &str) -> Fixture {
    let held = tempfile::tempdir().unwrap();
    let (root, questions) = (held.path().join("checkout"), held.path().join(questions));
    std::fs::create_dir_all(root.join("src")).unwrap();
    std::fs::create_dir_all(&questions).unwrap();
    Fixture { _held: held, root, questions }
}

fn open(at: &Fixture, root: Option<&Path>) -> (TreeWatch, Receiver<Told>) {
    let (sender, told) = channel();
    (TreeWatch::open(root, &[(Kind::Index, at.questions.clone())], move |heard| { let _ = sender.send(heard); }).unwrap(), told)
}

/// Everything told up to the question, or `None` in place of the files when any telling could not name them.
fn until(told: &Receiver<Told>, question: &str) -> Option<Vec<String>> {
    let mut all = Some(Vec::new());
    loop {
        let heard = told.recv_timeout(Duration::from_secs(20)).expect("the question is heard");
        all = all.zip(heard.files).map(|(all, files)| [all, files].concat());
        if heard.asked.iter().any(|(_, asked)| asked == question) {
            return all;
        }
    }
}

fn ask(at: &Fixture, question: &str) {
    std::fs::write(at.questions.join(question), "").unwrap();
}

fn holds(files: &Option<Vec<String>>, file: &str) -> bool {
    files.as_ref().is_none_or(|files| files.iter().any(|told| told == file))
}

#[test]
fn an_edit_is_told_no_later_than_the_question_after_it() {
    // The second folder is watched beside the checkout, and where the two may tell out of order everything moved.
    for questions in ["checkout/.cache/asked", "elsewhere"] {
        let at = fixture(questions);
        let (_watch, told) = open(&at, Some(&at.root));
        for round in 0..20 {
            let file = format!("src/{round}.ts");
            std::fs::write(at.root.join(&file), "").unwrap();
            ask(&at, &round.to_string());
            assert!(holds(&until(&told, &round.to_string()), &file), "{file}");
        }
    }
}

#[test]
fn a_file_in_a_folder_put_in_place_of_another_is_told() {
    let at = fixture("checkout/.cache/asked");
    let (_watch, told) = open(&at, Some(&at.root));
    std::fs::rename(at.root.join("src"), at.root.join("old")).unwrap();
    std::fs::create_dir(at.root.join("src")).unwrap();
    ask(&at, "1");
    until(&told, "1");
    std::fs::write(at.root.join("src/late.ts"), "").unwrap();
    ask(&at, "2");
    assert!(holds(&until(&told, "2"), "src/late.ts"));
}

#[test]
#[cfg(unix)]
fn a_question_kept_outside_the_checkout_on_its_disk_leaves_the_edits_named() {
    let at = fixture("elsewhere");
    let (_watch, told) = open(&at, Some(&at.root));
    std::fs::write(at.root.join("src/one.ts"), "").unwrap();
    ask(&at, "1");
    assert!(until(&told, "1").is_some_and(|files| files.contains(&"src/one.ts".to_owned())));
}

#[test]
fn what_an_update_writes_beside_the_questions_is_no_edit() {
    let at = fixture("checkout/.cache/index.asked");
    let (_watch, told) = open(&at, Some(&at.root));
    // Told with what the fixture made, on a system that tells late.
    ask(&at, "1");
    until(&told, "1");
    std::fs::write(at.root.join(".cache/index.new"), "").unwrap();
    std::fs::write(at.root.join(".cached.ts"), "").unwrap();
    ask(&at, "2");
    assert_eq!(until(&told, "2"), Some(vec![".cached.ts".to_owned()]));
}

#[test]
fn a_question_is_of_the_kind_its_folder_is_for() {
    let at = fixture("checkout/.cache/index.asked");
    let changes = at.root.join(".cache/index.asked-changes");
    std::fs::create_dir(&changes).unwrap();
    let (sender, told) = channel();
    let folders = [(Kind::Index, at.questions.clone()), (Kind::Selection, changes.clone())];
    let _watch = TreeWatch::open(Some(&at.root), &folders, move |heard| { let _ = sender.send(heard); }).unwrap();
    std::fs::write(changes.join("1"), "").unwrap();
    ask(&at, "1");
    let mut asked: Vec<Asked> = Vec::new();
    while asked.len() < 2 {
        asked.extend(told.recv_timeout(Duration::from_secs(20)).expect("both questions are heard").asked);
    }
    asked.sort_by_key(|(kind, _)| kind.name());
    assert_eq!(asked, [(Kind::Index, "1".to_owned()), (Kind::Selection, "1".to_owned())]);
}

#[test]
fn a_watch_of_the_questions_alone_tells_no_edit() {
    let at = fixture("checkout/.cache/asked");
    let (_watch, told) = open(&at, None);
    std::fs::write(at.root.join("src/a.ts"), "").unwrap();
    ask(&at, "1");
    assert_eq!(until(&told, "1"), Some(Vec::new()));
}

/// What a watch told of `wakes`, put in by hand, when they made it watch again.
fn told_of(at: &Fixture, wakes: Vec<Wake>) -> Vec<Told> {
    let (told, watched) = heard_of(at, wakes);
    assert!(watched, "it watches again");
    told
}

/// What a watch told of `wakes`, and whether it was set anew.
fn heard_of(at: &Fixture, wakes: Vec<Wake>) -> (Vec<Told>, bool) {
    let (sender, queue) = channel();
    let real = |path: &Path| std::fs::canonicalize(path).unwrap();
    let mut heard = Heard { root: Some(real(&at.root)), questions: vec![(Kind::Index, real(&at.questions))], sender: channel().0, watcher: None, blind: None };
    let all = std::cell::RefCell::new(Vec::new());
    for wake in wakes {
        sender.send(wake).unwrap();
    }
    drop(sender);
    heard.listen(&queue, |told| all.borrow_mut().push(told));
    (all.into_inner(), heard.watcher.is_some())
}

#[test]
fn events_the_system_lost_count_everything_as_moved_and_set_the_watch_anew() {
    let at = fixture("checkout/.cache/asked");
    let rescan = notify::Event::new(notify::EventKind::Other).set_flag(notify::event::Flag::Rescan);
    let everything = vec![Told { files: None, asked: Vec::new(), said: None }];
    assert_eq!(told_of(&at, vec![Wake::Event(Ok(rescan))]), everything);
    assert_eq!(told_of(&at, vec![Wake::Event(Err(notify::Error::generic("broken")))]), everything);
}

#[test]
#[cfg(unix)]
fn a_file_whose_name_is_not_text_counts_everything_as_moved() {
    use std::os::unix::ffi::OsStrExt;
    let at = fixture("checkout/.cache/asked");
    let root = std::fs::canonicalize(&at.root).unwrap();
    let event = notify::Event::new(notify::EventKind::Any).add_path(root.join(std::ffi::OsStr::from_bytes(b"src/\xff.ts")));
    assert_eq!(heard_of(&at, vec![Wake::Event(Ok(event))]).0, vec![Told { files: None, asked: Vec::new(), said: None }]);
}

#[test]
fn the_limit_of_watches_is_named_by_its_setting() {
    assert!(super::reason(&notify::Error::new(notify::ErrorKind::MaxFilesWatch)).contains("fs.inotify.max_user_watches"));
}
