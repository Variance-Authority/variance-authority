//! What a file writes where it calls or renders a name it imports: the
//! attributes of a tag, the arguments of a call by position, and under each the
//! literal values and the keys of an object written there.
//!
//! A value reached through a variable is not followed: the place writes the
//! attribute, and no value of it is known.

// compass: variance-authority.reach.relations

use std::collections::{BTreeMap, BTreeSet};

use oxc_allocator::Allocator;
use oxc_ast::ast::*;
use oxc_ast_visit::{walk, Visit};
use oxc_parser::Parser;
use oxc_semantic::{Scoping, SemanticBuilder};
use oxc_syntax::symbol::SymbolId;

use crate::help_member_uses::spelled_string;
use crate::read::{dialect, Lines};

/// Where in a call something is written: an argument by its position from 1, or an attribute of a tag.
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) enum Slot { Argument(usize), Attribute(String) }

/// What one file writes in one slot, over all its calls: the literals, and the keys of an object with the literals under each.
#[derive(Debug, Default, PartialEq)]
pub(crate) struct Written {
    pub literals: BTreeSet<String>,
    pub keys: BTreeMap<String, BTreeSet<String>>,
}

/// Every call and tag of one name in one file, taken together.
#[derive(Debug, Default, PartialEq)]
pub(crate) struct Calls {
    /// Whether the file calls or renders the name at all.
    pub any: bool,
    pub slots: BTreeMap<Slot, Written>,
    /// Whether one spreads a value or computes a key, so that more may be set than is written.
    pub open: bool,
}

/// How a file reaches the name: under the names its imports bind, and as each member the index says it reads off a namespace, by line.
#[derive(Default)]
pub(crate) struct Reached<'a> {
    pub locals: BTreeSet<&'a str>,
    pub members: BTreeSet<(u32, &'a str)>,
}

/// What `source` writes where it calls or renders what `reached` names; `None` when it does not parse.
pub(crate) fn calls(file: &str, source: &str, reached: &Reached<'_>) -> Option<Calls> {
    let allocator = Allocator::default();
    let parsed = Parser::new(&allocator, source, dialect(file)?).parse();
    if parsed.fatal_error { return None }
    let semantic = SemanticBuilder::new().build(&parsed.program).semantic;
    let scoping = semantic.scoping();
    let root = scoping.get_bindings(scoping.root_scope_id());
    let bound = root.iter().filter(|(name, _)| reached.locals.contains(name.as_str())).map(|(_, symbol)| *symbol).collect();
    let mut calling = Calling { scoping, bound, reached, lines: Lines::new(source), found: Calls::default() };
    calling.visit_program(&parsed.program);
    Some(calling.found)
}

struct Calling<'s> {
    scoping: &'s Scoping,
    bound: Vec<SymbolId>,
    reached: &'s Reached<'s>,
    lines: Lines,
    found: Calls,
}

