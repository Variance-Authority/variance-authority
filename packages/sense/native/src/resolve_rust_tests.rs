//! `where a Rust path lands` in `rust.test.ts`, case for case.

use std::collections::HashMap;

use super::{resolve, Trail};
use crate::world::World;

fn known(paths: &[&str]) -> HashMap<String, u32> {
    paths.iter().map(|path| (*path).to_owned()).zip(0..).collect()
}

/// A world over a bare list of paths.
fn layout<R>(paths: &[&str], ask: impl FnOnce(&World) -> R) -> R {
    let known = known(paths);
    ask(&World::new(Some(&known), None))
}

/// A world whose files can be read: `worldOn` over a directory holding `files`.
#[cfg(feature = "grammars")]
fn written<R>(files: &[(&str, &str)], ask: impl FnOnce(&World) -> R) -> R {
    written_by(read, files, ask)
}

/// The same world, each file read by `reader`.
#[cfg(feature = "grammars")]
fn written_by<R>(reader: fn(&str, &str) -> crate::read::Read, files: &[(&str, &str)], ask: impl FnOnce(&World) -> R) -> R {
    let held: HashMap<&str, &str> = files.iter().copied().collect();
    let paths: Vec<&str> = files.iter().map(|(path, _)| *path).collect();
    let known = known(&paths);
    let parsing = |paths: &[&str]| paths.iter().map(|path| held.get(path).map(|source| reader(path, source))).collect();
    let texting = |path: &str| held.get(path).map(|text| (*text).to_owned());
    ask(&World::new(Some(&known), None).reading(&parsing, &texting))
}

#[cfg(feature = "grammars")]
fn read(file: &str, source: &str) -> crate::read::Read {
    crate::read_any::read_file(file, source, &oxc_allocator::Allocator::default(), true)
}

const LAID_OUT: [&str; 6] = ["Cargo.toml", "src/lib.rs", "src/read.rs", "src/order/mod.rs", "src/order/sort.rs", "other/place.rs"];

fn landed(from: &str, request: &str) -> Vec<String> {
    layout(&LAID_OUT, |world| resolve(world, from, request, false, false, &mut Trail::default()))
}

#[test]
fn finds_a_module_beside_its_declaration_and_a_directory_by_its_own_file() {
    assert_eq!(landed("src/lib.rs", "self::read"), ["src/read.rs"]);
    assert_eq!(landed("src/lib.rs", "self::order"), ["src/order/mod.rs"]);
}

#[test]
fn takes_the_longest_prefix_of_a_use_that_is_a_file() {
    assert_eq!(landed("src/lib.rs", "crate::order::sort::Sort"), ["src/order/sort.rs"]);
}

#[test]
fn climbs_with_super_to_the_module_a_file_sits_in() {
    assert_eq!(landed("src/order/sort.rs", "super"), ["src/order/mod.rs"]);
    assert_eq!(landed("src/order/sort.rs", "super::super::read::Read"), ["src/read.rs"]);
}

#[test]
fn never_lands_on_the_file_that_asks() {
    assert!(landed("src/lib.rs", "self::helper").is_empty());
    assert!(landed("src/order/sort.rs", "super::sort::Sort").is_empty());
}

#[cfg(feature = "grammars")]
#[test]
fn lands_an_inline_modules_super_on_the_file_that_holds_the_module() {
    let read = read("src/foo.rs", "mod tests {\n    use super::*;\n    use super::helper;\n    use super::super::bar::Bar;\n}\n");
    let reached: Vec<String> = layout(&["Cargo.toml", "src/lib.rs", "src/foo.rs", "src/bar.rs"], |world| {
        read.requests.iter().flat_map(|request| resolve(world, "src/foo.rs", &request.value, false, false, &mut Trail::default())).collect()
    });
    assert_eq!(reached, ["src/bar.rs"]);
}

