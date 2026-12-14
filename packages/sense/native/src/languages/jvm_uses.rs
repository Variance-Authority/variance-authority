//! Where a Java file uses a type, and a member through a value whose type it
//! writes: the two records the TypeScript reader fills (`help_own_uses.rs`,
//! `help_member_uses.rs`), so `uses`, `--consumer` and the member answers read
//! a Java file without knowing its language.
//!
//! A use of a type is each place [`typed_names`] says a type can stand — the
//! one reading that asks the file's own package for its names (`jvm.rs`) — by
//! the name written there. An import binds that name, and so does a type of the
//! file's own package that it names without one, so every binding the reader
//! hands out has its lines here. A nested type over the class body that
//! declares it, a local class from its declaration on, and a type parameter
//! over the class or method that declares it are names of their own, and a
//! value in scope is no type: `ledger.post()` uses `ledger`, not a type of that
//! name. A comment, a string and an import line are no use.
//!
//! A member is used through a value when the line reaches it off a field, a
//! parameter, a local, a `catch`, enhanced-`for` or resource variable written
//! with a plain type, a cast to one, `new` of one, or the type itself, for a
//! static member: `ledger.post(entry)` and `ledger::post` use `post` of the
//! type `ledger` is declared as. `this.ledger` reads the field, past any local of that name.
//! A qualified name reads each part off the path before it, as a type or a
//! receiver, when the path starts at a type: `Outer.Middle.Inner.MAX` reads
//! `Middle` of `Outer`, `Inner` of `Outer.Middle` and `MAX` of
//! `Outer.Middle.Inner`, and `ledger.items.post()` nothing past `items`.
//! A class that writes `extends` or `implements`, and an anonymous class,
//! implements a type's method by declaring one of its name that is neither
//! static nor private. No resolver runs, so scope is walked by hand, as the language
//! writes it: a class body over its fields, a method or a lambda over its
//! parameters, a block from a local's declaration on, a resource over its
//! `try` body and not its handlers. A name written with array dimensions,
//! `Ledger books[]`, has no plain type. What a checker infers
//! — `var`, a returned value, a generic's argument — names no type here.

// compass: variance-authority.reach.relations

use std::collections::{HashMap, HashSet};

use tree_sitter::{Node, Tree};

use super::jvm::{declared, modified, supertypes, type_name, typed_names};
use super::{line_of, named_children, text_of};
use crate::help_member_uses::{MemberUse, IMPLEMENT, READ, WRITE};
use crate::help_own_uses::OwnUse;
use crate::order::code_unit;

/// One scope: each value it declares and the type its declaration writes,
/// `None` for one written without a plain type. A class body is a scope of
/// fields, which `this.` reads past every other.
#[derive(Default)]
struct Frame<'a> {
    values: HashMap<String, Option<String>>,
    /// The types it declares, which hide a type of their name inside it.
    types: HashSet<&'a str>,
    fields: bool,
}

struct Walker<'a> {
    source: &'a str,
    /// The type parameters of each declaration the walk is inside, which hide
    /// a type of their name over that declaration alone.
    generics: Vec<HashSet<&'a str>>,
    frames: Vec<Frame<'a>>,
    /// The field accesses an assignment or an update writes, by node.
    written: HashSet<usize>,
    own: HashSet<(String, u32)>,
    members: HashSet<MemberUse>,
    found: Vec<MemberUse>,
}

/// Every line `tree` uses a type on, once per name and line, by line and then
/// by name in code units; and every use of a member through a value whose
/// type it writes, once per name, line, type and kind, in source order.
pub fn uses(tree: &Tree, source: &str) -> (Vec<OwnUse>, Vec<MemberUse>) {
    let mut walker = Walker { source, generics: Vec::new(), frames: vec![Frame::default()], written: HashSet::new(), own: HashSet::new(), members: HashSet::new(), found: Vec::new() };
    walker.node(tree.root_node());
    let mut own: Vec<OwnUse> = walker.own.into_iter().map(|(name, line)| OwnUse { name, line }).collect();
    own.sort_by(|a, b| a.line.cmp(&b.line).then_with(|| code_unit(&a.name, &b.name)));
    (own, walker.found)
}

/// The plain type a declaration writes, `Ledger` of `Ledger` or `Ledger<T>`;
/// none for a primitive, an array, a qualified name or `var`.
fn plain(written: Option<Node>, source: &str) -> Option<String> {
    let written = written?;
    if !matches!(written.kind(), "type_identifier" | "generic_type") { return None }
    type_name(written, source).filter(|name| name != "var" && !name.contains('.'))
}

