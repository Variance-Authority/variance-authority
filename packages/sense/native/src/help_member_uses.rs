//! Where a member is used through a value whose type the source writes.
//!
//! No type checker runs, so a member read is tied to a type only where the
//! line spells that type: the receiver is a binding whose annotation names it
//! (`props: Props`), or an expression cast to it (`value as Props`). An object
//! literal written as one (`const fixed: Props = { … }`, `{ … } satisfies
//! Props`) writes each of its keys, and an annotated pattern (`({ size }:
//! Props) =>`) destructures them. A class that writes `implements Props`
//! implements each instance member it declares by name. Each use records the type's name as the file
//! writes it; which declaration that name is, through its import, is the
//! query's join (`help_members.rs`), the same one `uses` makes for an import.
//!
//! Bindings are scoped as oxc's walk enters and leaves scopes, so a parameter
//! that shadows an annotated one, `(props) => props.size`, is no use. A type
//! name is read through the file's scope tree: one a type parameter or a type
//! declared inside a function, a block or a class binds is not the name the
//! file imports or declares at its top, and names no type here. What a
//! checker infers — a value returned by a call, a generic, a mapped type, a
//! value narrowed or aliased without an annotation — names no type here, and
//! is no use of any declaration.

// compass: variance-authority.reach.relations

use std::collections::{HashMap, HashSet};

use oxc_ast::ast::*;
use oxc_ast_visit::{walk, Visit};
use oxc_span::{GetSpan, Span};
use oxc_semantic::Scoping;
use oxc_syntax::scope::{ScopeFlags, ScopeId};
use serde::Serialize;
use std::cell::Cell;

use crate::read::Lines;

/// How a line uses a member.
pub(crate) const READ: &str = "read";
pub(crate) const WRITE: &str = "write";
pub(crate) const DESTRUCTURE: &str = "destructure";
pub(crate) const IMPLEMENT: &str = "implement";

/// One use of a member: its name, its line, the type its value is written
/// `of`, as the file names it, and `how` the line uses it.
#[derive(Clone, Debug, PartialEq, Eq, Hash, Serialize)]
pub struct MemberUse {
    pub(crate) name: String,
    pub(crate) line: u32,
    pub(crate) of: String,
    pub(crate) how: String,
}

/// Every use `program` writes of a member through a value whose type it
/// names, once per name, line, type and kind, in source order.
pub(crate) fn member_uses_in(program: &Program<'_>, scoping: &Scoping, lines: &Lines) -> Vec<MemberUse> {
    walked(program, scoping, lines, None).found
}

/// One read of a member the walk was asked about, whether or not `program` writes a type for the value.
pub(crate) struct Read {
    /// Where the member's name starts.
    pub(crate) at: u32,
    /// The type the value is written as, as [`MemberUse`] holds it.
    pub(crate) of: Option<String>,
    /// The value the member is read off.
    pub(crate) off: Span,
}

/// Every read of member `name` in `program`, in source order: those
/// [`member_uses_in`] records, and those off a value of no written type or
/// under a key written as a template or with a type. `this` in a class is the
/// class's own value, and no read of another's.
pub(crate) fn reads_of(program: &Program<'_>, scoping: &Scoping, lines: &Lines, name: &str) -> Vec<Read> {
    walked(program, scoping, lines, Some(name)).reads
}

/// The string `expression` is, however it is quoted and whatever type is written on it.
pub(crate) fn spelled_string<'e>(expression: &'e Expression<'_>) -> Option<&'e str> {
    match expression.get_inner_expression() {
        Expression::StringLiteral(text) => text.value.as_str(),
        Expression::TemplateLiteral(text) => text.quasis.first().filter(|_| text.is_no_substitution_template()).and_then(|text| text.value.cooked.as_ref()).and_then(|text| text.as_str()),
        _ => None,
    }
}

fn walked<'n>(program: &Program<'_>, scoping: &'n Scoping, lines: &'n Lines, asked: Option<&'n str>) -> Walker<'n> {
    let mut walker = Walker { lines, scoping, scopes: vec![HashMap::new()], written: HashSet::new(), seen: HashSet::new(), found: Vec::new(), asked, reads: Vec::new() };
    walker.visit_program(program);
    walker
}

struct Walker<'n> {
    lines: &'n Lines,
    scoping: &'n Scoping,
    /// Each binding in scope and the type its annotation names, innermost last;
    /// `None` for a binding written without one.
    scopes: Vec<HashMap<String, Option<String>>>,
    /// The member expressions written, by span.
    written: HashSet<(u32, u32)>,
    seen: HashSet<MemberUse>,
    found: Vec<MemberUse>,
    /// The member whose every read is kept too.
    asked: Option<&'n str>,
    reads: Vec<Read>,
}

