//! What a Rust file declares, as `ask symbol` finds it.

use super::declarations;
use crate::grammar::{self, Grammar};

fn declared(text: &str) -> Vec<(String, &'static str, u32, Option<String>)> {
    let tree = grammar::parse(Grammar::Rust, text).expect("parses");
    declarations(&tree, text)
        .into_iter()
        .map(|symbol| (symbol.name, symbol.kind, symbol.line, symbol.doc.map(|doc| text[doc.start as usize..doc.end as usize].to_owned())))
        .collect()
}

fn one(name: &str, kind: &'static str, line: u32, doc: Option<&str>) -> (String, &'static str, u32, Option<String>) {
    (name.to_owned(), kind, line, doc.map(str::to_owned))
}

#[test]
fn an_item_written_in_a_macro_call_at_item_level_is_declared_with_its_doc() {
    let found = declared(concat!(
        "self_cell::self_cell!(\n",
        "    /// The bytes and what borrows them.\n",
        "    pub struct Opened {\n",
        "        owner: Vec<u8>,\n",
        "        #[covariant]\n",
        "        dependent: Borrowed,\n",
        "    }\n",
        ");\n",
        "thread_local! {\n",
        "    static SCRATCH: Cell<u32> = const { Cell::new(0) };\n",
        "}\n",
        "mod inner {\n",
        "    thread_local! { static DEEP: u32 = 0; }\n",
        "}\n",
        "fn plain() {}\n",
    ));
    assert_eq!(found, vec![
        one("Opened", "struct", 3, Some("/// The bytes and what borrows them.")),
        one("SCRATCH", "static", 10, None),
        one("inner", "module", 12, None),
        one("inner::DEEP", "static", 13, None),
        one("plain", "function", 15, None),
    ]);
}

#[test]
fn a_macro_call_whose_arguments_are_no_items_declares_nothing() {
    let found = declared("println!(\"{}\", 1);\nmy_macro!(a => b, c);\nsetup! { prepare(); }\nfn plain() {}\n");
    assert_eq!(found, vec![one("plain", "function", 4, None)]);
}

#[test]
fn a_pub_item_written_in_a_macro_call_is_exported() {
    let text = concat!(
        "self_cell::self_cell!(\n",
        "    pub struct Opened {\n",
        "        owner: Vec<u8>,\n",
        "        #[covariant]\n",
        "        dependent: Borrowed,\n",
        "    }\n",
        ");\n",
        "thread_local! { static HIDDEN: u32 = 0; }\n",
        "pub struct Plain;\n",
    );
    let tree = grammar::parse(Grammar::Rust, text).expect("parses");
    let exported: Vec<(Option<String>, u32)> =
        super::read(text, &tree).exports.unwrap_or_default().into_iter().map(|export| (export.exported, export.line)).collect();
    assert_eq!(exported, vec![(Some("Opened".to_owned()), 2), (Some("Plain".to_owned()), 9)]);
}

#[test]
fn a_module_and_a_use_written_in_a_macro_call_are_asked_for_and_exported() {
    let text = "cfg_rt! {\n    pub mod runtime;\n    pub use crate::task::Handle;\n}\n";
    let tree = grammar::parse(Grammar::Rust, text).expect("parses");
    let read = super::read(text, &tree);
    let requests: Vec<(String, u32)> = read.requests.into_iter().map(|request| (request.value, request.line)).collect();
    let exported: Vec<(Option<String>, u32)> =
        read.exports.unwrap_or_default().into_iter().map(|export| (export.exported, export.line)).collect();
    assert_eq!(requests, vec![("self::runtime".to_owned(), 2), ("crate::task::Handle".to_owned(), 3)]);
    assert_eq!(exported, vec![(Some("runtime".to_owned()), 2), (Some("Handle".to_owned()), 3)]);
}

fn requests(text: &str) -> Vec<(String, u32)> {
    let tree = grammar::parse(Grammar::Rust, text).expect("parses");
    super::read(text, &tree).requests.into_iter().map(|request| (request.value, request.line)).collect()
}

