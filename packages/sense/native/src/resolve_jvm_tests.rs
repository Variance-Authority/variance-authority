//! Where a JVM import lands, against a world read from these files.

use std::collections::HashMap;

use super::{enclosing_types, resolve};
use crate::world::World;

/// Read, because a source root is derived from what a file says its package is.
const FILES: [(&str, &str); 5] = [
    ("src/main/java/a/b/Thing.java", "package a.b;\npublic class Thing {}\n"),
    ("src/main/java/a/b/Other.java", "package a.b;\nclass Other {}\n"),
    ("src/main/java/a/c/Far.java", "package a.c;\nclass Far {}\n"),
    ("src/test/java/a/b/ThingTest.java", "package a.b;\nclass ThingTest {}\n"),
    ("src/main/kotlin/a/b/helpers.kt", "package a.b\n\nfun parse() {}\n"),
];

fn landed(from: &str, request: &str) -> Vec<String> {
    landed_in(&FILES, from, request)
}

fn landed_in(files: &[(&str, &str)], from: &str, request: &str) -> Vec<String> {
    landed_as(files, from, request, false)
}

fn landed_as(files: &[(&str, &str)], from: &str, request: &str, item: bool) -> Vec<String> {
    let held: HashMap<&str, &str> = files.iter().copied().collect();
    let known: HashMap<String, u32> = files.iter().map(|(path, _)| (*path).to_owned()).zip(0..).collect();
    let parsing = |paths: &[&str]| paths.iter().map(|_| None).collect();
    let texting = |path: &str| held.get(path).map(|text| (*text).to_owned());
    let world = World::new(Some(&known), None).reading(&parsing, &texting);
    resolve(&world, from, request, item, &mut Vec::new())
}

#[test]
fn derives_the_source_root_from_what_the_file_says_its_package_is() {
    assert_eq!(landed("src/main/java/a/c/Far.java", "a.b.Thing"), ["src/main/java/a/b/Thing.java"]);
}

#[test]
fn unions_the_roots_so_a_test_reaches_the_class_it_tests() {
    assert_eq!(
        landed("src/test/java/a/b/ThingTest.java", "a.b.*"),
        ["src/main/java/a/b/Other.java", "src/main/java/a/b/Thing.java", "src/main/kotlin/a/b/helpers.kt"]
    );
}

#[test]
fn stops_at_the_file_when_a_segment_left_over_is_a_name_inside_it() {
    assert_eq!(landed("src/main/java/a/c/Far.java", "a.b.Thing.Inner"), ["src/main/java/a/b/Thing.java"]);
}

/// A qualified name in a body asks for each of its prefixes, so only the one
/// that is exactly a file lands: a longer one is a member, a shorter a package.
#[test]
fn lands_an_item_only_on_the_file_it_names_exactly() {
    let far = "src/main/java/a/c/Far.java";
    assert_eq!(landed_as(&FILES, far, "a.b.Thing", true), ["src/main/java/a/b/Thing.java"]);
    assert!(landed_as(&FILES, far, "a.b.Thing.Inner", true).is_empty());
    assert!(landed_as(&FILES, far, "a.b.parse", true).is_empty());
    assert!(landed_as(&FILES, far, "a.b", true).is_empty());
}

#[test]
fn lands_a_type_import_on_demand_on_the_file_of_its_type() {
    assert_eq!(landed("src/main/java/a/c/Far.java", "a.b.Thing.*"), ["src/main/java/a/b/Thing.java"]);
}

#[test]
fn lands_a_type_import_on_demand_of_a_nested_type_on_its_outermost_file() {
    assert_eq!(landed("src/main/java/a/c/Far.java", "a.b.Thing.Inner.*"), ["src/main/java/a/b/Thing.java"]);
}

#[test]
fn keeps_a_package_import_on_demand_to_the_package() {
    assert_eq!(
        landed("src/main/java/a/c/Far.java", "a.b.*"),
        ["src/main/java/a/b/Other.java", "src/main/java/a/b/Thing.java", "src/main/kotlin/a/b/helpers.kt"]
    );
}

#[test]
fn is_silent_about_a_type_import_on_demand_that_names_no_file() {
    assert!(landed("src/main/java/a/c/Far.java", "a.b.parse.*").is_empty());
}

