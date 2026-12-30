//! What a refresh carries when an input moved: every reading that input had no part in.

// compass: variance-authority.reach.relations

use std::fs;

use super::keep_tests::Fixture;

/// `kit` beside `plain`, which declares nothing, so its entry is unavailable, and which has words and a skill of its own.
fn beside_plain(name: &str) -> Fixture {
    let fixture = Fixture::new(name);
    fixture.write("node_modules/plain/package.json", r#"{"name":"plain","version":"1.0.0","description":"Plain","main":"index.js"}"#);
    fixture.write("node_modules/plain/index.js", "");
    fixture.write("node_modules/plain/README.md", "# Plain\n\nIt does little.\n");
    fixture.write("node_modules/plain/skills/use/SKILL.md", "---\nname: use\ndescription: Use plain\n---\n");
    fixture.write("lib/package.json", r#"{"name":"lib","dependencies":{"plain":"1"}}"#);
    fixture.write("lib/index.ts", "import 'plain';\n");
    fixture.git(&["add", "lib/package.json", "lib/index.ts"]);
    fixture.update();
    assert_eq!(fixture.kept(), Ok(false));
    assert_eq!(fixture.kept(), Ok(true));
    fixture
}

fn as_cold(fixture: &Fixture) {
    assert!(fixture.answers_as_cold(), "the warm catalogue is the cold one, byte for byte");
}

#[test]
fn a_declaration_edit_reads_its_own_entry_and_carries_the_unavailable_one() {
    let fixture = beside_plain("carry-source");
    fixture.write("node_modules/kit/index.d.ts", "export declare const other: number;\n");

    let refreshed = fixture.refresh().unwrap();
    assert_eq!((refreshed.packages, refreshed.unavailable, refreshed.reused), (2, 1, 1));
    as_cold(&fixture);
}

#[test]
fn a_dependency_added_to_one_workspace_carries_what_the_others_reached() {
    let fixture = beside_plain("carry-manifest");
    fixture.write("node_modules/late/package.json", r#"{"name":"late","version":"1.0.0","main":"index.js"}"#);
    fixture.write("node_modules/late/index.js", "");
    fixture.write("late/package.json", r#"{"name":"later"}"#);
    fixture.git(&["add", "late/package.json"]);
    fixture.refresh().unwrap();
    assert_eq!(fixture.kept(), Ok(true));
    fixture.write("late/package.json", r#"{"name":"later","dependencies":{"late":"1"}}"#);

    let refreshed = fixture.refresh().unwrap();
    assert_eq!((refreshed.packages, refreshed.reused), (3, 2));
    as_cold(&fixture);
}

#[test]
fn an_edit_to_an_unavailable_entrys_words_or_skills_is_read_again() {
    let fixture = beside_plain("carry-words");
    for (path, text) in [
        ("node_modules/plain/README.md", "# Plain\n\nIt does more.\n\nAnd more.\n"),
        ("node_modules/plain/skills/use/SKILL.md", "---\nname: use\ndescription: Use it well\n---\n"),
        ("node_modules/plain/skills/add/SKILL.md", "---\nname: add\ndescription: Add to it\n---\n"),
        ("node_modules/plain/package.json", r#"{"name":"plain","version":"1.1.0","description":"Plainer","main":"index.js"}"#),
    ] {
        fixture.write(path, text);
        assert_eq!(fixture.refresh().unwrap().reused, 1, "`kit` alone is carried past {path}");
        as_cold(&fixture);
    }
}

#[test]
fn a_package_installed_nearer_an_owner_is_resolved_again_for_that_owner_alone() {
    let fixture = beside_plain("carry-nearer");
    fixture.write("lib/node_modules/plain/package.json", r#"{"name":"plain","version":"2.0.0","main":"index.js"}"#);
    fixture.write("lib/node_modules/plain/index.js", "");

    assert_eq!(fixture.refresh().unwrap().reused, 1);
    as_cold(&fixture);
    fs::remove_dir_all(fixture.root.join("lib/node_modules")).unwrap();
    assert_eq!(fixture.refresh().unwrap().reused, 1);
    as_cold(&fixture);
}

#[test]
fn declarations_installed_beside_an_unavailable_package_are_found() {
    let fixture = beside_plain("carry-types");
    fixture.write("node_modules/@types/plain/package.json", r#"{"name":"@types/plain","version":"1.0.0","types":"index.d.ts"}"#);
    fixture.write("node_modules/@types/plain/index.d.ts", "export declare const plain: number;\n");

    assert_eq!(fixture.refresh().unwrap().unavailable, 0);
    as_cold(&fixture);
    // The scope directory moves alone, and then the manifest in it.
    fixture.write("node_modules/@types/other/package.json", r#"{"name":"@types/other","version":"1.0.0"}"#);
    fixture.refresh().unwrap();
    as_cold(&fixture);
    fixture.write("node_modules/@types/plain/package.json", r#"{"name":"@types/plain","version":"1.0.0","types":"gone.d.ts"}"#);
    fixture.refresh().unwrap();
    as_cold(&fixture);
}

#[test]
fn an_unavailable_entry_is_read_again_when_the_owner_it_names_goes() {
    let fixture = beside_plain("carry-home");
    fixture.write("also/package.json", r#"{"name":"also","dependencies":{"plain":"1"}}"#);
    fixture.git(&["add", "also/package.json"]);
    fixture.refresh().unwrap();
    // `also` sorts before `lib`, so the reason names it until it goes.
    fixture.write("also/package.json", r#"{"name":"also"}"#);

    fixture.refresh().unwrap();
    as_cold(&fixture);
}

#[test]
fn a_failing_specifier_mapped_onto_another_workspace_is_read_again_with_its_manifest() {
    let fixture = beside_plain("carry-mapped");
    fixture.tsconfig.set(true);
    // `plain/sub` is no file of the package, and is mapped onto a workspace whose entry is not there: it is in `out/`.
    fixture.write("tsconfig.json", r#"{"compilerOptions":{"paths":{"plain/sub":["./target"]}}}"#);
    fixture.write("target/package.json", r#"{"name":"target","main":"dist/main.js","types":"dist/main.d.ts"}"#);
    fixture.write("target/out/main.js", "export const sub = 1;\n");
    fixture.write("target/out/main.d.ts", "export declare const sub: number;\n");
    fixture.write("lib/index.ts", "import 'plain';\nimport 'plain/sub';\n");
    fixture.git(&["add", "tsconfig.json", "target", "lib/index.ts"]);
    fixture.update();
    fixture.refresh().unwrap();
    // A refresh that carries comes between, and must not lose that the failure read `target`.
    fixture.write("node_modules/kit/index.d.ts", "export declare const other: number;\n");
    fixture.refresh().unwrap();
    as_cold(&fixture);
    fixture.write("target/package.json", r#"{"name":"target","main":"out/main.js","types":"out/main.d.ts"}"#);

    fixture.refresh().unwrap();
    as_cold(&fixture);
}
