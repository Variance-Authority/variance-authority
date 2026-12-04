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

/// A code map's basis, stamped as `head` names it, folded under the files git reads attributes from in `checkout`
/// when `alike`, and under another file when not.
fn basis(checkout: &Path, alike: bool) -> Vec<u8> {
    let attributes = match alike {
        true => crate::held_listing::attribute_sources(checkout, &crate::held_listing::attribute_inputs(&checkout.to_string_lossy()).unwrap()),
        false => vec!["elsewhere".to_owned()],
    };
    let inputs = crate::orient_map::Inputs { env: String::new(), tsconfig: String::new(), disk: Vec::new(), listed: Vec::new(), attributes };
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
    fs::write(donor.join("index.map.basis"), basis(&here, true)).unwrap();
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
    fs::write(donor.join("index.map.basis"), basis(&here, true)).unwrap();
    fs::write(donor.join("index.map.head"), head(false, true)).unwrap();

    seed(&donor, &here);

    assert_eq!(placed(&here), ["index.lock", "index.map", "index.map.basis", "index.map.head", "index.shipped"], "a state the head does not name is not the map's");
}

#[test]
fn a_map_no_checkout_can_keep_here_is_not_taken() {
    for (named, alike, why) in [(false, true, "a head that names no basis names nothing a keep compares"), (true, false, "git here reads attributes from other files")] {
        let (_directory, donor, here) = layers();
        for name in ["index.map", "index.shipped"] { fs::write(donor.join(name), name).unwrap(); }
        fs::write(donor.join("index.map.basis"), basis(&here, alike)).unwrap();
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
fn before(name: &'static str, mut writer: impl FnMut() + 'static) {
    let mut ran = false;
    super::INSTALLING.with(|hook| *hook.borrow_mut() = Some(Box::new(move |to: &Path| {
        if !ran && to.file_name().is_some_and(|file| file == name) { ran = true; writer() }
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

/// A questions store answered for the checkout at `root`, over the tree named `graph`, built from the source index
/// whose manifest is `manifest`.
fn questions(root: &Path, graph: &str, manifest: &str) -> Vec<u8> {
    let root = fs::canonicalize(root).unwrap().to_string_lossy().into_owned();
    let meta = crate::help_store::StoreMeta {
        root: root.clone(), graph_root: root, graph_digest: graph.to_owned(), generated_at: "then".to_owned(),
        read_started_at: "then".to_owned(), index_digest: None, packages_digest: None,
    };
    let packages: Vec<crate::help_store::PackageRef> = Vec::new();
    let input = crate::help_store::StoreRef { packages: &packages, deep: [Vec::new(), Vec::new(), Vec::new()], unreadable: &[] };
    let source = crate::index_chain::content_identity(manifest.as_bytes()).unwrap();
    crate::help_store::encode(&input, &[], Some(&meta), None, Some(&[]), Some(&source)).0
}

#[test]
fn a_questions_store_is_taken_rerooted_with_the_tree_it_names() {
    let (_directory, donor, here) = layers();
    fs::write(here.join("index"), "manifest").unwrap();
    fs::write(donor.join("index.help.bin"), questions(&donor, "graph", "manifest")).unwrap();
    fs::write(donor.join("index.help-tree.graph.bin"), "donor tree").unwrap();

    seed(&donor, &here);

    assert_eq!(fs::read(here.join("index.help.bin")).unwrap(), questions(&here, "graph", "manifest"));
    assert_eq!(read(&here.join("index.help-tree.graph.bin")).as_deref(), Some("donor tree"));
    assert_eq!(placed(&here), ["index", "index.help-tree.graph.bin", "index.help.bin", "index.lock"], "no temporary left behind");
}

#[test]
fn a_questions_store_a_writer_outside_the_lock_publishes_while_the_seed_runs_is_never_replaced() {
    let (_directory, donor, here) = layers();
    fs::write(here.join("index"), "manifest").unwrap();
    fs::write(donor.join("index.help.bin"), questions(&donor, "graph", "manifest")).unwrap();
    fs::write(donor.join("index.help-tree.graph.bin"), "donor tree").unwrap();
    let own = here.join("index.help.bin");
    // The questions' writer takes no index lock: it publishes after the seed found no store here, before the store lands.
    before("index.help-tree.graph.bin", { let own = own.clone(); move || fs::write(&own, "own store").unwrap() });

    seed(&donor, &here);

    assert_eq!(read(&own).as_deref(), Some("own store"), "what another writer published stands");
    assert_eq!(placed(&here), ["index", "index.help-tree.graph.bin", "index.help.bin", "index.lock"], "no temporary left behind");
}

#[test]
fn a_questions_store_built_from_other_source_than_this_index_holds_is_not_taken() {
    let (_directory, donor, here) = layers();
    // The checkout read edits past the index it stood on: its index names other source facts than the store was built from.
    fs::write(here.join("index"), "edited manifest").unwrap();
    fs::write(donor.join("index.help.bin"), questions(&donor, "graph", "donor manifest")).unwrap();
    fs::write(donor.join("index.help-tree.graph.bin"), "donor tree").unwrap();

    seed(&donor, &here);

    assert_eq!(placed(&here), ["index", "index.lock"], "a store published here is read as this checkout's answer, so the publisher makes it");
}
