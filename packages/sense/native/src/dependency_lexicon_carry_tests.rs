//! What a refresh carries when an input moved: every reading that input had no part in.

// compass: variance-authority.reach.relations

use std::fs;

use super::keep_tests::Fixture;
use crate::resolve::Tsconfig;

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
    fixture.tsconfig.replace(Tsconfig::Auto);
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

#[test]
fn a_declaration_file_that_appears_beside_an_unavailable_package_is_found_by_the_next_refresh_that_reads() {
    let fixture = beside_plain("carry-appears");
    fixture.write("node_modules/plain/index.d.ts", "export declare const plain: number;\n");
    fixture.write("node_modules/kit/index.d.ts", "export declare const other: number;\n");

    assert_eq!(fixture.refresh().unwrap().unavailable, 0);
    as_cold(&fixture);
}

#[test]
fn a_package_whose_only_file_goes_is_no_longer_located() {
    let fixture = beside_plain("carry-gone");
    fixture.write("node_modules/typed/package.json", r#"{"name":"typed","version":"1.0.0","types":"index.d.ts"}"#);
    fixture.write("node_modules/typed/index.d.ts", "export declare const typed: number;\n");
    fixture.write("lib/package.json", r#"{"name":"lib","dependencies":{"plain":"1","typed":"1"}}"#);
    fixture.refresh().unwrap();
    as_cold(&fixture);
    fs::remove_file(fixture.root.join("node_modules/typed/index.d.ts")).unwrap();

    fixture.refresh().unwrap();
    as_cold(&fixture);
}

#[test]
fn a_subpath_opened_by_a_directly_declared_types_package_is_found_when_its_own_manifest_moves() {
    let fixture = beside_plain("carry-types-opened");
    fixture.write("node_modules/@types/view/package.json", r#"{"name":"@types/view","version":"1.0.0","exports":{".":"./index.js"}}"#);
    fixture.write("node_modules/@types/view/index.js", "");
    fixture.write("node_modules/@types/view/extra.js", "");
    fixture.write("lib/package.json", r#"{"name":"lib","dependencies":{"plain":"1","@types/view":"1"}}"#);
    fixture.refresh().unwrap();
    as_cold(&fixture);
    fixture.write("node_modules/@types/view/package.json", r#"{"name":"@types/view","version":"1.0.0","exports":{".":"./index.js","./extra":"./extra.js"}}"#);

    fixture.refresh().unwrap();
    as_cold(&fixture);
}

#[test]
fn a_runtime_file_that_goes_is_missed_by_a_refresh_that_reads_for_another_package() {
    let fixture = beside_plain("carry-runtime-gone");
    fs::remove_file(fixture.root.join("node_modules/kit/index.js")).unwrap();
    fixture.write("node_modules/plain/README.md", "# Plain\n\nIt does more.\n");

    fixture.refresh().unwrap();
    as_cold(&fixture);
}

#[test]
fn a_re_exported_file_that_appears_is_read_by_a_refresh_that_reads_for_another_package() {
    let fixture = beside_plain("carry-re-export");
    fixture.write("node_modules/kit/index.d.ts", "export declare const kit: number;\nexport * from './deep/more';\n");
    fixture.write("node_modules/kit/deep/other.d.ts", "export {};\n");
    fixture.refresh().unwrap();
    as_cold(&fixture);
    fixture.write("node_modules/kit/deep/more.d.ts", "export declare const more: number;\n");
    fixture.write("node_modules/plain/README.md", "# Plain\n\nIt does more.\n");

    fixture.refresh().unwrap();
    as_cold(&fixture);
}

#[cfg(unix)]
#[test]
fn a_file_that_appears_in_a_types_package_linked_into_the_checkout_is_found_by_the_next_refresh_that_reads() {
    let fixture = beside_plain("carry-types-linked");
    fixture.write("types/view/package.json", r#"{"name":"@types/view","version":"1.0.0","main":"index.js","types":"view.d.ts"}"#);
    fixture.write("types/view/index.js", "");
    fs::create_dir_all(fixture.root.join("node_modules/@types")).unwrap();
    std::os::unix::fs::symlink(fixture.root.join("types/view"), fixture.root.join("node_modules/@types/view")).unwrap();
    fixture.write("lib/package.json", r#"{"name":"lib","dependencies":{"plain":"1","@types/view":"1"}}"#);
    fixture.refresh().unwrap();
    as_cold(&fixture);
    fixture.write("types/view/view.d.ts", "export declare const view: number;\n");
    fixture.write("node_modules/plain/README.md", "# Plain\n\nIt does more.\n");

    fixture.refresh().unwrap();
    as_cold(&fixture);
}

/// Refresh past an edit nothing else shows, and past one to `kit`, which a refresh always reads for.
fn refreshed_past_a_kit_edit(fixture: &Fixture) {
    fixture.refresh().unwrap();
    fixture.write("node_modules/kit/index.d.ts", "export declare const other: number;\n");
    fixture.refresh().unwrap();
    as_cold(fixture);
}

#[test]
fn a_types_package_whose_manifest_named_a_missing_file_is_found_once_it_names_one() {
    let fixture = beside_plain("carry-types-repaired");
    fixture.write("node_modules/@types/plain/package.json", r#"{"name":"@types/plain","version":"1.0.0","types":"gone.d.ts"}"#);
    fixture.write("node_modules/@types/plain/real.d.ts", "export declare const plain: number;\n");
    fixture.refresh().unwrap();
    as_cold(&fixture);
    fixture.write("node_modules/@types/plain/package.json", r#"{"name":"@types/plain","version":"1.0.0","types":"real.d.ts"}"#);

    refreshed_past_a_kit_edit(&fixture);
}

#[test]
fn a_manifest_without_a_version_is_read_again_when_it_gains_one() {
    let fixture = beside_plain("carry-versionless");
    fixture.write("node_modules/plain/package.json", r#"{"name":"plain","main":"index.js"}"#);
    fixture.refresh().unwrap();
    as_cold(&fixture);
    fixture.write("node_modules/plain/package.json", r#"{"name":"plain","version":"1.0.0","description":"Plain","main":"index.js"}"#);

    refreshed_past_a_kit_edit(&fixture);
}

#[test]
fn a_package_put_into_an_empty_directory_nearer_one_owner_is_resolved_for_it() {
    let fixture = beside_plain("carry-emptied");
    fixture.write("also/package.json", r#"{"name":"also","dependencies":{"plain":"1"}}"#);
    fixture.git(&["add", "also/package.json"]);
    fs::create_dir_all(fixture.root.join("lib/node_modules/plain")).unwrap();
    fixture.refresh().unwrap();
    as_cold(&fixture);
    fixture.write("lib/node_modules/plain/package.json", r#"{"name":"plain","version":"2.0.0","main":"index.js"}"#);
    fixture.write("lib/node_modules/plain/index.js", "");

    refreshed_past_a_kit_edit(&fixture);
}

#[cfg(unix)]
#[test]
fn a_link_that_leads_nowhere_in_one_workspace_leaves_the_others_carried() {
    let fixture = beside_plain("carry-dangling");
    fixture.write("zed/package.json", r#"{"name":"zed"}"#);
    fixture.git(&["add", "zed/package.json"]);
    fs::create_dir_all(fixture.root.join("zed/node_modules")).unwrap();
    std::os::unix::fs::symlink("gone", fixture.root.join("zed/node_modules/plain")).unwrap();
    fixture.refresh().unwrap();
    fixture.write("node_modules/kit/index.d.ts", "export declare const other: number;\n");

    assert_eq!(fixture.refresh().unwrap().reused, 1);
    as_cold(&fixture);
}

#[cfg(unix)]
#[test]
fn a_link_led_to_another_copy_with_the_same_manifest_is_followed_again() {
    let fixture = beside_plain("carry-retargeted");
    for copy in ["a", "b"] {
        fixture.write(&format!("node_modules/.store/typed-{copy}/node_modules/typed/package.json"), r#"{"name":"typed","version":"1.0.0","main":"index.js","types":"index.d.ts"}"#);
        fixture.write(&format!("node_modules/.store/typed-{copy}/node_modules/typed/index.js"), "");
        fixture.write(&format!("node_modules/.store/typed-{copy}/node_modules/typed/index.d.ts"), &format!("export declare const {copy}: number;\n"));
    }
    let link = fixture.root.join("node_modules/typed");
    std::os::unix::fs::symlink(".store/typed-a/node_modules/typed", &link).unwrap();
    fixture.write("lib/package.json", r#"{"name":"lib","dependencies":{"plain":"1","typed":"1"}}"#);
    fixture.refresh().unwrap();
    as_cold(&fixture);
    fs::remove_file(&link).unwrap();
    std::os::unix::fs::symlink(".store/typed-b/node_modules/typed", &link).unwrap();

    refreshed_past_a_kit_edit(&fixture);
}

#[test]
fn declarations_installed_above_the_checkout_are_found_by_the_next_refresh_that_reads() {
    let fixture = beside_plain(&format!("carry-above-{}/inner", std::process::id()));
    let above = fixture.root.parent().unwrap().to_owned();
    crate::git_fixture::write(&above, "node_modules/@types/plain/package.json", br#"{"name":"@types/plain","version":"1.0.0","types":"index.d.ts"}"#);
    crate::git_fixture::write(&above, "node_modules/@types/plain/index.d.ts", b"export declare const plain: number;\n");
    fixture.write("node_modules/kit/index.d.ts", "export declare const other: number;\n");

    let refreshed = fixture.refresh().unwrap();
    let cold = fixture.answers_as_cold();
    drop(fixture);
    fs::remove_dir_all(above).unwrap();
    assert_eq!(refreshed.unavailable, 0);
    assert!(cold);
}

#[test]
fn declarations_a_project_maps_the_types_request_onto_are_found_by_the_next_refresh_that_reads() {
    let fixture = beside_plain("carry-mapped-types");
    fixture.write("tsconfig.json", r#"{"compilerOptions":{"paths":{"@types/*":["./typings/*"]}}}"#);
    fixture.tsconfig.replace(Tsconfig::Named(fixture.root.join("tsconfig.json")));
    fixture.git(&["add", "tsconfig.json"]);
    fixture.update();
    assert_eq!(fixture.refresh().unwrap().unavailable, 1);
    fixture.write("typings/plain.d.ts", "export declare const plain: number;\n");
    fixture.write("node_modules/kit/index.d.ts", "export declare const other: number;\n");

    assert_eq!(fixture.refresh().unwrap().unavailable, 0);
    as_cold(&fixture);
}
