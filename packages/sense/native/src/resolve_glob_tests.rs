use std::collections::{BTreeSet, HashMap};

use super::bounded;
use crate::world::World;

/// What `patterns` written in `file` could load of `paths`, and the directories they witness.
fn over(paths: &[&str], file: &str, patterns: &[&str]) -> (Vec<String>, Vec<String>) {
    let known: HashMap<String, u32> = paths.iter().map(|path| (*path).to_owned()).zip(0..).collect();
    let mut listed = Vec::new();
    let world = World::new(Some(&known), None);
    let found: BTreeSet<String> = patterns.iter().flat_map(|pattern| bounded(&world, file, pattern, &mut listed)).collect();
    (found.into_iter().collect(), listed)
}

const PATHS: [&str; 8] = [
    "src/.hidden.ts",
    "src/node_modules/p/a.ts",
    "src/parts/a.css",
    "src/parts/a.ts",
    "src/parts/b.ts",
    "src/parts/deep/c.ts",
    "src/registry.ts",
    "top.ts",
];

#[test]
fn a_pattern_gives_the_files_below_what_it_names_that_end_as_it_does() {
    let below = &["src/.hidden.ts", "src/parts/a.ts", "src/parts/b.ts", "src/parts/deep/c.ts"][..];
    let parts = &["src/parts/a.ts", "src/parts/b.ts", "src/parts/deep/c.ts"][..];
    let all = &["src/parts/a.css", "src/parts/a.ts", "src/parts/b.ts", "src/parts/deep/c.ts"][..];
    for (patterns, found) in [
        (&["./parts/*.ts"][..], parts),
        (&["./parts/[!a]?.ts"], parts),
        (&["./parts/[ab]+.ts"], parts),
        (&["./parts/{a,b}+.ts"], parts),
        (&["./parts/a+.ts"], &[]),
        (&["./parts/a.ts"], &["src/parts/a.ts"]),
        (&["./parts/**/a.ts"], &["src/parts/a.ts"]),
        (&["./parts/*/c.ts"], &["src/parts/deep/c.ts"]),
        (&["./**/*.ts"], below),
        // No text after the last wildcard.
        (&["./parts/*.{ts,css}"], all),
        (&["./parts/a.*"], all),
        (&["./parts/@(a|b).ts"], all),
        (&["./parts/!(a).ts"], all),
        // A path is joined before it is matched.
        (&["./parts/*/../a.ts"], &["src/parts/a.ts"]),
        (&["./parts//*.ts"], parts),
        (&["./parts/deep/*.ts", "./parts/*.css"], &["src/parts/a.css", "src/parts/deep/c.ts"]),
        (&["../../*/top.ts"], &["top.ts"]),
        (&["../../elsewhere/*.ts"], &[]),
        (&["./gone/*.ts"], &[]),
    ] {
        assert_eq!(over(&PATHS, "src/registry.ts", patterns).0, found, "{patterns:?}");
    }
}

#[test]
fn a_module_below_a_directory_spelled_with_brackets_reads_it_as_a_name() {
    let paths = ["app/(docs)/page.tsx", "app/[slug]/a.ts", "app/[slug]/registry.ts", "app/s/a.ts"];
    assert_eq!(over(&paths, "app/[slug]/registry.ts", &["./*.ts"]).0, ["app/[slug]/a.ts"]);
    // Written in a pattern, a bracket is a name when escaped and a wildcard when not.
    assert_eq!(over(&paths, "app/registry.ts", &["./\\(docs\\)/**/*.tsx"]).0, ["app/(docs)/page.tsx"]);
    assert_eq!(over(&paths, "app/registry.ts", &["./\\[slug\\]/a.ts"]).0, ["app/[slug]/a.ts"]);
    assert_eq!(over(&paths, "app/registry.ts", &["./(docs)/*.tsx"]).0, paths);
    assert_eq!(over(&paths, "app/registry.ts", &["./\\s/*.tsx"]).0, ["app/(docs)/page.tsx"]);
}

/// The scan declines these directories for every import, so a file in one would
/// be a record whose own imports resolve to nothing.
#[test]
fn gives_no_file_in_a_directory_an_import_is_not_resolved_into() {
    let paths = ["app/build/a.ts", "app/coverage/route.ts", "app/dist/deep/a.ts", "app/only/dist/a.ts", "app/page.ts", "app/registry.ts"];
    let (found, witnessed) = over(&paths, "app/registry.ts", &["./**/*.ts"]);
    assert_eq!(found, ["app/build/a.ts", "app/page.ts"]);
    // `app` names `app/only` already, so only its own names say that a file was added to it.
    assert_eq!(witnessed, ["app", "app/build", "app/only"]);
    assert!(over(&paths, "app/registry.ts", &["./coverage/*.ts"]).0.is_empty());
}

#[test]
fn witnesses_each_directory_a_new_file_could_appear_in() {
    for (pattern, witnessed) in [
        ("./parts/*.ts", &["src/parts", "src/parts/deep"][..]),
        ("./gone/*.ts", &["src/gone"]),
        ("./parts/deep/**/*.ts", &["src/parts/deep"]),
    ] {
        assert_eq!(over(&PATHS, "src/registry.ts", &[pattern]).1, witnessed, "{pattern}");
    }
}
