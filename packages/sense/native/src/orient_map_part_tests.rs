//! An index whose working layer moved: the map is kept when every file the
//! working layer names reads as it did, folded otherwise, and either way it
//! answers as a fresh fold of the same index does.

use super::*;

fn git(root: &str, arguments: &[&str]) {
    let status = std::process::Command::new("git").arg("-C").arg(root).args(arguments).status().unwrap();
    assert!(status.success(), "git {arguments:?}");
}

fn inode(path: &str) -> u64 {
    std::os::unix::fs::MetadataExt::ino(&std::fs::metadata(path).unwrap())
}

/// What the map kept beside `index` answers, and the shipped list beside it.
fn payload(index: &str) -> (serde_json::Value, Option<(Vec<String>, Option<Vec<String>>)>) {
    let map: serde_json::Value = serde_json::from_slice(&std::fs::read(map_path(index)).unwrap()).unwrap();
    let answers = ["made", "pages", "placed", "unmade", "unmarked"].map(|field| (field.to_owned(), map[field].clone()));
    let shipped = crate::orient_map_shipped::orient_shipped(index.to_owned()).unwrap().map(|shipped| (shipped.files, shipped.catalogued));
    (serde_json::Value::Object(answers.into_iter().collect()), shipped)
}

/// The base the fixture published, as a later update keeps it.
fn base(index: &str) -> Vec<crate::log::LogSegment> {
    let (references, working) = crate::index_chain::manifest_references_of(&std::fs::read(index).unwrap()).unwrap();
    let at = references.len() - working;
    references.into_iter().take(at).map(|reference| crate::log::LogSegment { digest: reference.digest, length: reference.length as i64 }).collect()
}

/// Publish a working layer over `base` that puts each `(member, digest, bytes, lines)`
/// of the interface family again: the same import of every member before it,
/// its record under a new digest and its parse of that size.
fn update(index: &str, base: &[crate::log::LogSegment], files: &[(usize, &str, u32, u32)]) {
    update_with(index, base, files, Vec::new());
}

