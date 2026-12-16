//! Every counted file's role over a fixture with a package, an application
//! whose manifest offers nothing, a helper only tests import, and files nothing
//! reaches.

use super::*;
use crate::entrypoints::Entrypoint;
use crate::orient_map_read::Named;

const PATHS: &[(&str, u32, bool, &[usize])] = &[
    // The application: no manifest entry; its pages are what `entrypoints` declares.
    ("apps/web/app/page.tsx", 1, false, &[1]),
    ("apps/web/src/button.tsx", 1, false, &[]),
    ("apps/web/scripts/seed.ts", 1, false, &[3]),
    ("apps/web/src/old.tsx", 1, false, &[]),
    // The package: its manifest offers `index.ts`.
    ("packages/kit/src/index.ts", 0, false, &[5]),
    ("packages/kit/src/util.ts", 0, false, &[]),
    ("packages/kit/src/index.test.ts", 0, true, &[4, 7]),
    ("packages/kit/src/build-fixture.ts", 0, false, &[5]),
    ("packages/kit/src/dead.ts", 0, false, &[]),
    // A package that declares nothing at all: its entries are computed.
    ("tools/x/run.ts", 2, false, &[]),
];

fn packages() -> Vec<Named> {
    [("@t/kit", "packages/kit"), ("web", "apps/web"), ("x", "tools/x")]
        .into_iter()
        .map(|(name, directory)| Named { name: name.to_owned(), directory: directory.to_owned() })
        .collect()
}

fn fold(entrypoints: &[Entrypoint]) -> Roles {
    let paths: Vec<String> = PATHS.iter().map(|(path, ..)| (*path).to_owned()).collect();
    let owner: Vec<u32> = PATHS.iter().map(|(_, owner, ..)| *owner).collect();
    let named: Vec<bool> = PATHS.iter().map(|(_, _, named, _)| *named).collect();
    let out: Vec<Vec<usize>> = PATHS.iter().map(|(.., out)| out.to_vec()).collect();
    let entries = vec![vec![4], Vec::new(), Vec::new()];
    roles(&paths, &owner, &out, &named, &entries, entrypoints).0
}

fn declared(patterns: &[&str]) -> Vec<Entrypoint> {
    vec![Entrypoint { directory: "apps/web".to_owned(), patterns: patterns.iter().map(|p| (*p).to_owned()).collect() }]
}

/// Each file's role, and the roots that reach it as `name (from)`.
fn said(roles: &Roles) -> Vec<(&'static str, Role, Vec<String>)> {
    PATHS
        .iter()
        .enumerate()
        .map(|(at, (path, ..))| {
            let roots = roles.reach[at].iter().map(|&root| { let root = &roles.roots[root as usize]; format!("{} ({})", root.name(&packages()), root.from.word()) }).collect();
            (*path, roles.role[at], roots)
        })
        .collect()
}

#[test]
fn each_file_is_production_test_support_or_a_loose_end_and_production_names_its_roots() {
    let roles = fold(&declared(&["app/**/page.tsx"]));
    let pages = || vec!["apps/web: app/**/page.tsx (config)".to_owned()];
    let kit = || vec!["@t/kit (manifest)".to_owned()];
    assert_eq!(
        said(&roles),
        vec![
            ("apps/web/app/page.tsx", Role::Production, pages()),
            ("apps/web/src/button.tsx", Role::Production, pages()),
            ("apps/web/scripts/seed.ts", Role::Loose, vec![]),
            ("apps/web/src/old.tsx", Role::Loose, vec![]),
            ("packages/kit/src/index.ts", Role::Production, kit()),
            ("packages/kit/src/util.ts", Role::Production, kit()),
            ("packages/kit/src/index.test.ts", Role::Test, vec![]),
            ("packages/kit/src/build-fixture.ts", Role::Support, vec![]),
            ("packages/kit/src/dead.ts", Role::Loose, vec![]),
            ("tools/x/run.ts", Role::Production, vec!["x (graph)".to_owned()]),
        ]
    );
}

#[test]
fn declaring_a_loose_end_in_entrypoints_makes_it_and_what_it_reaches_production() {
    let roles = fold(&declared(&["app/**/page.tsx", "scripts/*.ts"]));
    let scripts = vec!["apps/web: scripts/*.ts (config)".to_owned()];
    assert_eq!((roles.role[2], &roles.reach[2]), (Role::Production, &vec![2]));
    assert_eq!(said(&roles)[3], ("apps/web/src/old.tsx", Role::Production, scripts));
}

