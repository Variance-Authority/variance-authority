use std::path::{Path, PathBuf};
use std::sync::mpsc::{channel, Receiver};
use std::time::Duration;

use super::{Heard, Told, TreeWatch, Wake};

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
    (TreeWatch::open(root, &at.questions, move |heard| { let _ = sender.send(heard); }).unwrap(), told)
}

/// Everything told up to the question, or `None` in place of the files when any telling could not name them.
fn until(told: &Receiver<Told>, question: &str) -> Option<Vec<String>> {
    let mut all = Some(Vec::new());
    loop {
        let heard = told.recv_timeout(Duration::from_secs(20)).expect("the question is heard");
        all = all.zip(heard.files).map(|(all, files)| [all, files].concat());
        if heard.asked.iter().any(|asked| asked == question) {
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
fn a_watch_of_the_questions_alone_tells_no_edit() {
    let at = fixture("checkout/.cache/asked");
    let (_watch, told) = open(&at, None);
    std::fs::write(at.root.join("src/a.ts"), "").unwrap();
    ask(&at, "1");
    assert_eq!(until(&told, "1"), Some(Vec::new()));
}

/// What a watch told of `wakes`, put in by hand.
fn told_of(at: &Fixture, wakes: Vec<Wake>) -> Vec<Told> {
    let (sender, queue) = channel();
    let real = |path: &Path| std::fs::canonicalize(path).unwrap();
    let mut heard = Heard { root: Some(real(&at.root)), questions: real(&at.questions), sender: channel().0, watcher: None, blind: None };
    let all = std::cell::RefCell::new(Vec::new());
    for wake in wakes {
        sender.send(wake).unwrap();
    }
    drop(sender);
    heard.listen(&queue, |told| all.borrow_mut().push(told));
    assert!(heard.watcher.is_some(), "it watches again");
    all.into_inner()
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
fn the_limit_of_watches_is_named_by_its_setting() {
    assert!(super::reason(&notify::Error::new(notify::ErrorKind::MaxFilesWatch)).contains("fs.inotify.max_user_watches"));
}

#[test]
fn worktree_questions_need_no_source_event_ordering() {
    let at = fixture("elsewhere");
    let (sender, queue) = channel();
    let mut heard = Heard {
        root: Some(at.root.canonicalize().unwrap()),
        questions: at.questions.canonicalize().unwrap(),
        sender: channel().0,
        watcher: None,
        blind: Some("no checkout watch".to_owned()),
    };
    let question = "worktree-123abc";
    let created = notify::Event::new(notify::EventKind::Create(notify::event::CreateKind::File))
        .add_path(heard.questions.join(question));
    sender.send(Wake::Event(Ok(created))).unwrap();
    drop(sender);
    let all = std::cell::RefCell::new(Vec::new());
    heard.listen(&queue, |told| all.borrow_mut().push(told));
    assert_eq!(all.into_inner(), vec![Told {
        files: Some(Vec::new()), asked: vec![question.to_owned()], said: None,
    }]);
}
