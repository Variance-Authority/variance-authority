use std::collections::HashMap;

use super::matched;
use crate::loads::GLOB;
use crate::world::World;

/// What `patterns` written in `file` match over `paths`, and the directories they witness.
fn over(paths: &[&str], file: &str, patterns: &[&str]) -> (Vec<String>, Vec<String>) {
    let known: HashMap<String, u32> = paths.iter().map(|path| (*path).to_owned()).zip(0..).collect();
    let mut candidates = Vec::new();
    let found = matched(&World::new(Some(&known), None), file, &format!("{GLOB}{}", patterns.join("\n")), &mut candidates);
    (found, candidates.iter().map(|directory| directory.trim_end_matches('\0').to_owned()).collect())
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
fn a_pattern_matches_listed_files_relative_to_its_module() {
    for (patterns, found) in [
        (&["./parts/*.ts"][..], &["src/parts/a.ts", "src/parts/b.ts"][..]),
        (&["./parts/a.ts"], &["src/parts/a.ts"]),
        (&["./parts/{a,x}.{ts,css}"], &["src/parts/a.css", "src/parts/a.ts"]),
        (&["../*.ts"], &["top.ts"]),
        (&["./parts/*/*.ts"], &["src/parts/deep/c.ts"]),
        // Never itself. Vite leaves out the dotted and the installed file; kept, they skip nothing.
        (&["./**/*.ts"], &["src/.hidden.ts", "src/node_modules/p/a.ts", "src/parts/a.ts", "src/parts/b.ts", "src/parts/deep/c.ts"]),
        (&["./.*.ts"], &["src/.hidden.ts"]),
        (&["./parts/*.ts", "!./parts/b.ts"], &["src/parts/a.ts"]),
        (&["./parts/**/*.ts", "!**/deep/**"], &["src/parts/a.ts", "src/parts/b.ts"]),
        (&["./parts/*.ts", "./parts/a.*"], &["src/parts/a.css", "src/parts/a.ts", "src/parts/b.ts"]),
        (&["../../*.ts"], &[]),
        (&["./gone/*.ts"], &[]),
    ] {
        assert_eq!(over(&PATHS, "src/registry.ts", patterns).0, found, "{patterns:?}");
    }
}

#[test]
fn a_directory_spelled_with_brackets_is_a_name() {
    let paths = ["app/(docs)/page.tsx", "app/[slug]/a.ts", "app/[slug]/registry.ts", "app/s/a.ts"];
    assert_eq!(over(&paths, "app/[slug]/registry.ts", &["./*.ts"]).0, ["app/[slug]/a.ts"]);
    assert_eq!(over(&paths, "app/registry.ts", &["./\\(docs\\)/*.tsx"]).0, ["app/(docs)/page.tsx"]);
}

#[test]
fn witnesses_each_directory_a_new_match_could_appear_in() {
    for (pattern, witnessed) in [
        ("./parts/*.ts", &["src/parts"][..]),
        ("./gone/*.ts", &["src/gone"]),
        ("./parts/*/*.ts", &["src/parts", "src/parts/deep"]),
        ("./parts/**/*.ts", &["src/parts", "src/parts/deep"]),
    ] {
        assert_eq!(over(&PATHS, "src/registry.ts", &[pattern]).1, witnessed, "{pattern}");
    }
}
