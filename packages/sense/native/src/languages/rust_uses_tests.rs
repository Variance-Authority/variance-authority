//! What one Rust file uses of the items it declares at its top level.

use super::own_uses;
use crate::grammar::{self, Grammar};

fn uses(text: &str) -> Vec<(String, u32)> {
    let tree = grammar::parse(Grammar::Rust, text).expect("parses");
    own_uses(&tree, text).into_iter().map(|found| (found.name, found.line)).collect()
}

fn one(name: &str, line: u32) -> (String, u32) {
    (name.to_owned(), line)
}

#[test]
fn a_call_a_type_and_a_path_head_of_a_top_level_item_are_uses_and_its_declaration_is_not() {
    let found = uses(concat!(
        "pub fn passed_on(a: u32) -> u32 {\n",
        "    a\n",
        "}\n",
        "struct Shape { a: u32 }\n",
        "impl Shape {\n",
        "    fn new() -> Shape { Shape { a: passed_on(1) } }\n",
        "}\n",
        "fn make() -> u32 { Shape::new().a + self::passed_on(2) }\n",
    ));
    assert_eq!(found, vec![one("Shape", 5), one("Shape", 6), one("passed_on", 6), one("Shape", 8), one("passed_on", 8)]);
}

#[test]
fn a_local_of_the_same_name_shadows_the_top_level_item() {
    let found = uses(concat!(
        "fn greet() {}\n",
        "fn a(greet: fn()) { greet(); }\n",
        "fn b() { let greet = 1; greet; }\n",
        "fn c() { let f = |greet: u32| greet; }\n",
        "fn d(x: Option<u32>) { match x { Some(greet) => greet, None => 0 }; }\n",
        "fn e(x: Option<u32>) { if let Some(greet) = x { greet; } }\n",
        "fn f() { for greet in 0..1 { greet; } }\n",
        "fn g() { fn greet() {} greet(); }\n",
        "fn h() { let x = greet(); let greet = x; greet; }\n",
    ));
    assert_eq!(found, vec![one("greet", 9)]);
}

#[test]
fn a_field_a_method_and_a_path_tail_are_no_uses() {
    let found = uses(concat!(
        "fn size() -> u32 { 1 }\n",
        "struct Box { size: u32 }\n",
        "fn read(b: Box) -> u32 { b.size + b.size() + other::size() }\n",
        "fn build() -> Box { let size = 2; Box { size } }\n",
    ));
    assert_eq!(found, vec![one("Box", 3), one("Box", 4)]);
}

#[test]
fn a_generic_parameter_shadows_a_top_level_type() {
    let found = uses("struct T;\nfn f<T>(x: T) -> T { x }\nfn g(x: T) -> T { x }\n");
    assert_eq!(found, vec![one("T", 3)]);
}

#[test]
fn an_inline_module_sees_the_file_through_super() {
    let found = uses(concat!(
        "fn helper() -> u32 { 1 }\n",
        "mod plain {\n",
        "    fn x() -> u32 { helper() }\n",
        "}\n",
        "#[cfg(test)]\n",
        "mod tests {\n",
        "    use super::*;\n",
        "    #[test]\n",
        "    fn it() { assert_eq!(helper(), 1); }\n",
        "}\n",
        "mod named {\n",
        "    use super::helper as h;\n",
        "    fn y() -> u32 { h() + super::helper() }\n",
        "}\n",
    ));
    // `helper` in `plain` names nothing the file declares: an inline module
    // sees only what it imports.
    assert_eq!(found, vec![one("helper", 9), one("helper", 12), one("helper", 13)]);
}

#[test]
fn a_macro_argument_and_a_macro_of_the_file_are_uses() {
    let found = uses(concat!(
        "macro_rules! twice { ($e:expr) => { $e + $e }; }\n",
        "fn one() -> u32 { 1 }\n",
        "fn f() -> String { format!(\"{}\", twice!(one())) }\n",
        "fn g(x: u32) { println!(\"{x}\", x = x.one); }\n",
    ));
    assert_eq!(found, vec![one("one", 3), one("twice", 3)]);
}