#[test]
fn a_declared_pattern_that_matches_no_file_is_a_root_that_reaches_nothing() {
    let roles = fold(&declared(&["app/**/page.tsx", "pages/**"]));
    let unmatched = roles.roots.iter().find(|root| root.name(&packages()) == "apps/web: pages/**").expect("the pattern is a root");
    assert_eq!(unmatched.starts, 0);
    assert!(roles.reach.iter().all(|roots| !roots.contains(&(roles.roots.iter().position(|root| root == unmatched).unwrap() as u32))));
}

#[test]
fn a_directory_entrypoints_declares_inside_a_computed_package_leaves_its_other_directories_computed() {
    // One package with no manifest entry: a cycle under `jvm/` that no file of
    // it is outside of, and a script under `tools/` nothing imports.
    let paths: Vec<String> = ["jvm/agent/Agent.java", "jvm/agent/Parts.java", "tools/run.mjs"].map(str::to_owned).to_vec();
    let out = vec![vec![1], vec![0], vec![]];
    let fold = |entrypoints: &[Entrypoint]| roles(&paths, &[0, 0, 0], &out, &[false; 3], &[Vec::new()], entrypoints);
    assert_eq!(fold(&[]).0.role, [Role::Loose, Role::Loose, Role::Production]);
    let declared = [Entrypoint { directory: "jvm/agent".to_owned(), patterns: vec!["Agent.java".to_owned()] }];
    let (roles, closure_roots) = fold(&declared);
    assert_eq!(roles.role, [Role::Production, Role::Production, Role::Production]);
    assert_eq!(roles.roots.iter().map(|root| root.from).collect::<Vec<_>>(), [Origin::Config, Origin::Graph]);
    assert_eq!(closure_roots, [vec![0, 2]], "the package's closure starts at both");
}

#[test]
fn a_test_a_declared_pattern_matches_stays_a_test_and_its_walk_stops_at_tests() {
    // `theme/**` matches a component and its test; the test imports a helper.
    let paths: Vec<String> = ["theme/a.tsx", "theme/a.test.tsx", "theme/make.ts"].map(str::to_owned).to_vec();
    let out = vec![vec![], vec![0, 2], vec![]];
    let declared = [Entrypoint { directory: String::new(), patterns: vec!["theme/**".to_owned()] }];
    let (roles, _) = super::roles(&paths, &[0, 0, 0], &out, &[false, true, false], &[Vec::new()], &declared);
    assert_eq!(roles.role, [Role::Production, Role::Test, Role::Production], "the helper the pattern matches is declared production");
    let declared = [Entrypoint { directory: String::new(), patterns: vec!["theme/*.tsx".to_owned()] }];
    let (roles, _) = super::roles(&paths, &[0, 0, 0], &out, &[false, true, false], &[Vec::new()], &declared);
    assert_eq!(roles.role, [Role::Production, Role::Test, Role::Support]);
}

/// The roles of `paths`, one package whose manifest offers nothing, under
/// `patterns` declared at the root; nothing imports anything.
fn by_path(paths: &[&str], patterns: &[&str]) -> Vec<Role> {
    let paths: Vec<String> = paths.iter().map(|path| (*path).to_owned()).collect();
    let by_path = crate::orient_map_read::ByPath::new();
    let named: Vec<bool> = paths.iter().map(|path| by_path.named(path, "")).collect();
    let declared: Vec<Entrypoint> = (!patterns.is_empty()).then(|| Entrypoint { directory: String::new(), patterns: patterns.iter().map(|p| (*p).to_owned()).collect() }).into_iter().collect();
    roles(&paths, &vec![0; paths.len()], &vec![Vec::new(); paths.len()], &named, &[Vec::new()], &declared).0.role
}

#[test]
fn a_declared_page_in_a_folder_named_like_a_test_folder_is_production() {
    let paths = ["app/api/test/route.ts", "app/e2e/page.tsx", "app/page.tsx"];
    assert_eq!(by_path(&paths, &["app/**/page.tsx", "app/**/route.ts"]), [Role::Production; 3]);
    assert_eq!(by_path(&paths, &[]), [Role::Test, Role::Test, Role::Production], "undeclared, the folder still says test");
}

#[test]
fn a_declared_file_whose_own_name_or_test_tools_folder_says_test_stays_a_test() {
    let paths = ["app/.storybook/preview.tsx", "app/__fixtures__/cart.ts", "app/__jest__/env.ts", "app/__mocks__/api.ts", "app/__stories__/Cart.tsx", "app/__tests__/render.tsx", "app/e2e/page.test.tsx", "app/page.test.tsx", "app/vitest.config.ts"];
    assert_eq!(by_path(&paths, &["app/**"]), [Role::Test; 9]);
}
