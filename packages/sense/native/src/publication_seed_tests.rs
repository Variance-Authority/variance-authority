//! A seed takes each publication whole from beside the index it stood on, as its owner names its files,
//! and never over one of this checkout's.

use std::fs;
use std::path::Path;

use super::seeded;
use crate::orient_map_head::Head;

/// A code map's head that names a state when `state`, and a basis when `basis`.
fn head(state: bool, basis: bool) -> Vec<u8> {
    let stamp = |named: bool| named.then(|| "stamp".to_owned());
    serde_json::to_vec(&Head {
        format: crate::orient_map::FORMAT, index: "index".to_owned(), folded: "stamp".to_owned(), shipped: "stamp".to_owned(),
        state: stamp(state), basis: stamp(basis), content: None, workspaces: false, unmarked: false, made: None, unmade: None,
    }).unwrap()
}

/// How the fold a basis names read git's attribute settings, beside those git in the checkout reads.
#[derive(Clone, Copy)]
enum Settings { Alike, Otherwise, Unnoted }

/// A code map's basis, stamped as `head` names it, folded under the files git reads attributes from in `checkout`
/// when `alike`, and under another file when not, and under `settings`.
fn basis(checkout: &Path, alike: bool, settings: Settings) -> Vec<u8> {
    let (here, _) = crate::orient_map_inputs::Attributes::of(checkout, &checkout.to_string_lossy()).unwrap();
    let attributes = match alike {
        true => here.sources,
        false => vec!["elsewhere".to_owned()],
    };
    let mut noted = here.settings;
    let settings = match settings {
        Settings::Alike => Some(noted),
        Settings::Otherwise => {
            noted.retain(|(key, _)| key != "core.ignorecase");
            noted.push(("core.ignorecase".to_owned(), Some("elsewhere".to_owned())));
            Some(noted)
        }
        Settings::Unnoted => None,
    };
    let inputs = crate::orient_map_inputs::Inputs {
        env: String::new(), tsconfig: String::new(), entrypoints: Vec::new(), disk: Vec::new(), attributes, settings, packages: Some(Vec::new()),
    };
    let basis = crate::orient_map_head::Basis {
        index: String::new(), inputs: Some(inputs), manifests: None, tracked: None, unlisted: Vec::new(), base: None, rows: Vec::new(),
    };
    crate::orient_map_head::payload(None, "stamp", &basis).unwrap()
}

fn names(directory: &Path) -> Vec<String> {
    let mut names: Vec<String> = fs::read_dir(directory).unwrap().map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned()).collect();
    names.sort();
    names
}

/// A donor's directory and a checkout's, which git lists.
fn layers() -> (tempfile::TempDir, std::path::PathBuf, std::path::PathBuf) {
    let directory = tempfile::tempdir().unwrap();
    let (donor, here) = (directory.path().join("donor"), directory.path().join("here"));
    fs::create_dir_all(&donor).unwrap();
    fs::create_dir_all(&here).unwrap();
    assert!(std::process::Command::new("git").arg("-C").arg(&here).args(["init", "-q"]).status().unwrap().success());
    (directory, donor, here)
}

fn seed(donor: &Path, here: &Path) {
    seeded(&donor.join("index").to_string_lossy(), &here.join("index").to_string_lossy(), &here.to_string_lossy());
}

/// The names in `here` but git's own directory.
fn placed(here: &Path) -> Vec<String> {
    names(here).into_iter().filter(|name| name != ".git").collect()
}

#[test]
fn a_checkout_with_no_publications_takes_each_whole_from_beside_the_index_it_stood_on() {
    let (_directory, donor, here) = layers();
    for name in ["index.map", "index.map.state", "index.shipped", "dependency-lexicon.bin", "dependency-lexicon.sites.bin"] {
        fs::write(donor.join(name), name).unwrap();
    }
    fs::write(donor.join("index.map.basis"), basis(&here, true, Settings::Alike)).unwrap();
    fs::write(donor.join("index.map.head"), head(true, true)).unwrap();

    seed(&donor, &here);

    let mut every = names(&donor);
    every.push(".git".to_owned());
    every.sort();
    assert_eq!(names(&here), every, "every file, and no temporary left behind");
    assert_eq!(fs::read(here.join("index.map.head")).unwrap(), head(true, true));
    assert_eq!(fs::read_to_string(here.join("dependency-lexicon.bin")).unwrap(), "dependency-lexicon.bin");
}

#[test]
fn a_map_whose_head_names_no_state_is_taken_without_it() {
    let (_directory, donor, here) = layers();
    for name in ["index.map", "index.shipped", "index.map.state"] { fs::write(donor.join(name), name).unwrap(); }
    fs::write(donor.join("index.map.basis"), basis(&here, true, Settings::Alike)).unwrap();
    fs::write(donor.join("index.map.head"), head(false, true)).unwrap();

    seed(&donor, &here);

    assert_eq!(placed(&here), ["index.lock", "index.map", "index.map.basis", "index.map.head", "index.shipped"], "a state the head does not name is not the map's");
}

