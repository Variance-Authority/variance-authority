//! An update of the questions reads what moved, and answers as a cold store of the same tree does.

// compass: variance-authority.report.agent-surface

use super::*;

const NAMES: [&str; 18] = ["widget0", "widget3", "label3", "three", "later", "widget4", "inner", "innermost", "appeared", "widget5", "ring", "ringed", "widget6", "widget12", "asks", "shared", "label7", "widget40"];

fn write(fixture: &Fixture, at: &str, text: &str) {
    let at = Path::new(&fixture.root).join(at);
    fs::create_dir_all(at.parent().unwrap()).unwrap();
    fs::write(at, text).unwrap();
}

/// What a store says it was read off and could not read.
fn read_off(fixture: &Fixture) -> (Vec<String>, Vec<String>) {
    let files = crate::help_store_files::StoreFiles::read(&format!("{}.help.bin", fixture.index)).unwrap();
    let rows = fs::read(files.layer().unwrap_or_else(|| files.rows())).unwrap();
    let stored = crate::stored::Stored::open_as(&rows, crate::help_store::FORMAT, crate::help_store::VERSION).unwrap();
    let inputs: Vec<crate::publication_inputs::Input> = serde_json::from_slice(stored.u8s(crate::publication_inputs::COLUMN).unwrap()).unwrap();
    let mut inputs: Vec<String> = inputs.iter().map(|input| serde_json::to_string(input).unwrap()).collect();
    inputs.sort();
    inputs.dedup();
    (inputs, stored.u32s("unreadable").unwrap().iter().map(|id| stored.text(id).to_owned()).collect())
}

/// Publishes what moved as a layer, and compares every answer, and what each was read off, with a cold store's.
fn updated(fixture: &Fixture, step: &str) {
    fixture.refresh();
    let said = fixture.publish();
    assert!(said.starts_with("questions: published") && !said.contains("read whole"), "{step}: {said}");
    assert!(crate::help_store_files::StoreFiles::read(&format!("{}.help.bin", fixture.index)).unwrap().layer().is_some(), "{step}: no layer");
    let cold = cold(fixture);
    let ((read, unreadable), (cold_read, cold_unreadable)) = (read_off(fixture), read_off(&cold));
    assert_eq!(unreadable, cold_unreadable, "{step}");
    // A README the rows under the layer were read off is asked again too, though nothing looks there now.
    assert!(cold_read.iter().all(|input| read.contains(input)), "{step}: {read:#?} for {cold_read:#?}");
    let (held, whole) = (answers(fixture, &NAMES).join("\n"), answers(&cold, &NAMES).join("\n"));
    let differing: Vec<_> = held.lines().zip(whole.lines()).filter(|(held, whole)| held != whole).take(5).collect();
    assert!(held == whole, "{step}: {differing:#?}");
}

#[test]
fn a_one_file_edit_reads_that_file_and_walks_the_entries_it_reaches() {
    let fixture = workspace(PACKAGES);
    write(&fixture, "packages/p7/src/index.ts", "import { shared as other } from '@fixture/p0';\nexport function widget7(): number { return 70; }\nexport const label7 = other;\nexport const shared = 7;\n");
    fixture.refresh();
    let said = fixture.publish();

    // The entry it is, and the one its import lands on.
    assert_eq!(crate::help_update::counted::at(&fixture.root), Some((1, 2)), "{said}");
}

#[test]
fn every_kind_of_edit_after_another_answers_as_a_cold_store() {
    let fixture = workspace(PACKAGES);
    let steps: [(&str, &str, &str); 14] = [
        ("a file asks for a name nobody hands out", "packages/p12/src/index.ts", "import { later } from '@fixture/p3';\nexport const asks = later;\n"),
        ("the name is handed out", "packages/p3/src/index.ts", "/** Came later. */\nexport const later = 1;\nexport const three = 3;\nexport const shared = 3;\n"),
        ("a used name is gone again", "packages/p3/src/index.ts", "export const three = 3;\nexport const shared = 3;\n"),
        ("a README beside a package speaks of its name", "packages/p3/README.md", "# p3\n\n`three` counts to three.\n"),
        ("that README is edited", "packages/p3/README.md", "# p3\n\n`three` counts further than two.\n"),
        ("the root README speaks", "README.md", "# All\n\n`widget40` is the fortieth widget.\n"),
        ("an entry hands on files that are absent", "packages/p4/src/index.ts", "export * from './inner';\nexport { appeared } from './appeared';\n"),
        ("one of them appears", "packages/p4/src/inner.ts", "/** Inside. */\nexport const inner = 1;\nexport * from './innermost';\n"),
        ("one behind it appears", "packages/p4/src/innermost.ts", "/** Further inside. */\nexport const innermost = 2;\n"),
        ("the other appears", "packages/p4/src/appeared.ts", "export const appeared = 3;\n"),
        ("a file behind an entry is edited", "packages/p4/src/innermost.ts", "/** Still further inside. */\nexport function innermost(): number { return 2; }\n"),
        ("an entry hands on a cycle", "packages/p5/src/index.ts", "export * from './ring';\nexport const ringed = 1;\n"),
        ("the cycle closes", "packages/p5/src/ring.ts", "export * from './index';\n/** Round. */\nexport const ring = 1;\n"),
        ("the cycle is edited", "packages/p5/src/ring.ts", "export * from './index';\nexport { widget6 } from '@fixture/p6';\n/** Rounder. */\nexport const ring = 2;\n"),
    ];
    for (step, at, text) in steps {
        write(&fixture, at, text);
        updated(&fixture, step);
    }
    fs::remove_file(Path::new(&fixture.root).join("packages/p4/src/inner.ts")).unwrap();
    updated(&fixture, "a file behind an entry is gone");
    fs::remove_file(Path::new(&fixture.root).join("packages/p3/README.md")).unwrap();
    updated(&fixture, "a README is gone");
    fs::write(Path::new(&fixture.root).join("packages/p9/src/broken.ts"), b"export const broken = '\xff';\n").unwrap();
    updated(&fixture, "a file is not UTF-8");
    assert!(read_off(&fixture).1.iter().any(|file| file.contains("broken.ts")), "{:?}", read_off(&fixture).1);
    write(&fixture, "packages/p7/src/index.ts", "export const label7 = 7;\n");
    updated(&fixture, "another file is edited beside it");
}

