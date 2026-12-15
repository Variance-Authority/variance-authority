//! An observation holds while what it saw stands: a stamp that moved with the
//! bytes unchanged still holds, and a change the fresh path would see does not.

use std::fs;
use std::path::Path;

use super::{canonical, env_digest, holds, names, probed, read, vouched, Input, Kind, Observed, State};

/// Move `path`'s modification time a minute on, its bytes as they were.
fn touch(path: &Path) {
    let later = fs::metadata(path).unwrap().modified().unwrap() + std::time::Duration::from_secs(60);
    fs::File::options().write(true).open(path).unwrap().set_modified(later).unwrap();
}

fn input(path: &str, state: State) -> Input {
    Input { path: path.to_owned(), state }
}

#[test]
fn a_read_file_touched_with_its_bytes_unchanged_holds() {
    let root = tempfile::tempdir().unwrap();
    let file = root.path().join("README.md");
    fs::write(&file, "text").unwrap();
    let (bytes, state) = read(&file).unwrap();
    assert_eq!(bytes, b"text");
    let stamp = crate::file_stamp::stamp(&file);
    touch(&file);
    assert_ne!(crate::file_stamp::stamp(&file), stamp);

    assert!(holds(root.path(), &input("README.md", state)));
}

#[test]
fn a_read_file_edited_or_deleted_does_not_hold() {
    let root = tempfile::tempdir().unwrap();
    let file = root.path().join("README.md");
    fs::write(&file, "text").unwrap();
    let (_, state) = read(&file).unwrap();
    let observed = input("README.md", state);
    fs::write(&file, "next").unwrap();
    assert!(!holds(root.path(), &observed));
    fs::remove_file(&file).unwrap();
    assert!(!holds(root.path(), &observed));
}

#[test]
fn a_file_looked_for_holds_while_it_is_missing_and_not_once_it_is_there() {
    let root = tempfile::tempdir().unwrap();
    let observed = input("README.md", probed(&root.path().join("README.md"), true));
    assert_eq!(observed.state, State::Missing);
    assert!(holds(root.path(), &observed));
    fs::write(root.path().join("README.md"), "text").unwrap();
    assert!(!holds(root.path(), &observed));
}

#[test]
fn a_probe_holds_over_an_edit_and_not_over_a_change_of_kind() {
    let root = tempfile::tempdir().unwrap();
    let file = root.path().join("README.md");
    fs::write(&file, "text").unwrap();
    let observed = input("README.md", probed(&file, true));
    assert_eq!(observed.state, State::Kind(Kind::File));
    fs::write(&file, "next").unwrap();
    assert!(holds(root.path(), &observed));
    fs::remove_file(&file).unwrap();
    fs::create_dir(&file).unwrap();
    assert!(!holds(root.path(), &observed));
}

#[test]
fn a_link_probed_without_following_holds_while_it_is_a_link() {
    let root = tempfile::tempdir().unwrap();
    fs::write(root.path().join("target"), "text").unwrap();
    std::os::unix::fs::symlink("target", root.path().join("link")).unwrap();
    let observed = input("link", probed(&root.path().join("link"), false));
    assert_eq!((observed.state.clone(), probed(&root.path().join("link"), true)), (State::Kind(Kind::Symlink), State::Kind(Kind::File)));
    assert!(holds(root.path(), &observed));
    fs::remove_file(root.path().join("link")).unwrap();
    fs::write(root.path().join("link"), "text").unwrap();
    assert!(!holds(root.path(), &observed));
}

#[test]
fn a_listed_directory_holds_over_a_touch_and_not_once_it_gains_an_entry() {
    let root = tempfile::tempdir().unwrap();
    fs::create_dir(root.path().join("src")).unwrap();
    fs::write(root.path().join("src/a.ts"), "").unwrap();
    let (listed, state) = names(&root.path().join("src")).unwrap();
    assert_eq!(listed, ["a.ts"]);
    let observed = input("src", state);
    // An entry made and removed moves the directory's stamp and leaves its names.
    fs::write(root.path().join("src/b.ts"), "").unwrap();
    fs::remove_file(root.path().join("src/b.ts")).unwrap();
    assert!(holds(root.path(), &observed));
    fs::write(root.path().join("src/b.ts"), "").unwrap();
    assert!(!holds(root.path(), &observed));
}

#[test]
fn a_canonical_path_holds_until_a_link_on_the_way_moves() {
    let root = tempfile::tempdir().unwrap();
    for directory in ["one", "two"] {
        fs::create_dir(root.path().join(directory)).unwrap();
        fs::write(root.path().join(directory).join("package.json"), "{}").unwrap();
    }
    std::os::unix::fs::symlink("one", root.path().join("linked")).unwrap();
    let observed = input("linked/package.json", canonical(&root.path().join("linked/package.json")));
    assert!(holds(root.path(), &observed));
    fs::remove_file(root.path().join("linked")).unwrap();
    std::os::unix::fs::symlink("two", root.path().join("linked")).unwrap();
    assert!(!holds(root.path(), &observed));
}

