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
        let manifests = self.manifests();
        publish(&self.root, &self.index, timestamp(), &manifests, Tsconfig::Off).unwrap()
    }

    fn manifests(&self) -> Manifests {
        manifests::read(Path::new(&self.root), &disk_tree(self.root.clone(), vec![".".to_owned()])).unwrap()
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
    assert_eq!(head[crate::help_store::INDEX].as_deref(), Some(graph_digest(&fs::read(&fixture.index).unwrap()).as_str()), "the rebound head names the manifest it was rebound to");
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
    assert_eq!(head[crate::help_store::INDEX].as_deref(), Some(graph_digest(&fs::read(&fixture.index).unwrap()).as_str()), "reused answers still name the current physical source manifest");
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
    let before = fixture.manifests().digest;
    fs::create_dir_all(Path::new(&fixture.root).join("packages/private")).unwrap();
    fs::write(Path::new(&fixture.root).join("packages/private/package.json"), r#"{"name":"@fixture/private","private":true}"#).unwrap();
    let after = fixture.manifests();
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

/// Enough packages that one package's rows are a small share of them all.
const PACKAGES: usize = 200;

/// A workspace of `count` packages, each but the first importing the first, published once.
fn workspace(count: usize) -> Fixture {
    let temp = tempfile::tempdir().unwrap();
    let root = temp.path().join("project");
    fs::create_dir_all(&root).unwrap();
    fs::write(root.join("package.json"), r#"{"name":"fixture","private":true,"workspaces":["packages/*"]}"#).unwrap();
    for at in 0..count {
        let package = root.join(format!("packages/p{at}"));
        fs::create_dir_all(package.join("src")).unwrap();
        fs::write(package.join("package.json"), format!(r#"{{"name":"@fixture/p{at}","exports":"./src/index.ts"}}"#)).unwrap();
        let import = if at == 0 { String::new() } else { "import { shared } from '@fixture/p0';\n".to_owned() };
        fs::write(package.join("src/index.ts"), format!("{import}/** Reads the widget number {at}. */\nexport function widget{at}(): number {{ return {at}; }}\n/** Says the label {at}. */\nexport const label{at} = 'p{at}';\nexport const shared = {at};\n")).unwrap();
    }
    let root = fs::canonicalize(root).unwrap().to_string_lossy().into_owned();
    let index = temp.path().join("source.bin").to_string_lossy().into_owned();
    let fixture = Fixture { _temp: temp, root, index };
    fixture.refresh();
    assert!(fixture.publish().starts_with("questions: published"));
    fixture
}

#[test]
fn a_one_file_edit_leaves_the_base_rows_as_they_were() {
    use std::os::unix::fs::MetadataExt;
    let fixture = workspace(PACKAGES);
    let rows = fixture.rows_file();
    let before = (fs::metadata(&rows).unwrap().ino(), fs::read(&rows).unwrap());
    fs::write(Path::new(&fixture.root).join("packages/p7/src/index.ts"), "/** Reads the widget number seven. */\nexport function widget7(): number { return 7; }\nexport const shared = 7;\n").unwrap();
    fixture.refresh();

    assert!(fixture.publish().starts_with("questions: published"));

    assert_eq!(fixture.rows_file(), rows);
    assert_eq!((fs::metadata(&rows).unwrap().ino(), fs::read(&rows).unwrap()), before, "a one-file edit rewrote the base rows");
    let files = crate::help_store_files::StoreFiles::read(&format!("{}.help.bin", fixture.index)).unwrap();
    let layer = fs::metadata(files.layer().expect("the edit is a layer over the rows")).unwrap().len();
    assert!(layer * 10 < before.1.len() as u64, "a layer of {layer} bytes over rows of {}", before.1.len());
}

/// What the questions answer from the store published for `fixture`: the packages, each package's names, and the
/// symbols, uses and searches of `names`.
fn answers(fixture: &Fixture, names: &[&str]) -> Vec<String> {
    let index = Path::new(&fixture.index);
    let (_, _, mut rows) = crate::help_store_files::StoreFiles::opened(&format!("{}.help.bin", fixture.index)).unwrap();
    let chain = crate::cli::name_chain(index).unwrap();
    let mut said = vec![
        crate::help_package_answer::packages(&mut rows, &crate::help_page::Page { offset: 0, limit: 1000 }).unwrap(),
        crate::help_gaps_answer::gaps(&mut rows).unwrap(),
    ];
    for at in 0..PACKAGES {
        said.push(format!("{:?}", crate::help_package_answer::names(&mut rows, &format!("@fixture/p{at}"), None)));
    }
    let surface = crate::help_surface::Surface(Some(crate::help_surface::CLI));
    let owners = crate::package_owners::Ownership::indexed(&fixture.root, &fixture.index, chain.layers());
    let symbol = crate::help_symbol_answer::Asking { root: &fixture.root, owners: &owners, lexicon: index.parent().unwrap(), layers: chain.layers(), wanted: None, from: &[], limit: None, surface };
    for answer in crate::help_symbol_answer::exact_symbols(&symbol, &mut rows, names).unwrap() { said.push(answer.text) }
    for name in names {
        let asking = crate::help_uses_answer::Asking {
            root: &fixture.root, owners: &owners, layers: chain.layers(), name, wanted: None, from: None, file: None, consumer: None, limit: None, surface, listed: Default::default(), recordings: &Default::default(), unrun: Default::default(),
        };
        said.push(format!("{:?}", crate::help_uses_answer::uses(&asking, &mut rows)));
        said.push(format!("{:?}", crate::help_search_answer::search(&fixture.root, index, &mut rows, name, None, None)));
    }
    said
}

#[test]
fn a_name_question_over_a_folded_map_reads_no_manifest_and_looks_for_none() {
    let fixture = workspace(3);
    orient_map::carried(&disk_tree(fixture.root.clone(), vec![".".to_owned()]), &fixture.root, &fixture.index).unwrap().unwrap();
    let index = Path::new(&fixture.index);
    let (_, _, mut rows) = crate::help_store_files::StoreFiles::opened(&format!("{}.help.bin", fixture.index)).unwrap();
    let before = crate::package_owners::looked::at(&fixture.root);

    let chain = crate::cli::name_chain(index).unwrap();
    let owners = crate::package_owners::Ownership::indexed(&fixture.root, &fixture.index, chain.layers());
    let asking = crate::help_uses_answer::Asking {
        root: &fixture.root, owners: &owners, layers: chain.layers(), name: "shared", wanted: Some("@fixture/p0"), from: None, file: None, consumer: None, limit: None,
        surface: crate::help_surface::Surface(Some(crate::help_surface::CLI)), listed: Default::default(), recordings: &Default::default(), unrun: Default::default(),
    };
    let said = crate::help_uses_answer::uses(&asking, &mut rows).unwrap().unwrap();

    assert_eq!(crate::package_owners::looked::at(&fixture.root) - before, 0, "manifests read or looked for during one `uses` question");
    assert!(said.contains("@fixture/p1") && said.contains("@fixture/p2"), "{said}");

    let symbol = crate::help_symbol_answer::Asking {
        root: &fixture.root, owners: &owners, lexicon: index.parent().unwrap(), layers: chain.layers(), wanted: None, from: &[], limit: None, surface: asking.surface,
    };
    let said = crate::help_symbol_answer::exact_symbols(&symbol, &mut rows, &["widget1"]).unwrap().pop().unwrap().text;
    assert_eq!(crate::package_owners::looked::at(&fixture.root) - before, 0, "manifests read or looked for during a `symbol` question");
    assert!(said.contains("@fixture/p1"), "{said}");
}

/// The same checkout, its index and questions published cold beside another index.
fn cold(fixture: &Fixture) -> Fixture {
    let temp = tempfile::tempdir().unwrap();
    let index = temp.path().join("source.bin").to_string_lossy().into_owned();
    let cold = Fixture { _temp: temp, root: fixture.root.clone(), index };
    cold.refresh();
    assert!(cold.publish().starts_with("questions: published"));
    cold
}

#[test]
fn questions_over_a_layer_answer_as_a_cold_store_of_the_same_tree() {
    let fixture = workspace(PACKAGES);
    let names = ["widget7", "label7", "seven", "shared", "widget3", "label3", "widget12", "label12", "twelve", "widget0"];
    let edit = |at: &str, text: &str| fs::write(Path::new(&fixture.root).join(at), text).unwrap();
    edit("packages/p7/src/index.ts", "import { widget3 } from '@fixture/p3';\n/** Reads the widget number seven. */\nexport function widget7(): number { return widget3(); }\n/** Says seven. */\nexport const seven = 7;\nexport const shared = 7;\n");
    fixture.refresh();
    fixture.publish();
    assert!(crate::help_store_files::StoreFiles::read(&format!("{}.help.bin", fixture.index)).unwrap().layer().is_some());
    assert_eq!(answers(&fixture, &names), answers(&cold(&fixture), &names));

    // A second edit is a layer over the same rows, holding both.
    edit("packages/p12/src/index.ts", "import { shared, label3 } from '@fixture/p3';\n/** Says twelve. */\nexport const twelve = label3;\nexport { shared };\n");
    fs::remove_file(Path::new(&fixture.root).join("packages/p3/src/index.ts")).unwrap();
    edit("packages/p3/src/index.ts", "/** Reads the widget number three. */\nexport function widget3(): number { return 3; }\nexport const label3 = 'three';\nexport const shared = 3;\n");
    fixture.refresh();
    fixture.publish();
    assert!(crate::help_store_files::StoreFiles::read(&format!("{}.help.bin", fixture.index)).unwrap().layer().is_some());
    assert_eq!(answers(&fixture, &names), answers(&cold(&fixture), &names));

    // A package gone and one come are read whole: what the rows below answered for is another workspace.
    fs::remove_dir_all(Path::new(&fixture.root).join("packages/p20")).unwrap();
    fs::create_dir_all(Path::new(&fixture.root).join("packages/p00/src")).unwrap();
    edit("packages/p00/package.json", r#"{"name":"@fixture/p00","exports":"./src/index.ts"}"#);
    edit("packages/p00/src/index.ts", "import { seven } from '@fixture/p7';\n/** Reads the widget number twenty. */\nexport function widget20(): number { return seven; }\n");
    fixture.refresh();
    let said = fixture.publish();
    assert!(said.contains("read whole: what a package's manifest offers changed, or a package was added, removed or moved"), "{said}");
    assert!(crate::help_store_files::StoreFiles::read(&format!("{}.help.bin", fixture.index)).unwrap().layer().is_none());
    let names = ["widget20", "seven", "label20", "shared"];
    assert_eq!(answers(&fixture, &names), answers(&cold(&fixture), &names));
}

#[test]
fn a_store_that_cannot_be_read_is_replaced_and_the_line_says_so() {
    let fixture = workspace(PACKAGES);
    let at = format!("{}.help.bin", fixture.index);
    let spoil: [&dyn Fn(); 2] = [&|| fs::remove_dir_all(format!("{at}.segments")).unwrap(), &|| fs::write(&at, "junk").unwrap()];
    for (round, spoil) in spoil.iter().enumerate() {
        fs::write(Path::new(&fixture.root).join("packages/p7/src/index.ts"), format!("export const round{round} = 7;\n")).unwrap();
        fixture.refresh();
        spoil();
        let said = fixture.publish();
        assert!(said.contains("(read whole: the questions there cannot be read"), "{said}");
    }
    // None there at all is a first publish, which replaces nothing.
    fs::remove_file(&at).unwrap();
    let said = fixture.publish();
    assert!(!said.contains("read whole"), "{said}");
}

#[test]
fn a_layer_past_its_share_folds_into_cold_rows_and_an_unchanged_tree_keeps_it() {
    let fixture = workspace(PACKAGES);
    let edit = |at: usize| fs::write(Path::new(&fixture.root).join(format!("packages/p{at}/src/index.ts")), format!("/** Says {at} again. */\nexport const again{at} = {at};\n")).unwrap();
    edit(5);
    fixture.refresh();
    fixture.publish();
    let files = || crate::help_store_files::StoreFiles::read(&format!("{}.help.bin", fixture.index)).unwrap();
    assert!(files().layer().is_some());
    fixture.refresh();
    assert!(fixture.publish().starts_with("questions: kept"), "an unchanged tree wrote the questions again");

    let rows = fixture.rows_file();
    (10..10 + PACKAGES / 5).for_each(edit);
    fixture.refresh();
    fixture.publish();
    assert!(files().layer().is_none(), "a layer past its share was kept");
    assert_ne!(fixture.rows_file(), rows);
    let names = ["again5", "again10", "widget10", "shared", "widget50"];
    assert_eq!(answers(&fixture, &names), answers(&cold(&fixture), &names));
}

#[test]
fn a_store_whose_layer_cannot_be_read_still_names_its_segments_to_a_writer() {
    let fixture = workspace(PACKAGES);
    fs::write(Path::new(&fixture.root).join("packages/p5/src/index.ts"), "export const five = 5;\n").unwrap();
    fixture.refresh();
    fixture.publish();
    let at = format!("{}.help.bin", fixture.index);
    let layer = crate::help_store_files::StoreFiles::read(&at).unwrap().layer().expect("the edit is a layer");
    let length = fs::metadata(&layer).unwrap().len() as usize;
    fs::write(&layer, vec![0u8; length]).unwrap();

    let files = crate::help_store_files::StoreFiles::read(&at).expect("a writer reads the manifest without merging the rows");

    assert_eq!(files.layer(), Some(layer));
    assert!(crate::help_store_files::StoreFiles::opened(&at).is_err(), "a reader answered from a layer it could not read");
}

#[test]
fn manifests_the_native_index_refuses_hand_the_command_back_before_anything_is_reserved() {
    let root = crate::git_fixture::repository("index-refused-manifests", &[
        ("variance.config.json", br#"{ "cacheRoot": ".cache" }"#),
        ("package.json", br#"{ "name": "@fx/a", "exports": { "./*": "./src/*.ts" } }"#),
        ("src/a.ts", b"export {};\n"),
    ]);
    let root = fs::canonicalize(root).unwrap();

    let entered = entry(&root, Asked::Wait, true, &mut |_| {});

    let mut left = Vec::new();
    let mut dirs = vec![root.join(".cache")];
    while let Some(dir) = dirs.pop() {
        for entry in fs::read_dir(&dir).into_iter().flatten().flatten() {
            if entry.path().is_dir() { dirs.push(entry.path()) } else { left.push(entry.path()) }
        }
    }
    let _ = fs::remove_dir_all(&root);
    assert!(entered.is_none());
    assert!(!left.iter().any(|path| path.to_string_lossy().contains(".follow-ups")), "{left:?}");
}

#[test]
fn a_launcher_lists_again_where_another_writer_published_the_index_while_it_waited() {
    let root = crate::git_fixture::repository("index-published-while-waiting", &[
        ("package.json", br#"{ "name": "fx", "private": true, "workspaces": ["packages/*"] }"#),
        ("packages/a/package.json", br#"{ "name": "@fx/a", "exports": "./src/a.ts" }"#),
        ("packages/a/src/a.ts", b"export {};\n"),
    ]);
    let at = tempfile::tempdir().unwrap();
    let (root_text, index) = (root.to_str().unwrap().to_owned(), at.path().join("source-index.bin").to_str().unwrap().to_owned());
    let names = |listing: &Listing| listing.manifests.members.iter().map(|(name, _)| name.clone()).collect::<Vec<_>>();
    let listing = Listing::of(&root, &index, None).unwrap();

    // Another writer adds a member and publishes the index while this launcher waits.
    crate::git_fixture::write(&root, "packages/b/package.json", br#"{ "name": "@fx/b", "exports": "./src/b.ts" }"#);
    crate::git_fixture::write(&root, "packages/b/src/b.ts", b"export {};\n");
    crate::git_fixture::commit(&root);
    let tree = crate::change_tree::change_tree(root_text.clone(), index.clone(), vec![".".to_owned()]).unwrap();
    source::refresh(&tree, &root_text, &index, &Tsconfig::Off, true, None).unwrap().unwrap();
    let waited = names(&listing);
    let current = listing.current(&root, &index).unwrap();

    let _ = fs::remove_dir_all(&root);
    assert_eq!(waited, ["@fx/a"]);
    assert_eq!(names(&current), ["@fx/a", "@fx/b"]);
}

#[path = "help_update_tests.rs"]
mod help_update;
