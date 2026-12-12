//! The members a Java file's top-level types declare, as the TypeScript
//! reader records a class's: the record `help_members.rs` holds, so every
//! reader of the member column answers a Java member without knowing the
//! language.
//!
//! Only the direct children of a top-level type's body are read: a method, a
//! constructor, each declarator of a field or an interface constant, an enum
//! constant, with the members an enum declares after its constants, and an
//! annotation's element; a record's components are read beside them. A
//! nested type's members are its own, and the column names a container by its
//! name alone, so they are left out rather than given to the outer type.
//! Kotlin shares the JVM reader, not this: its grammar names members otherwise.

// compass: variance-authority.reach.source-scan

use tree_sitter::{Node, Tree};

use super::{doc_above, end_line_of, line_of, named_children, text_of};
use crate::help_members::MemberDeclaration;

/// The top-level declarations whose body holds members.
const CONTAINERS: [&str; 5] = ["class_declaration", "interface_declaration", "enum_declaration", "record_declaration", "annotation_type_declaration"];

/// Every member each top-level type of the file declares, in source order.
/// A doc is spanned in bytes, as [`doc_above`] spans one.
pub fn members(tree: &Tree, source: &str) -> Vec<MemberDeclaration> {
    let mut declared = Vec::new();
    for container in named_children(tree.root_node()).into_iter().filter(|node| CONTAINERS.contains(&node.kind())) {
        let (Some(name), Some(body)) = (container.child_by_field_name("name"), container.child_by_field_name("body")) else { continue };
        let on = text_of(name, source);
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
        read_body(body, on, source, &mut declared);
    }
    declared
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
    use super::members;
    use crate::grammar::{self, Grammar};

    /// Each member as `on.name kind line-end`, with the inside of its doc comment when it has one.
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

    /// #2355 names a nested type's container first; until then its members are nobody's.
    #[test]
    fn leaves_out_the_members_of_a_nested_type() {
        let source = "class Outer {\n    void outer() {}\n    static class Inner {\n        void inner() {}\n    }\n}\n";
        assert_eq!(read(source), ["Outer.outer method 2-2"]);
    }
}