#[cfg(feature = "grammars")]
#[test]
fn lands_a_path_attribute_inside_an_inline_module_under_that_modules_directory() {
    let source = "#[path = \"elsewhere.rs\"]\nmod beside;\nmod inline {\n    #[path = \"other.rs\"]\n    mod inner;\n}\n";
    let tree = ["Cargo.toml", "src/lib.rs", "src/a.rs", "src/a/b.rs", "src/a/b/inline/other.rs", "src/a/elsewhere.rs"];
    let requests = read("src/a/b.rs", source).requests;
    let reached: Vec<String> =
        layout(&tree, |world| requests.iter().flat_map(|request| resolve(world, "src/a/b.rs", &request.value, false, false, &mut Trail::default())).collect());
    assert_eq!(reached, ["src/a/elsewhere.rs", "src/a/b/inline/other.rs"]);
    // A `mod.rs` owns the directory it is in, so its inline modules sit there.
    let owned = ["Cargo.toml", "src/lib.rs", "src/a/mod.rs", "src/a/inline/other.rs", "src/a/elsewhere.rs"];
    let requests = read("src/a/mod.rs", source).requests;
    let reached: Vec<String> =
        layout(&owned, |world| requests.iter().flat_map(|request| resolve(world, "src/a/mod.rs", &request.value, false, false, &mut Trail::default())).collect());
    assert_eq!(reached, ["src/a/elsewhere.rs", "src/a/inline/other.rs"]);
}

#[cfg(feature = "grammars")]
#[test]
fn takes_as_a_files_top_level_items_none_its_inline_modules_declare() {
    let read = read("src/shapes.rs", "fn top() {}\nmod tests {\n    fn fixture() {}\n    mod deep {}\n}\n");
    let items = crate::rust_modules::top_level_items(&read.symbols, &std::collections::HashSet::new(), Vec::new());
    assert_eq!(items.declared, ["top".to_owned()].into());
    assert_eq!(items.inline, ["tests".to_owned()].into());
}

#[test]
fn takes_a_spelled_path_as_a_path_relative_to_the_declaring_file() {
    assert!(landed("src/lib.rs", "other/place.rs").is_empty());
}

#[test]
fn lands_a_path_asked_for_as_an_item_only_where_one_segment_is_left_past_its_modules() {
    let asked = |request: &str| layout(&LAID_OUT, |world| resolve(world, "src/lib.rs", request, true, false, &mut Trail::default()));
    assert_eq!(asked("crate::order::sort::Sort"), ["src/order/sort.rs"]);
    // An item, so not the module `sort` but what `src/order/mod.rs` has beside it.
    assert_eq!(asked("crate::order::sort"), ["src/order/mod.rs"]);
    assert!(asked("crate::order::sort::Sort::new").is_empty());
}

#[test]
fn is_silent_about_a_crate_this_tree_does_not_hold() {
    assert!(landed("src/lib.rs", "serde::Deserialize").is_empty());
}

/// `where a Rust path lands in the module tree its files declare`.
#[cfg(feature = "grammars")]
const DECLARED: [(&str, &str); 10] = [
    ("Cargo.toml", "[package]\nname = \"kit\"\nversion = \"0.1.0\"\n"),
    ("src/lib.rs", "mod lexicon;\nmod compact;\nmod shapes;\n"),
    ("src/shapes.rs", "fn inner() {}\n\nmod inner {\n    pub(crate) struct Thing;\n}\n"),
    ("src/lexicon.rs", "#[path = \"lexicon_catalogue.rs\"]\nmod catalogue;\n#[path = \"lexicon_view.rs\"]\nmod view;\n"),
    ("src/lexicon_catalogue.rs", "pub(crate) struct Catalogue;\n"),
    ("src/lexicon_view.rs", "use super::catalogue::Catalogue;\n"),
    ("src/compact.rs", "fn flag() {}\nmod inner {\n    pub(crate) struct Thing;\n    mod deep;\n}\n"),
    ("src/compact/inner/deep.rs", "use super::super::flag;\n"),
    ("tests/run.rs", "mod helper;\nuse crate::helper::Help;\n"),
    ("tests/helper.rs", "pub struct Help;\n"),
];

/// A file's read as a parse store hands it back: written into a parse-only
/// segment and read off its row.
#[cfg(feature = "grammars")]
fn kept(file: &str, source: &str) -> crate::read::Read {
    let fresh = read(file, source);
    let bytes = crate::index::parses_only(&[("git:a", &fresh)]);
    let layer = crate::compact::Layer::open(&bytes).unwrap();
    crate::compact::ParseView::of(&layer, 0).read().unwrap()
}

#[cfg(feature = "grammars")]
fn declared(from: &str, request: &str, item: bool) -> Vec<String> {
    declared_by(read, from, request, item)
}