#[test]
fn a_name_a_top_level_use_imports_is_used_at_any_depth_and_a_parameter_of_its_name_shadows_it() {
    let found = uses(concat!(
        "use crate::read_any::read_file;\n",
        "use crate::shape::{Shape, Size as Measure};\n",
        "fn in_arena<T>(f: impl FnOnce(u32) -> T) -> T { f(0) }\n",
        "fn acquire(file: &str) -> Shape {\n",
        "    in_arena(|arena| read_file(file, arena))\n",
        "}\n",
        "fn listed() -> Vec<Measure> { vec![read_file(\"a\", 1).size()] }\n",
        "fn shadowed(read_file: u32) -> u32 { let f = |read_file: u32| read_file; f(read_file) }\n",
        "#[cfg(test)]\n",
        "mod tests {\n",
        "    use super::*;\n",
        "    #[test]\n",
        "    fn reads() { let _: Shape = read_file(\"c\", 3); }\n",
        "}\n",
    ));
    assert_eq!(
        found,
        vec![
            one("Shape", 4),
            one("in_arena", 5),
            one("read_file", 5),
            one("Measure", 7),
            one("read_file", 7),
            one("Shape", 13),
            one("read_file", 13),
        ]
    );
}

#[test]
fn a_use_binds_its_alias_or_its_last_segment_and_a_glob_or_an_underscore_binds_nothing() {
    let found = uses(concat!(
        "use crate::git::{self, Oid};\n",
        "use crate::all::*;\n",
        "use crate::traits::Read as _;\n",
        "fn open(id: Oid) -> git::Repo { all::Repo::open(id) }\n",
    ));
    // `all` on line 4 names the module the glob reads, which the glob does not bind.
    assert_eq!(found, vec![one("Oid", 4), one("git", 4)]);
}

#[test]
fn a_use_inside_an_inline_module_or_a_block_binds_its_name_there() {
    let found = uses(concat!(
        "fn local() {}\n",
        "mod inner {\n",
        "    use crate::other::helper;\n",
        "    use std::fmt::Display as Shown;\n",
        "    fn run(x: &dyn Shown) { helper(); }\n",
        "}\n",
        "fn outside() { helper(); local(); }\n",
        "fn body() {\n",
        "    use crate::other::helper as aid;\n",
        "    aid();\n",
        "}\n",
    ));
    // `helper` on line 7 is outside the module that imports it.
    assert_eq!(found, vec![one("Shown", 5), one("helper", 5), one("local", 7), one("aid", 10)]);
}

#[test]
fn an_import_of_a_name_an_item_of_the_file_has_is_not_recorded_as_a_use_of_that_item() {
    let found = uses(concat!(
        "mod order;\n",
        "use crate::order::order;\n",
        "fn run() -> u32 {\n",
        "    order()\n",
        "}\n",
        "fn rank() -> u32 { order::rank() }\n",
        "fn read() {}\n",
        "mod tests {\n",
        "    use crate::other::read;\n",
        "    fn t() { read(); }\n",
        "}\n",
        "mod inner { macro_rules! twice { () => {} } }\n",
        "use crate::util::twice;\n",
        "fn m() { twice!(); }\n",
        "mod deep { use crate::util::twice; fn n() { twice!(); } }\n",
    ));
    // Line 4 calls the imported `order`, line 10 the imported `read`, and
    // lines 14 and 15 the imported `twice`: a `macro_rules!` is listed by its
    // bare name in whichever module it stands.
    assert_eq!(found, vec![one("order", 6)]);
}

#[test]
fn a_const_in_a_pattern_is_a_use_and_a_binding_of_another_name_is_not() {
    let found = uses("const LIMIT: u32 = 3;\nfn f(x: u32) -> bool { match x { LIMIT => true, other => other > LIMIT } }\n");
    assert_eq!(found, vec![one("LIMIT", 2)]);
}