impl Walker<'_> {
    /// The name of the one type `annotation` writes: a reference by a plain name,
    /// with or without type arguments, alone or in a union with `undefined` or
    /// `null`.
    fn named(&self, annotation: &TSType) -> Option<String> {
        match annotation {
            TSType::TSTypeReference(it) => match &it.type_name {
                TSTypeName::IdentifierReference(name) => self.spelled(name),
                _ => None,
            },
            TSType::TSParenthesizedType(it) => self.named(&it.type_annotation),
            TSType::TSUnionType(it) => {
                let mut left = it.types.iter().filter(|one| !matches!(one, TSType::TSUndefinedKeyword(_) | TSType::TSNullKeyword(_)));
                match (left.next(), left.next()) {
                    (Some(one), None) => self.named(one),
                    _ => None,
                }
            }
            _ => None,
        }
    }

    fn annotated(&self, annotation: Option<&TSTypeAnnotation>) -> Option<String> {
        annotation.and_then(|it| self.named(&it.type_annotation))
    }

    /// A type's name as the file writes it, unless a scope below the program
    /// binds it: a type parameter or an inner type is not the import or the
    /// top-level type of that name. A name nothing binds is a global's.
    fn spelled(&self, name: &IdentifierReference) -> Option<String> {
        let symbol = name.reference_id.get().and_then(|reference| self.scoping.get_reference(reference).symbol_id());
        let inner = symbol.is_some_and(|symbol| self.scoping.symbol_scope_id(symbol) != self.scoping.root_scope_id());
        (!inner).then(|| name.name.to_string())
    }

    fn add(&mut self, name: &str, at: u32, of: &str, how: &str) {
        let found = MemberUse { name: name.to_owned(), line: self.lines.at(at), of: of.to_owned(), how: how.to_owned() };
        if self.seen.insert(found.clone()) { self.found.push(found); }
    }

    /// The type a value is written as: a binding's annotation, the nearest
    /// scope that binds it deciding, or a cast.
    fn typed(&self, expression: &Expression) -> Option<String> {
        match expression.without_parentheses() {
            Expression::Identifier(it) => self.scopes.iter().rev().find_map(|scope| scope.get(it.name.as_str())).cloned().flatten(),
            Expression::TSAsExpression(it) => self.named(&it.type_annotation),
            Expression::TSSatisfiesExpression(it) => self.named(&it.type_annotation),
            Expression::TSTypeAssertion(it) => self.named(&it.type_annotation),
            Expression::TSNonNullExpression(it) => self.typed(&it.expression),
            _ => None,
        }
    }

    /// A pattern bound to a value of type `of`: a name holds it, an object
    /// pattern destructures each key it names.
    fn bind(&mut self, pattern: &BindingPattern, of: &str) {
        match pattern {
            BindingPattern::BindingIdentifier(it) => {
                if let Some(scope) = self.scopes.last_mut() { scope.insert(it.name.to_string(), Some(of.to_owned())); }
            }
            BindingPattern::ObjectPattern(it) => {
                for property in &it.properties {
                    if let Some(name) = property.key.static_name().and_then(|name| name.into_cow_str()) { self.add(&name, property.key.span().start, of, DESTRUCTURE); }
                }
            }
            BindingPattern::AssignmentPattern(it) => self.bind(&it.left, of),
            BindingPattern::ArrayPattern(_) => {}
        }
    }

    /// An object literal written as a value of type `of` writes each key it names.
    fn literal(&mut self, expression: &Expression, of: &str) {
        let Expression::ObjectExpression(object) = expression.without_parentheses() else { return };
        for property in &object.properties {
            if let ObjectPropertyKind::ObjectProperty(property) = property {
                if let Some(name) = property.key.static_name().and_then(|name| name.into_cow_str()) { self.add(&name, property.key.span().start, of, WRITE); }
            }
        }
    }

    fn member(&mut self, object: &Expression, name: &str, at: u32, span: (u32, u32)) {
        let of = self.typed(object);
        let how = if self.written.contains(&span) { WRITE } else { READ };
        if let Some(of) = &of { self.add(name, at, of, how); }
        if how == READ && self.asked == Some(name) { self.read(object, at, of); }
    }

    fn read(&mut self, object: &Expression, at: u32, of: Option<String>) {
        if !matches!(object, Expression::ThisExpression(_)) { self.reads.push(Read { at, of, off: object.span() }); }
    }
}