impl Calling<'_> {
    fn names(&self, it: &IdentifierReference<'_>) -> bool {
        let symbol = it.reference_id.get().and_then(|at| self.scoping.get_reference(at).symbol_id());
        symbol.is_some_and(|symbol| self.bound.contains(&symbol))
    }

    fn reads(&self, member: &str, at: u32) -> bool {
        self.reached.members.contains(&(self.lines.at(at), member))
    }

    fn calls(&self, callee: &Expression<'_>) -> bool {
        match callee.get_inner_expression() {
            Expression::Identifier(it) => self.names(it),
            Expression::StaticMemberExpression(it) => it.object.is_identifier_reference() && self.reads(&it.property.name, it.property.span.start),
            _ => false,
        }
    }

    fn renders(&self, tag: &JSXElementName<'_>) -> bool {
        match tag {
            JSXElementName::IdentifierReference(it) => self.names(it),
            JSXElementName::MemberExpression(it) => matches!(it.object, JSXMemberExpressionObject::IdentifierReference(_)) && self.reads(&it.property.name, it.property.span.start),
            _ => false,
        }
    }

    fn arguments(&mut self, arguments: &[Argument<'_>]) {
        self.found.any = true;
        for (at, argument) in arguments.iter().enumerate() {
            // What a spread holds moves every argument after it, so no position past it is known.
            let Some(value) = argument.as_expression() else {
                self.found.open = true;
                return;
            };
            self.write(Slot::Argument(at + 1), Some(value));
        }
    }

    fn write(&mut self, slot: Slot, value: Option<&Expression<'_>>) {
        let written = self.found.slots.entry(slot).or_default();
        let Some(value) = value.map(Expression::get_inner_expression) else { return };
        written.literals.extend(literal(value));
        let Expression::ObjectExpression(object) = value else { return };
        for property in &object.properties {
            let named = match property {
                ObjectPropertyKind::ObjectProperty(it) => it.key.static_name().and_then(|key| key.into_cow_str()).map(|key| (key, &it.value)),
                ObjectPropertyKind::SpreadProperty(_) => None,
            };
            match named {
                Some((key, value)) => written.keys.entry(key.into_owned()).or_default().extend(literal(value.get_inner_expression())),
                None => self.found.open = true,
            }
        }
    }
}

/// `value` as it is written, where it is a literal.
fn literal(value: &Expression<'_>) -> Option<String> {
    match value {
        Expression::NumericLiteral(it) => Some(it.value.to_string()),
        Expression::BooleanLiteral(it) => Some(it.value.to_string()),
        Expression::NullLiteral(_) => Some("null".into()),
        Expression::UnaryExpression(it) if it.operator == UnaryOperator::UnaryNegation => match &it.argument {
            Expression::NumericLiteral(number) => Some(format!("-{}", number.value)),
            _ => None,
        },
        _ => spelled_string(value).map(quoted),
    }
}

/// `text` between quotes on one line.
fn quoted(text: &str) -> String {
    serde_json::Value::from(text).to_string()
}

impl<'a> Visit<'a> for Calling<'_> {
    fn visit_call_expression(&mut self, it: &CallExpression<'a>) {
        if self.calls(&it.callee) { self.arguments(&it.arguments) }
        walk::walk_call_expression(self, it);
    }

    fn visit_new_expression(&mut self, it: &NewExpression<'a>) {
        if self.calls(&it.callee) { self.arguments(&it.arguments) }
        walk::walk_new_expression(self, it);
    }

    fn visit_jsx_element(&mut self, it: &JSXElement<'a>) {
        if self.renders(&it.opening_element.name) {
            self.found.any = true;
            for attribute in &it.opening_element.attributes {
                let JSXAttributeItem::Attribute(attribute) = attribute else {
                    self.found.open = true;
                    continue;
                };
                let slot = Slot::Attribute(match &attribute.name {
                    JSXAttributeName::Identifier(name) => name.name.to_string(),
                    JSXAttributeName::NamespacedName(name) => format!("{}:{}", name.namespace.name, name.name.name),
                });
                match &attribute.value {
                    // An attribute with no value is `true`.
                    None => { self.found.slots.entry(slot).or_default().literals.insert("true".into()); }
                    Some(JSXAttributeValue::StringLiteral(text)) => { self.found.slots.entry(slot).or_default().literals.extend(text.value.as_str().map(quoted)); }
                    Some(JSXAttributeValue::ExpressionContainer(held)) => self.write(slot, held.expression.as_expression()),
                    Some(_) => self.write(slot, None),
                }
            }
            if it.children.iter().any(|child| match child {
                JSXChild::Text(text) => !text.value.trim().is_empty(),
                JSXChild::ExpressionContainer(held) => !matches!(held.expression, JSXExpression::EmptyExpression(_)),
                _ => true,
            }) { self.write(Slot::Attribute("children".into()), None) }
        }
        walk::walk_jsx_element(self, it);
    }
}

#[cfg(test)]
#[path = "help_called_tests.rs"]
mod tests;
