//! What each function of one module tests its parameters by: the guards a
//! value handed to it passes or fails, read from the text without running it.
//! `variance grow` lays them beside what the stories say each parameter was
//! handed, so a class of value no case handed can be told apart from one that
//! changes nothing the function decides.
//!
//! A guard is one test of a parameter, or of its `typeof` or `.length`, as a
//! condition reads it: its truthiness, a comparison with a literal, or `??`
//! and `?.`. A parameter is a binding the parameter list makes, however
//! destructured, as the story tap hands it, by oxc's scope, so a local of the
//! same name is not one, and a test inside a function nested in its own
//! counts, since it still reads what was handed. A parameter written anywhere
//! has no guard, since a guard may test what was written rather than what was
//! handed; one whose member is written, or that a mutating method is called
//! on, keeps every guard but its `.length` ones, since only its length can
//! change that way. A generator has no parameter, since the tap hands nothing
//! of its calls. The function is the instrument's region, named by the address
//! the case index carries it by.

// compass: variance-authority.reach

use std::collections::{HashMap, HashSet};

use napi_derive::napi;
use oxc_ast::ast::*;
use oxc_ast_visit::{walk, Visit};
use oxc_semantic::Scoping;
use oxc_span::GetSpan;
use oxc_syntax::operator::{BinaryOperator, LogicalOperator, UnaryOperator};
use oxc_syntax::scope::ScopeFlags;
use oxc_syntax::symbol::SymbolId;
use variance_sense_instrument::native::{parameters, Block, Kind};

use crate::read::Lines;
use crate::region_effects::{addresses, innermost_function, parsed};

/// What one function tests its parameters by.
#[napi(object)]
#[derive(Debug, PartialEq, Eq, Clone)]
pub struct FunctionGuards {
    /// `name\0path\0n`: the address the case index carries the function's region by.
    pub address: String,
    /// Its parameter bindings, in the order the story tap hands them; none for a generator.
    pub parameters: Vec<String>,
    pub guards: Vec<ParameterGuard>,
    /// Whether it is a generator, whose calls the story tap hands nothing of.
    pub generator: bool,
}

/// One test a function makes of one of its parameters.
#[napi(object)]
#[derive(Debug, PartialEq, Eq, Clone)]
pub struct ParameterGuard {
    /// The parameter's binding.
    pub name: String,
    /// What is tested: `value`, its `typeof`, or its `length`.
    pub subject: String,
    /// `truthy`, `compare` or `nullish` (`??`, `?.`).
    pub test: String,
    /// A comparison's operator, with the subject on its left: `===`, `<`, ….
    pub operator: Option<String>,
    /// What a comparison compares with, as JSON: `0`, `"a"`, `null`.
    pub literal: Option<String>,
    /// The guard's line, from 1.
    pub line: u32,
}

/// Each function of `source`, with its parameters and the guards it makes of
/// them; `null` when it does not parse.
/// bound: the functions of the one file the caller names
#[napi(js_name = "regionGuards", catch_unwind)]
pub fn region_guards(source: String, file: String) -> Option<Vec<FunctionGuards>> {
    guards_of(&source, &file)
}

pub(crate) fn guards_of(source: &str, file: &str) -> Option<Vec<FunctionGuards>> {
    parsed(source, file, |blocks, program, semantic, at16| guards(source, blocks, program, semantic.scoping(), at16))
}

