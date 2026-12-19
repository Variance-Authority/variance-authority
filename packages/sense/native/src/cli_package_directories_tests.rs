//! The packages a source tree says hold an indexed file are the ones the
//! orientation over every indexed file names, on a checkout built to tell the
//! rules apart.
use super::*;

/// `pkg` holds `pkg/inner`, `pkg-two` shares its prefix without being inside
/// it, `empty` holds no file the index reads, `tool.ts` sits at a root no
/// manifest declares, and `pkg-two/loose` has a manifest git does not track yet, a package all the same.
fn checkout() -> (tempfile::TempDir, String, String) {
    let temp = tempfile::tempdir().unwrap();
    let root = temp.path().join("project");
    for (path, text) in [
        ("tool.ts", "export const tool = 1;\n"),
        ("pkg/package.json", r#"{"name":"pkg"}"#),
        ("pkg/index.ts", "export const pkg = 1;\n"),
        ("pkg/inner/package.json", r#"{"name":"inner"}"#),
        ("pkg/inner/index.ts", "export const inner = 1;\n"),
        ("pkg-two/package.json", r#"{"name":"pkg-two"}"#),
        ("pkg-two/index.ts", "export const two = 1;\n"),
        ("empty/package.json", r#"{"name":"empty"}"#),
        ("empty/README.md", "Nothing to read.\n"),
        ("pkg-two/loose/index.ts", "export const loose = 1;\n"),
    ] {
        let at = root.join(path);
        fs::create_dir_all(at.parent().unwrap()).unwrap();
        fs::write(at, text).unwrap();
    }
    for args in [vec!["init", "-q"], vec!["add", "-A"]] {
        assert!(Command::new("git").args(args).current_dir(&root).output().unwrap().status.success());
    }
    fs::write(root.join("pkg-two/loose/package.json"), r#"{"name":"loose"}"#).unwrap();
    let root = fs::canonicalize(root).unwrap().to_string_lossy().into_owned();
    let index = temp.path().join("source.bin").to_string_lossy().into_owned();
    super::source::refresh(&disk_tree(root.clone(), vec![".".to_owned()]), &root, &index, &Tsconfig::Off, false, None).unwrap().unwrap();
    (temp, root, index)
}

/// What the orientation over every indexed file names, the answer `coverage --packages` read before.
fn oriented(root: &str, index: &str) -> Vec<String> {
    let chain = crate::index_chain::OpenedChain::read(index).unwrap().unwrap();
    let files: Vec<String> = crate::chain_lookup::live_records(chain.layers()).into_iter().map(|(file, _)| file.to_owned()).collect();
    let orientation = crate::package_graph::orient_packages(root.to_owned(), index.to_owned(), files, 0, 0).unwrap().unwrap();
    let mut directories: Vec<String> = orientation.owners.into_iter().filter_map(|owner| owner.directory).filter(|directory| !directory.is_empty()).collect();
    directories.sort();
    directories.dedup();
    directories
}

fn listed(root: &str, index: &str) -> Vec<String> {
    crate::source_query::tree_at(root, index, Tsconfig::Off, vec![]).unwrap().unwrap().package_directories(root.to_owned(), index.to_owned()).unwrap()
}

#[test]
fn the_packages_holding_an_indexed_file_are_the_nested_and_prefixed_ones_never_the_root_or_an_empty_one() {
    let (_temp, root, index) = checkout();
    let expected = ["pkg", "pkg-two", "pkg-two/loose", "pkg/inner"];
    assert_eq!(oriented(&root, &index), expected, "the orientation the tree replaces");
    assert_eq!(listed(&root, &index), expected, "read from the manifests above the indexed files");
    // The code map beside the index, folded over git's listing as `variance index` folds it, answers the same.
    orient_map::uncarried(&root, &index, None, false, Tsconfig::Off, &[]).unwrap().unwrap();
    assert!(crate::orient_map_state::packages(&index).is_some_and(|packages| !packages.is_empty()), "the code map answers");
    assert_eq!(listed(&root, &index), expected, "with a code map beside the index");
}

#[test]
fn a_file_is_named_by_its_newest_record_and_one_the_index_does_not_hold_by_nothing() {
    let (_temp, root, index) = checkout();
    let name = |file: &str| crate::source_query::tree_at(&root, &index, Tsconfig::Off, vec![]).unwrap().unwrap().name(file.to_owned());
    let before = name("pkg/index.ts").expect("an indexed file has a name");
    fs::write(Path::new(&root).join("pkg/index.ts"), "export const pkg = 2;\n").unwrap();
    super::source::refresh(&disk_tree(root.clone(), vec![".".to_owned()]), &root, &index, &Tsconfig::Off, false, None).unwrap().unwrap();
    let after = name("pkg/index.ts").expect("an edited file keeps a name");
    assert_ne!(after, before, "the newest record names the edited text");
    assert_eq!(name("pkg-two/index.ts").is_some(), true);
    assert_eq!(name("pkg/missing.ts"), None);
}
