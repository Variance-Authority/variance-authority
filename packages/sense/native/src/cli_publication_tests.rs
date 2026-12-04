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
        let chain = crate::index_chain::read_chain(&self.index).unwrap().unwrap();
        let layer = crate::compact::Layer::open(chain.segments.last().unwrap()).unwrap();
        let config = layer.config.unwrap();
        let empty = crate::generation::encode_generation::<crate::read::Read>(&crate::generation::Generation {
            config: Some(config), directories: &[], parses: &[], records: &[], deleted: crate::generation::Deleted::default(),
        });
        let kept: Vec<_> = refs.into_iter().map(|reference| crate::log::LogSegment { digest: reference.digest, length: reference.length as i64 }).collect();
        assert!(crate::log::written_same_content(&self.index, &before, &kept, &[&empty], &[], working + 1).unwrap());
    }

    fn mention(&self) -> String {
        let bytes = fs::read(self.rows_file()).unwrap();
        let store = crate::stored::Stored::open_as(&bytes, crate::help_store::FORMAT, crate::help_store::VERSION).unwrap();
        let mentions = store.u32s("pub.mentionText").unwrap();
        (0..mentions.len()).filter_map(|row| store.optional(mentions.at(row))).collect::<Vec<_>>().join("\n")
    }

    /// The columns that answer questions: not the `publication.` columns a
    /// keep is checked by.
    fn body(&self) -> std::collections::BTreeMap<String, Vec<u8>> {
        let bytes = fs::read(self.rows_file()).unwrap();
        let store = crate::stored::Stored::open_as(&bytes, crate::help_store::FORMAT, crate::help_store::VERSION).unwrap();
        let answers = |name: &str| !name.starts_with("publication.");
        store.columns().into_iter().filter(|(name, _, _)| answers(name)).map(|(name, _, bytes)| (name.to_owned(), bytes.to_vec())).collect()
    }

    /// The file the questions' rows are read from.
    fn rows_file(&self) -> String {
        crate::help_store_files::StoreFiles::read(&format!("{}.help.bin", self.index)).unwrap().rows()
    }

    /// The file the questions' head is read from.
    fn head_file(&self) -> String {
        crate::help_store_files::StoreFiles::read(&format!("{}.help.bin", self.index)).unwrap().head()
    }

    /// The source tree the questions' head names.
    fn tree(&self) -> Vec<u8> {
        let head = read_head(&mut File::open(self.head_file()).unwrap()).unwrap();
        fs::read(format!("{}.help-tree.{}.bin", self.index, head[2].as_deref().unwrap())).unwrap()
    }
}

#[test]
fn questions_kept_over_a_metadata_refresh_answer_what_a_fresh_publish_answers() {
    let fixture = Fixture::new();
    fixture.carry();
    assert!(fixture.publish().starts_with("questions: kept"));
    let kept = (fixture.body(), fixture.tree());
    fs::remove_file(format!("{}.help.bin", fixture.index)).unwrap();

    assert!(fixture.publish().starts_with("questions: published"));

    assert_eq!((fixture.body(), fixture.tree()), kept);
}

#[test]
fn a_rebind_writes_the_head_and_leaves_the_rows_file_as_it_was() {
    use std::os::unix::fs::MetadataExt;
    let fixture = Fixture::new();
    let rows = fixture.rows_file();
    let before = (fs::metadata(&rows).unwrap().ino(), fs::read(&rows).unwrap());
    fixture.carry();
    assert!(fixture.publish().starts_with("questions: kept"));
    let head = read_head(&mut File::open(fixture.head_file()).unwrap()).unwrap();
    assert_eq!(head[7].as_deref(), Some(graph_digest(&fs::read(&fixture.index).unwrap()).as_str()), "the rebound head names the manifest it was rebound to");
    assert_eq!(fixture.rows_file(), rows);
    assert_eq!((fs::metadata(&rows).unwrap().ino(), fs::read(&rows).unwrap()), before, "a rebind rewrote the rows");
}

