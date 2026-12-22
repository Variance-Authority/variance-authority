//! Which of `undefined` and `null` a value no parameter holds can be, as the
//! one file that makes it says: `keys` of `const keys = Object.keys(o)` is
//! neither, and the prototype `Object.getPrototypeOf(o)` returns may be `null`
//! and is never `undefined`. A guard carries what its value never is, so
//! `variance grow` does not ask a test for it.
//!
//! The answer is of the value, never of the place that reads it: a guard or a
//! return before the read says nothing here. A local is the union of its
//! initializer and every write of it in the file, closures included; a `var`,
//! and a `let` with no initializer, can also be `undefined`. A pick is what it
//! can pick: `a ?? b` is `a` without the nullish two, or `b`. A call is read
//! only for a built-in whose result the language fixes, by its exact name and
//! where the file declares no such name. Whatever is not read here can be
//! anything: a parameter, a property, a destructured name, an import, an
//! awaited value, any other call, a name at the top of a script, which another
//! may write, and every name and call of a file with a direct `eval` or a
//! `with`.

// compass: variance-authority.reach

use std::collections::HashMap;

use oxc_ast::ast::*;
use oxc_ast::AstKind;
use oxc_semantic::{AstNodes, NodeId, Scoping, Semantic};
use oxc_syntax::operator::{AssignmentOperator, UnaryOperator};
use oxc_syntax::scope::ScopeFlags;
use oxc_syntax::symbol::{SymbolFlags, SymbolId};
use variance_sense_instrument::native::{bare, symbol_of, Noted};

use crate::region_effects::global_of;
use crate::region_parts::called;

/// What a value can be: a set of the three below.
type Can = u8;
const UNDEFINED: Can = 1;
const NULL: Can = 2;
const OTHER: Can = 4;
const ANY: Can = UNDEFINED | NULL | OTHER;

/// The global functions whose result is never nullish.
const GLOBALS: [&str; 9] = ["String", "Number", "Boolean", "BigInt", "Symbol", "parseInt", "parseFloat", "isNaN", "isFinite"];
/// The methods of a global object whose result is never nullish.
const METHODS: [(&str, &[&str]); 6] = [
    ("Object", &["keys", "values", "entries", "getOwnPropertyNames", "getOwnPropertySymbols", "create", "fromEntries", "is"]),
    ("Reflect", &["ownKeys", "has"]),
    ("Array", &["isArray", "from", "of"]),
    ("ArrayBuffer", &["isView"]),
    ("Number", &["isInteger", "isFinite", "isNaN", "isSafeInteger"]),
    ("Date", &["now", "UTC", "parse"]),
];

/// What the values of one file can be.
pub(crate) struct Possible<'s, 'a> {
    scoping: &'s Scoping,
    nodes: &'s AstNodes<'a>,
    /// Whether another script can write what the file declares at its top.
    script: bool,
    /// Whether a direct `eval` or a `with` can write a name no reference of the file shows.
    dynamic: bool,
    /// What each call the language fixes the result of returns, by its span.
    calls: HashMap<(u32, u32), Can>,
    /// What each local already read can be: nothing where only itself is written into it.
    locals: HashMap<SymbolId, Can>,
}

impl<'s, 'a> Possible<'s, 'a> {
    pub(crate) fn read(program: &Program<'a>, semantic: &'s Semantic<'a>) -> Self {
        let (scoping, nodes) = (semantic.scoping(), semantic.nodes());
        let (mut dynamic, mut calls) = (false, HashMap::new());
        for node in nodes.iter() {
            match node.kind() {
                AstKind::WithStatement(_) => dynamic = true,
                AstKind::CallExpression(call) => {
                    dynamic |= matches!(bare(&call.callee), Expression::Identifier(it) if it.name == "eval");
                    let can = returned(scoping, call);
                    if can != ANY {
                        calls.insert((call.span.start, call.span.end), can);
                    }
                }
                _ => {}
            }
        }
        if dynamic {
            calls.clear();
        }
        let script = !program.body.iter().any(Statement::is_module_declaration);
        Self { scoping, nodes, script, dynamic, calls, locals: HashMap::new() }
    }

