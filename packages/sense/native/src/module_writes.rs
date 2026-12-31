//! Each change one module's code makes to its own top-level bindings: an
//! assignment, a change of a member, or a call of a method that changes the
//! collection a binding was made with. `variance coverage --module-state`
//! lists those a function makes, since what the top level writes is the
//! binding's making; `region_effects.rs` asks which of them no test sees.
//!
//! A name counts by scope (oxc's), so a local or a parameter of the same name
//! is not the binding, and an import is another module's. A method counts only
//! on a binding initialised with an array, a `Map`, a `Set`, a `WeakMap` or a
//! `WeakSet`: `storage.set(...)` on an object of any other making changes what
//! that object says it does, not this binding. Not seen: a value changed
//! through another name, or by a function it was handed to.

// compass: variance-authority.reach

use napi_derive::napi;
use oxc_ast::ast::*;
use oxc_ast::AstKind;
use oxc_ast_visit::{walk, Visit};
use oxc_semantic::{AstNodes, Scoping};
use oxc_span::GetSpan;
use oxc_syntax::symbol::{SymbolFlags, SymbolId};

use crate::block_owner::innermost_function;
use crate::module_shape::Lines;
use crate::region_effects::{addresses, global_of, parsed};

/// One change a function makes to a top-level binding of its module.
#[napi(object)]
#[derive(Debug, PartialEq, Eq)]
pub struct ModuleWrite {
    /// The binding, by its name.
    pub binding: String,
    /// The line it is declared on, from 1.
    pub declared: u32,
    /// The line the change is written on, from 1.
    pub line: u32,
    /// `assign`, `member` or `method`.
    pub kind: String,
    /// The method called, for `method`.
    pub method: Option<String>,
    /// `name\0path\0n` of the function that makes it: the address the record carries that region by.
    pub address: String,
}

/// Each change a function of `source` makes to a top-level binding, in the order it is written; `null` when it does not parse.
/// bound: the changes of the one file the caller names
#[napi(js_name = "moduleWrites", catch_unwind)]
pub fn module_writes(source: String, file: String) -> Option<Vec<ModuleWrite>> {
    writes_of(&source, &file)
}

pub(crate) fn writes_of(source: &str, file: &str) -> Option<Vec<ModuleWrite>> {
    parsed(source, file, |blocks, program, semantic, at16| {
        let scoping = semantic.scoping();
        let mut written = written(program, scoping, semantic.nodes());
        written.sort_by_key(|one| one.at);
        let (addresses, lines) = (addresses(blocks), Lines::new(source));
        written
            .into_iter()
            .filter_map(|Written { at, symbol, change }| {
                let address = addresses[innermost_function(blocks, at16(at))?].clone();
                let (kind, method) = match change {
                    Change::Assign => ("assign", None),
                    Change::Member => ("member", None),
                    Change::Method(name) => ("method", Some(name)),
                };
                Some(ModuleWrite {
                    binding: scoping.symbol_name(symbol).to_owned(), declared: lines.at(scoping.symbol_span(symbol).start), line: lines.at(at), kind: kind.to_owned(), method, address,
                })
            })
            .collect()
    })
}

/// What a change does to its binding.
#[derive(Debug, PartialEq, Eq)]
pub(crate) enum Change {
    /// It gives the binding another value.
    Assign,
    /// It assigns, updates or deletes a member, at any depth.
    Member,
    /// It calls the named method of the collection the binding was made with.
    Method(String),
}

pub(crate) struct Written {
    pub at: u32,
    pub symbol: SymbolId,
    pub change: Change,
}

/// Every change `program` makes to its own top-level bindings, wherever it is written.
pub(crate) fn written(program: &Program, scoping: &Scoping, nodes: &AstNodes) -> Vec<Written> {
    let mut visit = Writes { scoping, nodes, found: Vec::new() };
    visit.visit_program(program);
    visit.found
}

struct Writes<'s, 'a> {
    scoping: &'s Scoping,
    nodes: &'s AstNodes<'a>,
    found: Vec<Written>,
}

