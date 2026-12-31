//! What a Rust pattern binds and uses, and what a macro's tokens use: the
//! binding half of the walk in [`rust_uses`](super).
//!
//! A generic parameter binds a type or a `const`, a function parameter binds
//! its pattern, and a pattern binds its plain names, except one that names a
//! `const`, a unit struct or a variant, which it uses. The file's own are
//! known; an import's kind is not, so an imported name is read by Rust's
//! naming: a `const`, a struct and a variant start upper case, and a
//! function, which no pattern names, lower case. A macro's arguments are
//! tokens: a name among them is a use unless it is a field after `.` or
//! a path's tail after `::`. One before `:` is a use too: a bound, `T: Send`,
//! and a struct literal's key look alike there.

// compass: variance-authority.reach.relations

use tree_sitter::Node;

use super::{Space, Walker};
use crate::languages::rust_paths::token_paths;
use crate::languages::{Children, RustKind};

impl<'a> Walker<'a> {
    pub(super) fn generics(&mut self, node: Node<'a>) {
        self.each(node, |walker, child, _| walker.generic(child));
    }

    fn generic(&mut self, child: Node<'a>) {
        match child.rust_kind() {
            "type_parameter" => {
                if let Some(name) = child.child_by_field_name("name") {
                    self.bind(Space::Type, self.text(name).to_string());
                }
                for field in ["bounds", "default_type"] {
                    if let Some(part) = child.child_by_field_name(field) {
                        self.node(part);
                    }
                }
            }
            "const_parameter" => {
                if let Some(name) = child.child_by_field_name("name") {
                    self.bind(Space::Value, self.text(name).to_string());
                }
                if let Some(kind) = child.child_by_field_name("type") {
                    self.node(kind);
                }
            }
            _ => {}
        }
    }

    pub(super) fn parameter(&mut self, node: Node<'a>) {
        match node.rust_kind() {
            "parameter" => {}
            "attribute_item" | "self_parameter" | "variadic_parameter" => return,
            _ => return self.pattern(node),
        }
        if let Some(kind) = node.child_by_field_name("type") {
            self.node(kind);
        }
        if let Some(pattern) = node.child_by_field_name("pattern") {
            self.pattern(pattern);
        }
    }

    /// A pattern binds its plain names, except one that names a `const`, a
    /// unit struct or a variant, which it uses; the path a struct or tuple
    /// pattern is written with is a use too.
    pub(super) fn pattern(&mut self, node: Node<'a>) {
        match node.rust_kind() {
            "identifier" => {
                let name = self.text(node);
                if self.patterned.contains(name) || (!self.valued(name) && name.starts_with(char::is_uppercase)) {
                    if let Some(item) = self.resolve(name, &[Space::Value]) {
                        return self.found(item, node);
                    }
                }
                self.bind(Space::Value, name.to_string());
            }
            "scoped_identifier" | "scoped_type_identifier" => self.path(node),
            "tuple_struct_pattern" | "struct_pattern" => {
                self.each(node, |walker, child, field| match (field, child.rust_kind()) {
                    (Some("type"), "identifier") => walker.uses(child, &[Space::Value, Space::Type]),
                    (Some("type"), _) => walker.node(child),
                    _ => walker.pattern(child),
                });
            }
            "field_pattern" => match node.child_by_field_name("pattern") {
                Some(pattern) => self.pattern(pattern),
                None => {
                    if let Some(name) = node.child_by_field_name("name") {
                        self.bind(Space::Value, self.text(name).to_string());
                    }
                }
            },
            "match_pattern" => {
                let condition = node.child_by_field_name("condition");
                self.each(node, |walker, child, _| {
                    if Some(child) != condition {
                        walker.pattern(child);
                    }
                });
                if let Some(condition) = condition {
                    self.condition(condition);
                }
            }
            _ => self.each(node, |walker, child, _| walker.pattern(child)),
        }
    }

    /// A macro's arguments: of each path among them, its first name.
    pub(super) fn tokens(&mut self, node: Node<'a>) {
        let mut tokens = Children::of(node, &mut self.spare);
        token_paths(tokens.by_ref().map(|(token, _)| token), self.source, |outside, names, call| match names[0].rust_kind() {
            "token_tree" | "token_repetition" => self.tokens(names[0]),
            "crate" | "self" | "super" => {}
            _ if outside => {}
            _ if call && names.len() == 1 => self.uses(names[0], &[Space::Macro]),
            _ => self.uses(names[0], &[Space::Value, Space::Type]),
        });
        tokens.done(&mut self.spare);
    }
}
