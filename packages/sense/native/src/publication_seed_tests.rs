//! A seed takes each publication whole from beside the index it stood on, as its owner names its files,
//! and never over one of this checkout's.

use std::fs;
use std::path::Path;

use super::seeded;
use crate::orient_map_head::Head;

/// A code map's head that names a state and a basis when `full`, and neither when not.
fn head(full: bool) -> Vec<u8> {
    let stamp = || full.then(|| "stamp".to_owned());
    serde_json::to_vec(&Head {
        format: crate::orient_map::FORMAT, index: "index".to_owned(), folded: "stamp".to_owned(), shipped: "stamp".to_owned(),
        state: stamp(), basis: stamp(), content: None, workspaces: false, unmarked: false, made: None, unmade: None,
    }).unwrap()
}

fn names(directory: &Path) -> Vec<String> {
    let mut names: Vec<String> = fs::read_dir(directory).unwrap().map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned()).collect();
    names.sort();
    names
}

fn layers() -> (tempfile::TempDir, std::path::PathBuf, std::path::PathBuf) {
    let directory = tempfile::tempdir().unwrap();
    let (donor, here) = (directory.path().join("donor"), directory.path().join("here"));
    fs::create_dir_all(&donor).unwrap();
    fs::create_dir_all(&here).unwrap();
    (directory, donor, here)
}

fn seed(donor: &Path, here: &Path) {
    seeded(&donor.join("index").to_string_lossy(), &here.join("index").to_string_lossy(), &here.to_string_lossy());
}

#[test]
fn a_checkout_with_no_publications_takes_each_whole_from_beside_the_index_it_stood_on() {
    let (_directory, donor, here) = layers();
    for name in ["index.map", "index.map.basis", "index.map.state", "index.shipped", "dependency-lexicon.bin", "dependency-lexicon.sites.bin"] {
        fs::write(donor.join(name), name).unwrap();
    }
    fs::write(donor.join("index.map.head"), head(true)).unwrap();

    seed(&donor, &here);

    assert_eq!(names(&here), names(&donor), "every file, and no temporary left behind");
    assert_eq!(fs::read(here.join("index.map.head")).unwrap(), head(true));
    assert_eq!(fs::read_to_string(here.join("dependency-lexicon.bin")).unwrap(), "dependency-lexicon.bin");
}

#[test]
fn a_map_whose_head_names_no_state_or_basis_is_taken_without_them() {
    let (_directory, donor, here) = layers();
    for name in ["index.map", "index.shipped", "index.map.state"] { fs::write(donor.join(name), name).unwrap(); }
    fs::write(donor.join("index.map.head"), head(false)).unwrap();

    seed(&donor, &here);

    assert_eq!(names(&here), ["index.map", "index.map.head", "index.shipped"], "a state the head does not name is not the map's");
}

#[test]
fn a_publication_this_checkout_holds_any_of_is_left_as_it_is() {
    let (_directory, donor, here) = layers();
    for name in ["index.map", "index.map.basis", "index.map.state", "index.shipped", "dependency-lexicon.bin"] {
        fs::write(donor.join(name), "donor").unwrap();
    }
    fs::write(donor.join("index.map.head"), head(true)).unwrap();
    fs::write(here.join("index.map.head"), "own").unwrap();
    fs::write(here.join("index.map.basis.keep"), "").unwrap();

    seed(&donor, &here);

    assert_eq!(fs::read_to_string(here.join("index.map.head")).unwrap(), "own");
    assert!(!here.join("index.map").exists(), "a publication is never taken in part");
    assert!(!here.join("dependency-lexicon.bin").exists(), "a publication missing a file beside the other index is not taken");
    assert_eq!(names(&here), ["index.map.basis.keep", "index.map.head"], "a failed copy takes back only what it placed");
}
