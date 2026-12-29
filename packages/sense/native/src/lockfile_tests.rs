use super::{changed_packages, package_name, read, Lockfile};

const CLASSIC: &str = include_str!("lockfile_fixtures/yarn-classic.txt");
const BERRY: &str = include_str!("lockfile_fixtures/yarn-berry.txt");
const PNPM: &str = include_str!("lockfile_fixtures/pnpm.txt");
const NPM: &str = include_str!("lockfile_fixtures/npm.txt");
/// Opens on the document pnpm writes for the package manager itself.
const ENVIRONMENT: &str = include_str!("lockfile_fixtures/pnpm-environment.txt");

const EACH: [(&str, &str); 4] = [("yarn.lock", CLASSIC), ("yarn.lock", BERRY), ("pnpm-lock.yaml", PNPM), ("package-lock.json", NPM)];

fn lock(path: &str, text: &str) -> Lockfile {
    read(path, text).unwrap_or_else(|why| panic!("{path}: {why}"))
}

fn moved(path: &str, before: &str, after: &str) -> Vec<String> {
    changed_packages(&lock(path, before), &lock(path, after)).into_iter().map(str::to_owned).collect()
}

fn refusal(path: &str, text: &str) -> String {
    read(path, text).expect_err("the lockfile is refused")
}

#[test]
fn every_format_installs_the_same_packages_and_leaves_the_workspace_out() {
    for (path, text) in EACH {
        let lock = lock(path, text);
        let names: Vec<_> = lock.identities.keys().map(String::as_str).collect();
        assert_eq!(names, ["@babel/code-frame", "jest-environment-jsdom", "jsdom", "whatwg-url"], "{}", lock.format);
    }
}

#[test]
fn every_format_relates_the_installed_packages_and_drops_what_nothing_installed() {
    for (path, text) in EACH {
        let lock = lock(path, text);
        let relations: Vec<_> = lock.relations().collect();
        assert_eq!(relations, [("jest-environment-jsdom", "jsdom"), ("jsdom", "whatwg-url")], "{}", lock.format);
    }
}

#[test]
fn a_bump_moves_the_one_package_whose_resolution_moved() {
    for (path, text) in EACH {
        assert_eq!(moved(path, text, &text.replace("24.1.0", "24.1.1")), ["jsdom"], "{path}");
        assert!(moved(path, text, text).is_empty(), "{path}");
    }
}

#[test]
fn a_package_that_left_moved() {
    let without = PNPM.replace("  whatwg-url@14.0.0:\n    resolution: {integrity: sha512-1lfMEm2==}\n", "");
    assert_ne!(without, PNPM);
    assert_eq!(moved("pnpm-lock.yaml", PNPM, &without), ["whatwg-url"]);
}

#[test]
fn another_package_manager_moves_every_package() {
    assert_eq!(changed_packages(&lock("yarn.lock", CLASSIC), &lock("pnpm-lock.yaml", PNPM)).len(), 4);
}

#[test]
fn a_workspace_version_moves_nothing() {
    assert!(moved("yarn.lock", BERRY, &BERRY.replace("0.0.0-use.local", "0.0.1-use.local")).is_empty());
}

#[test]
fn a_package_pnpm_keys_by_its_tarball_is_read_by_its_alias() {
    let url = "https://registry.npmjs.org/zod/-/zod-4.4.3.tgz";
    let alias = format!("\n  zod443@{url}:\n    resolution: {{integrity: sha512-ytENF==, tarball: {url}}}\n    version: 4.4.3\n\nsnapshots:\n");
    let text = PNPM.replace("\nsnapshots:\n", &alias);
    assert!(lock("pnpm-lock.yaml", &text).identities.contains_key("zod443"));
    assert_eq!(moved("pnpm-lock.yaml", &text, &text.replace("24.1.0", "24.1.1")), ["jsdom"]);
}

#[test]
fn a_pnpm_lockfile_that_opens_on_its_environment_compares_both_documents() {
    let bumped = ENVIRONMENT.replace("remove-accents@0.5.0", "remove-accents@0.5.1").replace("remove-accents: 0.5.0", "remove-accents: 0.5.1");
    assert_eq!(moved("pnpm-lock.yaml", ENVIRONMENT, &bumped), ["remove-accents"]);
    let after = lock("pnpm-lock.yaml", &bumped);
    let dependents: Vec<_> = after.relations().filter(|(_, on)| *on == "remove-accents").map(|(from, _)| from).collect();
    assert_eq!(dependents, ["@tanstack/match-sorter-utils"]);
    assert_eq!(moved("pnpm-lock.yaml", ENVIRONMENT, &ENVIRONMENT.replace("12.4.2", "12.4.3")), ["@pnpm/exe.darwin-arm64", "pnpm"]);
}

#[test]
fn a_windows_checkout_of_a_pnpm_lockfile_is_the_same_install() {
    let windows = format!("\u{feff}{}", ENVIRONMENT.replace('\n', "\r\n"));
    assert!(moved("pnpm-lock.yaml", ENVIRONMENT, &windows).is_empty());
}

#[test]
fn what_cannot_be_read_is_refused_by_name() {
    assert!(refusal("pnpm-lock.yaml", "lockfileVersion: '5.4'\n").contains("lockfileVersion 5.4"));
    assert!(refusal("yarn.lock", "__metadata:\n  version: 3\n").contains("__metadata.version 3"));
    assert!(refusal("package.json", "{}").contains("package.json is not a lockfile this reads"));
    assert!(refusal("package-lock.json", "not json").contains("is not JSON"));
    let alone = &ENVIRONMENT[..ENVIRONMENT.find("\n---\n").expect("a second document") + 1];
    assert!(refusal("pnpm-lock.yaml", alone).contains("no lockfile after its environment document"));
}

#[test]
fn an_unread_construct_is_refused_at_its_line_in_the_file() {
    let broken = ENVIRONMENT.replace("  solid-js@1.9.15: {}", "  solid-js@1.9.15: &anchor");
    let line = broken.lines().position(|line| line.ends_with("&anchor")).expect("the edit") + 1;
    let why = refusal("pnpm-lock.yaml", &broken);
    assert!(why.contains(&format!("line {line}:")), "{why}");
}

#[test]
fn a_descriptor_names_its_package_before_the_first_at_past_its_start() {
    assert_eq!(package_name("lodash@npm:^4.17.21"), "lodash");
    assert_eq!(package_name("@babel/core@7.24.7"), "@babel/core");
    assert_eq!(package_name("foo@npm:@scope/bar@1.0.0"), "foo");
}