#[test]
fn a_path_in_a_macro_call_and_one_past_it_share_the_files_scope() {
    let found = requests(concat!(
        "use crate::store;\n",
        "self_cell::self_cell!(\n",
        "    pub struct Opened { owner: store::Bytes, #[covariant] dependent: Borrowed, }\n",
        ");\n",
        "cfg_rt! { pub mod runtime; }\n",
        "fn open() { runtime::Handle::new(); }\n",
    ));
    assert!(found.contains(&("crate::store::Bytes".to_owned(), 3)), "{found:?}");
    assert!(found.contains(&("self::runtime::Handle".to_owned(), 6)), "{found:?}");
}

#[test]
fn a_macro_call_that_writes_only_a_use_asks_for_its_path() {
    assert_eq!(requests("cfg_x! { pub use crate::a::B; }\n"), vec![("crate::a::B".to_owned(), 1)]);
}

/// A leading `::` starts at a crate, though the file has a module of its name.
#[test]
fn a_path_with_a_leading_colon_pair_starts_at_a_crate() {
    let found = requests(concat!(
        "mod kit;\n",
        "use ::kit::a::one;\n",
        "use ::{kit::b, tool};\n",
        "fn call(x: Option<::kit::c::T>) { ::kit::d::f(1); one(2); }\n",
        "fn told() { check!(::kit::e::f(1), 2); check!(Vec<u8> ::kit::g); }\n",
        "fn own() { kit::f(1); check!(kit::g(1)); }\n",
        "use ::log::log;\n",
    ));
    for (value, line) in [("kit::a::one", 2), ("kit::b", 3), ("tool", 3), ("kit::c::T", 4), ("kit::d::f", 4), ("kit::e::f", 5), ("log::log", 7)] {
        assert!(found.contains(&(value.to_owned(), line)), "{value} in {found:?}");
    }
    assert!(!found.iter().any(|(value, line)| *line < 6 && *line > 1 && value.starts_with("self::")), "{found:?}");
    for value in ["self::kit::f", "self::kit::g"] {
        assert!(found.contains(&(value.to_owned(), 6)), "{value} in {found:?}");
    }
}

/// `extern crate … as` names a crate, so its name holds after a leading `::`,
/// where a name a `use` binds does not.
#[test]
fn a_renamed_crate_is_spelled_out_after_a_leading_colon_pair() {
    let found = requests(concat!(
        "extern crate kit as small;\n",
        "extern crate self as me;\n",
        "use tool::deep as log;\n",
        "use ::small::a::one;\n",
        "use ::small::{b::two};\n",
        "use ::me::c::three;\n",
        "fn call() { ::small::d::f(1); check!(::small::e::f(1)); }\n",
        "fn other() { ::log::g::f(1); }\n",
    ));
    for (value, line) in [
        ("kit::a::one", 4), ("kit::b::two", 5), ("crate::c::three", 6), ("kit::d::f", 7), ("kit::e::f", 7), ("log::g::f", 8),
    ] {
        assert!(found.contains(&(value.to_owned(), line)), "{value} in {found:?}");
    }
}

/// The new name holds in the whole crate, where a module's own name wins
/// unless a leading `::` passes over it.
#[test]
fn a_renamed_crate_is_known_inside_an_inline_module() {
    let found = requests(concat!(
        "extern crate kit as small;\n",
        "mod inner {\n",
        "    use ::small::a::one;\n",
        "    fn call() { small::b::f(1); check!(::small::c::f(1)); }\n",
        "}\n",
        "mod other {\n",
        "    mod small {}\n",
        "    fn call() { small::d::f(1); ::small::e::f(1); }\n",
        "}\n",
    ));
    for (value, line) in [
        ("kit::a::one", 3), ("kit::b::f", 4), ("kit::c::f", 4), ("self::other::small::d::f", 8), ("kit::e::f", 8),
    ] {
        assert!(found.contains(&(value.to_owned(), line)), "{value} in {found:?}");
    }
}

