//! Reuse reads current documentation and notices actual source/manifest edits.
use super::*;

struct Fixture { _temp: tempfile::TempDir, root: String, index: String }

impl Fixture {
    fn new() -> Self {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path().join("project");
        fs::create_dir_all(root.join("src")).unwrap();
        fs::write(root.join("package.json"), r#"{"name":"@fixture/widget","exports":"./src/index.ts"}"#).unwrap();
        fs::write(root.join("src/index.ts"), "export const Widget = 1;\n").unwrap();
        fs::write(root.join("src/alternate.ts"), "export const Alternate = 2;\n").unwrap();
        fs::write(root.join("README.md"), "The `Widget` has old documentation.\n").unwrap();
        let root = fs::canonicalize(root).unwrap().to_string_lossy().into_owned();
        let index = temp.path().join("source.bin").to_string_lossy().into_owned();
        let fixture = Self { _temp: temp, root, index };
        fixture.refresh();
        assert!(fixture.publish().starts_with("questions: published"));
        fixture
    }

    fn refresh(&self) {
        let tree = disk_tree(self.root.clone(), vec![".".to_owned()]);
        source::refresh(&tree, &self.root, &self.index, &Tsconfig::Off, true, None).unwrap().unwrap();
    }

    fn publish(&self) -> String {
        let manifests = manifests::read(Path::new(&self.root)).unwrap();
        publish(&self.root, &self.index, timestamp(), &manifests, Tsconfig::Off).unwrap()
    }

    fn carry(&self) {
        let before = fs::read(&self.index).unwrap();
        let (refs, working) = crate::index_chain::manifest_references_of(&before).unwrap();
        let kept: Vec<_> = refs.into_iter().map(|reference| crate::log::LogSegment { digest: reference.digest, length: reference.length as i64 }).collect();
        assert!(crate::log::written_same_content(&self.index, &before, &kept, &[], &[], working).unwrap());
    }

    fn mention(&self) -> String {
        let bytes = fs::read(format!("{}.help.bin", self.index)).unwrap();
        let store = crate::stored::Stored::open_as(&bytes, crate::help_store::FORMAT, crate::help_store::VERSION).unwrap();
        let mentions = store.u32s("pub.mentionText").unwrap();
        (0..mentions.len()).filter_map(|row| store.optional(mentions.at(row))).collect::<Vec<_>>().join("\n")
    }
}

#[test]
fn metadata_only_publication_keeps_questions_and_real_source_edits_invalidate_them() {
    let fixture = Fixture::new();
    let before = fs::read(format!("{}.help.bin", fixture.index)).unwrap();
    fixture.carry();
    assert!(fixture.publish().starts_with("questions: kept"));
    assert_eq!(fs::read(format!("{}.help.bin", fixture.index)).unwrap(), before);
    fs::write(Path::new(&fixture.root).join("src/index.ts"), "export const Replacement = 3;\n").unwrap();
    fixture.refresh();
    assert!(fixture.publish().starts_with("questions: published"));
    let before = fs::read(format!("{}.help.bin", fixture.index)).unwrap();
    let identity = crate::publication_identity::read(&fixture.index);
    assert!(crate::ready_index::readied(&fixture.index).unwrap());
    assert_eq!(crate::publication_identity::read(&fixture.index), identity);
    assert!(fixture.publish().starts_with("questions: kept"));
    assert_eq!(fs::read(format!("{}.help.bin", fixture.index)).unwrap(), before);
}

#[test]
fn metadata_only_publication_keeps_lexicon_but_package_inputs_and_source_edits_invalidate_it() {
    let fixture = Fixture::new();
    for args in [vec!["init", "-q"], vec!["add", "-A"]] {
        assert!(std::process::Command::new("git").args(args).current_dir(&fixture.root).output().unwrap().status.success());
    }
    let path = format!("{}.lexicon", fixture.index);
    let sites = format!("{}.sites", fixture.index);
    let refresh = || crate::dependency_lexicon::refresh(fixture.root.clone(), fixture.index.clone(), path.clone(), sites.clone(), Tsconfig::Off).unwrap();
    refresh();
    let before = [fs::read(&path).unwrap(), fs::read(&sites).unwrap()];
    fixture.carry();
    assert!(refresh().unchanged);
    assert_eq!([fs::read(&path).unwrap(), fs::read(&sites).unwrap()], before);
    fs::write(Path::new(&fixture.root).join("package.json"), r#"{"name":"@fixture/widget","exports":"./src/index.ts","dependencies":{"not-installed":"1"}}"#).unwrap();
    assert!(!refresh().unchanged);
    fs::write(Path::new(&fixture.root).join("src/index.ts"), "import value from 'not-installed'; export const Widget = value;\n").unwrap();
    fixture.refresh();
    assert!(!refresh().unchanged);
}

#[test]
fn preserved_source_identity_still_refreshes_edited_added_and_deleted_readmes() {
    let fixture = Fixture::new();
    fixture.carry();
    fs::write(Path::new(&fixture.root).join("README.md"), "The `Widget` has new documentation.\n").unwrap();
    assert!(fixture.publish().starts_with("questions: published"));
    assert_eq!(fixture.mention(), "The `Widget` has new documentation.");
    fs::write(Path::new(&fixture.root).join("src/README.md"), "A nearer `Widget` description.\n").unwrap();
    assert!(fixture.publish().starts_with("questions: published"));
    assert_eq!(fixture.mention(), "A nearer `Widget` description.");
    fs::remove_file(Path::new(&fixture.root).join("src/README.md")).unwrap();
    assert!(fixture.publish().starts_with("questions: published"));
    assert_eq!(fixture.mention(), "The `Widget` has new documentation.");
    fs::write(Path::new(&fixture.root).join("package.json"), r#"{"name":"@fixture/widget","exports":"./src/alternate.ts"}"#).unwrap();
    assert!(fixture.publish().starts_with("questions: published"));
}