    /// Which of `undefined` and `null` the value a guard reads never is; none where it can be either.
    pub(crate) fn never(&mut self, read: &Noted) -> Option<Vec<String>> {
        let can = match (read.local, read.call) {
            (Some(local), _) => self.local(local),
            // An `await` of a call is not what the call returned.
            (None, Some((call, _))) if call == (read.start, read.end) => self.calls.get(&call).copied().unwrap_or(ANY),
            _ => ANY,
        };
        let never: Vec<String> = [(UNDEFINED, "undefined"), (NULL, "null")].iter().filter(|(kind, _)| can & kind == 0).map(|(_, name)| (*name).to_owned()).collect();
        (!never.is_empty()).then_some(never)
    }

    /// Every local the asked one is made of is read once and kept, so a file is read once however many are asked.
    fn local(&mut self, asked: SymbolId) -> Can {
        let mut into: HashMap<SymbolId, Vec<(SymbolId, bool)>> = HashMap::new();
        let mut left = if self.locals.contains_key(&asked) { Vec::new() } else { vec![asked] };
        while let Some(local) = left.pop() {
            if self.locals.contains_key(&local) {
                continue;
            }
            let Made { can, names, .. } = Made::of(self, local);
            self.locals.insert(local, can);
            for (name, picked) in names {
                into.entry(name).or_default().push((local, picked));
                left.push(name);
            }
        }
        let mut grown: Vec<SymbolId> = into.keys().copied().collect();
        while let Some(name) = grown.pop() {
            let can = self.locals[&name];
            for (local, picked) in into.get(&name).into_iter().flatten() {
                let held = self.locals.get_mut(local).expect("a local made of another is read");
                let union = *held | if *picked { can & OTHER } else { can };
                if union != *held {
                    *held = union;
                    grown.push(*local);
                }
            }
        }
        match self.locals[&asked] {
            0 => ANY,
            can => can,
        }
    }
}

/// What the declarations and the writes of one local put there: what they can be, and the locals they name.
struct Made<'u, 's, 'a> {
    of: &'u Possible<'s, 'a>,
    can: Can,
    /// Each other local it can hold the value of, with whether a pick kept it only where it is not nullish.
    names: Vec<(SymbolId, bool)>,
    /// The expressions still to read, each with the same.
    left: Vec<(&'a Expression<'a>, bool)>,
}

impl<'u, 's, 'a> Made<'u, 's, 'a> {
    fn of(of: &'u Possible<'s, 'a>, local: SymbolId) -> Self {
        let mut made = Self { of, can: 0, names: Vec::new(), left: Vec::new() };
        made.name(local);
        while let Some((expression, picked)) = made.left.pop() {
            made.expression(expression, picked);
        }
        made
    }

    fn add(&mut self, can: Can, picked: bool) {
        self.can |= if picked { can & OTHER } else { can };
    }

    fn expression(&mut self, expression: &'a Expression<'a>, picked: bool) {
        let can = match bare(expression) {
            Expression::NullLiteral(_) => NULL,
            Expression::BooleanLiteral(_) | Expression::NumericLiteral(_) | Expression::BigIntLiteral(_) | Expression::StringLiteral(_)
            | Expression::RegExpLiteral(_) | Expression::TemplateLiteral(_) | Expression::ObjectExpression(_) | Expression::ArrayExpression(_)
            | Expression::FunctionExpression(_) | Expression::ArrowFunctionExpression(_) | Expression::ClassExpression(_)
            | Expression::NewExpression(_) | Expression::BinaryExpression(_) | Expression::PrivateInExpression(_)
            | Expression::UpdateExpression(_) => OTHER,
            Expression::UnaryExpression(it) => if it.operator == UnaryOperator::Void { UNDEFINED } else { OTHER },
            Expression::CallExpression(call) => self.of.calls.get(&(call.span.start, call.span.end)).copied().unwrap_or(ANY),
            Expression::Identifier(it) => match symbol_of(self.of.scoping, it) {
                Some(symbol) => return self.names.push((symbol, picked)),
                None if it.name == "undefined" => UNDEFINED,
                None => ANY,
            },
            Expression::ConditionalExpression(it) => return self.left.extend([(&it.consequent, picked), (&it.alternate, picked)]),
            Expression::LogicalExpression(it) => {
                let kept = picked || it.operator != LogicalOperator::And;
                return self.left.extend([(&it.left, kept), (&it.right, picked)]);
            }
            Expression::SequenceExpression(it) => match it.expressions.last() {
                Some(last) => return self.left.push((last, picked)),
                None => ANY,
            },
            Expression::AssignmentExpression(it) => match it.operator {
                AssignmentOperator::LogicalAnd => ANY,
                operator => {
                    // `a ??= b` is what `a` held where that is not nullish.
                    if operator != AssignmentOperator::Assign {
                        self.add(OTHER, picked);
                    }
                    if matches!(operator, AssignmentOperator::Assign | AssignmentOperator::LogicalOr | AssignmentOperator::LogicalNullish) {
                        self.left.push((&it.right, picked));
                    }
                    return;
                }
            },
            _ => ANY,
        };
        self.add(can, picked);
    }