#[cfg(feature = "grammars")]
fn declared_by(reader: fn(&str, &str) -> crate::read::Read, from: &str, request: &str, item: bool) -> Vec<String> {
    let mut files = DECLARED.to_vec();
    files.sort_by(|left, right| crate::order::code_unit(left.0, right.0));
    written_by(reader, &files, |world| resolve(world, from, request, item, false, &mut Trail::default()))
}

#[cfg(feature = "grammars")]
#[test]
fn finds_a_file_a_path_attribute_names_beside_the_file_that_declares_it() {
    assert_eq!(declared("src/lexicon.rs", "lexicon_view.rs", false), ["src/lexicon_view.rs"]);
}

#[cfg(feature = "grammars")]
#[test]
fn climbs_with_super_to_the_module_that_declared_the_file() {
    assert_eq!(declared("src/lexicon_view.rs", "super::catalogue::Catalogue", false), ["src/lexicon_catalogue.rs"]);
}

#[cfg(feature = "grammars")]
#[test]
fn climbs_out_of_an_inline_module_to_the_file_it_is_written_in() {
    assert_eq!(declared("src/compact/inner/deep.rs", "super::super::flag", false), ["src/compact.rs"]);
}

#[cfg(feature = "grammars")]
#[test]
fn lands_an_item_of_an_inline_module_on_its_file_and_one_named_as_the_module_on_the_file_too() {
    let asked = |request: &str| declared("src/lib.rs", request, true);
    assert_eq!(asked("crate::compact::inner::Thing"), ["src/compact.rs"]);
    assert_eq!(asked("crate::compact::inner"), ["src/compact.rs"]);
    assert_eq!(asked("crate::shapes::inner::Thing"), ["src/shapes.rs"]);
    assert_eq!(asked("crate::shapes::inner"), ["src/shapes.rs"]);
    assert!(asked("crate::shapes::Missing").is_empty());
}

#[cfg(feature = "grammars")]
#[test]
fn a_parse_read_back_from_the_store_lands_an_item_as_the_fresh_parse_does() {
    let (file, source) = DECLARED.iter().find(|(file, _)| *file == "src/shapes.rs").unwrap();
    let (fresh, held) = (read(file, source), kept(file, source));
    let named = |read: &crate::read::Read| read.symbols.iter().map(|symbol| (symbol.name.clone(), symbol.kind)).collect::<Vec<_>>();
    assert_eq!((held.harvested, named(&held)), (fresh.harvested, named(&fresh)));
    for request in ["crate::shapes::inner::Thing", "crate::compact::inner::Thing", "crate::shapes::inner"] {
        assert_eq!(declared_by(kept, "src/lib.rs", request, true), declared("src/lib.rs", request, true), "{request}");
    }
}

#[cfg(feature = "grammars")]
#[test]
fn takes_crate_from_a_file_no_module_declares_as_that_file() {
    assert_eq!(declared("tests/run.rs", "crate::helper::Help", false), ["tests/helper.rs"]);
}

/// Not a case of its own in `rust.test.ts`: the crate's `[package]` name is
/// how a `use` from another crate of the tree reaches it.
#[cfg(feature = "grammars")]
#[test]
fn reaches_a_crate_by_the_name_its_manifest_gives() {
    assert_eq!(declared("tests/run.rs", "kit::lexicon", false), ["src/lexicon.rs"]);
    assert_eq!(crate::rust_modules::manifest_name("[workspace]\nmembers = []\n[package]\nname = 'a-b'\n[dependencies]\nname = \"c\"\n"), Some("a-b"));
    assert_eq!(crate::rust_modules::manifest_name("[workspace]\nname = \"w\"\n"), None);
}

/// A path in code starts at a crate of the tree as a `use` does, and only at one.
#[cfg(feature = "grammars")]
#[test]
fn lands_an_item_named_from_a_crate_of_the_tree_where_a_use_of_it_lands() {
    let files = [
        ("Cargo.toml", "[package]\nname = \"tiny\"\n"),
        ("src/a.rs", "pub fn a() {}\n"),
        ("src/lib.rs", "pub mod a;\nmod c;\npub use a::a as add;\npub use c::*;\n"),
        ("src/c.rs", "pub fn under_a_glob() {}\n"),
        ("tests/run.rs", ""),
    ];
    let mut files = files.to_vec();
    files.sort_by(|left, right| crate::order::code_unit(left.0, right.0));
    // The parse store hands a file back without most of its read, and the answer is the same.
    for reader in [read, kept] {
        lands_from_a_test(&files, reader);
    }
}