#[test]
fn is_silent_about_a_package_of_one_segment_no_root_holds() {
    assert!(landed("src/main/java/a/c/Far.java", "Thing.*").is_empty());
}

#[test]
fn witnesses_the_type_file_a_type_import_on_demand_missed() {
    let held: HashMap<&str, &str> = FILES.iter().copied().collect();
    let known: HashMap<String, u32> = FILES.iter().map(|(path, _)| (*path).to_owned()).zip(0..).collect();
    let parsing = |paths: &[&str]| paths.iter().map(|_| None).collect();
    let texting = |path: &str| held.get(path).map(|text| (*text).to_owned());
    let world = World::new(Some(&known), None).reading(&parsing, &texting);
    let mut tried = Vec::new();
    assert!(resolve(&world, "src/main/java/a/c/Far.java", "a.b.Missing.*", false, &mut tried).is_empty());
    assert!(tried.contains(&"src/main/java/a/b/Missing.java".to_owned()), "{tried:?}");
}

#[test]
fn falls_back_to_the_package_when_a_kotlin_name_is_not_a_filename() {
    assert_eq!(landed("src/main/java/a/c/Far.java", "a.b.parse"), ["src/main/kotlin/a/b/helpers.kt"]);
}

#[test]
fn is_silent_about_the_platform_and_the_dependency_graph() {
    assert!(landed("src/main/java/a/b/Thing.java", "java.util.List").is_empty());
}

/// Two files declare `a.log.Logger`: a stub under a test root, shorter than the
/// real class's main root, and the real class.
const COPIES: [(&str, &str); 8] = [
    ("stub/pom.xml", ""),
    ("library/logging/pom.xml", ""),
    ("tools/pom.xml", ""),
    ("stub/src/test/java/a/log/Logger.java", "package a.log;\nclass Logger {}\n"),
    ("library/logging/src/main/java/a/log/Logger.java", "package a.log;\npublic class Logger {}\n"),
    ("app/src/main/java/a/app/Service.java", "package a.app;\nimport a.log.Logger;\nclass Service {}\n"),
    ("stub/src/test/java/a/log/LoggerUser.java", "package a.log;\nclass LoggerUser {}\n"),
    ("tools/src/test/java/a/tools/ToolTest.java", "package a.tools;\nimport a.log.Logger;\nclass ToolTest {}\n"),
];

#[test]
fn lands_a_main_import_on_the_main_copy_of_a_name_a_test_root_declares_too() {
    assert_eq!(landed_in(&COPIES, "app/src/main/java/a/app/Service.java", "a.log.Logger"), ["library/logging/src/main/java/a/log/Logger.java"]);
}

#[test]
fn lands_an_import_on_the_copy_in_the_importers_own_source_root() {
    assert_eq!(landed_in(&COPIES, "stub/src/test/java/a/log/LoggerUser.java", "a.log.Logger"), ["stub/src/test/java/a/log/Logger.java"]);
}

#[test]
fn lands_a_test_import_on_the_main_copy_before_another_modules_test_copy() {
    assert_eq!(landed_in(&COPIES, "tools/src/test/java/a/tools/ToolTest.java", "a.log.Logger"), ["library/logging/src/main/java/a/log/Logger.java"]);
}

/// The one copy of a third-party name is a stub in another module's test root;
/// the main code that imports it gets the real class from a jar.
const STUB: [(&str, &str); 5] = [
    ("app/pom.xml", ""),
    ("checks/pom.xml", ""),
    ("checks/src/test/java/org/vendor/web/Route.java", "package org.vendor.web;\npublic @interface Route {}\n"),
    ("checks/src/test/java/com/acme/checks/RouteCheckTest.java", "package com.acme.checks;\nimport org.vendor.web.Route;\nclass RouteCheckTest {}\n"),
    ("app/src/main/java/com/acme/app/Controller.java", "package com.acme.app;\nimport org.vendor.web.Route;\nclass Controller {}\n"),
];

#[test]
fn lands_a_main_import_on_nothing_when_its_only_copy_is_another_modules_test() {
    assert!(landed_in(&STUB, "app/src/main/java/com/acme/app/Controller.java", "org.vendor.web.Route").is_empty());
}