#[test]
fn what_could_not_be_told_never_holds() {
    let root = tempfile::tempdir().unwrap();
    fs::write(root.path().join("README.md"), "text").unwrap();
    assert!(!holds(root.path(), &input("README.md", State::Unknown)));
}

#[test]
fn the_environment_moves_with_what_says_which_index_and_configuration_git_reads_and_nothing_else() {
    use std::ffi::OsString;
    let digest = |vars: &[(&str, &str)]| env_digest(vars.iter().map(|(name, value)| (OsString::from(name), OsString::from(value))));
    let base = [("HOME", "/home/a"), ("PATH", "/bin")];
    let held = digest(&base);

    assert_eq!(digest(&[("PATH", "/usr/bin"), ("HOME", "/home/a"), ("EDITOR", "vi")]), held);
    assert_ne!(digest(&[("HOME", "/home/b"), ("PATH", "/bin")]), held);
    assert_ne!(digest(&[("HOME", "/home/a"), ("GIT_INDEX_FILE", "/elsewhere")]), held);
    assert_ne!(digest(&[("HOME", "/home/a"), ("XDG_CONFIG_HOME", "/config")]), held);
}

#[cfg(unix)]
#[test]
fn a_listed_directory_does_not_hold_once_an_entry_of_the_same_name_points_elsewhere() {
    let directory = tempfile::tempdir().unwrap();
    let root = directory.path();
    for target in ["one", "two"] { fs::create_dir(root.join(target)).unwrap(); }
    fs::create_dir(root.join("listed")).unwrap();
    std::os::unix::fs::symlink("../one", root.join("listed/entry")).unwrap();
    let (_, state) = names(&root.join("listed")).unwrap();
    let input = Input { path: "listed".to_owned(), state };
    fs::remove_file(root.join("listed/entry")).unwrap();
    std::os::unix::fs::symlink("../two", root.join("listed/entry")).unwrap();

    assert!(!holds(root, &input));
}

#[cfg(unix)]
#[test]
fn what_resolves_inside_the_checkout_holds_in_another_checkout_of_the_same_files_and_git_files_keep_their_path() {
    let directory = tempfile::tempdir().unwrap();
    let base = fs::canonicalize(directory.path()).unwrap();
    let (one, two) = (base.join("one"), base.join("two"));
    for root in [&one, &two] {
        fs::create_dir_all(root.join("bin")).unwrap();
        fs::write(root.join("bin/tool.js"), "").unwrap();
        std::os::unix::fs::symlink("bin/tool.js", root.join("tool")).unwrap();
        std::os::unix::fs::symlink(".", root.join("itself")).unwrap();
    }
    fs::create_dir_all(one.join(".git")).unwrap();
    fs::write(one.join(".git/config"), "[core]\n").unwrap();
    fs::write(two.join(".git"), "gitdir: elsewhere\n").unwrap();
    let seen = super::Seen::default();
    seen.disk(&one.join("tool"), super::Look::Canonical);
    seen.disk(&one.join("itself"), super::Look::Canonical);
    seen.disk(&one.join(".git/config"), super::Look::Whole);

    let (inputs, _) = seen.taken(&one);

    assert_eq!(inputs.iter().map(|input| input.path.as_str()).collect::<Vec<_>>(), [one.join(".git/config").to_string_lossy().as_ref(), "itself", "tool"]);
    assert_eq!(inputs[2].state, State::Canonical("bin/tool.js".to_owned()));
    assert_eq!(inputs[1].state, State::Canonical(String::new()), "a link to the checkout itself resolves to its root");
    assert!(inputs.iter().all(|input| holds(&two, input)), "{inputs:?}");
    fs::remove_file(two.join("tool")).unwrap();
    std::os::unix::fs::symlink(one.join("bin/tool.js"), two.join("tool")).unwrap();
    assert!(!holds(&two, &inputs[2]), "a link that leaves the checkout no longer holds");
}

#[cfg(unix)]
#[test]
fn a_link_that_resolves_into_git_keeps_the_path_it_resolves_to() {
    let directory = tempfile::tempdir().unwrap();
    let root = fs::canonicalize(directory.path()).unwrap();
    fs::create_dir_all(root.join(".git")).unwrap();
    fs::write(root.join(".git/config"), "[core]\n").unwrap();
    std::os::unix::fs::symlink(".git/config", root.join("config")).unwrap();
    let seen = super::Seen::default();
    seen.disk(&root.join("config"), super::Look::Canonical);

    let (inputs, _) = seen.taken(&root);

    assert_eq!(inputs[0].state, State::Canonical(root.join(".git/config").to_string_lossy().into_owned()), "git's own files are the repository's, wherever a path to one is spelled");
}