    /// A name: what its declarations and every write of it put there.
    fn name(&mut self, symbol: SymbolId) {
        let (scoping, nodes) = (self.of.scoping, self.of.nodes);
        let (flags, scope) = (scoping.symbol_flags(symbol), scoping.symbol_scope_id(symbol));
        let variable = SymbolFlags::FunctionScopedVariable | SymbolFlags::BlockScopedVariable | SymbolFlags::ConstVariable;
        let shared = scoping.scope_flags(scope).contains(ScopeFlags::TsModuleBlock) || (self.of.script && scope == scoping.root_scope_id());
        if self.of.dynamic || shared || !variable.contains(flags) {
            return self.can = ANY;
        }
        for declaration in scoping.symbol_declarations(symbol) {
            self.declared(declaration);
        }
        for write in scoping.get_resolved_references(symbol).filter(|reference| reference.is_write()) {
            match nodes.parent_kind(write.node_id()) {
                AstKind::AssignmentExpression(it) => match it.operator {
                    AssignmentOperator::Assign | AssignmentOperator::LogicalOr | AssignmentOperator::LogicalNullish => self.left.push((&it.right, false)),
                    AssignmentOperator::LogicalAnd => self.can |= ANY,
                    _ => self.can |= OTHER,
                },
                AstKind::UpdateExpression(_) => self.can |= OTHER,
                _ => self.can |= ANY,
            }
        }
    }

    /// What one declaration of a name puts there.
    fn declared(&mut self, declaration: NodeId) {
        let nodes = self.of.nodes;
        let statement = nodes.parent_id(declaration);
        let (AstKind::VariableDeclarator(it), AstKind::VariableDeclaration(all)) = (nodes.kind(declaration), nodes.kind(statement)) else {
            return self.can = ANY;
        };
        if all.declare || matches!(nodes.parent_kind(statement), AstKind::ForOfStatement(_) | AstKind::ForInStatement(_)) {
            return self.can = ANY;
        }
        // A `var` is `undefined` until its statement runs.
        if all.kind.is_var() {
            self.can |= UNDEFINED;
        }
        match (&it.id, &it.init) {
            (BindingPattern::BindingIdentifier(_), Some(init)) => self.left.push((init, false)),
            (BindingPattern::BindingIdentifier(_), None) => self.can |= UNDEFINED,
            _ => self.can |= ANY,
        }
    }
}

/// What a call returns where the language fixes it, and anything for any other call.
fn returned(scoping: &Scoping, call: &CallExpression) -> Can {
    if !call.optional && global_of(scoping, &call.callee).is_some_and(|name| GLOBALS.contains(&name)) {
        return OTHER;
    }
    match called(call).and_then(|(object, method)| Some((global_of(scoping, object)?, method))) {
        Some(("Object" | "Reflect", "getPrototypeOf")) => NULL | OTHER,
        Some((object, method)) if METHODS.iter().any(|(name, methods)| *name == object && methods.contains(&method)) => OTHER,
        _ => ANY,
    }
}

#[cfg(test)]
#[path = "region_possible_tests.rs"]
mod tests;