#[test]
fn lands_a_main_wildcard_import_on_nothing_when_its_package_is_only_in_another_modules_test() {
    assert!(landed_in(&STUB, "app/src/main/java/com/acme/app/Controller.java", "org.vendor.web.*").is_empty());
}

#[test]
fn lands_a_main_wildcard_import_on_the_main_files_of_a_package_a_test_root_holds_too() {
    let files = [
        ("app/pom.xml", ""),
        ("web/pom.xml", ""),
        ("checks/pom.xml", ""),
        ("web/src/main/java/org/vendor/web/Route.java", "package org.vendor.web;\npublic @interface Route {}\n"),
        ("checks/src/test/java/org/vendor/web/FakeRoute.java", "package org.vendor.web;\nclass FakeRoute {}\n"),
        ("app/src/main/java/com/acme/app/Controller.java", "package com.acme.app;\nimport org.vendor.web.*;\nclass Controller {}\n"),
    ];
    assert_eq!(
        landed_in(&files, "app/src/main/java/com/acme/app/Controller.java", "org.vendor.web.*"),
        ["web/src/main/java/org/vendor/web/Route.java"]
    );
}

#[test]
fn lands_a_main_kotlin_name_on_nothing_when_its_package_is_only_in_another_modules_test() {
    let files = [
        ("app/pom.xml", ""),
        ("checks/pom.xml", ""),
        ("checks/src/test/kotlin/org/vendor/web/routes.kt", "package org.vendor.web\n\nfun route() {}\n"),
        ("app/src/main/java/com/acme/app/Controller.java", "package com.acme.app;\nimport org.vendor.web.route;\nclass Controller {}\n"),
    ];
    assert!(landed_in(&files, "app/src/main/java/com/acme/app/Controller.java", "org.vendor.web.route").is_empty());
}

#[test]
fn lands_a_main_kotlin_files_own_package_on_its_main_files_and_not_on_its_tests() {
    let files = [
        ("app/build.gradle.kts", ""),
        ("app/src/main/kotlin/a/b/Foo.kt", "package a.b\n\nclass Foo\n"),
        ("app/src/main/kotlin/a/b/Bar.kt", "package a.b\n\nclass Bar\n"),
        ("app/src/test/kotlin/a/b/FooTest.kt", "package a.b\n\nclass FooTest\n"),
    ];
    assert_eq!(landed_in(&files, "app/src/main/kotlin/a/b/Foo.kt", "a.b.*"), ["app/src/main/kotlin/a/b/Bar.kt"]);
}

#[test]
fn lands_a_main_name_whose_only_file_is_in_a_test_root_on_its_packages_main_kotlin_files() {
    let files = [
        ("app/pom.xml", ""),
        ("app/src/test/java/a/b/parse.java", "package a.b;\nclass parse {}\n"),
        ("app/src/main/kotlin/a/b/helpers.kt", "package a.b\n\nfun parse() {}\n"),
        ("app/src/main/java/c/Far.java", "package c;\nimport a.b.parse;\nclass Far {}\n"),
    ];
    assert_eq!(landed_in(&files, "app/src/main/java/c/Far.java", "a.b.parse"), ["app/src/main/kotlin/a/b/helpers.kt"]);
}

#[test]
fn lands_a_test_wildcard_import_on_its_own_modules_test_files() {
    assert_eq!(
        landed_in(&STUB, "checks/src/test/java/com/acme/checks/RouteCheckTest.java", "org.vendor.web.*"),
        ["checks/src/test/java/org/vendor/web/Route.java"]
    );
}

#[test]
fn lands_a_test_import_on_the_only_copy_in_its_own_modules_tests() {
    assert_eq!(
        landed_in(&STUB, "checks/src/test/java/com/acme/checks/RouteCheckTest.java", "org.vendor.web.Route"),
        ["checks/src/test/java/org/vendor/web/Route.java"]
    );
}

