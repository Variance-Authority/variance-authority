//! When a refresh keeps the lexicon, and what it keeps it against: the source
//! index's chain and identity read from one manifest, the manifests git tracks,
//! and what the catalogue read of the installed packages.

// compass: variance-authority.reach.relations

use std::fs;
use std::path::{Path, PathBuf};

use super::sites::State;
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