#[test]
fn a_map_no_checkout_can_keep_here_is_not_taken() {
    for (named, alike, settings, why) in [
        (false, true, Settings::Alike, "a head that names no basis names nothing a keep compares"),
        (true, false, Settings::Alike, "git here reads attributes from other files"),
        (true, true, Settings::Otherwise, "git here matches attributes under another setting"),
        (true, true, Settings::Unnoted, "a fold that noted no settings says nothing of the ones here"),
    ] {
        let (_directory, donor, here) = layers();
        for name in ["index.map", "index.shipped"] { fs::write(donor.join(name), name).unwrap(); }
        fs::write(donor.join("index.map.basis"), basis(&here, alike, settings)).unwrap();
        fs::write(donor.join("index.map.head"), head(false, named)).unwrap();

        seed(&donor, &here);

        assert_eq!(placed(&here), ["index.lock"], "{why}");
    }
}

#[test]
fn a_donor_with_nothing_published_beside_it_is_left_as_it_was() {
    let (_directory, donor, here) = layers();
    fs::write(donor.join("index"), "manifest").unwrap();

    seed(&donor, &here);

    assert_eq!(names(&donor), ["index"], "no lock is made beside an index another process removes once read");
    assert_eq!(placed(&here), Vec::<String>::new());
}


#[test]
fn a_publication_this_checkout_holds_any_of_is_left_as_it_is() {
    let (_directory, donor, here) = layers();
    for name in ["index.map", "index.map.basis", "index.map.state", "index.shipped", "dependency-lexicon.bin"] {
        fs::write(donor.join(name), "donor").unwrap();
    }
    fs::write(donor.join("index.map.head"), head(true, true)).unwrap();
    fs::write(here.join("index.map.head"), "own").unwrap();
    fs::write(here.join("index.map.basis.keep"), "").unwrap();

    seed(&donor, &here);

    assert_eq!(fs::read_to_string(here.join("index.map.head")).unwrap(), "own");
    assert!(!here.join("index.map").exists(), "a publication is never taken in part");
    assert!(!here.join("dependency-lexicon.bin").exists(), "a publication missing a file beside the other index is not taken");
    assert_eq!(placed(&here), ["index.lock", "index.map.basis.keep", "index.map.head"], "a failed copy takes back only what it placed");
}

/// What a writer of the index at `index` does, as each publication's writer does it: writes `files` under the
/// index's lock. Unless it is to `wait` for that lock, `false` when another holds it, and nothing is written.
fn published(index: &Path, files: &[(&Path, &str)], wait: bool) -> bool {
    let lock = fs::File::options().create(true).truncate(false).write(true).open(super::named(index, ".lock")).unwrap();
    match if wait { lock.lock().map_err(fs::TryLockError::Error) } else { lock.try_lock() } {
        Ok(()) => {}
        Err(fs::TryLockError::WouldBlock) => return false,
        Err(fs::TryLockError::Error(error)) => panic!("{error}"),
    }
    for (file, text) in files { fs::write(file, text).unwrap(); }
    true
}

/// Runs `writer` the first time a seed is about to copy a file named `name` into place.
fn before(name: impl Into<String>, mut writer: impl FnMut() + 'static) {
    let (name, mut ran) = (name.into(), false);
    super::INSTALLING.with(|hook| *hook.borrow_mut() = Some(Box::new(move |to: &Path| {
        if !ran && to.file_name().is_some_and(|file| *file == *name) { ran = true; writer() }
    })));
}

fn lexicon(directory: &Path) -> (std::path::PathBuf, std::path::PathBuf) {
    (directory.join("dependency-lexicon.sites.bin"), directory.join("dependency-lexicon.bin"))
}

fn read(file: &Path) -> Option<String> {
    fs::read_to_string(file).ok()
}

#[test]
fn a_lexicon_its_donor_republishes_while_it_is_taken_is_one_generation() {
    let (_directory, donor, here) = layers();
    let (sites, catalogue) = lexicon(&donor);
    fs::write(&sites, "old sites").unwrap();
    fs::write(&catalogue, "old catalogue").unwrap();
    let index = donor.join("index");
    // Between the seed's copy of the sites and its copy of the catalogue.
    before("dependency-lexicon.bin", move || { published(&index, &[(&catalogue, "new catalogue"), (&sites, "new sites")], false); });

    seed(&donor, &here);

    let (sites, catalogue) = lexicon(&here);
    let taken = (read(&sites), read(&catalogue));
    let generation = |text: &Option<String>| text.as_deref().and_then(|text| text.split(' ').next()).map(str::to_owned);
    assert_eq!(generation(&taken.0), generation(&taken.1), "the sites and the catalogue of one donor generation, or neither: {taken:?}");
}