#[test]
fn lands_a_main_import_on_nothing_when_every_copy_is_another_modules_test() {
    let files = [
        ("app/pom.xml", ""),
        ("one/pom.xml", ""),
        ("two/pom.xml", ""),
        ("one/src/test/java/org/vendor/web/Route.java", "package org.vendor.web;\npublic @interface Route {}\n"),
        ("two/src/test/java/org/vendor/web/Route.java", "package org.vendor.web;\npublic @interface Route {}\n"),
        ("app/src/main/java/com/acme/app/Controller.java", "package com.acme.app;\nimport org.vendor.web.Route;\nclass Controller {}\n"),
    ];
    assert!(landed_in(&files, "app/src/main/java/com/acme/app/Controller.java", "org.vendor.web.Route").is_empty());
}

/// A build file at the top is no module, so no module tells these test roots
/// apart: an unknown module is not another one.
#[test]
fn lands_a_test_import_on_the_only_copy_in_another_test_root_no_module_tells_apart() {
    let files = [
        ("pom.xml", ""),
        ("src/test/kotlin/x/FooTest.kt", "package x\nimport y.Helper\nclass FooTest\n"),
        ("src/test/java/y/Helper.java", "package y;\nclass Helper {}\n"),
    ];
    assert_eq!(landed_in(&files, "src/test/kotlin/x/FooTest.kt", "y.Helper"), ["src/test/java/y/Helper.java"]);
}

/// A Maven `test-jar` puts another module's test root on a test classpath,
/// and nothing in the layout says so.
#[test]
fn lands_a_test_import_on_the_only_copy_in_another_modules_test_root() {
    let files = [
        ("a/pom.xml", ""),
        ("b/pom.xml", ""),
        ("a/src/test/java/q/Fixture.java", "package q;\npublic class Fixture {}\n"),
        ("b/src/test/java/p/UserTest.java", "package p;\nimport q.Fixture;\nclass UserTest {}\n"),
    ];
    assert_eq!(landed_in(&files, "b/src/test/java/p/UserTest.java", "q.Fixture"), ["a/src/test/java/q/Fixture.java"]);
}

#[test]
fn lands_on_every_copy_that_nothing_tells_apart() {
    let files = [
        ("one/src/main/java/a/log/Logger.java", "package a.log;\nclass Logger {}\n"),
        ("two/src/main/java/a/log/Logger.java", "package a.log;\nclass Logger {}\n"),
        ("app/src/main/java/a/app/Service.java", "package a.app;\nclass Service {}\n"),
    ];
    assert_eq!(
        landed_in(&files, "app/src/main/java/a/app/Service.java", "a.log.Logger"),
        ["one/src/main/java/a/log/Logger.java", "two/src/main/java/a/log/Logger.java"]
    );
}

#[test]
fn lands_a_test_import_on_the_main_copy_before_a_test_copy_under_the_same_folder() {
    let files = [
        ("x/a/src/test/java/p/UserTest.java", "package p;\nimport q.Logger;\nclass UserTest {}\n"),
        ("x/b/src/test/java/q/Logger.java", "package q;\nclass Logger {}\n"),
        ("shared/src/main/java/q/Logger.java", "package q;\npublic class Logger {}\n"),
    ];
    assert_eq!(landed_in(&files, "x/a/src/test/java/p/UserTest.java", "q.Logger"), ["shared/src/main/java/q/Logger.java"]);
}

#[test]
fn lands_on_both_copies_in_other_modules_whatever_folder_they_share() {
    let files = [
        ("services/a/build.gradle", ""),
        ("services/a/src/main/java/p/User.java", "package p;\nimport q.Logger;\nclass User {}\n"),
        ("services/b/build.gradle", ""),
        ("libs/log/build.gradle", ""),
        ("services/b/src/main/java/q/Logger.java", "package q;\nclass Logger {}\n"),
        ("libs/log/src/main/java/q/Logger.java", "package q;\npublic class Logger {}\n"),
    ];
    assert_eq!(
        landed_in(&files, "services/a/src/main/java/p/User.java", "q.Logger"),
        ["libs/log/src/main/java/q/Logger.java", "services/b/src/main/java/q/Logger.java"]
    );
}

