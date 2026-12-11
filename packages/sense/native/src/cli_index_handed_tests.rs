//! The listing a parent hands its worker reads back as the tree it wrote.

// compass: variance-authority.reach.source-index

use super::{read, write};
use crate::cli::manifests::Manifests;
use crate::git::Snapshot;
use crate::help_names::HelpEntry;
use crate::help_publish::{PublishOpening, PublishPackage};

fn manifests() -> Manifests {
    Manifests {
        workspaces: true,
        packages: vec![
            PublishPackage {
                name: "@acme/a".to_owned(),
                entry: true,
                openings: vec![PublishOpening { subpath: "./x".to_owned(), source: "packages/a/src/x.ts".to_owned(), spec: "@acme/a/x".to_owned() }],
            },
            PublishPackage { name: "b".to_owned(), entry: false, openings: Vec::new() },
        ],
        entries: vec![HelpEntry { key: "@acme/a ./x".to_owned(), file: "packages/a/src/x.ts".to_owned() }],
        targets: [vec!["@acme/a".to_owned()], vec!["b".to_owned()], vec!["@acme/a/x".to_owned()]],
        digest: "d1".to_owned(),
        unreadable: vec!["c — no tsconfig".to_owned()],
        members: vec![("@acme/a".to_owned(), "packages/a".to_owned())],
    }
}

type Seen = (bool, Vec<(String, bool, Vec<(String, String, String)>)>, Vec<(String, String)>, [Vec<String>; 3], String, Vec<String>, Vec<(String, String)>);

fn seen(manifests: &Manifests) -> Seen {
    (
        manifests.workspaces,
        manifests.packages.iter().map(|package| (package.name.clone(), package.entry, package.openings.iter().map(|opening| (opening.subpath.clone(), opening.source.clone(), opening.spec.clone())).collect())).collect(),
        manifests.entries.iter().map(|entry| (entry.key.clone(), entry.file.clone())).collect(),
        manifests.targets.clone(),
        manifests.digest.clone(),
        manifests.unreadable.clone(),
        manifests.members.clone(),
    )
}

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
    write(&mut wire, "2026-12-06T00:00:00Z", "source index updated", Some(&tree), &manifests()).unwrap();
    let handed = read(&mut wire.as_slice()).unwrap();
    assert_eq!((handed.started.as_str(), handed.describe.as_str()), ("2026-12-06T00:00:00Z", "source index updated"));
    let read = handed.tree.unwrap();
    assert_eq!((&read.paths, &read.oids, &*read.regular, &read.unhashed, &read.seeds), (&tree.paths, &tree.oids, &*tree.regular, &tree.unhashed, &tree.seeds));
    assert_eq!(read.at.get("dir/é.ts"), Some(&1));
}

#[test]
fn a_parent_that_read_the_disk_hands_no_tree() {
    let mut wire = Vec::new();
    write(&mut wire, "now", "source index built", None, &manifests()).unwrap();
    assert!(read(&mut wire.as_slice()).unwrap().tree.is_none());
}

#[test]
fn a_listing_cut_short_is_an_error() {
    let tree = crate::git_tree::tree_from_snapshot(Snapshot { paths: vec!["a.ts".to_owned()], oids: vec![[1; 20]], regular: vec![true], unhashed: Vec::new() }, Vec::new());
    let mut wire = Vec::new();
    write(&mut wire, "now", "built", Some(&tree), &manifests()).unwrap();
    wire.truncate(wire.len() - 3);
    assert!(read(&mut wire.as_slice()).is_err());
}

#[test]
fn the_worker_reads_back_the_manifests_its_launcher_read() {
    let mut wire = Vec::new();
    write(&mut wire, "now", "built", None, &manifests()).unwrap();
    assert_eq!(seen(&read(&mut wire.as_slice()).unwrap().manifests), seen(&manifests()));
}