/// `in`, `dyn`, a lifetime and a label stand before a path, and are no name it hangs off.
#[test]
fn a_leading_colon_pair_after_a_keyword_or_a_lifetime_in_a_macro_starts_a_path() {
    let found = requests(concat!(
        "fn call() { check!(for x in ::kit::a::f(1)..3 {}); check!(x as &dyn ::kit::b::T); ",
        "check!(x: &'a ::kit::c::T); check!(break 'out ::kit::d::f(1)); }\n",
    ));
    for value in ["kit::a::f", "kit::b::T", "kit::c::T", "kit::d::f"] {
        assert!(found.contains(&(value.to_owned(), 1)), "{value} in {found:?}");
    }
}

/// The body is read as arguments are: a macro's variable ends a path, and the
/// pattern side names nothing.
#[test]
fn the_paths_in_the_body_of_a_macro_are_asked_for() {
    let found = requests(concat!(
        "use crate::store;\n",
        "macro_rules! check {\n",
        "    (pat::tern $x:expr, $name:ident) => {\n",
        "        kit::add::a($x); ::kit::sub::b($x); store::Bytes::new();\n",
        "        $crate::hidden::c(); $name::hidden::d();\n",
        "    };\n",
        "}\n",
    ));
    let values: Vec<&str> = found.iter().filter(|(_, line)| *line > 1).map(|(value, _)| value.as_str()).collect();
    assert_eq!(values, vec![
        "kit::add", "kit::add::a", "kit::sub", "kit::sub::b", "crate::store::Bytes", "crate::store::Bytes::new",
    ]);
}

/// Each place a name is read, once with `r#` before it and once without.
#[test]
fn a_name_is_the_same_with_and_without_its_raw_prefix() {
    let raw = concat!(
        "pub mod r#gen;\n",
        "mod r#outer {\n    pub mod r#inner;\n    fn r#go() { super::r#gen::a(1); }\n}\n",
        "extern crate r#dep as r#renamed;\n",
        "use r#gen::r#one as r#other;\n",
        "pub use r#gen::{r#two, r#three::*};\n",
        "pub fn r#four(x: r#gen::r#Type) { r#renamed::r#five::a(1); assert!(r#gen::r#six::b(2)); r#gen::r#seven!(3); }\n",
        "fn calls() { r#four(4); r#other(5); }\n",
        "macro_rules! r#eight { () => {} }\n",
    );
    let plain = raw.replace("r#", "");
    let read = |text: &str| {
        let tree = grammar::parse(Grammar::Rust, text).expect("parses");
        let read = super::read(text, &tree);
        let requests: Vec<_> = read.requests.into_iter().map(|request| (request.value, request.line)).collect();
        let exported: Vec<_> = read.exports.unwrap_or_default().into_iter().map(|export| (export.exported, export.line)).collect();
        (requests, exported)
    };
    let names = |text: &str| declared(text).into_iter().map(|(name, _, line, _)| (name, line)).collect::<Vec<_>>();
    assert_eq!((read(raw), names(raw)), (read(&plain), names(&plain)));
    let requests = requests(raw);
    for value in ["self::gen", "self::gen::one", "dep::five::a", "self::gen::six::b", "self::gen::seven"] {
        assert!(requests.iter().any(|(found, _)| found == value), "{value} in {requests:?}");
    }
}

/// napi-derive spells a function's name to JavaScript with the prefix on it.
#[test]
fn the_name_an_attribute_exports_to_javascript_is_read_off_the_spelling() {
    let text = "#[napi]\npub fn r#type() {}\n#[wasm_bindgen]\npub fn r#match() {}\n";
    let tree = grammar::parse(Grammar::Rust, text).expect("parses");
    let found: Vec<_> = declarations(&tree, text).into_iter().map(|symbol| (symbol.name, symbol.js_export.map(|export| export.name))).collect();
    assert_eq!(found, vec![("type".to_owned(), Some("r#type".to_owned())), ("match".to_owned(), Some("match".to_owned()))]);
}