#[test]
fn metadata_only_publication_from_a_legacy_manifest_keeps_questions_and_real_source_edits_invalidate_them() {
    let fixture = Fixture::new();
    let legacy = fs::read(&fixture.index).unwrap();
    assert!(serde_json::from_slice::<serde_json::Value>(&legacy[12..]).unwrap().get("content").is_none());
    assert_eq!(crate::index_chain::content_identity(&legacy), Some(graph_digest(&legacy)), "legacy manifests already identify published answers by their bytes");
    let before = fixture.body();
    fixture.carry();
    assert!(fixture.publish().starts_with("questions: kept"));
    let head = read_head(&mut File::open(fixture.head_file()).unwrap()).unwrap();
    assert_eq!(head[7].as_deref(), Some(graph_digest(&fs::read(&fixture.index).unwrap()).as_str()), "reused answers still name the current physical source manifest");
    assert_eq!(fixture.body(), before);
    fs::write(Path::new(&fixture.root).join("src/index.ts"), "export const Replacement = 3;\n").unwrap();
    fixture.refresh();
    assert!(fixture.publish().starts_with("questions: published"));
    let before = fixture.body();
    let identity = crate::index_chain::source_identity(&fixture.index);
    assert!(crate::ready_index::readied(&fixture.index).unwrap());
    assert_eq!(crate::index_chain::source_identity(&fixture.index), identity);
    assert!(fixture.publish().starts_with("questions: kept"));
    assert_eq!(fixture.body(), before);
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
    assert!(refresh().outcome == "unchanged");
    assert_eq!([fs::read(&path).unwrap(), fs::read(&sites).unwrap()], before);
    fs::create_dir_all(Path::new(&fixture.root).join("added")).unwrap();
    fs::write(Path::new(&fixture.root).join("added/package.json"), r#"{"name":"new-internal-package"}"#).unwrap();
    assert!(std::process::Command::new("git").args(["add", "added/package.json"]).current_dir(&fixture.root).output().unwrap().status.success());
    assert!(refresh().outcome != "unchanged", "a newly tracked manifest changes the inventory without changing old file stamps");
    fs::write(Path::new(&fixture.root).join("package.json"), r#"{"name":"@fixture/widget","exports":"./src/index.ts","dependencies":{"not-installed":"1"}}"#).unwrap();
    assert!(refresh().outcome != "unchanged");
    fs::write(Path::new(&fixture.root).join("src/index.ts"), "import value from 'not-installed'; export const Widget = value;\n").unwrap();
    fixture.refresh();
    assert!(refresh().outcome != "unchanged");
}

#[test]
fn publication_input_identity_includes_private_target_sets() {
    let fixture = Fixture::new();
    fs::write(Path::new(&fixture.root).join("package.json"), r#"{"name":"@fixture/widget","exports":"./src/index.ts","workspaces":["packages/*"]}"#).unwrap();
    fixture.publish();
    let before = manifests::read(Path::new(&fixture.root)).unwrap().digest;
    fs::create_dir_all(Path::new(&fixture.root).join("packages/private")).unwrap();
    fs::write(Path::new(&fixture.root).join("packages/private/package.json"), r#"{"name":"@fixture/private","private":true}"#).unwrap();
    let after = manifests::read(Path::new(&fixture.root)).unwrap();
    assert!(after.targets[1].iter().any(|name| name == "@fixture/private"));
    assert_ne!(before, after.digest, "unentered private targets are inputs even when public offerings stay the same");
    assert!(fixture.publish().starts_with("questions: published"));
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

#[test]
fn a_readme_touched_with_its_bytes_unchanged_keeps_the_questions() {
    let fixture = Fixture::new();
    let readme = Path::new(&fixture.root).join("README.md");
    let stamp = crate::file_stamp::stamp(&readme);
    let later = fs::metadata(&readme).unwrap().modified().unwrap() + std::time::Duration::from_secs(60);
    File::options().write(true).open(&readme).unwrap().set_modified(later).unwrap();
    assert_ne!(crate::file_stamp::stamp(&readme), stamp);
    fixture.carry();

    assert!(fixture.publish().starts_with("questions: kept"));
}

#[test]
fn a_readme_no_asked_file_reads_edited_keeps_the_questions() {
    let fixture = Fixture::new();
    fs::write(Path::new(&fixture.root).join("src/README.md"), "A nearer `Widget` description.\n").unwrap();
    assert!(fixture.publish().starts_with("questions: published"));
    // The root's README is looked for above `src/index.ts`, and the nearer one is read.
    fs::write(Path::new(&fixture.root).join("README.md"), "The `Widget` is described nearer to it.\n").unwrap();

    assert!(fixture.publish().starts_with("questions: kept"));
    assert_eq!(fixture.mention(), "A nearer `Widget` description.");
}