#[test]
fn a_name_two_uses_bind_to_different_paths_in_different_scopes_is_not_recorded() {
    let found = uses(concat!(
        "use crate::p::run;\n",
        "use crate::a::read;\n",
        "use crate::a::write;\n",
        "#[cfg(unix)]\n",
        "use crate::unix::open;\n",
        "#[cfg(windows)]\n",
        "use crate::windows::open;\n",
        "fn f() { run(); read(); write(); open(); }\n",
        "mod m {\n",
        "    use crate::q::run;\n",
        "    use crate::a::read;\n",
        "    fn g() { run(); read(); }\n",
        "}\n",
        "mod x { use crate::p::Y; fn h() -> Y { Y } }\n",
        "mod z { use crate::q::Y; fn i() -> Y { Y } }\n",
        "fn j() { use crate::b::write; write(); }\n",
    ));
    // `run`, `write` and `Y` each name two imports: rows keyed by name would
    // read each one's lines as the other's. Two `open`s in one scope are one
    // under each `cfg`, and `read` is the same import twice.
    assert_eq!(found, vec![one("open", 8), one("read", 8), one("read", 12)]);
}

#[test]
fn two_spellings_of_one_path_and_two_paths_the_file_cannot_compare_keep_their_lines() {
    let found = uses(concat!(
        "mod tokens;\n",
        "use super::Resolvers;\n",
        "use self::Style::Pascal;\n",
        "enum Style { Pascal }\n",
        "fn f(s: Style, r: Resolvers) -> bool { matches!(s, Pascal) }\n",
        "fn g() { use Style::Pascal; let _ = Pascal; }\n",
        "mod scan {\n",
        "    use super::tokens::Token;\n",
        "    fn f() -> Token { todo!() }\n",
        "    mod tests {\n",
        "        use super::super::tokens::Token;\n",
        "        use crate::resolve::Resolvers;\n",
        "        fn g(r: Resolvers) -> Token { todo!() }\n",
        "    }\n",
        "}\n",
        "mod k { use super::p::K; fn a() -> K { K } }\n",
        "mod l { use super::q::K; fn b() -> K { K } }\n",
        "use crate::util;\n",
        "fn h() -> u32 { use util::max; max() }\n",
        "mod n { use crate::util::max; fn i() -> u32 { max() } }\n",
        "mod t { use super::*; use util::max; fn j() -> u32 { max() } }\n",
    ));
    // `Token`, `Pascal` and `max` are each one path from the file, however it
    // is spelled. Whether `super::Resolvers` is `crate::resolve::Resolvers` is
    // the module tree's answer, so neither is dropped; `self::p::K` is not
    // `self::q::K`.
    assert_eq!(
        found,
        vec![
            one("Pascal", 5),
            one("Resolvers", 5),
            one("Style", 5),
            one("Pascal", 6),
            one("Token", 9),
            one("Resolvers", 13),
            one("Token", 13),
            one("max", 19),
            one("max", 20),
            one("max", 21),
        ]
    );
}

#[test]
fn an_imported_name_in_a_pattern_is_a_use_when_it_starts_upper_case_and_a_binding_when_not() {
    let found = uses(concat!(
        "use crate::limits::LIMIT;\n",
        "use crate::run::handler;\n",
        "use std::cmp::Ordering::{self, Less};\n",
        "fn f(n: u32, o: Ordering) -> u32 {\n",
        "    let m = match n {\n",
        "        LIMIT => 0,\n",
        "        handler => handler,\n",
        "    };\n",
        "    match o { Less => m, _ => LIMIT }\n",
        "}\n",
    ));
    // A `const`, a unit struct and a variant are written upper case, and a
    // function, which a pattern cannot name, lower case.
    assert_eq!(found, vec![one("Ordering", 4), one("LIMIT", 6), one("LIMIT", 9), one("Less", 9)]);
}
