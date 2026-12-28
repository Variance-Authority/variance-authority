use super::*;
use crate::git_fixture::{git, repository, write, OPERATORS_DIFF};

/// Each reader's patch under every setting alone, against the one it reads with none.
fn reads_alike(name: &str, read: impl Fn(&Path) -> Option<String>) {
    let root = repository(name, &[("a.ts", b"1\n2\n3\n4\n5\n"), ("b.ts", b"/**\n * a\n */\na();\n\n/**\n * c\n */\nc();\n\n")]);
    write(&root, "a.ts", b"1\nx\n3\ny\n5\n");
    write(&root, "b.ts", b"/**\n * a\n */\na();\n\n/**\n * b\n */\nb();\n\n/**\n * c\n */\nc();\n\n");
    let plain = read(&root).unwrap();
    assert!(plain.contains("--- a/a.ts\n+++ b/a.ts\n@@ -2 +2 @@\n-2\n+x\n@@ -4 +4 @@\n-4\n+y\n"), "{plain}");
    assert!(plain.contains("@@ -5,0 +6,5 @@"), "{plain}");
    for (key, value) in OPERATORS_DIFF {
        git(&root, &["config", key, value]);
        assert_eq!(read(&root).as_ref(), Some(&plain), "{key}");
        git(&root, &["config", "--unset", key]);
    }
}

#[test]
fn the_operators_diff_settings_do_not_reword_the_change_since_a_ref() {
    reads_alike("select-since", |root| diff_since(root, "HEAD"));
}

#[test]
fn the_operators_diff_settings_do_not_reword_the_change_since_a_record() {
    reads_alike("select-recorded", |root| recorded_diff(root, "HEAD"));
}