#[test]
fn a_lexicon_another_writer_publishes_here_while_the_seed_runs_is_never_replaced() {
    let (_directory, donor, here) = layers();
    let (sites, catalogue) = lexicon(&donor);
    fs::write(&sites, "donor sites").unwrap();
    fs::write(&catalogue, "donor catalogue").unwrap();
    let (own_sites, own_catalogue) = lexicon(&here);
    let index = here.join("index");
    let write = { let (own_sites, own_catalogue) = (own_sites.clone(), own_catalogue.clone());
        move |wait| published(&index, &[(&own_catalogue, "own catalogue"), (&own_sites, "own sites")], wait) };
    let waited = std::rc::Rc::new(std::cell::Cell::new(false));
    // After the seed found this checkout without a lexicon, before it places the first file.
    before("dependency-lexicon.sites.bin", { let (waited, write) = (waited.clone(), write.clone()); move || waited.set(!write(false)) });

    seed(&donor, &here);
    // A writer the seed kept waiting publishes once it is let in.
    if waited.get() { write(true); }

    assert_eq!((read(&own_sites), read(&own_catalogue)), (Some("own sites".to_owned()), Some("own catalogue".to_owned())),
        "what another writer published stands");
}

/// The digest of the package manifests every questions store here was published over, and the publisher passes.
const PACKAGES: &str = "packages";

/// A questions store answered for the checkout at `root`, over the tree named `graph`, built from the source index
/// whose manifest is `manifest`, over the package manifests `packages` and the files `inputs` names: its rows and
/// its head.
fn questions(root: &Path, graph: &str, manifest: &str, inputs: &[crate::publication_inputs::Input], packages: &str) -> (Vec<u8>, Vec<u8>) {
    let root = fs::canonicalize(root).unwrap().to_string_lossy().into_owned();
    let meta = crate::help_store::StoreMeta {
        root: root.clone(), graph_root: root, graph_digest: graph.to_owned(), generated_at: "then".to_owned(),
        read_started_at: "then".to_owned(), index_digest: Some(crate::help_store::graph_digest(manifest.as_bytes())),
        packages_digest: Some(packages.to_owned()),
    };
    let packages: Vec<crate::help_store::PackageRef> = Vec::new();
    let input = crate::help_store::StoreRef { packages: &packages, deep: [Vec::new(), Vec::new(), Vec::new()], unreadable: &[] };
    let source = crate::index_chain::content_identity(manifest.as_bytes()).unwrap();
    let (rows, head, _) = crate::help_store::encode(&input, &[], Some(&meta), None, Some(inputs), Some(&source), Vec::new());
    (rows, head)
}

/// `store` published as the questions beside the index in `directory`.
fn publish(directory: &Path, (rows, head): (Vec<u8>, Vec<u8>)) {
    crate::help_store_files::published(&directory.join("index.help.bin").to_string_lossy(), &rows, &head).unwrap();
}

/// The questions' files beside the index in `directory`: their rows' and their head's.
fn files(directory: &Path) -> crate::help_store_files::StoreFiles {
    crate::help_store_files::StoreFiles::read(&directory.join("index.help.bin").to_string_lossy()).unwrap()
}

/// A source tree of one file, and the digest a store names it by.
fn tree() -> (Vec<u8>, String) {
    use crate::segment::{encode_as, u32s, u8s, Collected, Strings};
    let mut names = Collected::default();
    names.extend(["a.ts"]);
    let mut names = Strings::of(names);
    let ids = vec![names.id("a.ts")];
    let [blob, off] = names.columns();
    let bytes = encode_as(crate::source_tree::FORMAT, crate::source_tree::VERSION, vec![
        blob, off, u32s("files.path", ids), u32s("files.unknown", vec![u32::MAX]),
        u32s("edges.offset", vec![0; 2]), u32s("edges.target", vec![]), u8s("edges.kind", vec![]),
    ]);
    let digest = crate::help_store::graph_digest(&bytes);
    (bytes, digest)
}

/// What the questions' publisher keeps for the checkout `here`, whose index's manifest is `manifest`, when it reads
/// the package manifests there as `packages`: the generation it keeps, or nothing, when it publishes again.
fn kept(here: &Path, manifest: &str, packages: &str) -> Option<String> {
    let root = fs::canonicalize(here).unwrap().to_string_lossy().into_owned();
    let index = here.join("index").to_string_lossy().into_owned();
    let source = crate::index_chain::content_identity(manifest.as_bytes()).unwrap();
    crate::help_publication_reuse::kept(&root, &root, &index, &index, &crate::help_store::graph_digest(manifest.as_bytes()), &source, packages)
        .map(|(generation, _)| generation)
}