#[test]
fn lands_an_import_on_the_copy_in_the_importers_own_module() {
    let files = [
        ("app/build.gradle", ""),
        ("app/src/main/java/p/User.java", "package p;\nimport q.Logger;\nclass User {}\n"),
        ("app/src/generated/java/q/Logger.java", "package q;\nclass Logger {}\n"),
        ("lib/build.gradle", ""),
        ("lib/src/main/java/q/Logger.java", "package q;\npublic class Logger {}\n"),
    ];
    assert_eq!(landed_in(&files, "app/src/main/java/p/User.java", "q.Logger"), ["app/src/generated/java/q/Logger.java"]);
}

#[test]
fn reads_a_module_named_tests_as_main_code() {
    let files = [
        ("stub/src/test/java/q/Logger.java", "package q;\nclass Logger {}\n"),
        ("tests/pom.xml", ""),
        ("tests/src/main/java/q/Logger.java", "package q;\npublic class Logger {}\n"),
        ("app/src/main/java/p/User.java", "package p;\nimport q.Logger;\nclass User {}\n"),
    ];
    assert_eq!(landed_in(&files, "app/src/main/java/p/User.java", "q.Logger"), ["tests/src/main/java/q/Logger.java"]);
}

#[test]
fn lands_a_test_import_on_its_own_modules_other_test_root_before_a_main_copy_elsewhere() {
    let files = [
        ("m/build.gradle", ""),
        ("m/src/test/java/p/UserTest.java", "package p;\nimport q.Fake;\nclass UserTest {}\n"),
        ("m/src/test/kotlin/q/Fake.kt", "package q\nclass Fake\n"),
        ("lib/src/main/java/q/Fake.java", "package q;\npublic class Fake {}\n"),
    ];
    assert_eq!(landed_in(&files, "m/src/test/java/p/UserTest.java", "q.Fake"), ["m/src/test/kotlin/q/Fake.kt"]);
}

#[test]
fn lands_a_test_import_on_its_modules_main_copy_before_its_test_copy() {
    let files = [
        ("m/build.gradle", ""),
        ("m/src/test/java/p/UserTest.java", "package p;\nimport q.Logger;\nclass UserTest {}\n"),
        ("m/src/main/java/q/Logger.java", "package q;\npublic class Logger {}\n"),
        ("m/src/test/kotlin/q/Logger.kt", "package q;\nclass Logger\n"),
    ];
    assert_eq!(landed_in(&files, "m/src/test/java/p/UserTest.java", "q.Logger"), ["m/src/main/java/q/Logger.java"]);
}

#[test]
fn lands_on_the_java_file_when_one_root_holds_a_kotlin_file_of_the_same_name() {
    let files = [
        ("src/main/java/a/Foo.java", "package a;\npublic class Foo {}\n"),
        ("src/main/java/a/Foo.kt", "package a\nfun helper() {}\n"),
        ("src/main/java/b/User.java", "package b;\nimport a.Foo;\nclass User {}\n"),
    ];
    assert_eq!(landed_in(&files, "src/main/java/b/User.java", "a.Foo"), ["src/main/java/a/Foo.java"]);
}

/// Not a case of its own in `jvm.test.ts`: `packageOf`'s pattern, line-anchored and ASCII.
#[test]
fn reads_a_package_only_at_the_start_of_a_line() {
    let package = |text: &str| super::PACKAGE.captures(text).and_then(|found| found.get(1)).map(|name| name.as_str().to_owned());
    assert_eq!(package("// x\r\n  package a.b_c;\n").as_deref(), Some("a.b_c"));
    assert_eq!(package("x package a.b;\n"), None);
    assert_eq!(package("package\na.b;\n"), None);
}