#[test]
fn a_shared_git_view_reports_configured_external_clean_programs() {
    let root = repository("worktree-filter", &[("src.ts", b"before\n")]);
    git(&root, &["config", "filter.fixture.clean", "cat"]);
    let (_, _, drivers) = crate::git_inputs::worktree_view(root.to_str().unwrap()).unwrap();
    assert!(drivers.iter().any(|driver| driver == "fixture"));
    let stage = || Worktree::snapshot(&root, tempfile::tempdir().unwrap(), Some(&drivers));
    assert!(stage().is_some(), "an unused driver does not prevent staging");
    write(&root, ".gitattributes", b"src.ts filter=fixture
");
    write(&root, "src.ts", b"edited
");
    assert!(Worktree::snapshot(&root, tempfile::tempdir().unwrap(), None).is_some(), "local staging honors the configured clean driver");
    assert!(stage().is_none(), "a path that needs a disabled driver cannot be published");
}

#[test]
fn lf_checkout_is_verbatim_but_staging_a_crlf_edit_is_not() {
    let root = repository("prepared-eol", &[
        (".gitattributes", b"src.ts eol=lf\n"),
        ("src.ts", b"export {};\n"),
    ]);
    let checkout = crate::git_store::Rewrites::asked_on(&root, false);
    assert!(checkout.keeps(&root, "src.ts"));
    assert_eq!(checkout.asks(), 0, "LF attributes need no checkout rewrite lookup");

    write(&root, "src.ts", b"export const changed = true;\r\n");
    let scratch = tempfile::tempdir().unwrap();
    let directory = scratch.path().to_owned();
    let staged = Worktree::snapshot(&root, scratch, Some(&[])).unwrap();
    assert!(staged.diff("HEAD", None).unwrap().contains("+export const changed = true;\n"));
    assert!(prepared_graph::publish(&root, &root.join("missing-index.bin"), &directory, &staged.tree, None).is_none(),
        "the checkout-only attribute rule would admit normalized staged bytes");
}

#[test]
fn the_prepared_source_graph_reads_staged_imports_after_a_later_edit() {
    let root = repository("prepared-graph", &[("src.ts", b"export {};\n"), ("first.ts", b"export {};\n"), ("late.ts", b"export {};\n")]);
    let scratch = tempfile::tempdir().unwrap();
    let directory = scratch.path().to_owned();
    write(&root, "src.ts", b"import './first.js';\n");
    let staged = Worktree::snapshot(&root, scratch, Some(&[])).unwrap();
    write(&root, "src.ts", b"import './late.js';\n");
    prepared_graph::publish(&root, &root.join("missing-index.bin"), &directory, &staged.tree, None).unwrap();
    let index = directory.join(prepared_graph::NAME);
    let chain = OpenedChain::read(index.to_str().unwrap()).unwrap().unwrap();
    let mocking = Mocking::at(root.to_str().unwrap(), Tsconfig::Auto, super::super::super::source::code_extensions());
    let tree = SourceTree::read(&source_tree::tree(chain.layers(), &mocking), "").unwrap();
    let importers = tree.importers(vec!["first.ts".to_owned(), "late.ts".to_owned()]);
    assert_eq!(importers, vec![1, 0]);
}

#[cfg(unix)]
#[test]
fn the_prepared_source_graph_does_not_read_through_a_staged_link() {
    let root = repository("prepared-link", &[("src.ts", b"export {};\n"), ("first.ts", b"export {};\n")]);
    let prepare = |link: &str| {
        std::os::unix::fs::symlink("first.ts", root.join(link)).unwrap();
        let scratch = tempfile::tempdir().unwrap();
        let directory = scratch.path().to_owned();
        let staged = Worktree::snapshot(&root, scratch, Some(&[])).unwrap();
        prepared_graph::publish(&root, &root.join("missing-index.bin"), &directory, &staged.tree, None)
    };
    assert!(prepare("unreadable-link").is_some());
    assert!(prepare("source-link.ts").is_none());
}

#[test]
fn the_prepared_source_graph_resolves_staged_workspace_names() {
    let root = repository("prepared-workspace", &[
        ("package.json", br#"{"workspaces":["packages/*"]}"#),
        ("packages/one/package.json", br#"{"name":"one","main":"index.ts"}"#),
        ("packages/one/index.ts", b"export {};\n"),
        ("src.ts", b"import 'one';\n"),
    ]);
    let stage = || {
        let scratch = tempfile::tempdir().unwrap();
        let directory = scratch.path().to_owned();
        (directory, Worktree::snapshot(&root, scratch, Some(&[])).unwrap())
    };
    let (steady, first) = stage();
    let (moved, second) = stage();
    let from = root.join("missing-index.bin");
    let count = |at: &Path| {
        let index = at.join(prepared_graph::NAME);
        let chain = OpenedChain::read(index.to_str().unwrap()).unwrap().unwrap();
        let mocking = Mocking::at(root.to_str().unwrap(), Tsconfig::Auto, super::super::super::source::code_extensions());
        let tree = SourceTree::read(&source_tree::tree(chain.layers(), &mocking), "").unwrap();
        tree.importers(vec!["packages/one/index.ts".to_owned()])
    };
    prepared_graph::publish(&root, &from, &steady, &first.tree, None).unwrap();
    assert_eq!(count(&steady), vec![1], "the staged workspace edge resolves before the edit");
    write(&root, "packages/one/package.json", br#"{"name":"other","main":"index.ts"}"#);
    prepared_graph::publish(&root, &from, &moved, &second.tree, None).unwrap();
    assert_eq!(count(&moved), vec![1], "an edit after staging cannot remove the captured workspace edge");
}

#[test]
fn the_prepared_source_graph_resolves_mock_loads_from_the_capture() {
    let root = repository("prepared-mock", &[
        ("variance.config.json", br#"{"typescript":{"tsconfig":"test-tsconfig.json"}}"#),
        ("test-tsconfig.json", br#"{"compilerOptions":{"baseUrl":".","paths":{"@other":["./other.ts"]}}}"#),
        ("src.ts", b"export {};\n"),
        ("other.ts", b"export const real = 1;\n"),
        ("src.test.ts", b"import { vi } from 'vitest';\nimport './src.js';\nvi.mock('./src.js', async () => ({ ...await vi.importActual('@other') }));\n"),
    ]);
    let scratch = tempfile::tempdir().unwrap();
    let directory = scratch.path().to_owned();
    let mut staged = Worktree::snapshot(&root, scratch, Some(&[])).unwrap();
    std::fs::remove_file(root.join("test-tsconfig.json")).unwrap();
    prepared_graph::publish(&root, &root.join("missing-index.bin"), &directory, &staged.tree, None).unwrap();
    staged.graph = Some(directory.join(prepared_graph::NAME));
    let reached = || refresh(&root, false, Tsconfig::Auto, Some(&staged)).unwrap().reach(std::iter::once("other.ts")).holds("src.test.ts");
    assert!(reached());
    write(&root, "variance.config.json", br#"{"typescript":{"tsconfig":false}}"#);
    std::fs::remove_file(root.join("other.ts")).unwrap();
    assert!(reached(), "live edits to the target or its resolver configuration cannot erase a captured mock load");
}

#[test]
fn the_prepared_source_graph_refuses_a_workspace_manifest_git_ignored() {
    let root = repository("prepared-ignored-workspace", &[
        (".gitignore", b"packages/one/package.json\n"),
        ("package.json", br#"{"workspaces":["packages/*"]}"#),
        ("packages/one/index.ts", b"export {};\n"),
        ("src.ts", b"import 'one';\n"),
    ]);
    write(&root, "packages/one/package.json", br#"{"name":"one","main":"index.ts"}"#);
    let scratch = tempfile::tempdir().unwrap();
    let directory = scratch.path().to_owned();
    let staged = Worktree::snapshot(&root, scratch, Some(&[])).unwrap();
    assert!(prepared_graph::publish(&root, &root.join("missing-index.bin"), &directory, &staged.tree, None).is_none());
}

#[cfg(unix)]
#[test]
fn the_prepared_source_graph_refuses_a_workspace_directory_it_cannot_check() {
    use std::fs;
    use std::os::unix::fs::PermissionsExt;

    let root = repository("prepared-unreadable-workspace", &[
        ("package.json", br#"{"workspaces":["packages/*"]}"#),
        ("packages/one/package.json", br#"{"name":"one","main":"index.ts"}"#),
        ("packages/one/index.ts", b"export {};\n"),
        ("src.ts", b"import 'one';\n"),
    ]);
    let scratch = tempfile::tempdir().unwrap();
    let directory = scratch.path().to_owned();
    let staged = Worktree::snapshot(&root, scratch, Some(&[])).unwrap();
    let workspace = root.join("packages");
    let permissions = fs::metadata(&workspace).unwrap().permissions();
    fs::set_permissions(&workspace, fs::Permissions::from_mode(0o111)).unwrap();
    let unreadable = fs::read_dir(&workspace).is_err();
    let published = prepared_graph::publish(&root, &root.join("missing-index.bin"), &directory, &staged.tree, None);
    fs::set_permissions(workspace, permissions).unwrap();
    if unreadable {
        assert!(published.is_none(), "a capture cannot verify omitted workspace names without listing the directory");
    }
}
