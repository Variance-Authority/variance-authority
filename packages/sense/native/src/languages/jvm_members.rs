//! The members a Java file's types declare, as the TypeScript reader records
//! a class's: the record `help_members.rs` holds, so every reader of the
//! member column answers a Java member without knowing the language.
//!
//! The direct children of a type's body are read: a method, a constructor,
//! each declarator of a field or an interface constant, an enum constant, with
//! the members an enum declares after its constants, an annotation's element,
//! and a member type — a class, interface, enum, record or annotation declared
//! there; a record's components are read beside them. A member type's own body
//! is read the same way, its container named as Java writes it, `Outer.Inner`,
//! so its members are its own rather than the outer type's. A class declared
//! in a method body or written as an anonymous class is no member, and is not
//! read. Kotlin shares the JVM reader, not this: its grammar names members
//! otherwise.

// compass: variance-authority.reach.source-scan

use tree_sitter::{Node, Tree};

use super::{doc_above, end_line_of, kind_of, line_of, named_children, text_of};
use crate::help_members::MemberDeclaration;

/// The declarations whose body holds members, at the top level and in a type's body alike.
const CONTAINERS: [&str; 5] = ["class_declaration", "interface_declaration", "enum_declaration", "record_declaration", "annotation_type_declaration"];

/// Every member each type of the file declares, in source order.
/// A doc is spanned in bytes, as [`doc_above`] spans one.
pub fn members(tree: &Tree, source: &str) -> Vec<MemberDeclaration> {
    let mut declared = Vec::new();
    for container in named_children(tree.root_node()).into_iter().filter(|node| CONTAINERS.contains(&node.kind())) {
        let Some(name) = container.child_by_field_name("name") else { continue };
        read_type(container, text_of(name, source), source, &mut declared);
    }
    declared
}

/// The members the type `container` declares, `on` being its name as Java writes it.
fn read_type(container: Node, on: &str, source: &str, declared: &mut Vec<MemberDeclaration>) {
    // `record Entry(int amount, String... tags)` declares both in its header, before the body;
    // a varargs component's name sits in its declarator.
    if let Some(components) = container.child_by_field_name("parameters") {
        for component in named_children(components) {
            let named = match component.kind() {
                "formal_parameter" => component.child_by_field_name("name"),
                "spread_parameter" => named_children(component).into_iter().find(|node| node.kind() == "variable_declarator").and_then(|at| at.child_by_field_name("name")),
                _ => None,
            };
            let Some(named) = named else { continue };
            declared.push(member(named, component, "property", on, None, source));
        }
    }
    if let Some(body) = container.child_by_field_name("body") {
        read_body(body, on, source, declared);
    }
}

/// The members one body declares, an enum's constants and its declarations after them alike.
fn read_body(body: Node, on: &str, source: &str, declared: &mut Vec<MemberDeclaration>) {
    let children = named_children(body);
    for at in 0..children.len() {
        let node = children[at];
        let named: Vec<(Node, &'static str)> = match node.kind() {
            "enum_body_declarations" => {
                read_body(node, on, source, declared);
                continue;
            }
            "method_declaration" | "constructor_declaration" | "compact_constructor_declaration" | "annotation_type_element_declaration" => {
                node.child_by_field_name("name").map(|name| (name, "method")).into_iter().collect()
            }
            "enum_constant" => node.child_by_field_name("name").map(|name| (name, "property")).into_iter().collect(),
            // A member type is a member of this one, and holds its own members on `Outer.Inner`.
            kind if CONTAINERS.contains(&kind) => {
                let (Some(name), Some(named)) = (node.child_by_field_name("name"), kind_of(kind)) else { continue };
                declared.push(member(name, node, named, on, doc_above(&children, at, source, |_| false), source));
                read_type(node, &format!("{on}.{}", text_of(name, source)), source, declared);
                continue;
            }
            // `int a, b;` declares two fields, each its own member with the statement's doc.
            "field_declaration" | "constant_declaration" => {
                let mut cursor = node.walk();
                node.children_by_field_name("declarator", &mut cursor)
                    .filter_map(|declarator| declarator.child_by_field_name("name"))
                    .map(|name| (name, "property"))
                    .collect()
            }
            _ => continue,
        };
        if named.is_empty() {
            continue;
        }
        let doc = doc_above(&children, at, source, |_| false);
        for (name, kind) in named {
            declared.push(member(name, node, kind, on, doc.clone(), source));
        }
    }
}

/// The member `name` names, declared by `node` on the container `on`.
fn member(name: Node, node: Node, kind: &'static str, on: &str, doc: Option<crate::harvest::TextSpan>, source: &str) -> MemberDeclaration {
    MemberDeclaration { name: text_of(name, source).to_owned(), kind, line: line_of(name), end_line: end_line_of(node), on: on.to_owned(), doc, line_text: None }
}