/// The roots are the ones a single thread reading the tree in path order
/// derives, however many threads read the directories' package lines.
#[test]
fn derives_the_same_roots_on_one_thread_as_on_many() {
    let mut files: Vec<(String, String)> = Vec::new();
    for module in 0..64 {
        files.push((format!("m{module:02}/src/main/java/a/b/Thing.java"), "package a.b;\n".to_owned()));
        files.push((format!("m{module:02}/odd/Loose.java"), "class Loose {}\n".to_owned()));
        files.push((format!("m{module:02}/src/main/kotlin/c/d.kt"), format!("package c\n// {module}\n")));
    }
    files.sort_by(|left, right| crate::order::code_unit(&left.0, &right.0));
    let held: HashMap<&str, &str> = files.iter().map(|(path, text)| (path.as_str(), text.as_str())).collect();
    let known: HashMap<String, u32> = files.iter().map(|(path, _)| path.clone()).zip(0..).collect();
    let parsing = |paths: &[&str]| paths.iter().map(|_| None).collect();
    let texting = |path: &str| held.get(path).map(|text| (*text).to_owned());
    let built = |threads: usize| {
        let pool = rayon::ThreadPoolBuilder::new().num_threads(threads).build().unwrap();
        pool.install(|| super::roots(&World::new(Some(&known), None).reading(&parsing, &texting)))
    };
    let alone = built(1);
    assert!(alone.0.contains(&"m00/src/main/java".to_owned()) && alone.0.contains(&"m63/odd".to_owned()));
    for round in 0..16 {
        assert_eq!(built(8), alone, "round {round}");
    }
}

#[test]
fn reads_no_module_from_a_build_file_at_the_top_of_the_repository() {
    let files = [
        ("pom.xml", ""),
        ("a/src/test/java/p/UserTest.java", "package p;\nimport q.Logger;\nclass UserTest {}\n"),
        ("b/src/test/java/q/Logger.java", "package q;\nclass Logger {}\n"),
        ("c/pom.xml", ""),
        ("c/src/main/java/q/Logger.java", "package q;\npublic class Logger {}\n"),
    ];
    assert_eq!(landed_in(&files, "a/src/test/java/p/UserTest.java", "q.Logger"), ["c/src/main/java/q/Logger.java"]);
}

#[test]
fn reads_a_project_under_a_modules_test_resources_as_tests() {
    let files = [
        ("plugin/pom.xml", ""),
        ("plugin/src/test/resources/projects/demo/pom.xml", ""),
        ("plugin/src/test/resources/projects/demo/src/main/java/q/Logger.java", "package q;\nclass Logger {}\n"),
        ("lib/pom.xml", ""),
        ("lib/src/main/java/q/Logger.java", "package q;\npublic class Logger {}\n"),
        ("app/pom.xml", ""),
        ("app/src/main/java/p/User.java", "package p;\nimport q.Logger;\nclass User {}\n"),
    ];
    assert_eq!(landed_in(&files, "app/src/main/java/p/User.java", "q.Logger"), ["lib/src/main/java/q/Logger.java"]);
}

#[test]
fn reads_the_importers_own_root_from_its_package_line() {
    let files = [
        ("app/pom.xml", ""),
        ("app/src/main/java/a/Loose.java", "class Loose {}\n"),
        ("app/src/main/java/a/b/User.java", "package a.b;\nimport q.Logger;\nclass User {}\n"),
        ("app/src/main/java/q/Logger.java", "package q;\npublic class Logger {}\n"),
        ("app/src/generated/java/q/Logger.java", "package q;\npublic class Logger {}\n"),
    ];
    assert_eq!(landed_in(&files, "app/src/main/java/a/b/User.java", "q.Logger"), ["app/src/main/java/q/Logger.java"]);
}