#[cfg(feature = "grammars")]
fn lands_from_a_test(files: &[(&str, &str)], reader: fn(&str, &str) -> crate::read::Read) {
    let asked = |request: &str, item: bool| written_by(reader, files, |world| resolve(world, "tests/run.rs", request, item, false, &mut Trail::default()));
    assert_eq!(asked("tiny::a::a", true), ["src/a.rs"]);
    assert_eq!(asked("tiny::a", true), ["src/lib.rs"]);
    assert!(asked("tiny::a::missing", true).is_empty());
    for republished in ["tiny::add", "tiny::under_a_glob"] {
        assert_eq!(asked(republished, false), ["src/lib.rs"]);
        assert_eq!(asked(republished, true), ["src/lib.rs"], "{republished}");
    }
    for outside in ["std::mem", "std::mem::take", "Vec::new"] {
        assert!(asked(outside, true).is_empty(), "{outside}");
    }
}

/// A module and an item may share a name, so a path whose every segment is a
/// module lands on the file holding the last one too, where that file has the item.
#[cfg(feature = "grammars")]
#[test]
fn lands_a_path_whose_every_segment_is_a_module_on_the_file_that_has_an_item_of_its_last_name() {
    let body = "pub fn add() {}\npub fn plus() {}\n";
    let root = |line: &str| format!("mod add;\nmod far;\nmod lap;\nmod made;\nmod other;\nmod ring;\nmod round;\npub mod inline {{\n    pub mod add;\n    pub mod plus;\n    pub fn plus() {{}}\n    pub use add::add;\n}}\n{line}\n");
    let cases = [
        ("", false),
        ("pub fn add() {}", true),
        ("pub use other::plus;", false),
        ("pub use other::*;", false),
        ("pub use add::add;", true),
        ("pub use add::*;", true),
        ("pub use other::plus as add;", true),
        ("pub use round::*;", false),
        ("pub use ring::*;", true),
        ("pub use elsewhere::add;", true),
        // What a line names, it brings, whether or not its declaration is read;
        // a star brings the name only when the reading finds it there.
        ("pub use made::add;", true),
        ("pub use made::*;", false),
        ("pub use made::*;\npub use elsewhere::*;\npub use add::*;", true),
        ("pub use elsewhere::*;", false),
        ("pub use add;\npub use other::*;", true),
        // `deep` is a module `far` passes on, which the walk does not follow; `Kind` is an enum.
        ("pub use far::deep::*;", true),
        ("pub use far::Kind::*;", false),
    ];
    for (line, has) in cases {
        let root = root(line);
        let files = [
            ("Cargo.toml", "[package]\nname = \"tiny\"\n"),
            ("src/add.rs", body),
            ("src/far.rs", "pub use crate::other as deep;\npub enum Kind { One }\n"),
            ("src/inline/add.rs", body),
            ("src/inline/plus.rs", body),
            // `lap` and `round` take each other whole, and neither has the name.
            ("src/lap.rs", "pub use crate::round::*;\n"),
            ("src/lib.rs", root.as_str()),
            ("src/made.rs", "make!(add);\n"),
            ("src/other.rs", "pub fn plus() {}\n"),
            ("src/ring.rs", "pub use crate::lap::*;\npub use crate::add::*;\n"),
            ("src/round.rs", "pub use crate::lap::*;\n"),
            ("tests/run.rs", ""),
        ];
        for reader in [read, kept] {
            let asked = |request: &str, item: bool, prefix: bool| written_by(reader, &files, |world| resolve(world, "tests/run.rs", request, item, prefix, &mut Trail::default()));
            let holder: &[&str] = if has { &["src/lib.rs"] } else { &[] };
            // `tiny::add(1)` calls no module, so the root has it, read or not.
            assert_eq!(asked("tiny::add", true, false), ["src/lib.rs"], "{line}");
            // The first is the file a question about the name is answered from:
            // the root only where it declares the item itself.
            let mut both = [&["src/add.rs"], holder].concat();
            if line == "pub fn add() {}" {
                both.reverse();
            }
            assert_eq!(asked("tiny::add", false, false), both, "a use, {line}");
            // `tiny::add` in `tiny::add::plus()` is the module, whatever the root has.
            assert!(asked("tiny::add", true, true).is_empty(), "{line}");
            // What an inline module has beside its modules is not read, so only a call lands on it.
            for (path, module) in [("tiny::inline::plus", "src/inline/plus.rs"), ("tiny::inline::add", "src/inline/add.rs")] {
                assert_eq!(asked(path, true, false), ["src/lib.rs"], "{line}");
                assert_eq!(asked(path, false, false), [module], "{line}");
            }
        }
    }
}

