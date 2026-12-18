use super::*;
use crate::source_query::tests::{open, tree_of};

fn asked(packages: &[(&str, Option<&[&str]>)], harness: &[&str], tests: &[&str], recorded: &[(&str, u32, u32)]) -> ScopesToCount {
    let strings = |values: &[&str]| values.iter().map(|value| value.to_string()).collect();
    ScopesToCount {
        root: "/repo".to_owned(),
        packages: packages.iter().map(|(directory, patterns)| EntryToScope { directory: directory.to_string(), patterns: patterns.map(strings) }).collect(),
        harness: strings(harness),
        tests: strings(tests),
        recorded: recorded.iter().map(|(file, _, _)| file.to_string()).collect(),
        regions: recorded.iter().map(|(_, regions, _)| *regions).collect(),
        run: recorded.iter().map(|(_, _, run)| *run).collect(),
        older: vec![0; recorded.len()],
        not_known: recorded.iter().map(|(_, _, run)| u32::from(*run > 0)).collect(),
    }
}

/// `app` imports `lib`, and a type of `kit`; the config imports a setup that imports `lib/util`.
fn sample() -> (Vec<u8>, Vec<&'static str>) {
    let paths = vec![
        "app/main.ts", "app/main.stories.ts", "app/orphan.ts", "app/types.d.ts",
        "kit/types.ts", "lib/index.ts", "lib/util.ts", "setup.ts", "vitest.config.ts",
    ];
    let edges = [
        ("app/main.ts", "lib/index.ts", "imports"), ("app/main.ts", "kit/types.ts", "type"), ("app/main.stories.ts", "app/main.ts", "imports"),
        ("lib/index.ts", "lib/util.ts", "imports"), ("vitest.config.ts", "setup.ts", "imports"), ("setup.ts", "lib/util.ts", "imports"),
        ("vitest.config.ts", "kit/types.ts", "type"),
    ];
    (tree_of(&paths, &edges, &[]), paths)
}

fn sizes(paths: &[&str], graph: &Graph) -> Vec<Option<Size>> {
    (0..graph.nodes() as u32).map(|id| {
        let path = graph.path(id);
        (paths.contains(&path) && product_source(&format!("/repo/{path}"))).then_some((10, 2, if path == "app/orphan.ts" { NONE } else { 3 }))
    }).collect()
}

fn sum(files: u32, regions: f64, uncut: u32) -> SizeSum {
    SizeSum { files, lines: f64::from(files * 2), bytes: f64::from(files * 10), regions, uncut }
}

#[test]
fn each_package_counts_its_own_files_and_what_they_reach_in_one_pass() {
    let (bytes, paths) = sample();
    let tree = open(&bytes, "");
    // The harness is named by what the tests rest on; the addon walks it to `setup.ts` and `lib/util.ts`.
    let asked = asked(&[("app", None), ("lib", None)], &["vitest.config.ts"], &["app/main.stories.ts"], &[("app/main.ts", 2, 1), ("lib/index.ts", 4, 0)]);
    let counted = count(&tree, &sizes(&paths, &tree.graph), &asked);

    let [app, lib] = &counted.packages[..] else { panic!("two packages") };
    // `app` holds main, its story the suite runs as a test, and the orphan the parse could not cut; the declaration is no product source.
    assert_eq!(app.own, Some(ScopeCount { held: 3, files: 2, unloaded: sum(1, 0.0, 1), regions: 2.0, run: 1.0, not_known: 1.0, ..ScopeCount::default() }));
    // It reaches `lib` and, by a type, `kit`: the walk of a scope takes every import.
    assert_eq!(app.uses, Some(ScopeCount {
        held: 6, files: 5, before: sum(1, 3.0, 0), unloaded: sum(2, 3.0, 1), regions: 6.0, run: 1.0, not_known: 1.0, ..ScopeCount::default()
    }));
    assert_eq!(lib.own, Some(ScopeCount { held: 2, files: 2, before: sum(1, 3.0, 0), regions: 4.0, ..ScopeCount::default() }));
    assert_eq!(lib.seeds, "directory");
    assert_eq!(counted.owned_in_scope, [true, true]);
    assert!(counted.harness_read);
}

#[test]
fn the_harness_is_walked_from_its_entries_past_no_type_import_and_a_directory_is_every_file_under_it() {
    let (bytes, _) = sample();
    let tree = open(&bytes, "");
    let reached = |harness: &[&str]| {
        let harness: Vec<String> = harness.iter().map(|entry| entry.to_string()).collect();
        tree.harness_reaches(harness, ["vitest.config.ts", "setup.ts", "lib/util.ts", "kit/types.ts", "lib/index.ts", "app/main.ts"].map(String::from).to_vec())
    };
    // `vitest.config.ts` imports a type of `kit`, which no run loads.
    assert_eq!(reached(&["vitest.config.ts", ".nvmrc"]), Some(vec![true, true, true, false, false, false]));
    assert_eq!(reached(&["lib"]), Some(vec![false, false, true, false, true, false]), "a directory seeds every file under it");
    assert_eq!(reached(&[".nvmrc", "ci/workflows"]), None, "nothing the tree holds: nothing is before reach");
    assert_eq!(reached(&[""]), None, "an empty entry names no file, not the whole repository");
}