fn seen(path: &Path, look: &str, answer: Option<&str>) -> Observed {
    Observed { path: path.to_string_lossy().into_owned(), look: look.to_owned(), answer: answer.map(str::to_owned) }
}

#[test]
fn what_the_reading_saw_and_the_disk_still_answers_holds() {
    let root = tempfile::tempdir().unwrap();
    let file = root.path().join("tsconfig.json");
    fs::write(&file, "{}").unwrap();
    let real = fs::canonicalize(root.path()).unwrap();
    let inputs = vouched(&[&real], vec![
        seen(&real.join("tsconfig.json"), "read", Some("{}")),
        seen(&real, "names", Some("tsconfig.json")),
        seen(&real.join("tsconfig.json"), "kind", Some("file")),
        seen(&real.join("dist"), "kind", None),
        seen(&real.join("tsconfig.json"), "canonical", Some(&real.join("tsconfig.json").to_string_lossy())),
    ]);

    assert!(inputs.iter().all(|input| input.state != State::Unknown), "{inputs:?}");
    assert!(inputs.iter().all(|input| holds(&real, input)));
}

#[test]
fn what_the_disk_no_longer_answers_as_the_reading_saw_never_holds() {
    let root = tempfile::tempdir().unwrap();
    let real = fs::canonicalize(root.path()).unwrap();
    fs::write(real.join("tsconfig.json"), "{\"changed\": true}").unwrap();
    let inputs = vouched(&[&real], vec![
        seen(&real.join("tsconfig.json"), "read", Some("{}")),
        seen(&real, "names", Some("other.json")),
        seen(&real.join("tsconfig.json"), "kind", Some("directory")),
        seen(&real.join("tsconfig.json"), "canonical", Some("/elsewhere")),
        seen(&real.join("src/*/index.ts"), "unknown", None),
    ]);

    assert_eq!(inputs.len(), 5);
    assert!(inputs.iter().all(|input| input.state == State::Unknown), "{inputs:?}");
}

#[test]
fn the_spellings_found_unlisted_are_written_as_digests_and_read_back_alike() {
    let seen = super::Seen::default();
    ["packages/ui/src/index", "packages/ui/src/index", "packages/ui/index"].into_iter().for_each(|spelled| seen.unlisted(spelled));
    let unlisted = seen.taken_unlisted();

    let written = serde_json::to_string(&unlisted).unwrap();

    assert_eq!(written.len(), 2 + 2 * 16, "one digest per spelling, each sixteen hex digits: {written}");
    assert_eq!(serde_json::from_str::<super::Unlisted>(&written).unwrap(), unlisted);
    assert!(unlisted.holds("packages/ui/src/index") && !unlisted.holds("packages/ui/src/index.ts"));
    assert!(serde_json::from_str::<super::Unlisted>("\"0123\"").is_err(), "a digest cut short is not read as one");
    let swapped = format!("\"{}{}\"", &written[17..33], &written[1..17]);
    assert!(serde_json::from_str::<super::Unlisted>(&swapped).is_err(), "digests out of order would miss a lookup, so they are not read: {swapped}");
}

/// Above a spelling found unlisted, only a file git lists later moves the
/// answer: a directory there was one already, or the spelling was not unlisted.
#[test]
fn a_file_git_lists_above_a_spelling_found_unlisted_moves_it_and_a_directory_there_does_not() {
    let seen = super::Seen::default();
    seen.unlisted_beneath("packages/ui/lib/index.ts");
    let (unlisted, above) = (seen.taken_unlisted(), seen.taken_above());
    let listing = |paths: &[&str]| {
        let files = paths.iter().map(|path| path.to_string()).zip(0..).collect();
        crate::listing::Listing::of(std::sync::Arc::new(files), std::sync::Arc::new(vec![true; paths.len()]), &[])
    };
    let moved = |paths: &[&str]| super::listed_since(&listing(paths), &[(&unlisted, &above)]).is_none_or(|moved| moved[0]);

    assert!(above.holds("packages/ui/lib") && above.holds("packages/ui") && above.holds("packages"), "every spelling above is noted");
    assert!(!moved(&["package.json", "packages/ui/package.json"]), "nothing listed at or above it stands");
    assert!(!moved(&["packages/ui/lib/other/index.ts"]), "a directory above it moves nothing");
    assert!(moved(&["packages/ui/lib"]), "a file above it is answered as absent now");
    assert!(moved(&["packages/ui/lib/index.ts"]), "the spelling itself is listed now");
    assert!(moved(&["packages/ui/lib/index.ts/inner.ts"]), "the spelling is a directory now");
}