fn guards(source: &str, blocks: &[Block], program: &Program, scoping: &Scoping, at16: &dyn Fn(u32) -> u32) -> Vec<FunctionGuards> {
    let mut visit = Guards { scoping, params: HashMap::new(), lists: Vec::new(), generators: Vec::new(), mutated: HashSet::new(), found: Vec::new() };
    visit.visit_program(program);

    let mut out: Vec<FunctionGuards> = Vec::new();
    let mut at_ordinal: HashMap<usize, usize> = HashMap::new();
    for (ordinal, address) in addresses(blocks).into_iter().enumerate() {
        if blocks[ordinal].kind == Kind::Function {
            at_ordinal.insert(ordinal, out.len());
            out.push(FunctionGuards { address, parameters: Vec::new(), guards: Vec::new(), generator: false });
        }
    }
    let own = |bound_at: u32| innermost_function(blocks, at16(bound_at)).and_then(|ordinal| at_ordinal.get(&ordinal).copied());
    for (bound_at, names) in visit.lists {
        if let Some(at) = own(bound_at) {
            out[at].parameters = names;
        }
    }
    for body_at in visit.generators {
        if let Some(at) = own(body_at) {
            out[at].generator = true;
        }
    }
    let lines = Lines::new(source);
    for found in visit.found {
        let Some((name, bound_at)) = visit.params.get(&found.symbol) else { continue };
        if scoping.get_resolved_references(found.symbol).any(|reference| reference.is_write()) {
            continue;
        }
        if found.subject == "length" && visit.mutated.contains(&found.symbol) {
            continue;
        }
        let Some(at) = own(*bound_at) else { continue };
        let guard = ParameterGuard {
            name: name.clone(),
            subject: found.subject.to_owned(),
            test: found.test.to_owned(),
            operator: found.operator.map(str::to_owned),
            literal: found.literal,
            line: lines.at(found.at),
        };
        if !out[at].guards.contains(&guard) {
            out[at].guards.push(guard);
        }
    }
    out
}

struct Found {
    symbol: SymbolId,
    subject: &'static str,
    test: &'static str,
    operator: Option<&'static str>,
    literal: Option<String>,
    at: u32,
}

struct Guards<'s> {
    scoping: &'s Scoping,
    /// Every parameter binding: its name, and where it is bound.
    params: HashMap<SymbolId, (String, u32)>,
    /// Each parameter list, by where its first binding is, as the story tap hands it.
    lists: Vec<(u32, Vec<String>)>,
    /// Where each generator's body starts.
    generators: Vec<u32>,
    /// Each parameter whose member is written, or that a mutating method is called on.
    mutated: HashSet<SymbolId>,
    found: Vec<Found>,
}

/// The methods that change the length of the array they are called on.
const MUTATING: [&str; 6] = ["push", "pop", "shift", "unshift", "splice", "fill"];

/// An expression with its parentheses and TypeScript's assertions taken off.
fn bare<'e, 'a>(expression: &'e Expression<'a>) -> &'e Expression<'a> {
    match expression.get_inner_expression() {
        Expression::TSNonNullExpression(it) => bare(&it.expression),
        other => other,
    }
}

/// A comparison's operator, and the same comparison read from its other side.
fn comparison(operator: BinaryOperator) -> Option<(&'static str, &'static str)> {
    Some(match operator {
        BinaryOperator::StrictEquality => ("===", "==="),
        BinaryOperator::StrictInequality => ("!==", "!=="),
        BinaryOperator::Equality => ("==", "=="),
        BinaryOperator::Inequality => ("!=", "!="),
        BinaryOperator::LessThan => ("<", ">"),
        BinaryOperator::LessEqualThan => ("<=", ">="),
        BinaryOperator::GreaterThan => (">", "<"),
        BinaryOperator::GreaterEqualThan => (">=", "<="),
        _ => return None,
    })
}

impl<'s> Guards<'s> {
    fn param(&self, expression: &Expression) -> Option<SymbolId> {
        let Expression::Identifier(it) = bare(expression) else { return None };
        let symbol = it.reference_id.get().and_then(|id| self.scoping.get_reference(id).symbol_id())?;
        self.params.contains_key(&symbol).then_some(symbol)
    }

    /// The parameter an expression tests, and what of it: itself, its `typeof`, or its `.length`.
    fn subject(&self, expression: &Expression) -> Option<(SymbolId, &'static str)> {
        match bare(expression) {
            Expression::UnaryExpression(it) if it.operator == UnaryOperator::Typeof => self.param(&it.argument).map(|symbol| (symbol, "typeof")),
            Expression::StaticMemberExpression(it) if it.property.name == "length" => self.param(&it.object).map(|symbol| (symbol, "length")),
            other => self.param(other).map(|symbol| (symbol, "value")),
        }
    }

