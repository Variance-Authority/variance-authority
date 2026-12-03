//! When a refresh keeps the lexicon, and what it keeps it against: the source
//! index's chain and identity read from one manifest, the manifests git tracks,
//! and what the catalogue read of the installed packages.

// compass: variance-authority.reach.relations

use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;

use super::sites::State;
use super::LexiconRefresh;
use crate::git_fixture::{repository, update_options};
use crate::index_chain::{content_identity, manifest_references_of, source_identity};
use crate::log::{LogSegment, Over};
use crate::resolve::Tsconfig;

/// A checkout that imports `kit`, installed and ignored, with its source index beside it.
struct Fixture { root: PathBuf, index: String, catalogue: String, sites: String }

impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.root);
        let _ = fs::remove_dir_all(Path::new(&self.index).parent().unwrap());
    }
}

impl Fixture {
    fn new(name: &str) -> Self {
        let root = repository(&format!("lexicon-{name}"), &[
            (".gitignore", b"node_modules/\nstore/\n"),
            ("notes.txt", b"notes\n"),
            ("package.json", br#"{"name":"app","dependencies":{"kit":"1"}}"#),
            ("src/index.ts", b"import { make } from 'kit';\nexport const made = make;\n"),
        ]);
        let beside = root.with_file_name(format!("{}-index", root.file_name().unwrap().to_string_lossy()));
        let _ = fs::remove_dir_all(&beside);
        fs::create_dir_all(&beside).unwrap();
        let at = |name: &str| beside.join(name).to_string_lossy().into_owned();
        let fixture = Fixture { index: at("index.bin"), catalogue: at("lexicon"), sites: at("sites"), root };
        fixture.install("node_modules/kit", "1.0.0", "make");
        fixture.update();
        fixture
    }

    fn write(&self, path: &str, text: &str) {
        crate::git_fixture::write(&self.root, path, text.as_bytes());
    }

    /// `kit` at `version`, declaring one constant named `name`, in `directory`.
    fn install(&self, directory: &str, version: &str, name: &str) {
        self.write(&format!("{directory}/package.json"), &format!(r#"{{"name":"kit","version":"{version}","main":"index.js","types":"index.d.ts"}}"#));
        self.write(&format!("{directory}/index.js"), "");
        self.write(&format!("{directory}/index.d.ts"), &format!("export declare const {name}: number;\n"));
        self.write(&format!("{directory}/README.md"), "# Kit\n");
    }

    /// The source index brought to the checkout as git lists it.
    fn update(&self) {
        let root = self.root.to_string_lossy().into_owned();
        crate::git_tree(root).unwrap().update_index(update_options(&self.root, Path::new(&self.index))).unwrap();
    }

    fn refresh(&self) -> napi::Result<LexiconRefresh> {
        super::refresh(self.root.to_string_lossy().into_owned(), self.index.clone(), self.catalogue.clone(), self.sites.clone(), Tsconfig::Off)
    }

    /// Whether a refresh kept the lexicon, or why it failed.
    fn kept(&self) -> Result<bool, String> {
        self.refresh().map(|refreshed| refreshed.unchanged).map_err(|error| error.reason)
    }

    /// Whether a refresh kept the lexicon while git could not answer for the checkout: its `HEAD` names nothing.
    fn kept_without_git(&self) -> Result<bool, String> {
        let head = self.root.join(".git/HEAD");
        let held = fs::read(&head).unwrap();
        fs::write(&head, "not a reference\n").unwrap();
        let kept = self.kept();
        fs::write(&head, held).unwrap();
        kept
    }

    fn git(&self, args: &[&str]) {
        crate::git_fixture::git(&self.root, args);
    }

    /// `path` given a modification time a minute on, its bytes as they were.
    fn touch(&self, path: &str) {
        let later = fs::metadata(self.root.join(path)).unwrap().modified().unwrap() + Duration::from_secs(60);
        fs::File::options().write(true).open(self.root.join(path)).unwrap().set_modified(later).unwrap();
    }

    /// `node_modules/kit` made a link to `target`, in place of what was there.
    fn link(&self, target: &str) {
        let at = self.root.join("node_modules/kit");
        match fs::symlink_metadata(&at) {
            Ok(found) if found.is_dir() => fs::remove_dir_all(&at).unwrap(),
            Ok(_) => fs::remove_file(&at).unwrap(),
            Err(_) => {}
        }
        std::os::unix::fs::symlink(target, at).unwrap();
    }
}

#[test]
fn the_source_recorded_is_the_identity_of_the_manifest_whose_chain_was_read() {
    let fixture = Fixture::new("read-source");
    let read = fs::read(&fixture.index).unwrap();
    let (references, working) = manifest_references_of(&read).unwrap();
    // Another manifest over the same segments, published after the refresh read the first.
    let kept: Vec<LogSegment> = references.iter().map(|reference| LogSegment { digest: reference.digest.clone(), length: reference.length as i64 }).collect();
    assert!(crate::log::written(&fixture.index, Over::Anything, &kept, &[], &[], usize::from(working == 0)).unwrap());
    let identity = content_identity(&read).unwrap();
    assert_ne!(source_identity(&fixture.index).as_deref(), Some(identity.as_str()));

    super::refresh_over(fixture.root.to_string_lossy().into_owned(), fixture.index.clone(), Some(&read), fixture.catalogue.clone(), fixture.sites.clone(), Tsconfig::Off).unwrap();

    let sites = fs::read(&fixture.sites).unwrap();
    let state = State::read(&sites).unwrap();
    let digests: Vec<&str> = references.iter().map(|reference| reference.digest.as_str()).collect();
    let base = digests.len() - working;
    assert_eq!(state.source, Some(identity.as_str()));
    assert_eq!((state.base, state.seen), (digests[..base].to_vec(), Some(digests[base..].to_vec())));
}

#[test]
fn a_refresh_with_nothing_moved_keeps_the_lexicon_without_asking_git() {
    let fixture = Fixture::new("asks-nothing");
    assert_eq!(fixture.kept(), Ok(false));
    assert_eq!(fixture.kept(), Ok(true));

    assert_eq!(fixture.kept_without_git(), Ok(true));
}

#[test]
fn git_listing_the_same_manifests_again_keeps_the_lexicon_and_the_next_refresh_asks_git_nothing() {
    let fixture = Fixture::new("relisted");
    assert_eq!(fixture.kept(), Ok(false));
    fixture.write("notes.txt", "more notes\n");
    fixture.git(&["add", "notes.txt"]);

    assert_eq!(fixture.kept(), Ok(true));
    assert_eq!(fixture.kept_without_git(), Ok(true));
}

#[test]
fn a_manifest_git_starts_tracking_is_read_with_no_update_of_the_source_index() {
    let fixture = Fixture::new("newly-tracked");
    fixture.write("added/package.json", r#"{"name":"added"}"#);
    assert_eq!(fixture.kept(), Ok(false));
    assert_eq!(fixture.kept(), Ok(true));
    fixture.git(&["add", "added/package.json"]);

    assert_eq!(fixture.kept(), Ok(false));
}

#[test]
fn files_touched_with_their_bytes_unchanged_and_a_directory_whose_entry_came_and_went_keep_the_lexicon() {
    let fixture = Fixture::new("touched");
    assert_eq!(fixture.kept(), Ok(false));
    for path in ["package.json", "node_modules/kit/package.json", "node_modules/kit/index.d.ts", "node_modules/kit/README.md"] {
        fixture.touch(path);
    }
    fixture.write("node_modules/.passing", "");
    fs::remove_file(fixture.root.join("node_modules/.passing")).unwrap();

    assert_eq!(fixture.kept(), Ok(true));
}

#[test]
fn an_installed_declaration_edited_is_read_again() {
    let fixture = Fixture::new("edited");
    assert_eq!(fixture.kept(), Ok(false));
    fixture.write("node_modules/kit/index.d.ts", "export declare const made: number;\n");

    assert_eq!(fixture.kept(), Ok(false));
}

#[test]
fn a_package_linked_to_another_install_of_the_same_manifest_is_read_again() {
    let fixture = Fixture::new("relinked");
    fixture.install("store/kit-1", "1.0.0", "make");
    // The same manifest and README: only the declarations the link now leads to say something else.
    fixture.install("store/kit-2", "1.0.0", "remake");
    fixture.link("../store/kit-1");
    assert_eq!(fixture.kept(), Ok(false));
    assert_eq!(fixture.kept(), Ok(true));
    fixture.link("../store/kit-2");

    assert_eq!(fixture.kept(), Ok(false));
}
