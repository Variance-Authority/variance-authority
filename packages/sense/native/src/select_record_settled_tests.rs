use super::*;
use crate::source_query::tests::{open, tree_of};

#[test]
fn a_new_load_of_a_tracked_build_file_is_followed_to_what_its_package_declares() {
    let root = std::env::temp_dir().join(format!("sense-settled-build-{}", std::process::id()));
    std::fs::create_dir_all(root.join("src/build")).unwrap();
    let root = std::fs::canonicalize(root).unwrap();
    for (file, text) in [
        ("package.json", r#"{ "sideEffects": ["./src/build/effect.ts"] }"#),
        ("src/index.ts", ""),
        ("src/build/a.ts", "import './effect';\nexport const a = 1;\n"),
        ("src/build/effect.ts", "globalThis.name = 'effect';\n"),
    ] {
        std::fs::write(root.join(file), text).unwrap();
    }
    let files = ["src/build/a.ts", "src/build/effect.ts", "src/index.ts"];
    let edges = [("src/index.ts", "src/build/a.ts", "imports"), ("src/build/a.ts", "src/build/effect.ts", "imports")];
    let at = root.to_str().unwrap();
    let tree = RuntimeTree::new(open(&tree_of(&files, &edges, &[]), at), &[]);

    let settled = |older| verdict(at, &tree, &crate::resolve::Tsconfig::Auto, older, "src/index.ts", "", "export { a } from './build/a';\n").unwrap();
    let (current, older) = (settled(false), settled(true));
    std::fs::remove_dir_all(&root).unwrap();
    assert_eq!((current.kind.as_str(), current.effects), ("load", vec!["src/build/effect.ts".to_owned()]));
    assert_eq!((older.kind.as_str(), older.effects, older.unfollowed), ("load", vec![], vec!["./build/a".to_owned()]));
}
