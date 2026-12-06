//! The listing a parent hands its worker reads back as the tree it wrote.

// compass: variance-authority.reach.source-index

use super::{read, write};
use crate::git::Snapshot;

#[test]
fn a_handed_listing_reads_back_as_the_tree_the_parent_listed() {
    let snapshot = Snapshot {
        paths: vec!["a.ts".to_owned(), "dir/é.ts".to_owned()],
        oids: vec![[1; 20], [2; 20]],
        regular: vec![true, false],
        unhashed: vec!["new.ts".to_owned()],
    };
    let tree = crate::git_tree::tree_from_snapshot(snapshot, vec!["a.ts".to_owned()]);
    let mut wire = Vec::new();
    write(&mut wire, "2026-12-06T00:00:00Z", "source index updated", Some(&tree)).unwrap();
    let handed = read(&mut wire.as_slice()).unwrap();
    assert_eq!((handed.started.as_str(), handed.describe.as_str()), ("2026-12-06T00:00:00Z", "source index updated"));
    let read = handed.tree.unwrap();
    assert_eq!((&read.paths, &read.oids, &*read.regular, &read.unhashed, &read.seeds), (&tree.paths, &tree.oids, &*tree.regular, &tree.unhashed, &tree.seeds));
    assert_eq!(read.at.get("dir/é.ts"), Some(&1));
}

#[test]
fn a_parent_that_read_the_disk_hands_no_tree() {
    let mut wire = Vec::new();
    write(&mut wire, "now", "source index built", None).unwrap();
    assert!(read(&mut wire.as_slice()).unwrap().tree.is_none());
}

#[test]
fn a_listing_cut_short_is_an_error() {
    let tree = crate::git_tree::tree_from_snapshot(Snapshot { paths: vec!["a.ts".to_owned()], oids: vec![[1; 20]], regular: vec![true], unhashed: Vec::new() }, Vec::new());
    let mut wire = Vec::new();
    write(&mut wire, "now", "built", Some(&tree)).unwrap();
    wire.truncate(wire.len() - 3);
    assert!(read(&mut wire.as_slice()).is_err());
}