#[cfg(test)]
mod tests {
    use super::{kind_of, members, CONTAINERS};
    use crate::grammar::{self, Grammar};

    /// Each member as `on.name kind line-end`, with the inside of its doc comment when it has one.
    #[test]
    fn records_a_type_that_holds_members_under_a_kind_the_answers_know_as_a_type() {
        for container in CONTAINERS {
            assert!(kind_of(container).is_some_and(crate::help_members::declares_type), "{container}");
        }
    }

    fn read(source: &str) -> Vec<String> {
        let tree = grammar::parse(Grammar::Java, source).expect("parses");
        members(&tree, source)
            .into_iter()
            .map(|member| {
                let doc = member.doc.map(|span| format!(" {}", &source[span.start as usize..span.end as usize])).unwrap_or_default();
                format!("{}.{} {} {}-{}{doc}", member.on, member.name, member.kind, member.line, member.end_line)
            })
            .collect()
    }

    #[test]
    fn reads_the_methods_constructors_and_fields_of_a_class_each_with_its_doc() {
        let source = "package p;\n/** Account operations. */\npublic class Accounts {\n    /** The ledger. */\n    private final String ledgerName = \"main\";\n    int opened, closed;\n    /** Makes one. */\n    public Accounts() {}\n    @Override\n    public void closeAndSettle(String id) {\n        id.trim();\n    }\n}\n";
        assert_eq!(read(source), [
            "Accounts.ledgerName property 5-5 * The ledger. ",
            "Accounts.opened property 6-6",
            "Accounts.closed property 6-6",
            "Accounts.Accounts method 8-8 * Makes one. ",
            "Accounts.closeAndSettle method 10-12",
        ]);
    }

    #[test]
    fn reads_an_enums_constants_and_the_members_after_them_and_an_interfaces_constants_and_methods() {
        let source = "enum Phase {\n    /** First. */\n    OPEN,\n    CLOSED;\n    boolean done() { return this == CLOSED; }\n}\ninterface Ledger {\n    int LIMIT = 3;\n    /** Settles. */\n    void settle();\n}\nrecord Entry(int amount, String... tags) {\n    Entry {}\n}\n";
        assert_eq!(read(source), [
            "Phase.OPEN property 3-3 * First. ",
            "Phase.CLOSED property 4-4",
            "Phase.done method 5-5",
            "Ledger.LIMIT property 8-8",
            "Ledger.settle method 10-10 * Settles. ",
            "Entry.amount property 12-12",
            "Entry.tags property 12-12",
            "Entry.Entry method 13-13",
        ]);
    }

    #[test]
    fn reads_an_annotations_elements_and_a_doc_above_the_annotations_of_a_method() {
        let source = "@interface Audited {\n    /** Who. */\n    String by() default \"\";\n}\nclass Ledger {\n    /** Closes it. */\n    @Deprecated\n    void close() {}\n}\n";
        assert_eq!(read(source), ["Audited.by method 3-3 * Who. ", "Ledger.close method 8-8 * Closes it. "]);
    }

    #[test]
    fn reads_a_nested_type_as_a_member_of_its_holder_and_its_members_on_the_type_as_java_names_it() {
        let source = concat!(
            "class Outer {\n",
            "    void outer() {}\n",
            "    /** Builds one. */\n",
            "    static class Builder {\n",
            "        Builder withId(String id) { return this; }\n",
            "        class Step { int at; }\n",
            "    }\n",
            "    enum Mode { ON, OFF; boolean on() { return this == ON; } }\n",
            "    record Pair(int left, int right) {}\n",
            "    interface Hook { void run(); }\n",
            "}\n",
        );
        assert_eq!(read(source), [
            "Outer.outer method 2-2",
            "Outer.Builder class 4-7 * Builds one. ",
            "Outer.Builder.withId method 5-5",
            "Outer.Builder.Step class 6-6",
            "Outer.Builder.Step.at property 6-6",
            "Outer.Mode enum 8-8",
            "Outer.Mode.ON property 8-8",
            "Outer.Mode.OFF property 8-8",
            "Outer.Mode.on method 8-8",
            "Outer.Pair record 9-9",
            "Outer.Pair.left property 9-9",
            "Outer.Pair.right property 9-9",
            "Outer.Hook interface 10-10",
            "Outer.Hook.run method 10-10",
        ]);
    }

    /// A class declared in a method body or written as an anonymous class is no member of the type.
    #[test]
    fn leaves_out_local_and_anonymous_classes() {
        let source = "class Outer {\n    Runnable task = new Runnable() { public void run() {} };\n    void outer() {\n        class Local { void inside() {} }\n    }\n}\n";
        assert_eq!(read(source), ["Outer.task property 2-2", "Outer.outer method 3-5"]);
    }
}