/// The plain type `holder` declares its name as: none when the name carries
/// array dimensions, as `Ledger books[]` does.
fn declared_as(holder: Node, written: Option<String>) -> Option<String> {
    if holder.child_by_field_name("dimensions").is_some() { None } else { written }
}

impl<'a> Walker<'a> {
    fn text(&self, node: Node) -> &'a str {
        text_of(node, self.source)
    }

    /// The type the nearest value of `name` is declared as, `Some(None)` for
    /// one declared without a plain type, and `None` when no value of that name is in scope.
    fn value(&self, name: &str) -> Option<Option<String>> {
        self.frames.iter().rev().find_map(|frame| frame.values.get(name)).cloned()
    }

    /// Declares `name` as a value of the type `of`, which is no imported type
    /// where a nested type or a type parameter of its name is in scope.
    fn declare(&mut self, name: Option<Node>, of: Option<String>) {
        let Some(name) = name else { return };
        let of = self.visible(of);
        let name = self.text(name).to_owned();
        if let Some(frame) = self.frames.last_mut() { frame.values.insert(name, of); }
    }

    fn scoped(&mut self, fields: bool, body: impl FnOnce(&mut Self)) {
        self.frames.push(Frame { fields, ..Frame::default() });
        body(self);
        self.frames.pop();
    }

    /// Whether `name` is a nested type or a type parameter in scope.
    fn hides(&self, name: &str) -> bool {
        self.frames.iter().any(|frame| frame.types.contains(name)) || self.generics.iter().any(|names| names.contains(name))
    }

    /// Declares `declaration`'s name as a type over the rest of the current
    /// scope, when it is a type nested in another or local to a block.
    fn declare_type(&mut self, declaration: Node) {
        if self.frames.len() < 2 || declared(declaration, self.source).is_none() { return }
        let Some(name) = declaration.child_by_field_name("name") else { return };
        let name = self.text(name);
        if let Some(frame) = self.frames.last_mut() { frame.types.insert(name); }
    }

    /// `of`, unless a nested type or a type parameter of its name is in scope here.
    fn visible(&self, of: Option<String>) -> Option<String> {
        of.filter(|of| !self.hides(of))
    }

    fn member(&mut self, name: Node, of: &str, how: &str) {
        let found = MemberUse { name: self.text(name).to_owned(), line: line_of(name), of: of.to_owned(), how: how.to_owned() };
        if self.members.insert(found.clone()) { self.found.push(found); }
    }

    /// The type a receiver is written as: a value's declaration, the field
    /// `this.` names, a cast, `new`, or a type itself when no value has its name.
    fn typed(&self, receiver: Node) -> Option<String> {
        match receiver.kind() {
            "identifier" => {
                let name = self.text(receiver);
                match self.value(name) {
                    Some(of) => of,
                    None => (!self.hides(name)).then(|| name.to_owned()),
                }
            }
            "field_access" if receiver.child_by_field_name("object").is_some_and(|object| object.kind() == "this") => {
                let field = self.text(receiver.child_by_field_name("field")?);
                self.frames.iter().rev().filter(|frame| frame.fields).find_map(|frame| frame.values.get(field)).cloned().flatten()
            }
            "field_access" => self.named(receiver),
            "parenthesized_expression" => self.typed(receiver.named_child(0)?),
            "cast_expression" | "object_creation_expression" => self.visible(plain(receiver.child_by_field_name("type"), self.source)),
            _ => None,
        }
    }

    /// The type a receiver names by a path off a type in scope, `Outer.Middle`
    /// of `Outer.Middle` in `Outer.Middle.Inner`: none once the path starts at a
    /// value, or at a name a nested type or a type parameter hides.
    fn named(&self, receiver: Node) -> Option<String> {
        match receiver.kind() {
            "identifier" => {
                let name = self.text(receiver);
                (self.value(name).is_none() && !self.hides(name)).then(|| name.to_owned())
            }
            "field_access" => {
                let path = self.named(receiver.child_by_field_name("object")?)?;
                Some(format!("{path}.{}", self.text(receiver.child_by_field_name("field")?)))
            }
            _ => None,
        }
    }

    /// The path a qualified type is written as, `Outer.Middle` of
    /// `Outer.Middle` or `Outer<T>.Middle`: none unless its first part is a
    /// type in scope.
    fn path(&self, written: Node) -> Option<String> {
        match written.kind() {
            "type_identifier" => self.visible(Some(self.text(written).to_owned())),
            "generic_type" => self.path(written.named_child(0)?),
            "scoped_type_identifier" => {
                let parts = named_children(written);
                let name = parts.last().filter(|name| parts.len() > 1 && name.kind() == "type_identifier")?;
                Some(format!("{}.{}", self.path(*parts.first()?)?, self.text(*name)))
            }
            _ => None,
        }
    }

    /// A class body's fields, and what its type implements: each method it
    /// declares that is neither static nor private, for each type `of` names.
    fn body(&mut self, body: Node<'a>, of: &[String]) {
        self.scoped(true, |walker| {
            // An enum declares its members after its constants, one level down.
            let declarations: Vec<Node> = named_children(body).into_iter().flat_map(|child| if child.kind() == "enum_body_declarations" { named_children(child) } else { vec![child] }).collect();
            // A member type is in scope over the whole body, before its declaration too.
            for child in &declarations { walker.declare_type(*child); }
            for child in declarations {
                match child.kind() {
                    "enum_constant" => walker.declare(child.child_by_field_name("name"), None),
                    "field_declaration" | "constant_declaration" => {
                        let written = plain(child.child_by_field_name("type"), walker.source);
                        let mut cursor = child.walk();
                        for declarator in child.children_by_field_name("declarator", &mut cursor) {
                            walker.declare(declarator.child_by_field_name("name"), declared_as(declarator, written.clone()));
                        }
                    }
                    // A static or private method overrides nothing.
                    "method_declaration" if !modified(child, &["static", "private"]) => {
                        if let Some(name) = child.child_by_field_name("name") {
                            for of in of { walker.member(name, of, IMPLEMENT); }
                        }
                    }
                    _ => {}
                }
            }
            walker.each(body);
        });
    }

    fn each(&mut self, node: Node<'a>) {
        for child in named_children(node) { self.node(child); }
    }

    fn parameters(&mut self, parameters: Option<Node<'a>>) {
        let Some(parameters) = parameters else { return };
        match parameters.kind() {
            "identifier" => self.declare(Some(parameters), None),
            _ => {
                for parameter in named_children(parameters) {
                    match parameter.kind() {
                        "formal_parameter" => self.declare(parameter.child_by_field_name("name"), declared_as(parameter, plain(parameter.child_by_field_name("type"), self.source))),
                        "spread_parameter" => {
                            let name = named_children(parameter).into_iter().find(|node| node.kind() == "variable_declarator").and_then(|at| at.child_by_field_name("name"));
                            self.declare(name, None);
                        }
                        "identifier" => self.declare(Some(parameter), None),
                        _ => {}
                    }
                }
            }
        }
    }

    fn node(&mut self, node: Node<'a>) {
        // `<T>` on a class or a method names a type over that declaration alone.
        let Some(parameters) = node.child_by_field_name("type_parameters") else { return self.visit(node) };
        let names = named_children(parameters).into_iter().filter_map(|parameter| named_children(parameter).into_iter().find(|child| child.kind() == "type_identifier")).map(|name| self.text(name)).collect();
        self.generics.push(names);
        self.visit(node);
        self.generics.pop();
    }

    fn visit(&mut self, node: Node<'a>) {
        let mut named = Vec::new();
        let deeper = typed_names(node, &mut named);
        for at in named {
            let name = self.text(at);
            // `@Mark` names a type wherever it stands; a value only hides a receiver.
            let annotation = at.parent().is_some_and(|parent| matches!(parent.kind(), "marker_annotation" | "annotation"));
            if self.hides(name) || (at.kind() == "identifier" && !annotation && self.value(name).is_some()) { continue }
            self.own.insert((name.to_owned(), line_of(at)));
        }
        if !deeper { return }
        match node.kind() {
            "line_comment" | "block_comment" | "string_literal" | "text_block" | "character_literal" => {}
            "class_declaration" | "interface_declaration" | "enum_declaration" | "record_declaration" => {
                // A local class is in scope from its declaration on.
                self.declare_type(node);
                let of: Vec<String> = supertypes(node, self.source).into_iter().filter_map(|of| self.visible(Some(of))).collect();
                self.scoped(true, |walker| {
                    // A record's components are its fields.
                    if let Some(components) = node.child_by_field_name("parameters") {
                        walker.parameters(Some(components));
                    }
                    for child in named_children(node) {
                        if node.child_by_field_name("body") == Some(child) {
                            walker.body(child, &of);
                        } else {
                            walker.node(child);
                        }
                    }
                });
            }
            "object_creation_expression" => {
                let of: Vec<String> = self.visible(plain(node.child_by_field_name("type"), self.source)).into_iter().collect();
                for child in named_children(node) {
                    if child.kind() == "class_body" { self.body(child, &of) } else { self.node(child) }
                }
            }
            "method_declaration" | "constructor_declaration" | "compact_constructor_declaration" | "lambda_expression" => self.scoped(false, |walker| {
                walker.parameters(node.child_by_field_name("parameters"));
                walker.each(node);
            }),
            "block" | "constructor_body" | "switch_block_statement_group" | "switch_rule" | "for_statement" => {
                self.scoped(false, |walker| walker.each(node));
            }
            // A resource is in scope over the resources after it and the body,
            // not over a `catch` or the `finally`.
            "try_with_resources_statement" => {
                let children = named_children(node);
                let past = node.child_by_field_name("body").and_then(|body| children.iter().position(|child| *child == body)).map_or(children.len(), |at| at + 1);
                self.scoped(false, |walker| for child in &children[..past] { walker.node(*child) });
                for child in &children[past..] { self.node(*child) }
            }
            "catch_clause" => self.scoped(false, |walker| walker.each(node)),
            // `for (Ledger ledger : ledgers)` declares its value over the body alone.
            "enhanced_for_statement" => self.scoped(false, |walker| {
                let body = node.child_by_field_name("body");
                for child in named_children(node).into_iter().filter(|child| Some(*child) != body) { walker.node(child); }
                walker.declare(node.child_by_field_name("name"), declared_as(node, plain(node.child_by_field_name("type"), walker.source)));
                if let Some(body) = body { walker.node(body); }
            }),
            "resource" => {
                let written = declared_as(node, plain(node.child_by_field_name("type"), self.source));
                self.each(node);
                self.declare(node.child_by_field_name("name"), written);
            }
            // Each declarator is in scope from the next one's initializer on.
            "local_variable_declaration" => {
                let written = plain(node.child_by_field_name("type"), self.source);
                for child in named_children(node) {
                    self.node(child);
                    if child.kind() == "variable_declarator" {
                        self.declare(child.child_by_field_name("name"), declared_as(child, written.clone()));
                    }
                }
            }
            "catch_formal_parameter" => {
                let written = named_children(node).into_iter().find(|child| child.kind() == "catch_type").and_then(|types| {
                    let listed = named_children(types);
                    if listed.len() == 1 { plain(listed.first().copied(), self.source) } else { None }
                });
                self.each(node);
                self.declare(node.child_by_field_name("name"), declared_as(node, written));
            }
            "assignment_expression" | "update_expression" => {
                for child in named_children(node).into_iter().filter(|child| child.kind() == "field_access") {
                    if node.kind() == "update_expression" || node.child_by_field_name("left") == Some(child) {
                        self.written.insert(child.id());
                    }
                }
                self.each(node);
            }
            // `ledger::post` and `Ledger::open` read the member they name.
            "method_reference" => {
                let parts = named_children(node);
                // `Ledger::new` names no member: its last named part is the type.
                if let (Some(object), Some(name)) = (parts.first(), parts.last().filter(|name| parts.len() > 1 && name.kind() == "identifier")) {
                    let of = if object.kind() == "type_identifier" { self.visible(plain(Some(*object), self.source)) } else { self.typed(*object) };
                    if let Some(of) = of { self.member(*name, &of, READ); }
                }
                self.each(node);
            }
            "method_invocation" => {
                if let (Some(object), Some(name)) = (node.child_by_field_name("object"), node.child_by_field_name("name")) {
                    if let Some(of) = self.typed(object) { self.member(name, &of, READ); }
                }
                self.each(node);
            }
            "field_access" => {
                if let (Some(object), Some(field)) = (node.child_by_field_name("object"), node.child_by_field_name("field")) {
                    if object.kind() != "this" {
                        let how = if self.written.contains(&node.id()) { WRITE } else { READ };
                        if let Some(of) = self.typed(object) { self.member(field, &of, how); }
                    }
                }
                self.each(node);
            }
            // `Outer.Middle.Inner` reads `Middle` of `Outer` and `Inner` of
            // `Outer.Middle`, and `Limits<T>.Paged` reads `Paged` of `Limits`.
            // A path may start at a package, `java.util.List`, which only the
            // join tells from a type: no container is written as `java.util`.
            "scoped_type_identifier" => {
                let parts = named_children(node);
                let outer = parts.first().and_then(|first| self.path(*first));
                if let (Some(outer), Some(name)) = (outer, parts.last().filter(|name| parts.len() > 1 && name.kind() == "type_identifier")) {
                    self.member(*name, &outer, READ);
                }
                self.each(node);
            }
            _ => self.each(node),
        }
    }
}

#[cfg(test)]
#[path = "jvm_uses_tests.rs"]
mod tests;
