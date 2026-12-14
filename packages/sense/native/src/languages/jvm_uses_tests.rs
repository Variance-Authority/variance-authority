use super::uses;
use crate::grammar::{self, Grammar};

/// Each own use as `name line`, and each member use as `of.name line how`.
fn read(source: &str) -> (Vec<String>, Vec<String>) {
    let tree = grammar::parse(Grammar::Java, source).expect("parses");
    let (own, members) = uses(&tree, source);
    (
        own.into_iter().map(|at| format!("{} {}", at.name, at.line)).collect(),
        members.into_iter().map(|at| format!("{}.{} {} {}", at.of, at.name, at.line, at.how)).collect(),
    )
}

fn own(source: &str, name: &str) -> Vec<u32> {
    read(source).0.iter().filter_map(|at| at.strip_prefix(&format!("{name} "))).map(|line| line.parse().unwrap()).collect()
}

#[test]
fn a_type_named_in_code_is_used_and_a_comment_a_string_and_the_import_are_not() {
    let source = "package app;\nimport rt.Presence;\n/** {@link Presence} */\nclass Agent {\n  void start() {\n    Presence.on = true;\n    Presence.fail(\"rt/Presence\");\n    // Presence\n  }\n}\n";
    assert_eq!(own(source, "Presence"), vec![6, 7]);
    let (_, members) = read(source);
    assert_eq!(members, vec!["Presence.on 6 write", "Presence.fail 7 read"]);
}

#[test]
fn a_field_call_is_a_use_of_its_type_and_a_parameter_of_another_type_by_its_name_is_not() {
    let source = "package app;\nimport rt.Ledger;\nclass Books {\n  private final Ledger ledger;\n  void close() {\n    ledger.post(\"closed\");\n    this.ledger.post(\"again\");\n  }\n  void elsewhere(StringBuilder ledger) {\n    ledger.append(\"x\");\n    this.ledger.post(\"field\");\n  }\n}\n";
    let (_, members) = read(source);
    assert_eq!(members, vec!["Ledger.post 6 read", "Ledger.post 7 read", "StringBuilder.append 10 read", "Ledger.post 11 read"]);
    // A value is no type: `ledger.post` names `ledger`, not a type of that name.
    assert_eq!(own(source, "ledger"), Vec::<u32>::new());
}

#[test]
fn a_local_declared_after_a_use_does_not_shadow_it_and_one_before_does() {
    let source = "class A {\n  Ledger ledger;\n  void run() {\n    ledger.post(\"a\");\n    Other ledger = null;\n    ledger.post(\"b\");\n    for (Ledger each : all) { each.post(\"c\"); }\n    var inferred = ledger;\n    inferred.post(\"d\");\n  }\n}\n";
    let (_, members) = read(source);
    assert_eq!(members, vec!["Ledger.post 4 read", "Other.post 6 read", "Ledger.post 7 read"]);
}

#[test]
fn a_class_implements_each_method_it_declares_that_is_neither_static_nor_private() {
    let source = "class Closing extends Base implements Ledger {\n  public void post(String entry) {}\n  static void make() {}\n  private void tally() {}\n}\n";
    let (own, members) = read(source);
    assert!(own.contains(&"Ledger 1".to_owned()) && own.contains(&"Base 1".to_owned()), "{own:?}");
    assert_eq!(members, vec!["Base.post 2 implement", "Ledger.post 2 implement"]);
}

#[test]
fn an_anonymous_class_implements_the_type_it_creates() {
    let source = "class A {\n  Ledger make() {\n    return new Ledger() {\n      public void post(String entry) {}\n    };\n  }\n}\n";
    let (_, members) = read(source);
    assert_eq!(members, vec!["Ledger.post 4 implement"]);
}

#[test]
fn a_type_parameter_and_a_nested_type_are_names_of_their_own() {
    let source = "class Box<T> {\n  T held;\n  static class Inner {}\n  Inner inner;\n  void run() { held.get(); Inner.make(); }\n}\n";
    let (own, members) = read(source);
    assert_eq!(own.iter().filter(|at| at.starts_with("T ") || at.starts_with("Inner ")).count(), 0, "{own:?}");
    assert!(members.is_empty(), "{members:?}");
}

#[test]
fn a_type_parameter_hides_a_name_only_inside_the_declaration_that_declares_it() {
    let source = "import rt.Ledger;\nclass A {\n  <Ledger> void other(Ledger x) { x.post(); }\n  void run(Ledger x) { x.post(); }\n}\n";
    let (_, members) = read(source);
    assert_eq!(own(source, "Ledger"), vec![4]);
    assert_eq!(members, vec!["Ledger.post 4 read"]);
}

#[test]
fn a_value_declared_as_an_array_of_a_type_has_no_type_of_its_own() {
    let source = "class A {\n  Ledger books[];\n  void run(Ledger kept[]) {\n    Ledger local[] = null, one = null;\n    books.length();\n    kept.length();\n    local.length();\n    one.length();\n  }\n}\n";
    let (_, members) = read(source);
    assert_eq!(members, vec!["Ledger.length 8 read"]);
}

#[test]
fn a_private_method_whose_modifiers_a_comment_separates_implements_nothing() {
    let source = "class Closing implements Ledger {\n  private/*kept*/final void tally() {}\n  public void post() {}\n}\n";
    let (_, members) = read(source);
    assert_eq!(members, vec!["Ledger.post 3 implement"]);
}

