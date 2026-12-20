//! Every member a module's interfaces, type literals and classes declare: a
//! property or method signature, a class method, property or accessor, or a
//! constructor parameter property, each on the interface, type alias or class
//! that holds it.

// compass: variance-authority.reach.source-scan

use oxc_ast::ast::*;
use oxc_ast_visit::{walk, Visit};
use oxc_span::{GetSpan, Span};
use serde::Serialize;

use crate::harvest::{Harvest, TextSpan};
use crate::read::Lines;

/// One member declaration of a parse: its name, what it is to its container,
/// the lines from its name to its end, the container it is `on`, and the doc
/// written above it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct MemberDeclaration {
    pub name: String,
    /// `property`, `method`, `getter`, `setter` or `accessor`: TypeScript's
    /// words for them, with a constructor a method, so it is never named
    /// `constructor constructor`; and for a Java type declared in another,
    /// its own kind: `class`, `interface`, `enum`, `record` or `annotation`.
    pub kind: &'static str,
    /// The line its name is written on.
    pub line: u32,
    /// The line its declaration ends on.
    #[serde(rename = "endLine")]
    pub end_line: u32,
    /// The interface, type alias or class the member is on, or how it is
    /// written when it has no name; a Java type declared in another is
    /// written as Java names it, `Outer.Inner`.
    pub on: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub doc: Option<TextSpan>,
    /// The line it is declared on, as [`crate::span_text`] keeps it.
    #[serde(rename = "lineText", skip_serializing_if = "Option::is_none")]
    pub line_text: Option<std::sync::Arc<str>>,
}

/// Every member `program` declares, in source order.
pub fn member_declarations_in(program: &Program<'_>, lines: &Lines, harvest: &Harvest) -> Vec<MemberDeclaration> {
    let mut walker = Walker { lines, harvest, containers: Vec::new(), alias: None, declared: Vec::new() };
    walker.visit_program(program);
    walker.declared
}

/// The kind a method or a method signature is, by the accessor it is.
fn method_kind(get: bool, set: bool) -> &'static str {
    if get { "getter" } else if set { "setter" } else { "method" }
}

/// What a member on a container with no name is said to be on.
pub const A_TYPE_LITERAL: &str = "a type literal";
pub const A_CLASS: &str = "a class";

struct Walker<'n> {
    lines: &'n Lines,
    harvest: &'n Harvest,
    /// The containers the walk is inside, innermost last.
    containers: Vec<String>,
    /// The type alias whose own body is the type literal visited next.
    alias: Option<String>,
    declared: Vec<MemberDeclaration>,
}

impl Walker<'_> {
    /// `at` is where its name is written, and `span` the whole member: a doc
    /// is above its modifiers.
    fn declare(&mut self, key: Option<oxc_ast::StaticPropertyName<'_>>, kind: &'static str, at: u32, span: Span) {
        let Some(key) = key.and_then(|name| name.into_cow_str()) else { return };
        let on = self.containers.last().cloned().unwrap_or_default();
        let (line, end_line) = (self.lines.at(at), self.lines.last(span));
        self.declared.push(MemberDeclaration { name: key.into_owned(), kind, line, end_line, on, doc: self.harvest.doc(span.start), line_text: None });
    }

    fn within(&mut self, container: String, walk: impl FnOnce(&mut Self)) {
        self.containers.push(container);
        walk(self);
        self.containers.pop();
    }
}

impl<'a> Visit<'a> for Walker<'_> {
    fn visit_ts_interface_declaration(&mut self, it: &TSInterfaceDeclaration<'a>) {
        self.within(it.id.name.to_string(), |walker| walk::walk_ts_interface_declaration(walker, it));
    }

    // The alias names its own body only: a type literal in a type parameter's
    // constraint is walked first and is not the alias. Its body is the literal
    // it is, or each literal its intersection or union joins: TypeScript reads
    // `type X = Base & { m }` for `X.m`, and a line writes a union's `u.m` once
    // `u` is narrowed to the arm that declares `m`; a literal any deeper is not.
    fn visit_ts_type_alias_declaration(&mut self, it: &TSTypeAliasDeclaration<'a>) {
        if let Some(parameters) = &it.type_parameters { self.visit_ts_type_parameter_declaration(parameters); }
        let name = it.id.name.to_string();
        let joined = match &it.type_annotation {
            TSType::TSIntersectionType(joined) => Some(&joined.types),
            TSType::TSUnionType(joined) => Some(&joined.types),
            _ => None,
        };
        match joined {
            Some(types) => {
                for one in types {
                    if matches!(one, TSType::TSTypeLiteral(_)) { self.alias = Some(name.clone()); }
                    self.visit_ts_type(one);
                    self.alias = None;
                }
            }
            None => {
                if matches!(it.type_annotation, TSType::TSTypeLiteral(_)) { self.alias = Some(name); }
                self.visit_ts_type(&it.type_annotation);
                self.alias = None;
            }
        }
    }

    fn visit_ts_type_literal(&mut self, it: &TSTypeLiteral<'a>) {
        let container = self.alias.take().unwrap_or_else(|| A_TYPE_LITERAL.to_owned());
        self.within(container, |walker| walk::walk_ts_type_literal(walker, it));
    }

    fn visit_class(&mut self, it: &Class<'a>) {
        let container = it.id.as_ref().map_or_else(|| A_CLASS.to_owned(), |id| id.name.to_string());
        self.within(container, |walker| walk::walk_class(walker, it));
    }

    fn visit_ts_property_signature(&mut self, it: &TSPropertySignature<'a>) {
        self.declare(it.key.static_name(), "property", it.key.span().start, it.span);
        walk::walk_ts_property_signature(self, it);
    }

    fn visit_ts_method_signature(&mut self, it: &TSMethodSignature<'a>) {
        let kind = method_kind(it.kind == TSMethodSignatureKind::Get, it.kind == TSMethodSignatureKind::Set);
        self.declare(it.key.static_name(), kind, it.key.span().start, it.span);
        walk::walk_ts_method_signature(self, it);
    }

    fn visit_method_definition(&mut self, it: &MethodDefinition<'a>) {
        let kind = method_kind(it.kind == MethodDefinitionKind::Get, it.kind == MethodDefinitionKind::Set);
        self.declare(it.key.static_name(), kind, it.key.span().start, it.span);
        walk::walk_method_definition(self, it);
    }

    fn visit_property_definition(&mut self, it: &PropertyDefinition<'a>) {
        self.declare(it.key.static_name(), "property", it.key.span().start, it.span);
        walk::walk_property_definition(self, it);
    }

    fn visit_accessor_property(&mut self, it: &AccessorProperty<'a>) {
        self.declare(it.key.static_name(), "accessor", it.key.span().start, it.span);
        walk::walk_accessor_property(self, it);
    }

    // `constructor(private m: T)` declares the member `m` on the class.
    fn visit_formal_parameter(&mut self, it: &FormalParameter<'a>) {
        if it.accessibility.is_some() || it.readonly || it.r#override {
            if let Some(id) = it.pattern.get_binding_identifier() {
                self.declare(Some(id.name.as_str().into()), "property", id.span.start, it.span);
            }
        }
        walk::walk_formal_parameter(self, it);
    }
}

#[cfg(test)]
#[path = "member_declarations_tests.rs"]
mod tests;
