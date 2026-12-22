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
//! awaited value, any other call, and every name of a file with a direct
//! `eval` or a `with`, or one at the top of a script, which another may write.

// compass: variance-authority.reach

use std::collections::{HashMap, HashSet};

use oxc_ast::ast::*;
use oxc_ast::AstKind;
use oxc_semantic::{AstNodes, NodeId, Scoping, Semantic};
use oxc_syntax::operator::{AssignmentOperator, UnaryOperator};
use oxc_syntax::scope::ScopeFlags;
use oxc_syntax::symbol::{SymbolFlags, SymbolId};
use variance_sense_instrument::native::{bare, symbol_of, Noted};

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
    /// Each local already answered.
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

    fn local(&mut self, local: SymbolId) -> Can {
        if let Some(can) = self.locals.get(&local) {
            return *can;
        }
        let mut union = Union { of: self, can: 0, left: Vec::new(), seen: HashSet::new() };
        union.name(local, false);
        while let Some((expression, picked)) = union.left.pop() {
            union.expression(expression, picked);
        }
        // A local nothing but itself is written into is one the file does not say.
        let can = if union.can == 0 { ANY } else { union.can };
        self.locals.insert(local, can);
        can
    }
}

/// What every expression a value can come from can be, each read once however many ways lead to it.
struct Union<'u, 's, 'a> {
    of: &'u Possible<'s, 'a>,
    can: Can,
    /// The expressions still to read, each with whether a pick kept it only where it is not nullish.
    left: Vec<(&'a Expression<'a>, bool)>,
    seen: HashSet<(SymbolId, bool)>,
}

impl<'a> Union<'_, '_, 'a> {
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
                Some(symbol) => return self.name(symbol, picked),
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
    fn name(&mut self, symbol: SymbolId, picked: bool) {
        if !self.seen.insert((symbol, picked)) {
            return;
        }
        if let Some(can) = self.of.locals.get(&symbol) {
            return self.add(*can, picked);
        }
        let (scoping, nodes) = (self.of.scoping, self.of.nodes);
        let (flags, scope) = (scoping.symbol_flags(symbol), scoping.symbol_scope_id(symbol));
        let variable = SymbolFlags::FunctionScopedVariable | SymbolFlags::BlockScopedVariable | SymbolFlags::ConstVariable;
        let shared = scoping.scope_flags(scope).contains(ScopeFlags::TsModuleBlock) || (self.of.script && scope == scoping.root_scope_id());
        if self.of.dynamic || shared || !variable.contains(flags) {
            return self.add(ANY, picked);
        }
        for declaration in scoping.symbol_declarations(symbol) {
            self.declared(symbol, declaration, picked);
        }
        for write in scoping.get_resolved_references(symbol).filter(|reference| reference.is_write()) {
            match nodes.parent_kind(write.node_id()) {
                AstKind::AssignmentExpression(it) => match it.operator {
                    AssignmentOperator::Assign | AssignmentOperator::LogicalOr | AssignmentOperator::LogicalNullish => self.left.push((&it.right, picked)),
                    AssignmentOperator::LogicalAnd => self.add(ANY, picked),
                    _ => self.add(OTHER, picked),
                },
                AstKind::UpdateExpression(_) | AstKind::AssignmentTargetRest(_) => self.add(OTHER, picked),
                _ => self.add(ANY, picked),
            }
        }
    }

    /// What one declaration of a name puts there.
    fn declared(&mut self, symbol: SymbolId, declaration: NodeId, picked: bool) {
        let nodes = self.of.nodes;
        let statement = nodes.parent_id(declaration);
        let (AstKind::VariableDeclarator(it), AstKind::VariableDeclaration(all)) = (nodes.kind(declaration), nodes.kind(statement)) else {
            return self.add(ANY, picked);
        };
        if all.declare || matches!(nodes.parent_kind(statement), AstKind::ForOfStatement(_) | AstKind::ForInStatement(_)) {
            return self.add(ANY, picked);
        }
        // A `var` is `undefined` until its statement runs.
        if all.kind.is_var() {
            self.add(UNDEFINED, picked);
        }
        match (&it.id, &it.init) {
            (BindingPattern::BindingIdentifier(_), Some(init)) => self.left.push((init, picked)),
            (BindingPattern::BindingIdentifier(_), None) => self.add(UNDEFINED, picked),
            (pattern, _) => self.add(if rests(pattern, symbol) { OTHER } else { ANY }, picked),
        }
    }
}

/// Whether a pattern binds the name to the rest of what it takes apart, which is always an array or an object.
fn rests(pattern: &BindingPattern, symbol: SymbolId) -> bool {
    let rest = |rest: &Option<oxc_allocator::Box<BindingRestElement>>| rest.as_ref().is_some_and(|it| match &it.argument {
        BindingPattern::BindingIdentifier(name) => name.symbol_id.get() == Some(symbol),
        inner => rests(inner, symbol),
    });
    match pattern {
        BindingPattern::BindingIdentifier(_) => false,
        BindingPattern::ObjectPattern(it) => rest(&it.rest) || it.properties.iter().any(|property| rests(&property.value, symbol)),
        BindingPattern::ArrayPattern(it) => rest(&it.rest) || it.elements.iter().flatten().any(|element| rests(element, symbol)),
        BindingPattern::AssignmentPattern(it) => rests(&it.left, symbol),
    }
}

/// What a call returns where the language fixes it, and anything for any other call.
fn returned(scoping: &Scoping, call: &CallExpression) -> Can {
    let global = |it: &IdentifierReference| symbol_of(scoping, it).is_none();
    match &call.callee {
        _ if call.optional => ANY,
        Expression::Identifier(it) if global(it) && GLOBALS.contains(&it.name.as_str()) => OTHER,
        Expression::StaticMemberExpression(it) if !it.optional => match &it.object {
            Expression::Identifier(object) if global(object) => match (object.name.as_str(), it.property.name.as_str()) {
                ("Object" | "Reflect", "getPrototypeOf") => NULL | OTHER,
                (object, method) if METHODS.iter().any(|(name, methods)| *name == object && methods.contains(&method)) => OTHER,
                _ => ANY,
            },
            _ => ANY,
        },
        _ => ANY,
    }
}

#[cfg(test)]
#[path = "region_possible_tests.rs"]
mod tests;