impl Writes<'_, '_> {
    /// The binding `it` names, when this module declares it at its top level: an import is another module's.
    fn module_level(&self, it: &IdentifierReference) -> Option<SymbolId> {
        let symbol = it.reference_id.get().and_then(|id| self.scoping.get_reference(id).symbol_id())?;
        (self.scoping.symbol_scope_id(symbol) == self.scoping.root_scope_id() && !self.scoping.symbol_flags(symbol).contains(SymbolFlags::Import)).then_some(symbol)
    }

    /// A write to a member: counted when the member's root names a binding of this module's own.
    fn member(&mut self, target: Option<&MemberExpression>, at: u32) {
        let Some(mut object) = target.map(MemberExpression::object) else { return };
        loop {
            match object.get_inner_expression() {
                Expression::Identifier(it) => {
                    self.found.extend(self.module_level(it).map(|symbol| Written { at, symbol, change: Change::Member }));
                    return;
                }
                inner => match inner.as_member_expression() {
                    Some(member) => object = member.object(),
                    None => return,
                },
            }
        }
    }

    /// The methods that change the collection `symbol` is initialised with; none when it is made of anything else.
    fn changing(&self, symbol: SymbolId) -> &'static [&'static str] {
        const ARRAY: &[&str] = &["push", "pop", "shift", "unshift", "splice", "sort", "reverse", "fill", "copyWithin"];
        const MAP: &[&str] = &["set", "delete", "clear", "getOrInsert", "getOrInsertComputed"];
        const SET: &[&str] = &["add", "delete", "clear"];
        let AstKind::VariableDeclarator(declared) = self.nodes.kind(self.scoping.symbol_declaration(symbol)) else { return &[] };
        // `const { size } = new Map()` binds a member, not the collection.
        if declared.id.get_binding_identifier().is_none() {
            return &[];
        }
        let made = match declared.init.as_ref().map(Expression::get_inner_expression) {
            Some(Expression::ArrayExpression(_)) => return ARRAY,
            Some(Expression::NewExpression(it)) => global_of(self.scoping, &it.callee),
            _ => None,
        };
        match made {
            Some("Array") => ARRAY,
            Some("Map" | "WeakMap") => MAP,
            Some("Set" | "WeakSet") => SET,
            _ => &[],
        }
    }
}

impl<'a> Visit<'a> for Writes<'_, '_> {
    fn visit_identifier_reference(&mut self, it: &IdentifierReference<'a>) {
        if it.reference_id.get().is_some_and(|id| self.scoping.get_reference(id).flags().is_write()) {
            self.found.extend(self.module_level(it).map(|symbol| Written { at: it.span.start, symbol, change: Change::Assign }));
        }
    }

    fn visit_assignment_expression(&mut self, it: &AssignmentExpression<'a>) {
        self.member(it.left.as_member_expression(), it.span.start);
        walk::walk_assignment_expression(self, it);
    }

    fn visit_update_expression(&mut self, it: &UpdateExpression<'a>) {
        self.member(it.argument.as_member_expression(), it.span.start);
        walk::walk_update_expression(self, it);
    }

    fn visit_unary_expression(&mut self, it: &UnaryExpression<'a>) {
        if it.operator == UnaryOperator::Delete {
            self.member(it.argument.get_inner_expression().as_member_expression(), it.span.start);
        }
        walk::walk_unary_expression(self, it);
    }

    fn visit_call_expression(&mut self, it: &CallExpression<'a>) {
        if let Some(member) = it.callee.get_inner_expression().as_member_expression() {
            if let (Expression::Identifier(object), Some(method)) = (member.object().get_inner_expression(), member.static_property_name().and_then(|name| name.as_str())) {
                if let Some(symbol) = self.module_level(object).filter(|symbol| self.changing(*symbol).contains(&method)) {
                    // A chain is written over lines, so the change is where its method is named.
                    self.found.push(Written { at: member.object().span().end, symbol, change: Change::Method(method.to_owned()) });
                }
            }
        }
        walk::walk_call_expression(self, it);
    }
}

#[cfg(test)]
#[path = "module_writes_tests.rs"]
mod tests;
