//! What the standalone publisher names when a member's tsconfig cannot be read.
use std::fs;
use std::path::Path;

#[test]
fn a_tsconfig_that_does_not_parse_is_named_unreadable_as_the_typescript_reading_names_it() {
    let temp = tempfile::tempdir().unwrap();
    let root = fs::canonicalize(temp.path()).unwrap();
    fs::write(root.join("package.json"), r#"{"name":"@fx/a","types":"./dist/index.d.ts"}"#).unwrap();
    fs::write(root.join("tsconfig.json"), r#"{ "compilerOptions": "#).unwrap();
    let config = root.join("tsconfig.json");

    let read = super::read(Path::new(&root)).unwrap().0;

    let named = |prefix: &str| read.unreadable.iter().any(|row| row.starts_with(&format!("{prefix} — {} is not readable JSON: ", config.display())));
    assert!(named("@fx/a"), "{:?}", read.unreadable);
    assert!(named("@fx/a ."), "{:?}", read.unreadable);
}
