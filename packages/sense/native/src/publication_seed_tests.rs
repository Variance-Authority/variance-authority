//! A seed takes each publication whole from beside the index it stood on, and never over one of this checkout's.

use std::fs;

use super::seeded;

#[test]
fn a_checkout_with_no_publications_takes_each_whole_from_beside_the_index_it_stood_on() {
    let directory = tempfile::tempdir().unwrap();
    let (donor, here) = (directory.path().join("donor"), directory.path().join("here"));
    fs::create_dir_all(&donor).unwrap();
    fs::create_dir_all(&here).unwrap();
    for name in ["index.map", "index.map.basis", "index.map.state", "index.shipped", "index.map.head", "dependency-lexicon.bin", "dependency-lexicon.sites.bin"] {
        fs::write(donor.join(name), name).unwrap();
    }
    seeded(&donor.join("index").to_string_lossy(), &here.join("index").to_string_lossy(), &here.to_string_lossy());
    for name in ["index.map", "index.map.head", "dependency-lexicon.bin", "dependency-lexicon.sites.bin"] {
        assert_eq!(fs::read_to_string(here.join(name)).unwrap(), name);
    }
    let left: Vec<String> = fs::read_dir(&here).unwrap().map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned()).collect();
    assert_eq!(left.len(), 7, "no temporary is left behind: {left:?}");
}

#[test]
fn a_publication_this_checkout_holds_any_of_is_left_as_it_is() {
    let directory = tempfile::tempdir().unwrap();
    let (donor, here) = (directory.path().join("donor"), directory.path().join("here"));
    fs::create_dir_all(&donor).unwrap();
    fs::create_dir_all(&here).unwrap();
    for name in ["index.map", "index.map.basis", "index.map.state", "index.shipped", "index.map.head", "dependency-lexicon.bin"] {
        fs::write(donor.join(name), "donor").unwrap();
    }
    fs::write(here.join("index.map.head"), "own").unwrap();
    seeded(&donor.join("index").to_string_lossy(), &here.join("index").to_string_lossy(), &here.to_string_lossy());
    assert_eq!(fs::read_to_string(here.join("index.map.head")).unwrap(), "own");
    assert!(!here.join("index.map").exists(), "a publication is never taken in part");
    assert!(!here.join("dependency-lexicon.bin").exists(), "a publication missing a file beside the other index is not taken");
}
