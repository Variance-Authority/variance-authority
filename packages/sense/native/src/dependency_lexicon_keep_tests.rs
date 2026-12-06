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
struct Fixture { root: PathBuf, index: String, catalogue: String, sites: String, tsconfig: std::cell::Cell<bool> }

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
        let fixture = Fixture { index: at("index.bin"), catalogue: at("lexicon"), sites: at("sites"), root, tsconfig: std::cell::Cell::new(false) };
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
        let tsconfig = if self.tsconfig.get() { Tsconfig::Auto } else { Tsconfig::Off };
        super::refresh(self.root.to_string_lossy().into_owned(), self.index.clone(), self.catalogue.clone(), self.sites.clone(), tsconfig)
    }

    /// Whether a refresh kept the lexicon, or why it failed.
    fn kept(&self) -> Result<bool, String> {
        self.refresh().map(|refreshed| refreshed.outcome == "unchanged").map_err(|error| error.reason)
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
fn a_refresh_with_nothing_moved_keeps_the_lexicon() {
    let fixture = Fixture::new("nothing-moved");
    assert_eq!(fixture.kept(), Ok(false));
    assert_eq!(fixture.kept(), Ok(true));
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
fn a_tool_cache_written_into_node_modules_keeps_the_lexicon() {
    let fixture = Fixture::new("tool-cache");
    assert_eq!(fixture.kept(), Ok(false));
    fixture.write("node_modules/.cache/some-tool/entry", "");

    assert_eq!(fixture.kept(), Ok(true));
}

#[test]
fn a_node_modules_holding_no_package_is_held_as_none_at_all() {
    let fixture = Fixture::new("no-package");
    fs::remove_dir_all(fixture.root.join("node_modules")).unwrap();
    fixture.write("node_modules/.cache/some-tool/entry", "");
    assert_eq!(fixture.kept(), Ok(false));
    fs::remove_dir_all(fixture.root.join("node_modules")).unwrap();

    assert_eq!(fixture.kept(), Ok(true));
}

#[test]
fn a_package_installed_beside_the_ones_read_makes_the_lexicon_again() {
    let fixture = Fixture::new("package-added");
    assert_eq!(fixture.kept(), Ok(false));
    fixture.write("node_modules/other/package.json", r#"{"name":"other","version":"1.0.0"}"#);

    assert_eq!(fixture.kept(), Ok(false));
}

#[test]
fn a_manifest_edit_no_owner_reads_resolves_nothing_again_and_answers_as_cold() {
    let fixture = Fixture::new("described");
    assert_eq!(fixture.kept(), Ok(false));
    // A version, a description and a dependency's range: nothing an owner, a pair or an entry reads.
    fixture.write("package.json", r#"{"name":"app","version":"2.0.0","description":"An app.","dependencies":{"kit":"2"}}"#);

    let settled = fixture.refresh().unwrap();
    assert_eq!((settled.outcome.as_str(), settled.unresolved, settled.restamped), ("restamped", None, 1), "the catalogue is only stamped again");
    assert_eq!(fixture.kept(), Ok(true), "the edit is settled once");
    let warm = fs::read(&fixture.catalogue).unwrap();
    fs::remove_file(&fixture.catalogue).unwrap();
    fs::remove_file(&fixture.sites).unwrap();
    fixture.refresh().unwrap();
    assert!(warm == fs::read(&fixture.catalogue).unwrap(), "the warm catalogue is the cold one, byte for byte");
}

#[test]
fn a_manifest_edit_that_moves_only_the_name_the_package_owner_reads_makes_the_catalogue_again() {
    let fixture = Fixture::new("renamed");
    assert_eq!(fixture.kept(), Ok(false));
    // The same owner row, but a name given twice is no name to the package owner.
    fixture.write("package.json", r#"{"name":"app","name":"app","dependencies":{"kit":"1"}}"#);

    assert_eq!(fixture.refresh().unwrap().restamped, 0);
    let warm = fs::read(&fixture.catalogue).unwrap();
    fs::remove_file(&fixture.catalogue).unwrap();
    fs::remove_file(&fixture.sites).unwrap();
    fixture.refresh().unwrap();
    assert!(warm == fs::read(&fixture.catalogue).unwrap(), "the warm catalogue is the cold one, byte for byte");
}

#[test]
fn a_tracked_manifest_an_entry_reads_is_read_again_when_edited() {
    let fixture = Fixture::new("vendored");
    // Unnamed, so it is no internal package: `kit` still resolves to it, and its entry reads it.
    fixture.write("node_modules/kit/package.json", r#"{"version":"1.0.0","main":"index.js","types":"index.d.ts"}"#);
    fixture.git(&["add", "-f", "node_modules/kit/package.json"]);
    assert_eq!(fixture.kept(), Ok(false));
    assert_eq!(fixture.kept(), Ok(true));
    fixture.write("node_modules/kit/package.json", r#"{"version":"1.0.0","description":"A kit.","main":"index.js","types":"index.d.ts"}"#);

    assert!(fixture.refresh().unwrap().unresolved.is_some());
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

impl Fixture {
    /// Whether the catalogue on disk is the one a refresh from nothing writes, byte for byte.
    fn answers_as_cold(&self) -> bool {
        let warm = fs::read(&self.catalogue).unwrap();
        fs::remove_file(&self.catalogue).unwrap();
        fs::remove_file(&self.sites).unwrap();
        self.refresh().unwrap();
        warm == fs::read(&self.catalogue).unwrap()
    }
}

#[test]
fn a_leaf_workspace_manifest_whose_entry_now_resolves_answers_as_cold() {
    let fixture = Fixture::new("leaf-main");
    fixture.write("package.json", r#"{"name":"app","dependencies":{"kit":"1","lib":"1"}}"#);
    fixture.write("lib/package.json", r#"{"name":"lib","main":"dist/index.js"}"#);
    fixture.write("lib/src/index.js", "export const lib = 1;\n");
    fixture.git(&["add", "package.json", "lib/package.json", "lib/src/index.js"]);
    std::os::unix::fs::symlink("../lib", fixture.root.join("node_modules/lib")).unwrap();
    assert_eq!(fixture.kept(), Ok(false));
    assert_eq!(fixture.kept(), Ok(true));
    fixture.write("lib/package.json", r#"{"name":"lib","main":"src/index.js"}"#);

    // `lib` is internal, so no pair resolves it: its row is all the catalogue took from it.
    assert_eq!(fixture.refresh().unwrap().restamped, 1);
    assert!(fixture.answers_as_cold(), "the warm catalogue is the cold one, byte for byte");
}

#[test]
fn a_tracked_manifest_a_failed_resolution_read_is_read_again_when_edited() {
    let fixture = Fixture::new("failed-resolution");
    // Unnamed, so it is no internal package, and its entry points at files that are not there: they are in `dist/`.
    for file in ["index.js", "index.d.ts"] {
        fs::rename(fixture.root.join("node_modules/kit").join(file), fixture.root.join("node_modules/kit/README.md").with_file_name(format!("dist-{file}"))).unwrap();
    }
    fs::create_dir_all(fixture.root.join("node_modules/kit/dist")).unwrap();
    for file in ["index.js", "index.d.ts"] {
        fs::rename(fixture.root.join("node_modules/kit").join(format!("dist-{file}")), fixture.root.join("node_modules/kit/dist").join(file)).unwrap();
    }
    fixture.write("node_modules/kit/package.json", r#"{"version":"1.0.0","main":"index.js","types":"index.d.ts"}"#);
    fixture.git(&["add", "-f", "node_modules/kit/package.json"]);
    assert_eq!(fixture.kept(), Ok(false));
    assert_eq!(fixture.kept(), Ok(true));
    fixture.write("node_modules/kit/package.json", r#"{"version":"1.0.0","main":"dist/index.js","types":"dist/index.d.ts"}"#);

    fixture.refresh().unwrap();
    assert!(fixture.answers_as_cold(), "the warm catalogue is the cold one, byte for byte");
}

#[test]
fn an_owner_manifest_a_mapped_specifier_failed_to_resolve_through_is_read_again_when_edited() {
    let fixture = Fixture::new("mapped-into-owner");
    fixture.tsconfig.set(true);
    // `ext` is mapped onto the owner's own directory, whose entry points at files that are not there: they are in `out/`.
    fixture.write("tsconfig.json", r#"{"compilerOptions":{"baseUrl":".","paths":{"ext":["./"]}}}"#);
    fixture.write("package.json", r#"{"name":"app","main":"dist/main.js","types":"dist/main.d.ts","dependencies":{"ext":"1","kit":"1"}}"#);
    fixture.write("out/main.js", "export const ext = 1;\n");
    fixture.write("out/main.d.ts", "export declare const ext: number;\n");
    fixture.write("src/use.ts", "import { ext } from 'ext';\nexport const used = ext;\n");
    fixture.git(&["add", "tsconfig.json", "package.json", "out/main.js", "out/main.d.ts", "src/use.ts"]);
    fixture.update();
    assert_eq!(fixture.kept(), Ok(false));
    assert_eq!(fixture.kept(), Ok(true));
    // The owner row is the same: only the entry moved.
    fixture.write("package.json", r#"{"name":"app","main":"out/main.js","types":"out/main.d.ts","dependencies":{"ext":"1","kit":"1"}}"#);

    fixture.refresh().unwrap();
    assert!(fixture.answers_as_cold(), "the warm catalogue is the cold one, byte for byte");
}

#[test]
fn an_owner_manifest_an_offered_subpath_failed_to_resolve_through_is_read_again_when_edited() {
    let fixture = Fixture::new("subpath-into-owner");
    fixture.tsconfig.set(true);
    // `ext` resolves from `node_modules` and offers `ext/sub`, which is mapped onto the owner's own directory, whose
    // entry points at files that are not there: they are in `out/`.
    fixture.write("node_modules/ext/package.json", r#"{"name":"ext","version":"1.0.0","exports":{".":{"types":"./index.d.ts","default":"./index.js"},"./sub":{"types":"./sub.d.ts","default":"./sub.js"}}}"#);
    fixture.write("node_modules/ext/index.js", "");
    fixture.write("node_modules/ext/index.d.ts", "export declare const ext: number;\n");
    fixture.write("tsconfig.json", r#"{"compilerOptions":{"baseUrl":".","paths":{"ext/sub":["./"]}}}"#);
    fixture.write("package.json", r#"{"name":"app","main":"dist/main.js","types":"dist/main.d.ts","dependencies":{"ext":"1","kit":"1"}}"#);
    fixture.write("out/main.js", "export const sub = 1;\n");
    fixture.write("out/main.d.ts", "export declare const sub: number;\n");
    fixture.git(&["add", "tsconfig.json", "package.json", "out/main.js", "out/main.d.ts"]);
    fixture.update();
    assert_eq!(fixture.kept(), Ok(false));
    assert_eq!(fixture.kept(), Ok(true));
    // The owner row is the same: only the entry moved.
    fixture.write("package.json", r#"{"name":"app","main":"out/main.js","types":"out/main.d.ts","dependencies":{"ext":"1","kit":"1"}}"#);

    // The failed subpath read the owner's manifest as its target, not only as its importer's scope.
    assert_eq!(fixture.refresh().unwrap().outcome, "made", "the catalogue is made again");
}

#[test]
fn a_moved_manifest_is_stamped_from_the_bytes_its_owner_row_was_compared_on() {
    let fixture = Fixture::new("saved-twice");
    fixture.refresh().unwrap();
    let held = fs::read(&fixture.catalogue).unwrap();
    let catalogue = super::catalogue::Catalogue::open(&held).unwrap();
    fixture.write("package.json", r#"{"name":"app","description":"Saved once.","dependencies":{"kit":"1"}}"#);
    let manifest = fixture.root.join("package.json");

    // A second save lands between the comparison's read and the stamp.
    let compared = super::wanted::held(&fixture.root, &catalogue, &["package.json"], |path| {
        let read = crate::publication_inputs::read(path);
        fs::write(path, r#"{"name":"app","description":"Saved twice, after the comparison.","dependencies":{"kit":"1"}}"#).unwrap();
        read
    }).expect("the owner row is the one held");

    let stamp = &compared["package.json"];
    assert!(!crate::publication_inputs::stands(&manifest, stamp), "the stamp vouches for the bytes compared, not the second save");
}
