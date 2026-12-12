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