/// A miss probes each root for the name's file, so the roots asked are those
/// whose directory for the package holds a JVM file, never every root that
/// holds the top-level name: forty modules under `com` add no probe.
#[test]
fn a_package_is_asked_only_of_the_roots_whose_directory_for_it_holds_a_jvm_file() {
    let mut files: Vec<(String, String)> = vec![
        ("app/src/main/java/com/acme/app/Service.java".to_owned(), "package com.acme.app;\nclass Service {}\n".to_owned()),
        ("app/src/test/java/com/acme/app/ServiceTest.java".to_owned(), "package com.acme.app;\nclass ServiceTest {}\n".to_owned()),
        // Declared one level up, so `com` is a root, and `""` holds `com/acme` too.
        ("com/acme/Odd.java".to_owned(), "package acme;\nclass Odd {}\n".to_owned()),
        ("a/Top.java".to_owned(), "package a;\nclass Top {}\n".to_owned()),
        // No package line, so its own directory is a root holding the empty package.
        ("lib/Loose.java".to_owned(), "class Loose {}\n".to_owned()),
    ];
    files.extend((0..40).map(|at| (format!("m{at}/src/main/java/com/acme/m{at}/Other.java"), format!("package com.acme.m{at};\nclass Other {{}}\n"))));
    let known: HashMap<String, u32> = files.iter().map(|(path, _)| path.clone()).zip(0..).collect();
    let parsing = |paths: &[&str]| paths.iter().map(|_| None).collect();
    let texting = |path: &str| files.iter().find(|(file, _)| file == path).map(|(_, text)| text.clone());
    let world = World::new(Some(&known), None).reading(&parsing, &texting);
    let index = super::index(&world);
    assert_eq!(index.holding_package("com/acme/app").collect::<Vec<_>>(), ["app/src/main/java", "app/src/test/java"]);
    assert_eq!(index.holding_package("com/acme").collect::<Vec<_>>(), [""]);
    assert_eq!(index.holding_package("acme").collect::<Vec<_>>(), ["com"]);
    assert_eq!(index.holding_package("com").count(), 0);
    assert_eq!(index.holding_package("").collect::<Vec<_>>(), ["lib"]);
}

/// A nested name that matches no file is witnessed at each prefix a file
/// could take, in the roots that hold that prefix's package and the importer
/// compiles against: an `Outer.java` added beside the importer's package would
/// be the file `a.b.Outer.Inner` means, and one added to a test root would not.
/// A root's own directory is never asked for a dotted name, since a type in
/// the unnamed package cannot be imported.
#[test]
fn a_nested_name_that_matches_no_file_is_witnessed_at_each_prefix_in_the_roots_holding_it() {
    let world_files = [
        ("lib/Loose.java", "class Loose {}\n"),
        ("src/main/java/a/b/Thing.java", "package a.b;\npublic class Thing {}\n"),
        ("src/test/java/a/b/ThingTest.java", "package a.b;\nclass ThingTest {}\n"),
    ];
    let known: HashMap<String, u32> = world_files.iter().map(|(path, _)| (*path).to_owned()).zip(0..).collect();
    let parsing = |paths: &[&str]| paths.iter().map(|_| None).collect();
    let texting = |path: &str| world_files.iter().find(|(file, _)| *file == path).map(|(_, text)| (*text).to_owned());
    let world = World::new(Some(&known), None).reading(&parsing, &texting);
    let mut tried = Vec::new();
    assert!(resolve(&world, "src/main/java/a/b/Thing.java", "a.b.Outer.Inner", false, &mut tried).is_empty());
    assert_eq!(tried, ["src/main/java/a/b/Outer.java"]);
}

#[test]
fn a_member_import_reaches_the_type_whose_file_a_proper_prefix_names_and_each_type_nested_down_to_the_member() {
    assert_eq!(enclosing_types("p.Flags.GREEN_BUTTON", "lib/src/main/java/p/Flags.java"), ["Flags"]);
    assert_eq!(enclosing_types("p.Limits.Paged.MAX", "lib/src/main/java/p/Limits.java"), ["Limits", "Paged"]);
    assert_eq!(enclosing_types("p.Limits.Paged.Deep.MAX", "lib/src/main/java/p/Limits.java"), ["Limits", "Paged", "Deep"]);
    assert_eq!(enclosing_types("p.Box.Lid", "lib/src/main/kotlin/p/Box.kt"), ["Box"]);
}

#[test]
fn an_import_of_a_file_or_of_a_package_function_reaches_no_type() {
    assert_eq!(enclosing_types("p.Flags", "lib/src/main/java/p/Flags.java"), [] as [&str; 0]);
    assert_eq!(enclosing_types("p.log.log", "lib/src/main/kotlin/p/log/log.kt"), [] as [&str; 0]);
    assert_eq!(enclosing_types("p.util.parse", "lib/src/main/kotlin/p/util/Helpers.kt"), [] as [&str; 0]);
    assert_eq!(enclosing_types("a.Foo.Foo", "src/main/java/a/Foo/Foo.java"), [] as [&str; 0]);
    assert_eq!(enclosing_types("p.Flags.GREEN", "lib/src/main/python/p/Flags.py"), [] as [&str; 0]);
}
