//! What a file writes where it calls or renders a name it imports: the
//! attributes of a tag, the arguments of a call by position, and under each the
//! literal value or the keys of an object written there.
//!
//! A value reached through a variable is not followed: the place writes the
//! attribute, and no value of it is known.

// compass: variance-authority.reach.relations

use std::collections::{BTreeMap, BTreeSet, HashSet};

use oxc_allocator::Allocator;
use oxc_ast::ast::*;
use oxc_ast::AstKind;
use oxc_ast_visit::{walk, Visit};
use oxc_parser::Parser;
use oxc_semantic::{Scoping, Semantic, SemanticBuilder};
use oxc_span::GetSpan;
use oxc_syntax::symbol::SymbolId;
use variance_sense_instrument::native::{bare, spelled_literal, symbol_of};

use crate::members::read_off;
use crate::read::{dialect, import_requests, Lines, Request};

/// Where in a call something is written: an argument by its position from 1, or an attribute of a tag.
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) enum Slot { Argument(usize), Attribute(String) }

/// What one file writes in one slot, over all its calls: the literals, and the keys of an object.
#[derive(Debug, Default, PartialEq)]
pub(crate) struct Written {
    pub literals: BTreeSet<String>,
    pub keys: BTreeSet<String>,
}

/// Every call and tag of one name in one file, taken together.
#[derive(Debug, Default, PartialEq)]
pub(crate) struct Calls {
    /// Whether the file calls or renders the name at all.
    pub any: bool,
    pub slots: BTreeMap<Slot, Written>,
    /// Whether one spreads a value into its own arguments or attributes, so that more may be set than is written.
    pub open: bool,
}

/// How a file reaches the name: under the names its imports bind, and as a member it reads off a module it holds.
#[derive(Default)]
pub(crate) struct Reached<'a> {
    pub locals: BTreeSet<&'a str>,
    pub members: BTreeSet<Read<'a>>,
}

/// A member the index says a file reads: its name, its line, and the line the module is asked for on.
#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) struct Read<'a> { pub name: &'a str, pub line: u32, pub through: u32 }

/// What `source` writes where it calls or renders what `reached` names; `None` when it does not parse.
pub(crate) fn calls(file: &str, source: &str, reached: &Reached<'_>) -> Option<Calls> {
    let allocator = Allocator::default();
    let parsed = Parser::new(&allocator, source, dialect(file)?).parse();
    if parsed.fatal_error { return None }
    let semantic = SemanticBuilder::new().with_build_nodes(!reached.members.is_empty()).build(&parsed.program).semantic;
    let lines = Lines::new(source);
    let requests = import_requests(&parsed.module_record, &lines, |_| false);
    let mut bound = imported(semantic.scoping(), &requests, &reached.locals);
    let members = if reached.members.is_empty() { HashSet::new() } else { member_offsets(&parsed.program, &semantic, &lines, &requests, &reached.members) };
    bound.extend(destructured(&semantic, &members));
    let mut calling = Calling { scoping: semantic.scoping(), bound, members, found: Calls::default() };
    calling.visit_program(&parsed.program);
    Some(calling.found)
}

/// What the imports of the names `locals` bind, with every other alias the same statement gives one of those names.
fn imported(scoping: &Scoping, requests: &[Request], locals: &BTreeSet<&str>) -> HashSet<SymbolId> {
    requests.iter().filter(|request| !request.republishes).flat_map(|request| {
        let taken: BTreeSet<&str> = request.bindings.iter().filter(|it| locals.contains(it.local.as_str())).map(|it| it.imported.as_str()).collect();
        request.bindings.iter().filter(move |it| taken.contains(it.imported.as_str()))
    }).filter_map(|binding| scoping.get_root_binding(binding.local.as_str().into())).collect()
}

/// Where each of `members` is written. One line may read a name off a module and off a value inside it: the module's own is meant.
fn member_offsets(program: &Program<'_>, semantic: &Semantic<'_>, lines: &Lines, requests: &[Request], members: &BTreeSet<Read<'_>>) -> HashSet<u32> {
    let read = read_off(program, semantic.scoping(), lines, requests);
    let of = |member: &Read<'_>, inside: bool| -> Vec<u32> {
        read.iter().filter(|it| it.inside == inside && it.name == member.name && it.line == member.line && it.through_line == member.through).map(|it| it.at).collect()
    };
    members.iter().flat_map(|member| {
        let own = of(member, false);
        if own.is_empty() { of(member, true) } else { own }
    }).collect()
}

/// What the patterns that destructure one of `members` bind it to.
fn destructured(semantic: &Semantic<'_>, members: &HashSet<u32>) -> Vec<SymbolId> {
    if members.is_empty() { return Vec::new() }
    semantic.nodes().iter().filter_map(|node| match node.kind() {
        AstKind::BindingProperty(it) if members.contains(&it.span.start) => it.value.get_binding_identifier()?.symbol_id.get(),
        _ => None,
    }).collect()
}

struct Calling<'s> {
    scoping: &'s Scoping,
    /// The bindings that hold the name.
    bound: HashSet<SymbolId>,
    /// Where a member that is the name starts.
    members: HashSet<u32>,
    found: Calls,
}

impl Calling<'_> {
    fn names(&self, it: &IdentifierReference<'_>) -> bool {
        symbol_of(self.scoping, it).is_some_and(|symbol| self.bound.contains(&symbol))
    }

    fn calls(&self, callee: &Expression<'_>) -> bool {
        match bare(callee) {
            Expression::Identifier(it) => self.names(it),
            Expression::StaticMemberExpression(it) => self.members.contains(&it.property.span.start),
            Expression::ComputedMemberExpression(it) => self.members.contains(&it.expression.span().start),
            _ => false,
        }
    }

    fn renders(&self, tag: &JSXElementName<'_>) -> bool {
        match tag {
            JSXElementName::IdentifierReference(it) => self.names(it),
            JSXElementName::MemberExpression(it) => self.members.contains(&it.property.span.start),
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
        let Some(value) = value.map(bare) else { return };
        written.literals.extend(spelled_literal(self.scoping, value));
        let Expression::ObjectExpression(object) = value else { return };
        written.keys.extend(object.properties.iter().filter_map(|property| match property {
            ObjectPropertyKind::ObjectProperty(it) => it.key.static_name()?.into_cow_str().map(|key| key.into_owned()),
            ObjectPropertyKind::SpreadProperty(_) => None,
        }));
    }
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
                    Some(JSXAttributeValue::StringLiteral(text)) => { self.found.slots.entry(slot).or_default().literals.extend(text.value.as_str().map(|text| serde_json::Value::from(text).to_string())); }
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