#[test]
fn a_resource_is_in_scope_over_the_try_body_and_not_its_handlers() {
    let source = "class A {\n  Other resource;\n  void run() {\n    try (Ledger resource = open()) {\n      resource.post();\n    } catch (Exception e) {\n      resource.post();\n    } finally {\n      resource.post();\n    }\n  }\n}\n";
    let (_, members) = read(source);
    assert_eq!(members, vec!["Ledger.post 5 read", "Other.post 7 read", "Other.post 9 read"]);
}

#[test]
fn a_local_is_in_scope_in_the_initializers_of_the_declarators_after_it() {
    let source = "class A {\n  void run() {\n    Ledger a = new Ledger(),\n           b = a.copy();\n  }\n}\n";
    let (_, members) = read(source);
    assert_eq!(members, vec!["Ledger.copy 4 read"]);
}

#[test]
fn a_nested_type_hides_a_name_only_inside_the_class_that_declares_it() {
    let source = "import rt.Ledger;\nclass A {\n  static class Ledger {}\n  Ledger mine;\n}\nclass B {\n  Ledger kept;\n  void run() {\n    kept.post();\n    class Local {}\n    Local.make();\n  }\n  void other() { Local.make(); }\n}\n";
    let (_, members) = read(source);
    assert_eq!(own(source, "Ledger"), vec![7]);
    assert_eq!(members, vec!["Ledger.post 9 read", "Local.make 13 read"]);
}

#[test]
fn a_method_reference_uses_the_member_it_names() {
    let source = "import rt.Ledger;\nclass A {\n  Ledger ledger;\n  void run(java.util.List all) {\n    all.forEach(ledger::post);\n    all.map(Ledger::open);\n    all.map(Ledger::new);\n  }\n}\n";
    let (_, members) = read(source);
    assert_eq!(own(source, "Ledger"), vec![3, 6, 7]);
    assert_eq!(members, vec!["java.util.List 4 read", "java.util 4 read", "Ledger.post 5 read", "Ledger.open 6 read"]);
}

#[test]
fn a_value_keeps_the_type_its_declaration_names_inside_a_method_whose_type_parameter_shares_its_name() {
    let source = "import rt.Ledger;\nclass A {\n  Ledger held;\n  <Ledger> void run(Ledger mine) {\n    held.post();\n    mine.post();\n  }\n}\n";
    let (_, members) = read(source);
    assert_eq!(members, vec!["Ledger.post 5 read"]);
}

#[test]
fn an_annotation_names_its_type_past_a_value_of_that_name() {
    let source = "import rt.Mark;\nclass A {\n  Object Mark;\n  @Mark void run() {}\n}\n";
    assert_eq!(own(source, "Mark"), vec![4]);
}

#[test]
fn an_enum_constant_is_a_value_and_not_the_type_of_its_name() {
    let source = "import rt.Ledger;\nenum Kind {\n  Ledger;\n  void run() { Ledger.post(); }\n}\n";
    let (_, members) = read(source);
    assert_eq!(own(source, "Ledger"), Vec::<u32>::new());
    assert!(members.is_empty(), "{members:?}");
}

#[test]
fn a_class_that_implements_a_nested_type_implements_no_imported_type() {
    let source = "import rt.Ledger;\nclass A {\n  interface Ledger { void post(); }\n  class Impl implements Ledger { public void post() {} }\n  Object make() { return new Ledger() { public void post() {} }; }\n}\n";
    let (_, members) = read(source);
    assert!(members.is_empty(), "{members:?}");
}

#[test]
fn an_outer_qualified_type_reads_the_nested_type_wherever_it_is_written() {
    let source = "class TypeUser {\n  Limits.Paged field;\n  Limits.Paged make(Limits.Paged given) {\n    return new Limits.Paged();\n  }\n  Limits<String>.Paged inner;\n  <Limits> void hidden(Limits.Paged shadowed) {}\n}\n";
    let (_, members) = read(source);
    assert_eq!(members, vec!["Limits.Paged 2 read", "Limits.Paged 3 read", "Limits.Paged 4 read", "Limits.Paged 6 read"]);
}

#[test]
fn a_package_qualified_type_reads_each_part_off_the_path_before_it_which_no_container_is_written_as() {
    let source = "class TypeUser {\n  java.util.List all;\n  p.Limits.Paged full;\n}\n";
    let (_, members) = read(source);
    assert_eq!(members, vec!["java.util.List 2 read", "java.util 2 read", "p.Limits.Paged 3 read", "p.Limits 3 read"]);
}

#[test]
fn a_type_nested_two_deep_is_read_off_each_type_that_encloses_it_as_a_type_new_and_a_receiver() {
    let source = "import p.Outer;\nclass User {\n  Outer.Middle.Inner field;\n  Object make() { return new Outer.Middle.Inner(); }\n  int max() { return Outer.Middle.Inner.MAX; }\n  Outer<String>.Middle.Inner generic;\n}\n";
    let (_, members) = read(source);
    assert_eq!(
        members,
        vec![
            "Outer.Middle.Inner 3 read",
            "Outer.Middle 3 read",
            "Outer.Middle.Inner 4 read",
            "Outer.Middle 4 read",
            "Outer.Middle.Inner.MAX 5 read",
            "Outer.Middle.Inner 5 read",
            "Outer.Middle 5 read",
            "Outer.Middle.Inner 6 read",
            "Outer.Middle 6 read",
        ]
    );
}

#[test]
fn a_path_through_a_value_or_a_hidden_name_reads_nothing_past_it() {
    let source = "class A {\n  Ledger ledger;\n  static class Outer {}\n  void run() {\n    ledger.items.post();\n    this.ledger.items.post();\n    Outer.Middle.Inner.MAX = 1;\n  }\n}\n";
    let (_, members) = read(source);
    assert_eq!(members, vec!["Ledger.items 5 read", "Ledger.items 6 read"]);
}