    /// A literal as JSON, or nothing when the expression is none; `undefined` only where it is the global one.
    fn literal(&self, expression: &Expression) -> Option<String> {
        match bare(expression) {
            Expression::NumericLiteral(it) => number(it.value),
            Expression::UnaryExpression(it) if it.operator == UnaryOperator::UnaryNegation => match bare(&it.argument) {
                Expression::NumericLiteral(it) => number(-it.value),
                _ => None,
            },
            Expression::StringLiteral(it) => it.value.as_str().and_then(|text| serde_json::to_string(text).ok()),
            Expression::TemplateLiteral(it) if it.expressions.is_empty() => {
                it.quasis.first().and_then(|quasi| quasi.value.cooked.as_ref()).and_then(|text| text.as_str()).and_then(|text| serde_json::to_string(text).ok())
            }
            Expression::BooleanLiteral(it) => Some(it.value.to_string()),
            Expression::NullLiteral(_) => Some("null".to_owned()),
            Expression::Identifier(it) if it.name == "undefined" => {
                let declared = it.reference_id.get().and_then(|id| self.scoping.get_reference(id).symbol_id()).is_some();
                (!declared).then(|| "undefined".to_owned())
            }
            _ => None,
        }
    }

    /// A member expression's object, where it is a parameter, as written to or mutated.
    fn mutates(&mut self, member: Option<&MemberExpression>) {
        if let Some(symbol) = member.and_then(|member| self.param(member.object())) {
            self.mutated.insert(symbol);
        }
    }

    fn found(&mut self, symbol: SymbolId, subject: &'static str, test: &'static str, operator: Option<&'static str>, literal: Option<String>, at: u32) {
        self.found.push(Found { symbol, subject, test, operator, literal, at });
    }

    /// A condition: each parameter it reads the truthiness of.
    fn tested(&mut self, expression: &Expression) {
        match bare(expression) {
            Expression::UnaryExpression(it) if it.operator == UnaryOperator::LogicalNot => self.tested(&it.argument),
            Expression::LogicalExpression(it) if it.operator != LogicalOperator::Coalesce => {
                self.tested(&it.left);
                self.tested(&it.right);
            }
            other => {
                if let Some((symbol, subject)) = self.subject(other) {
                    self.found(symbol, subject, "truthy", None, None, other.span().start);
                }
            }
        }
    }

    fn bind(&mut self, params: &FormalParameters) {
        let first = params.items.iter().map(|item| &item.pattern).chain(params.rest.iter().map(|rest| &rest.rest.argument))
            .flat_map(|pattern| pattern.get_binding_identifiers()).next().map(|name| name.span.start);
        if let Some(first) = first {
            self.lists.push((first, parameters(params)));
        }
        let items = params.items.iter().map(|item| &item.pattern).chain(params.rest.iter().map(|rest| &rest.rest.argument));
        for pattern in items {
            for name in pattern.get_binding_identifiers() {
                if let Some(symbol) = name.symbol_id.get() {
                    self.params.insert(symbol, (name.name.to_string(), name.span.start));
                }
            }
        }
    }
}

/// A number as JSON; none for one JSON cannot hold, such as `1e999`, which overflows to infinity.
fn number(value: f64) -> Option<String> {
    if !value.is_finite() { return None; }
    Some(if value.fract() == 0.0 && value.abs() < 1e15 { format!("{}", value as i64) } else { format!("{value}") })
}