#[test]
fn declared_entry_points_seed_the_walk_and_a_recorded_file_they_miss_is_out_of_its_owners_scope() {
    let (bytes, paths) = sample();
    let tree = open(&bytes, "");
    let asked = asked(&[("app", Some(&["main.ts", "gone.ts"])), ("lib", Some(&["util.ts"])), ("nowhere", None)], &["absent.ts"], &[], &[("lib/index.ts", 4, 0)]);
    let counted = count(&tree, &sizes(&paths, &tree.graph), &asked);

    let [app, lib, nowhere] = &counted.packages[..] else { panic!("three packages") };
    assert_eq!((app.seeds.as_str(), app.unmatched.clone()), ("entrypoints", Some(vec!["gone.ts".to_owned()])));
    assert_eq!(app.own.as_ref().map(|own| own.files), Some(1), "the orphan and the test are not reached from main");
    assert_eq!(lib.own.as_ref().map(|own| (own.files, own.regions)), Some((1, 0.0)), "only util is reached from util");
    assert_eq!(nowhere.missed.as_deref(), Some("the source index holds no file under \"nowhere\"; spell the directory from the repository root"));
    assert_eq!(counted.owned_in_scope, [false], "lib/index.ts is reached by app, not from lib's own entry point");
    assert!(!counted.harness_read, "the tree holds no file of `absent.ts`");
}

#[test]
fn a_type_import_is_walked_and_a_cycle_ends() {
    let paths = ["a/x.ts", "core/one.ts", "core/two.ts", "kit/t.ts"];
    let edges = [("a/x.ts", "core/one.ts", "imports"), ("core/one.ts", "core/two.ts", "imports"), ("core/two.ts", "core/one.ts", "imports"), ("a/x.ts", "kit/t.ts", "type")];
    let tree = open(&tree_of(&paths, &edges, &[]), "");
    let counted = count(&tree, &sizes(&paths, &tree.graph), &asked(&[("a", None)], &[], &[], &[]));

    let uses = counted.packages[0].uses.as_ref().map(|uses| uses.files);
    assert_eq!(uses, Some(4), "x, both files of the cycle once each, and the type it imports");
}

#[test]
fn an_inner_package_owns_its_files_and_the_outer_reaches_them_without_owning_them() {
    let paths = ["lib/a.ts", "lib/inner/b.ts"];
    let tree = open(&tree_of(&paths, &[("lib/a.ts", "lib/inner/b.ts", "imports")], &[]), "");
    let counted = count(&tree, &sizes(&paths, &tree.graph), &asked(&[("lib", None), ("lib/inner", None)], &[], &[], &[("lib/inner/b.ts", 3, 1)]));

    let [outer, inner] = &counted.packages[..] else { panic!("two packages") };
    let files = |count: &Option<ScopeCount>| count.as_ref().map(|count| count.files);
    assert_eq!((files(&outer.own), files(&outer.uses)), (Some(1), Some(2)));
    assert_eq!((files(&inner.own), inner.own.as_ref().map(|own| own.regions)), (Some(1), Some(3.0)));
    assert_eq!(counted.owned_in_scope, [true], "the recorded file is in its own package's scope");
}

/// More packages than workers, each reaching one shared core: every walk sees the core whole, though the visited columns are reused.
#[test]
fn many_packages_reaching_one_core_each_count_it_whole() {
    let names: Vec<String> = (0..200).map(|at| format!("p{at:03}/main.ts")).chain((0..20).map(|at| format!("core/{at:02}.ts"))).collect();
    let paths: Vec<&str> = names.iter().map(String::as_str).collect();
    let mut edges: Vec<(&str, &str, &str)> = paths[..200].iter().map(|&main| (main, "core/00.ts", "imports")).collect();
    edges.extend(paths[200..].windows(2).map(|pair| (pair[0], pair[1], "imports")));
    let tree = open(&tree_of(&paths, &edges, &[]), "");
    let directories: Vec<String> = (0..200).map(|at| format!("p{at:03}")).collect();
    let packages: Vec<(&str, Option<&[&str]>)> = directories.iter().map(|directory| (directory.as_str(), None)).collect();
    let counted = count(&tree, &sizes(&paths, &tree.graph), &asked(&packages, &[], &[], &[]));

    assert!(counted.packages.iter().all(|package| package.uses.as_ref().map(|uses| uses.files) == Some(21)), "its own file and the 20 of the core");
}

#[test]
fn a_recorded_file_without_a_count_in_every_column_is_refused() {
    let (bytes, _) = sample();
    let mut asked = asked(&[("app", None)], &[], &[], &[("app/main.ts", 2, 1)]);
    asked.older.clear();
    let refused = open(&bytes, "").package_scopes(asked).err().map(|error| error.reason);
    assert!(refused.is_some_and(|reason| reason.contains("one count in each column")));
}