#[test]
fn packages_that_share_a_name_are_read_whole() {
    let fixture = workspace(PACKAGES);
    write(&fixture, "packages/p8/package.json", r#"{"name":"@fixture/p3","exports":"./src/index.ts"}"#);
    let fixture = cold_in_place(fixture);

    write(&fixture, "packages/p3/src/index.ts", "/** Three, edited. */\nexport function widget3(): number { return 33; }\nexport const shared = 3;\n");
    fixture.refresh();
    let said = fixture.publish();
    assert!(said.contains("(read whole: two packages share a name)"), "{said}");
    assert_eq!(answers(&fixture, &NAMES), answers(&cold(&fixture), &NAMES));
}

#[test]
fn an_importer_nobody_edited_follows_what_its_specifier_resolves_to() {
    let fixture = workspace(PACKAGES);
    write(&fixture, "packages/p4/src/index.ts", "export * from './inner';\n");
    write(&fixture, "packages/p4/src/inner/index.ts", "/** In the folder. */\nexport const inner = 1;\nexport const innermost = 1;\n");
    write(&fixture, "packages/p12/src/index.ts", "import { inner, innermost } from '@fixture/p4';\nexport const asks = [inner, innermost];\n");
    let fixture = cold_in_place(fixture);

    write(&fixture, "packages/p4/src/inner.ts", "/** Beside the folder. */\nexport const inner = 2;\n");
    updated(&fixture, "a file shadows the folder");
    fs::remove_file(Path::new(&fixture.root).join("packages/p4/src/inner.ts")).unwrap();
    updated(&fixture, "the shadowing file is gone");
}

#[test]
fn a_file_under_a_manifest_that_is_no_member_follows_an_edit() {
    let fixture = workspace(PACKAGES);
    write(&fixture, "packages/p4/fixtures/package.json", r#"{"private":true}"#);
    write(&fixture, "packages/p4/fixtures/use.ts", "import { widget3 } from '@fixture/p3';\nexport const used = widget3;\n");
    write(&fixture, "tools/other/package.json", r#"{"name":"other"}"#);
    write(&fixture, "tools/other/use.ts", "import { widget3 } from '@fixture/p3';\nexport const used = widget3;\n");
    let fixture = cold_in_place(fixture);

    write(&fixture, "packages/p4/fixtures/use.ts", "import { widget3, label3 } from '@fixture/p3';\nexport const used = [widget3, label3];\n");
    updated(&fixture, "a file under a nameless manifest is edited");
    write(&fixture, "tools/other/use.ts", "import { label3 } from '@fixture/p3';\nexport const used = label3;\n");
    updated(&fixture, "a file under a manifest that is no member is edited");
}

#[test]
fn a_cycle_in_the_cold_rows_and_a_star_over_a_missing_file_follow_an_edit() {
    let fixture = workspace(PACKAGES);
    write(&fixture, "packages/p5/src/index.ts", "export * from './ring';\nexport const ringed = 1;\n");
    write(&fixture, "packages/p5/src/ring.ts", "export * from './index';\nexport * from '@fixture/p6';\nexport const ring = 1;\n");
    write(&fixture, "packages/p6/src/index.ts", "export * from '@fixture/p5';\nexport const widget6 = 6;\n");
    write(&fixture, "packages/p4/src/index.ts", "export * from './inner';\n");
    write(&fixture, "packages/p12/src/index.ts", "import { inner, ring } from '@fixture/p4';\nimport { later } from '@fixture/p6';\nexport const asks = [inner, ring, later];\n");
    let fixture = cold_in_place(fixture);

    write(&fixture, "packages/p5/src/ring.ts", "export * from './index';\nexport * from '@fixture/p6';\n/** Later. */\nexport const later = 1;\n");
    updated(&fixture, "a cycle through two packages gains a name asked for before");
    write(&fixture, "packages/p4/src/inner.ts", "export const inner = 1;\nexport { ringed as ring } from '@fixture/p5';\n");
    updated(&fixture, "a missing file appears behind a star");
}

/// The fixture with its rows written cold again over the tree as it stands.
fn cold_in_place(fixture: Fixture) -> Fixture {
    let at = format!("{}.help.bin", fixture.index);
    for file in fs::read_dir(Path::new(&at).parent().unwrap()).unwrap().flatten() {
        if file.path().to_string_lossy().starts_with(&fixture.index) {
            if file.path().is_dir() { fs::remove_dir_all(file.path()).unwrap() } else { fs::remove_file(file.path()).unwrap() }
        }
    }
    fixture.refresh();
    assert!(fixture.publish().starts_with("questions: published"));
    assert!(crate::help_store_files::StoreFiles::read(&at).unwrap().layer().is_none());
    fixture
}