/// A donor holding a questions store over its README, and a checkout whose index names the same source facts.
fn donated(readme: &str) -> (tempfile::TempDir, std::path::PathBuf, std::path::PathBuf, String) {
    let (directory, donor, here) = layers();
    fs::write(here.join("index"), "manifest").unwrap();
    fs::write(donor.join("README.md"), "donor readme").unwrap();
    fs::write(here.join("README.md"), readme).unwrap();
    let read = crate::publication_inputs::Input { path: "README.md".to_owned(), state: crate::publication_inputs::read(&donor.join("README.md")).unwrap().1 };
    let (tree, graph) = tree();
    publish(&donor, questions(&donor, &graph, "manifest", &[read], PACKAGES));
    fs::write(donor.join(format!("index.help-tree.{graph}.bin")), tree).unwrap();
    (directory, donor, here, graph)
}

#[test]
fn a_questions_store_is_this_checkouts_only_once_the_publishers_keep_would_keep_it_here() {
    for (readme, packages, why) in [
        ("edited readme", PACKAGES, "the README the store read differs here"),
        ("donor readme", "other packages", "the package manifests here are not the ones the store was published over"),
    ] {
        let (_directory, donor, here, _) = donated(readme);

        seed(&donor, &here);

        assert!(!here.join("index.help.bin").exists(), "a reader takes a store beside the index as this checkout's answer, yet {why}");
        assert_eq!(kept(&here, "manifest", packages), None, "{why}");
        assert!(!here.join("index.help.bin").exists(), "{why}, so the publisher makes the store here");
    }
}

#[test]
fn a_questions_store_the_publishers_keep_would_keep_here_is_kept_rerooted_with_the_tree_it_names() {
    let (_directory, donor, here, graph) = donated("donor readme");
    let tree = format!("index.help-tree.{graph}.bin");

    seed(&donor, &here);

    assert!(!here.join("index.help.bin").exists(), "no reader opens a store before the publisher's keep");
    assert!(kept(&here, "manifest", PACKAGES).is_some(), "the README reads the same here, and the package manifests are the same");
    let read = crate::publication_inputs::Input { path: "README.md".to_owned(), state: crate::publication_inputs::read(&donor.join("README.md")).unwrap().1 };
    let (rows, head) = questions(&here, &graph, "manifest", &[read], PACKAGES);
    assert_eq!((fs::read(files(&here).rows()).unwrap(), fs::read(files(&here).head()).unwrap()), (rows, head));
    use std::os::unix::fs::MetadataExt;
    let inode = |file: String| fs::metadata(file).unwrap().ino();
    assert_eq!(inode(files(&here).rows()), inode(files(&donor).rows()), "the rows are the donor's file: only the head names a checkout");
    assert_eq!(fs::read(here.join(&tree)).unwrap(), fs::read(donor.join(&tree)).unwrap());
    assert_eq!(placed(&here), ["README.md", "index", tree.as_str(), "index.help.bin", "index.help.bin.lock", "index.help.bin.segments", "index.lock"], "no temporary left behind");
    assert_eq!(names(&here.join("index.help.bin.segments")).len(), 2, "the store's rows and its head, and nothing the seed left");
}

#[test]
fn a_questions_store_a_writer_outside_the_lock_publishes_while_the_seed_runs_is_never_replaced() {
    let (_directory, donor, here, graph) = donated("donor readme");
    let own = here.join("index.help.bin");
    // The questions' writer takes no index lock: it publishes after the seed found no store here, before the store lands.
    before(&format!("index.help-tree.{graph}.bin"), { let own = own.clone(); move || fs::write(&own, "own store").unwrap() });

    seed(&donor, &here);
    kept(&here, "manifest", PACKAGES);

    assert_eq!(read(&own).as_deref(), Some("own store"), "what another writer published stands");
    let tree = format!("index.help-tree.{graph}.bin");
    assert_eq!(placed(&here), ["README.md", "index", tree.as_str(), "index.help.bin", "index.help.bin.lock", "index.lock"], "no temporary left behind");
}

#[test]
fn a_questions_store_built_from_other_source_than_this_index_holds_is_not_taken() {
    let (_directory, donor, here) = layers();
    // The checkout read edits past the index it stood on: its index names other source facts than the store was built from.
    fs::write(here.join("index"), "edited manifest").unwrap();
    publish(&donor, questions(&donor, "graph", "donor manifest", &[], PACKAGES));
    fs::write(donor.join("index.help-tree.graph.bin"), "donor tree").unwrap();

    seed(&donor, &here);

    assert_eq!(placed(&here), ["index", "index.lock"], "a store published here is read as this checkout's answer, so the publisher makes it");
}
