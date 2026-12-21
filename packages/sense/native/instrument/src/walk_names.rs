//! What a region is called: its step label, the scope name it is opened under,
//! and the name a function or class takes from where it is written.
//!
//! A name is spelled as JavaScript would print the key: a regular expression as
//! `String(regex)`, a string as its value. A string holding a lone surrogate has
//! no UTF-8 spelling, so each one is written as `\uXXXX`; a real U+FFFD stays
//! itself.

use oxc_ast::ast::*;
use oxc_ast_visit::Visit;
use oxc_syntax::number::ToJsString;

use super::{Body, Walker};
use crate::naming::{self, Names};
use oxc_span::GetSpan;

/// A name scope: what regions opened in it are named under, and how many of each step and anonymous function it has seen.
pub(super) struct Scope {
    pub(super) names: Names,
    /// Whether the scope took the next `anon#i` for want of a name of its own or a hint (`map.arg0`, an object key).
    pub(super) anonymous: bool,
    /// The region a function's own `return` and `throw` hand their value back under: `walk_capture.rs`' `result`.
    pub(super) result: Option<u32>,
    /// Whether a `return` here would not be the call's end as it runs: in an async function, or under a `finally`.
    pub(super) unrecorded: bool,
}

impl Scope {
    pub(super) fn new(name: String) -> Self {
        Self { names: Names::new(name), anonymous: false, result: None, unrecorded: false }
    }
}

impl Walker<'_> {
    /// `if#0`, `if#1`, `for#0` — numbered within the path that contains them.
    pub(super) fn step(&mut self, kind: &str) -> String {
        let path = self.path.clone();
        self.scope().names.step(&path, kind)
    }

    /// Push the scope a declaration opens: its own name, or the next `anon#i`.
    pub(super) fn named(&mut self, own: Option<String>) {
        let anonymous = own.is_none();
        let names = self.scope().names.opened(own);
        self.scopes.push(Scope { names, anonymous, result: None, unrecorded: false });
    }

    /// Keep the name a declaration binds a function or arrow to, for that function's entry: `reached`.
    pub(super) fn bind(&mut self, id: &BindingPattern, init: &Expression) {
        if let (BindingPattern::BindingIdentifier(id), Expression::FunctionExpression(_) | Expression::ArrowFunctionExpression(_)) = (id, init) {
            self.bound = Some((init.span().start, id.name.to_string()));
        }
    }

    /// The binding a call reaches the function starting at `start` by, unless its body declares that name again.
    pub(super) fn reached(&mut self, start: u32, own: Option<String>, body: &Body) -> Option<String> {
        let bound = self.bound.take_if(|(at, _)| *at == start).map(|(_, name)| name);
        own.or(bound).filter(|name| !matches!(body, Body::Block(block) if super::capture::redeclares(block, name)))
    }

    /// Hand `name` to the child about to be visited, when that child can take one.
    pub(super) fn hint_for(&mut self, child: &Expression, name: impl FnOnce(&mut Self) -> Option<String>) {
        if matches!(
            child,
            Expression::FunctionExpression(_) | Expression::ArrowFunctionExpression(_) | Expression::ClassExpression(_)
        ) {
            self.hint = name(self);
        }
    }

    pub(super) fn name_of(&mut self, expression: &Expression) -> Option<String> {
        match expression {
            Expression::Identifier(it) => Some(it.name.to_string()),
            Expression::StringLiteral(it) => Some(spelled(it)),
            Expression::NumericLiteral(it) => Some(it.value.to_js_string()),
            Expression::BigIntLiteral(it) => Some(it.value.to_string()),
            Expression::BooleanLiteral(it) => Some(it.value.to_string()),
            Expression::NullLiteral(_) => Some("null".to_string()),
            // `String(regex)`: the pattern as written and the flags in alphabetical
            // order, which is the order oxc prints them in.
            Expression::RegExpLiteral(it) => Some(it.regex.to_string()),
            Expression::StaticMemberExpression(it) => Some(it.property.name.to_string()),
            Expression::ComputedMemberExpression(it) => self.name_of(&it.expression),
            Expression::PrivateFieldExpression(it) => Some(it.field.name.to_string()),
            _ => None,
        }
    }

    pub(super) fn name_of_key(&mut self, key: &PropertyKey) -> Option<String> {
        match key {
            PropertyKey::StaticIdentifier(it) => Some(it.name.to_string()),
            PropertyKey::PrivateIdentifier(it) => Some(it.name.to_string()),
            _ => self.name_of(key.to_expression()),
        }
    }

    pub(super) fn name_of_target(&mut self, target: &AssignmentTarget) -> Option<String> {
        match target {
            AssignmentTarget::AssignmentTargetIdentifier(it) => Some(it.name.to_string()),
            AssignmentTarget::StaticMemberExpression(it) => Some(it.property.name.to_string()),
            AssignmentTarget::ComputedMemberExpression(it) => self.name_of(&it.expression),
            AssignmentTarget::PrivateFieldExpression(it) => Some(it.field.name.to_string()),
            _ => None,
        }
    }

    pub(super) fn arguments(&mut self, callee: &Expression, arguments: &[Argument]) {
        self.visit_expression(callee);
        for (index, argument) in arguments.iter().enumerate() {
            if let Some(child) = argument.as_expression() {
                self.hint_for(child, |w| {
                    let callee = w.name_of(callee).unwrap_or_else(|| "call".to_string());
                    Some(naming::argument(&callee, index))
                });
            }
            self.visit_argument(argument);
        }
    }
}

/// A string literal's value, with each lone surrogate written `\uXXXX`.
///
/// No JavaScript string can come back from Rust holding a lone surrogate, so
/// `String(value)` cannot be matched and the name is spelled as it would be
/// escaped instead.
fn spelled(literal: &StringLiteral) -> String {
    if let Some(value) = literal.value.as_str() {
        return value.to_string();
    }
    let mut out = String::with_capacity(literal.value.as_bytes().len());
    for unit in literal.value.chars() {
        match unit.to_char() {
            Some(ch) => out.push(ch),
            None => out.push_str(&format!("\\u{:04X}", unit.to_u32())),
        }
    }
    out
}