/// `update`, the layer holding `parses` beside the parses of its files.
fn update_with(index: &str, base: &[crate::log::LogSegment], files: &[(usize, &str, u32, u32)], mut parses: Vec<String>) {
    let mut records = Vec::new();
    for &(n, digest, bytes, lines) in files {
        let file = format!("packages/ui/ui{n}/src/index.ts");
        let targets: Vec<String> = (0..n).map(|m| format!("\"packages/ui/ui{m}/src/index.ts\"")).collect();
        records.push(format!(
            r#"["{file}", {{"record": {{"file": "{file}", "digest": "{digest}"}}, "witnesses": [], "targets": [{}]}}]"#,
            targets.join(", ")
        ));
        let requests: Vec<String> = (0..n)
            .map(|m| format!(r#"{{"value": "@t/ui-{m}", "kind": "imports", "line": 1, "bindings": [{{"imported": "make", "local": "make", "type": false, "line": 1}}]}}"#))
            .collect();
        parses.push(format!(r#"["{digest}\u0000.ts\u0000+", {{"requests": [{}], "size": {{"bytes": {bytes}, "lines": {lines}}}}}]"#, requests.join(", ")));
    }
    let document = format!(r#"{{"records": [{}], "parses": [{}], "deletedRecords": [], "deletedParses": []}}"#, records.join(", "), parses.join(", "));
    let segment = merged(&[], &Delta::of(vec![document]).unwrap());
    assert!(crate::log::written(index, crate::log::Over::Anything, base, &[&segment], &[], 1).unwrap());
}

/// The payload a fold of the index as it stands makes from nothing kept.
fn fresh(scanned: &crate::GitTree, root: &str, index: &str) -> (serde_json::Value, Option<(Vec<String>, Option<Vec<String>>)>) {
    for kept in [map_path(index), format!("{index}.shipped"), format!("{index}.map.head")] {
        std::fs::remove_file(kept).unwrap();
    }
    assert!(!carried(scanned, root, index).unwrap().unwrap().kept);
    payload(index)
}

#[test]
fn an_edit_that_moves_nothing_the_map_reads_keeps_the_map_a_fresh_fold_makes() {
    let (_fixture, root, index) = indexed("part-kept");
    git(&root, &["init", "-q"]);
    git(&root, &["add", "-A"]);
    let scanned = crate::git_tree(root.clone()).unwrap();
    assert!(!carried(&scanned, &root, &index).unwrap().unwrap().kept);
    let base = base(&index);
    let folded = (inode(&map_path(&index)), inode(&format!("{index}.shipped")));
    // A body edit: the file's bytes and digest moved, its lines and imports did not.
    update(&index, &base, &[(1, "e1", 201, 10)]);
    assert!(carried(&scanned, &root, &index).unwrap().unwrap().kept, "nothing the map reads of the edited file moved");
    assert_eq!((inode(&map_path(&index)), inode(&format!("{index}.shipped"))), folded, "no page was written");
    assert!(orient_map_page(index.clone(), None).unwrap().unwrap().current);
    // The next update rewrites the working layer: the first file reads from the base again, a second one moves.
    update(&index, &base, &[(2, "e2", 199, 10)]);
    assert!(carried(&scanned, &root, &index).unwrap().unwrap().kept, "both files read as the fold read them");
    assert_eq!((inode(&map_path(&index)), inode(&format!("{index}.shipped"))), folded);
    let kept = payload(&index);

    assert_eq!(fresh(&scanned, &root, &index), kept);
}

#[test]
fn an_edit_that_moves_what_the_map_reads_folds_the_map_a_fresh_fold_makes() {
    let (_fixture, root, index) = indexed("part-folded");
    git(&root, &["init", "-q"]);
    git(&root, &["add", "-A"]);
    let scanned = crate::git_tree(root.clone()).unwrap();
    carried(&scanned, &root, &index).unwrap().unwrap();
    let (base, before) = (base(&index), payload(&index));
    update(&index, &base, &[(1, "e1", 201, 10)]);
    assert!(carried(&scanned, &root, &index).unwrap().unwrap().kept);
    // Its lines moved: the closures that load it are sized again.
    update(&index, &base, &[(1, "e1", 220, 11)]);
    assert!(!carried(&scanned, &root, &index).unwrap().unwrap().kept);
    let folded = payload(&index);
    assert_ne!(folded, before);
    assert_eq!(fresh(&scanned, &root, &index), folded);
    // Back to the base's own file: the map read a moved file, so it folds again.
    update(&index, &base, &[]);
    assert!(!carried(&scanned, &root, &index).unwrap().unwrap().kept);
    assert_eq!(payload(&index), before);
    // A layer that puts no record moves a file of the base all the same when
    // it parses that file's digest again: the file reads the newer parse.
    let parse = r#"["d3\u0000.ts\u0000+", {"requests": [], "size": {"bytes": 200, "lines": 10}}]"#.to_owned();
    update_with(&index, &base, &[], vec![parse]);
    assert!(!carried(&scanned, &root, &index).unwrap().unwrap().kept, "a file outside the layer reads a parse it holds");
    let folded = payload(&index);
    assert_eq!(fresh(&scanned, &root, &index), folded);
}

#[test]
fn a_parse_no_record_holds_moves_nothing_the_map_reads() {
    let (_fixture, root, index) = indexed("part-pruned");
    git(&root, &["init", "-q"]);
    git(&root, &["add", "-A"]);
    let scanned = crate::git_tree(root.clone()).unwrap();
    carried(&scanned, &root, &index).unwrap().unwrap();
    let base = base(&index);
    let folded = inode(&map_path(&index));
    // What an update leaves after a file changed and changed back: the parse of its passing bytes, which no record holds.
    let parse = r#"["gone\u0000.ts\u0000+", {"requests": [], "size": {"bytes": 1, "lines": 1}}]"#.to_owned();
    update_with(&index, &base, &[], vec![parse]);
    assert!(carried(&scanned, &root, &index).unwrap().unwrap().kept);
    assert_eq!(inode(&map_path(&index)), folded);
}

#[test]
fn pages_their_head_does_not_name_are_folded_again_and_answer_for_the_index_they_were_folded_under() {
    let (_fixture, root, index) = indexed("part-headless");
    git(&root, &["init", "-q"]);
    git(&root, &["add", "-A"]);
    let scanned = crate::git_tree(root.clone()).unwrap();
    carried(&scanned, &root, &index).unwrap().unwrap();
    let base = base(&index);
    update(&index, &base, &[(1, "e1", 201, 10)]);
    assert!(carried(&scanned, &root, &index).unwrap().unwrap().kept);
    // The head names a newer manifest than the pages were folded under; without it they answer only for their own.
    std::fs::remove_file(format!("{index}.map.head")).unwrap();
    assert!(!orient_map_page(index.clone(), None).unwrap().unwrap().current);
    assert!(!crate::orient_map_layers::orient_layers(index.clone()).unwrap().unwrap().current);
    assert!(!carried(&scanned, &root, &index).unwrap().unwrap().kept, "no head, so nothing vouches the pages");
    assert!(orient_map_page(index, None).unwrap().unwrap().current);
}