/// A child reads what its parent's private `use` brings, and no export row says so.
#[cfg(feature = "grammars")]
#[test]
fn lands_an_item_a_file_does_not_declare_on_it_only_where_the_file_re_exports_names() {
    for (line, landed) in [("pub use sum::add;", vec!["src/lib.rs"]), ("", vec![])] {
        let root = format!("mod child;\nmod sum;\nuse sum::plus;\n{line}\n");
        let files = [
            ("Cargo.toml", "[package]\nname = \"tiny\"\n"),
            ("src/child.rs", ""),
            ("src/lib.rs", root.as_str()),
            ("src/sum.rs", "pub fn add() {}\npub fn plus() {}\n"),
        ];
        assert_eq!(written(&files, |world| resolve(world, "src/child.rs", "crate::plus", true, false, &mut Trail::default())), landed, "{line}");
    }
}

/// The index read on one thread, rendered so two can be compared: every map
/// and set sorted.
#[cfg(feature = "grammars")]
fn rendered(index: &crate::rust_modules::Index) -> Vec<String> {
    let mut lines: Vec<String> = Vec::new();
    lines.extend(index.parent.iter().map(|(file, place)| format!("parent {file} {} {:?}", place.file, place.inline)));
    for (file, children) in &index.children {
        lines.push(format!("children {file}"));
        lines.extend(children.iter().map(|(key, child)| format!("child {file} {key} {child}")));
    }
    lines.extend(index.spelled.iter().map(|file| format!("spelled {file}")));
    for (file, items) in &index.items {
        let mut declared: Vec<&String> = items.declared.iter().collect();
        let mut inline: Vec<&String> = items.inline.iter().collect();
        declared.sort_unstable();
        inline.sort_unstable();
        lines.push(format!("items {file} {declared:?} {inline:?}"));
    }
    lines.extend(index.crates.iter().map(|(name, directory)| format!("crate {name} {directory}")));
    lines.sort_unstable();
    lines
}

/// The index is the one a single thread reading the tree in path order
/// builds, however many threads build it: a crate name two manifests claim
/// goes to the later path, and every module lands where its `mod` line says.
#[cfg(feature = "grammars")]
#[test]
fn builds_the_same_index_on_one_thread_as_on_many() {
    let mut files: Vec<(String, String)> = Vec::new();
    for crate_at in 0..48 {
        let at = format!("c{crate_at:02}");
        files.push((format!("{at}/Cargo.toml"), format!("[package]\nname = \"{}\"\n", if crate_at % 2 == 0 { "twin" } else { "single-name" })));
        files.push((format!("{at}/src/lib.rs"), "mod a;\n#[path = \"b.rs\"]\nmod c;\nmod d { mod e; }\npub struct Lib;\n".to_owned()));
        files.push((format!("{at}/src/a.rs"), "pub struct A;\nmod inner {}\n".to_owned()));
        files.push((format!("{at}/src/b.rs"), "use crate::a::A;\n".to_owned()));
        files.push((format!("{at}/src/d/e.rs"), "use super::super::Lib;\n".to_owned()));
    }
    files.sort_by(|left, right| crate::order::code_unit(&left.0, &right.0));
    let borrowed: Vec<(&str, &str)> = files.iter().map(|(path, text)| (path.as_str(), text.as_str())).collect();
    let built = |threads: usize| {
        let pool = rayon::ThreadPoolBuilder::new().num_threads(threads).build().unwrap();
        pool.install(|| written(&borrowed, |world| rendered(&crate::rust_modules::Index::of(world))))
    };
    let alone = built(1);
    assert!(alone.contains(&"crate twin c46".to_owned()), "the later manifest names the crate");
    assert!(alone.contains(&"child c00/src/lib.rs c c00/src/b.rs".to_owned()));
    for round in 0..16 {
        assert_eq!(built(8), alone, "round {round}");
    }
}
