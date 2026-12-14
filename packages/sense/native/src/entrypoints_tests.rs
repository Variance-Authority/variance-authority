use super::*;
use serde_json::json;

#[test]
fn a_glob_spells_what_entrypoints_documents() {
    let matches = |pattern: &str, path: &str| regex::Regex::new(&glob(pattern)).unwrap().is_match(path);
    assert!(matches("app/**/page.tsx", "app/page.tsx"));
    assert!(matches("app/**/page.tsx", "app/(docs)/a/b/page.tsx"));
    assert!(!matches("app/*.tsx", "app/a/page.tsx"));
    assert!(matches("app/**", "app/a/b.ts"));
    assert!(matches("src/?.ts", "src/a.ts"));
    assert!(!matches("src/a.ts", "src/aXts"), "a dot is a dot");
    assert!(matches("src/page-agent-entry.ts", "src/page-agent-entry.ts"));
    assert_eq!(entrypoint_glob("src/page-agent+(x).ts".to_owned()), r"^src/page-agent\+\(x\)\.ts$", "escaped only where JavaScript allows it");
}

#[test]
fn a_declaration_reads_in_the_order_written_with_its_directories_spelt_from_the_root() {
    let read = read_entrypoints(r#"{ "./b/": ["x.ts"], "a": ["**"], ".": ["*.ts"] }"#.to_owned());
    let declared: Vec<(String, Vec<String>)> = read.entrypoints.expect("a declaration").into_iter().map(|one| (one.directory, one.patterns)).collect();
    assert_eq!(declared, [("b".to_owned(), vec!["x.ts".to_owned()]), ("a".to_owned(), vec!["**".to_owned()]), (String::new(), vec!["*.ts".to_owned()])]);
}

#[test]
fn a_value_the_rules_refuse_names_its_field_and_what_is_wrong() {
    for (value, field, said) in [
        (json!([]), "entrypoints", "must be an object from a directory to its entry points, not []"),
        (json!({}), "entrypoints", "declares no directory; remove it, or name each part of the repository and where it starts"),
        (json!({ "app": [] }), "entrypoints.app", "must be a non-empty array of paths relative to \"app\", with \"*\" and \"**\" as a glob spells them, not []"),
        (json!({ "app": ["../x.ts"] }), "entrypoints.app", "must be a non-empty array of paths relative to \"app\", with \"*\" and \"**\" as a glob spells them, not [\"../x.ts\"]"),
        (json!({ "../app": ["x.ts"] }), "entrypoints.../app", "is not a directory inside the repository: spell it from the repository root, without \"..\""),
        (json!({ "app": ["x.ts"], "./app": ["y.ts"] }), "entrypoints../app", "names the directory \"app\" a second time"),
    ] {
        let read = read_entrypoints(value.to_string());
        assert!(read.entrypoints.is_none(), "{value} is refused");
        assert_eq!((read.field.as_deref(), read.said.as_deref()), (Some(field), Some(said)), "{value}");
    }
}

#[test]
fn a_pattern_starts_at_the_files_it_matches_under_its_directory_tests_included() {
    let paths = ["apps/next/app/page.tsx", "apps/next/app/page.test.tsx", "apps/next/lib/a.ts", "apps/nextish/app/page.tsx", "root.ts"];
    let patterns = ["app/**/*".to_owned(), "pages/*".to_owned()];
    assert_eq!(starts("apps/next", &patterns, &paths), [vec![0, 1], vec![]]);
    assert_eq!(starts("", &["*.ts".to_owned()], &paths), [vec![4]]);
    assert_eq!(entrypoint_starts("apps/next".to_owned(), patterns.to_vec(), paths.iter().map(|path| (*path).to_owned()).collect()), [vec![0, 1], vec![]]);
}

#[test]
fn a_directory_is_spelt_from_the_root_or_refused_when_it_climbs_out() {
    assert_eq!(directory_of("./apps/next/"), Some("apps/next".to_owned()));
    assert_eq!(directory_of("."), Some(String::new()));
    assert_eq!(directory_of("/apps"), None);
    assert_eq!(directory_of("apps/../x"), None);
}