impl<'a> Visit<'a> for Walker<'_> {
    fn enter_scope(&mut self, _flags: ScopeFlags, _scope_id: &Cell<Option<ScopeId>>) {
        self.scopes.push(HashMap::new());
    }

    fn leave_scope(&mut self) {
        self.scopes.pop();
    }

    // Every binding shadows the outer one of its name; one an annotation
    // already typed in this scope keeps its type.
    fn visit_binding_identifier(&mut self, it: &BindingIdentifier<'a>) {
        if let Some(scope) = self.scopes.last_mut() { scope.entry(it.name.to_string()).or_insert(None); }
    }

    fn visit_formal_parameter(&mut self, it: &FormalParameter<'a>) {
        if let Some(of) = self.annotated(it.type_annotation.as_deref()) { self.bind(&it.pattern, &of); }
        walk::walk_formal_parameter(self, it);
    }

    fn visit_variable_declarator(&mut self, it: &VariableDeclarator<'a>) {
        let of = self.annotated(it.type_annotation.as_deref()).or_else(|| match &it.id {
            // `const { size } = props` destructures what `props` is written as.
            BindingPattern::ObjectPattern(_) => it.init.as_ref().and_then(|init| self.typed(init)),
            _ => None,
        });
        if let Some(of) = of {
            if let Some(init) = &it.init { self.literal(init, &of); }
            self.bind(&it.id, &of);
        }
        walk::walk_variable_declarator(self, it);
    }

    fn visit_ts_as_expression(&mut self, it: &TSAsExpression<'a>) {
        if let Some(of) = self.named(&it.type_annotation) { self.literal(&it.expression, &of); }
        walk::walk_ts_as_expression(self, it);
    }

    fn visit_ts_satisfies_expression(&mut self, it: &TSSatisfiesExpression<'a>) {
        if let Some(of) = self.named(&it.type_annotation) { self.literal(&it.expression, &of); }
        walk::walk_ts_satisfies_expression(self, it);
    }

    // `class Real implements Deps` implements each instance member it names,
    // by its name: a static one is the class's own, and a constructor, a
    // computed key or a `#private` one implements nothing.
    fn visit_class(&mut self, it: &Class<'a>) {
        for implemented in &it.implements {
            let TSTypeName::IdentifierReference(of) = &implemented.expression else { continue };
            let Some(of) = self.spelled(of) else { continue };
            for element in &it.body.body {
                let (key, computed, is_static) = match element {
                    ClassElement::MethodDefinition(method) if method.kind != MethodDefinitionKind::Constructor => (&method.key, method.computed, method.r#static),
                    ClassElement::PropertyDefinition(property) => (&property.key, property.computed, property.r#static),
                    ClassElement::AccessorProperty(property) => (&property.key, property.computed, property.r#static),
                    _ => continue,
                };
                if computed || is_static || matches!(key, PropertyKey::PrivateIdentifier(_)) { continue; }
                if let Some(name) = key.static_name().and_then(|name| name.into_cow_str()) { self.add(&name, key.span().start, &of, IMPLEMENT); }
            }
        }
        walk::walk_class(self, it);
    }

    // `a.b = 1`, `a.b++`, `[a.b] = pair` and `for (a.b of all)` each write `b`.
    fn visit_simple_assignment_target(&mut self, it: &SimpleAssignmentTarget<'a>) {
        if let Some(target) = it.as_member_expression() { self.written.insert((target.span().start, target.span().end)); }
        walk::walk_simple_assignment_target(self, it);
    }

    fn visit_static_member_expression(&mut self, it: &StaticMemberExpression<'a>) {
        self.member(&it.object, &it.property.name, it.property.span.start, (it.span.start, it.span.end));
        walk::walk_static_member_expression(self, it);
    }

    fn visit_computed_member_expression(&mut self, it: &ComputedMemberExpression<'a>) {
        if let Expression::StringLiteral(name) = &it.expression {
            if let Some(key) = name.value.as_str() { self.member(&it.object, key, name.span.start, (it.span.start, it.span.end)); }
        } else if self.asked.is_some_and(|name| spelled_string(&it.expression) == Some(name)) && !self.written.contains(&(it.span.start, it.span.end)) {
            let of = self.typed(&it.object);
            self.read(&it.object, it.expression.span().start, of);
        }
        walk::walk_computed_member_expression(self, it);
    }
}

#[cfg(test)]
#[path = "help_member_uses_tests.rs"]
mod tests;
