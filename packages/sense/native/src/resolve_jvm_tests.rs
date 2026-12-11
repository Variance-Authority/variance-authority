//! `where a JVM import lands` in `jvm.test.ts`, case for case.

use std::collections::HashMap;

use super::resolve;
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
    let held: HashMap<&str, &str> = files.iter().copied().collect();
    let known: HashMap<String, u32> = files.iter().map(|(path, _)| (*path).to_owned()).zip(0..).collect();
    let parsing = |paths: &[&str]| paths.iter().map(|_| None).collect();
    let texting = |path: &str| held.get(path).map(|text| (*text).to_owned());
    let world = World::new(Some(&known), None).reading(&parsing, &texting);
    resolve(&world, from, request)
}

/// The same world, each file read by its language's reader, so its declarations are known.
fn read_and_landed(files: &[(&str, &str)], from: &str, request: &str) -> Vec<String> {
    let held: HashMap<&str, &str> = files.iter().copied().collect();
    let known: HashMap<String, u32> = files.iter().map(|(path, _)| (*path).to_owned()).zip(0..).collect();
    let parsing = |paths: &[&str]| {
        paths.iter().map(|path| held.get(path).map(|source| crate::read_any::read_file(path, source, &oxc_allocator::Allocator::default(), true))).collect()
    };
    let texting = |path: &str| held.get(path).map(|text| (*text).to_owned());
    let world = World::new(Some(&known), None).reading(&parsing, &texting);
    let mut landed = resolve(&world, from, request);
    landed.sort();
    landed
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

#[test]
fn falls_back_to_the_package_when_a_kotlin_name_is_not_a_filename() {
    assert_eq!(read_and_landed(&FILES, "src/main/kotlin/a/c/far.kt", "a.b.parse"), ["src/main/kotlin/a/b/helpers.kt"]);
}

/// A package holding Java and Kotlin, each Kotlin file named for none of its types.
const MIXED: [(&str, &str); 3] = [
    ("src/main/java/a/b/Thing.java", "package a.b;\npublic class Thing {}\n"),
    ("src/main/kotlin/a/b/helpers.kt", "package a.b\n\nfun parse() {}\n"),
    ("src/main/kotlin/a/b/shapes.kt", "package a.b\n\nclass Widget\nobject Registry\n"),
];

#[test]
fn lands_a_java_name_only_on_the_kotlin_file_that_declares_the_type() {
    assert_eq!(read_and_landed(&MIXED, "src/main/java/a/b/Thing.java", "a.b.Widget"), ["src/main/kotlin/a/b/shapes.kt"]);
    assert_eq!(read_and_landed(&MIXED, "src/main/java/a/b/Thing.java", "a.b.Registry"), ["src/main/kotlin/a/b/shapes.kt"]);
}

#[test]
fn lands_a_java_name_no_kotlin_type_declares_nowhere_even_a_top_level_function() {
    assert!(read_and_landed(&MIXED, "src/main/java/a/b/Thing.java", "a.b.String").is_empty());
    assert!(read_and_landed(&MIXED, "src/main/java/a/b/Thing.java", "a.b.parse").is_empty());
}

#[test]
fn lands_a_java_name_of_a_kotlin_file_s_class_on_that_file() {
    assert_eq!(read_and_landed(&MIXED, "src/main/java/a/b/Thing.java", "a.b.HelpersKt"), ["src/main/kotlin/a/b/helpers.kt"]);
}

#[test]
fn keeps_a_kotlin_file_whose_declarations_are_unknown_in_a_java_name_s_answer() {
    // Nothing here was read, so neither Kotlin file is known to lack the name.
    assert_eq!(landed_in(&MIXED, "src/main/java/a/b/Thing.java", "a.b.String"), [
        "src/main/kotlin/a/b/helpers.kt",
        "src/main/kotlin/a/b/shapes.kt",
    ]);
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
