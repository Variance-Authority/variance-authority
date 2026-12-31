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
use oxc_ast_visit::Visit;
use oxc_semantic::{AstNodes, Scoping};
use oxc_span::GetSpan;
use oxc_syntax::symbol::{SymbolFlags, SymbolId};
use variance_sense_instrument::native::{bare, symbol_of, Sites, Subject, Tests, MUTATING, REORDERING};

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
    let mut writes = Writes { scoping, nodes, found: Vec::new() };
    for symbol in scoping.iter_bindings_in(scoping.root_scope_id()).filter(|symbol| own(scoping, *symbol)) {
        let assigned = scoping.get_resolved_references(symbol).filter(|reference| reference.is_write());
        writes.found.extend(assigned.map(|reference| Written { at: nodes.kind(reference.node_id()).span().start, symbol, change: Change::Assign }));
    }
    Sites::new(&mut writes).visit_program(program);
    writes.found
}

/// Whether this module declares `symbol` at its top level: an import is another module's.
fn own(scoping: &Scoping, symbol: SymbolId) -> bool {
    scoping.symbol_scope_id(symbol) == scoping.root_scope_id() && !scoping.symbol_flags(symbol).contains(SymbolFlags::Import)
}

struct Writes<'s, 'a> {
    scoping: &'s Scoping,
    nodes: &'s AstNodes<'a>,
    found: Vec<Written>,
}

impl Writes<'_, '_> {
    fn module_level(&self, it: &IdentifierReference) -> Option<SymbolId> {
        symbol_of(self.scoping, it).filter(|symbol| own(self.scoping, *symbol))
    }

    /// Whether `method` changes the collection `symbol` is initialised with; never when it is made of anything else.
    fn changes(&self, symbol: SymbolId, method: &str) -> bool {
        const MAP: &[&str] = &["set", "delete", "clear", "getOrInsert", "getOrInsertComputed"];
        const SET: &[&str] = &["add", "delete", "clear"];
        let AstKind::VariableDeclarator(declared) = self.nodes.kind(self.scoping.symbol_declaration(symbol)) else { return false };
        // `const { size } = new Map()` binds a member, not the collection.
        if declared.id.get_binding_identifier().is_none() {
            return false;
        }
        let made = match declared.init.as_ref().map(Expression::get_inner_expression) {
            Some(Expression::ArrayExpression(_)) => Some("Array"),
            Some(Expression::NewExpression(it)) => global_of(self.scoping, &it.callee),
            _ => None,
        };
        match made {
            Some("Array") => MUTATING.contains(&method) || REORDERING.contains(&method),
            Some("Map" | "WeakMap") => MAP.contains(&method),
            Some("Set" | "WeakSet") => SET.contains(&method),
            _ => false,
        }
    }
}

impl<'a> Tests<'a> for Writes<'_, '_> {
    fn tested(&mut self, _: &Expression<'a>, _: Subject, _: &'static str, _: Option<&'static str>, _: Option<&Expression<'a>>, _: u32) {}

    /// Counted, at any depth, when the member's root names a binding of this module's own.
    fn writes(&mut self, member: &MemberExpression<'a>) {
        let mut object = bare(member.object());
        while let Some(outer) = object.as_member_expression() {
            object = bare(outer.object());
        }
        if let Expression::Identifier(it) = object {
            self.found.extend(self.module_level(it).map(|symbol| Written { at: member.span().start, symbol, change: Change::Member }));
        }
    }

    fn calls(&mut self, object: &Expression<'a>, method: &str) {
        let Expression::Identifier(name) = bare(object) else { return };
        if let Some(symbol) = self.module_level(name).filter(|symbol| self.changes(*symbol, method)) {
            // A chain is written over lines, so the change is where its method is named.
            self.found.push(Written { at: object.span().end, symbol, change: Change::Method(method.to_owned()) });
        }
    }
}

#[cfg(test)]
#[path = "module_writes_tests.rs"]
mod tests;