impl<'a> Visit<'a> for Guards<'_> {
    fn visit_function(&mut self, it: &Function<'a>, flags: ScopeFlags) {
        if it.generator {
            self.generators.extend(it.body.as_ref().map(|body| body.span.start));
        } else {
            self.bind(&it.params);
        }
        walk::walk_function(self, it, flags);
    }

    fn visit_arrow_function_expression(&mut self, it: &ArrowFunctionExpression<'a>) {
        self.bind(&it.params);
        walk::walk_arrow_function_expression(self, it);
    }

    fn visit_if_statement(&mut self, it: &IfStatement<'a>) {
        self.tested(&it.test);
        walk::walk_if_statement(self, it);
    }

    fn visit_while_statement(&mut self, it: &WhileStatement<'a>) {
        self.tested(&it.test);
        walk::walk_while_statement(self, it);
    }

    fn visit_do_while_statement(&mut self, it: &DoWhileStatement<'a>) {
        self.tested(&it.test);
        walk::walk_do_while_statement(self, it);
    }

    fn visit_for_statement(&mut self, it: &ForStatement<'a>) {
        if let Some(test) = &it.test {
            self.tested(test);
        }
        walk::walk_for_statement(self, it);
    }

    fn visit_conditional_expression(&mut self, it: &ConditionalExpression<'a>) {
        self.tested(&it.test);
        walk::walk_conditional_expression(self, it);
    }

    fn visit_unary_expression(&mut self, it: &UnaryExpression<'a>) {
        if it.operator == UnaryOperator::LogicalNot {
            self.tested(&it.argument);
        }
        if it.operator == UnaryOperator::Delete {
            self.mutates(bare(&it.argument).as_member_expression());
        }
        walk::walk_unary_expression(self, it);
    }

    fn visit_logical_expression(&mut self, it: &LogicalExpression<'a>) {
        if it.operator == LogicalOperator::Coalesce {
            if let Some((symbol, subject)) = self.subject(&it.left) {
                self.found(symbol, subject, "nullish", None, None, it.left.span().start);
            }
        } else {
            self.tested(&it.left);
        }
        walk::walk_logical_expression(self, it);
    }

    fn visit_binary_expression(&mut self, it: &BinaryExpression<'a>) {
        if let Some((left, right)) = comparison(it.operator) {
            if let (Some((symbol, subject)), Some(literal)) = (self.subject(&it.left), self.literal(&it.right)) {
                self.found(symbol, subject, "compare", Some(left), Some(literal), it.span.start);
            }
            if let (Some((symbol, subject)), Some(literal)) = (self.subject(&it.right), self.literal(&it.left)) {
                self.found(symbol, subject, "compare", Some(right), Some(literal), it.span.start);
            }
        }
        walk::walk_binary_expression(self, it);
    }

    fn visit_simple_assignment_target(&mut self, it: &SimpleAssignmentTarget<'a>) {
        self.mutates(it.as_member_expression());
        walk::walk_simple_assignment_target(self, it);
    }

    fn visit_call_expression(&mut self, it: &CallExpression<'a>) {
        if let Some(symbol) = self.param(&it.callee).filter(|_| it.optional) {
            self.found(symbol, "value", "nullish", None, None, it.span.start);
        }
        if let Expression::StaticMemberExpression(member) = bare(&it.callee) {
            if MUTATING.contains(&member.property.name.as_str()) {
                if let Some(symbol) = self.param(&member.object) {
                    self.mutated.insert(symbol);
                }
            }
        }
        walk::walk_call_expression(self, it);
    }

    fn visit_static_member_expression(&mut self, it: &StaticMemberExpression<'a>) {
        if let Some(symbol) = self.param(&it.object).filter(|_| it.optional) {
            self.found(symbol, "value", "nullish", None, None, it.span.start);
        }
        walk::walk_static_member_expression(self, it);
    }

    fn visit_computed_member_expression(&mut self, it: &ComputedMemberExpression<'a>) {
        if let Some(symbol) = self.param(&it.object).filter(|_| it.optional) {
            self.found(symbol, "value", "nullish", None, None, it.span.start);
        }
        walk::walk_computed_member_expression(self, it);
    }
}

#[cfg(test)]
#[path = "region_guards_tests.rs"]
mod tests;
