//! The guards' subjects no parameter holds, which pass through the story tap where
//! the guard reads them: the one decision of which are noted and under what key,
//! which the walk wraps by and the guard reader (`region_guards.rs`) names by.
//!
//! A subject is a local the function's own statements declare, resolved by scope,
//! so a shadow, an outer binding and a global are none, and a `typeof` of a name
//! the function does not bind is never wrapped; or a call, or an `await` of one,
//! that more than a bare condition tests: a call `if`, `!`, `?:` or a condition's
//! `||` reads is a predicate's truth, which the branch taken already says, where a
//! `||` or `&&` used for its value hands it on. A guard of a nested function is
//! that function's, and so is a class field's initializer; a parameter's default
//! is read by neither. A member read of a local is kept only when no other guard
//! tests the local; one of the object an assignment, a `delete` or an update
//! writes is none, and so is one a `new` or a decorator reads, which nothing may
//! stand in for. A comparison is kept only with what [`spelled_literal`] spells, or, for a
//! local's length, as a `bound` test: an order against what no literal spells, [`Bound`], which
//! tells only the empty length apart, so the local's member reads are kept. A local
//! declared to hold a parameter's path and never written is that path, never passed through. A
//! generator's guards are none, and nothing in a function whose text leaves the
//! realm is: [`passes`].
//!
//! The key is the local's name or the call's [`callee_name`]; the site the tap
//! notes is the key and the authored line and column the subject starts at.

use std::collections::HashSet;

use oxc_ast::ast::*;
use oxc_ast_visit::Visit;
use oxc_semantic::{Scoping, SemanticBuilder};
use oxc_span::GetSpan;
use oxc_syntax::operator::{BinaryOperator, UnaryOperator};
use oxc_syntax::symbol::SymbolId;

use super::guarded::{bare, callee_name, subject_call, Sites, Subject, Tests};
use crate::header::json_string;

/// One guard of a subject no parameter holds.
#[derive(Debug, Clone)]
pub struct Noted {
    /// The subject's span: what passes through the tap.
    pub start: u32,
    pub end: u32,
    /// What the tap notes it under, before its site: the local's name, or the call's [`callee_name`].
    pub key: String,
    /// The local's binding; none for a call.
    pub local: Option<SymbolId>,
    /// For a call, its span and its callee's.
    pub call: Option<((u32, u32), (u32, u32))>,
    pub subject: Subject,
    /// As [`Tests::tested`] is told it, or `bound` for a length ordered against what no literal spells: [`bounded`].
    pub test: &'static str,
    pub operator: Option<&'static str>,
    /// What a comparison compares with, as [`spelled_literal`] spells it.
    pub literal: Option<String>,
    /// For a length ordered against what no literal spells, the order: [`bounded`].
    pub bound: Option<Bound>,
    /// Where the guard starts.
    pub at: u32,
}

/// Each guard of a subject no parameter holds, in the order the text reads the subjects, of the function whose
/// parameters, body and expression body these are. `scoping` is the program's.
pub fn noted<'a>(scoping: &Scoping, params: &FormalParameters<'a>, body: Option<&FunctionBody<'a>>, expression: Option<&Expression<'a>>) -> Vec<Noted> {
    let own = params.items.iter().map(|item| &item.pattern).chain(params.rest.iter().map(|rest| &rest.rest.argument))
        .flat_map(|pattern| pattern.get_binding_identifiers()).filter_map(|name| name.symbol_id.get()).collect();
    let mut found = Reads { scoping, depth: 0, constructed: Vec::new(), params: own, declared: HashSet::new(), holding: HashSet::new(), targets: HashSet::new(), out: Vec::new() };
    let mut sites = Sites::new(&mut found);
    if let Some(body) = body {
        sites.visit_function_body(body);
    }
    if let Some(expression) = expression {
        sites.visit_expression(expression);
    }
    let Reads { out, declared, holding, .. } = found;
    // Asked once the walk is done: a loop's test is read before its head declares, and a `var` may be declared below.
    let out: Vec<Noted> = out.into_iter().filter(|it| it.local.is_none_or(|local| declared.contains(&local) && !holding.contains(&local))).collect();
    // A local another guard tests is read there; its member reads add nothing to it. An order against a bound that
    // varies tells only the empty length apart, so the nullish two are still the member reads' to tell.
    let tested: HashSet<SymbolId> = out.iter().filter(|it| it.test != "member" && it.test != "bound").filter_map(|it| it.local).collect();
    let mut out: Vec<Noted> = out.into_iter().filter(|it| it.test != "member" || it.local.is_none_or(|local| !tested.contains(&local))).collect();
    out.sort_by_key(|it| it.start);
    out
}

/// The spans [`noted`] passes through, each once, with its key.
fn reads<'a>(scoping: &Scoping, params: &FormalParameters<'a>, body: Option<&FunctionBody<'a>>, expression: Option<&Expression<'a>>) -> Vec<(u32, u32, String)> {
    let mut out: Vec<(u32, u32, String)> = Vec::new();
    for it in noted(scoping, params, body, expression) {
        if !out.iter().any(|(start, end, _)| *start == it.start && *end == it.end) {
            out.push((it.start, it.end, it.key));
        }
    }
    out
}

struct Reads<'s> {
    scoping: &'s Scoping,
    /// What each `new` constructs and each decorator, by span.
    constructed: Vec<(u32, u32)>,
    /// How many functions inside this one the walk stands in: a guard of a nested function is that one's.
    depth: u32,
    params: HashSet<SymbolId>,
    /// The locals the function's own statements declare.
    declared: HashSet<SymbolId>,
    /// The locals declared to hold a path of a parameter and never written.
    holding: HashSet<SymbolId>,
    /// The objects of each member written, deleted or updated, by span: a read there is a write's.
    targets: HashSet<(u32, u32)>,
    out: Vec<Noted>,
}

impl<'a> Reads<'_> {
    fn symbol(&self, it: &IdentifierReference<'a>) -> Option<SymbolId> {
        it.reference_id.get().and_then(|id| self.scoping.get_reference(id).symbol_id())
    }
}

fn spans(call: &CallExpression) -> ((u32, u32), (u32, u32)) {
    let callee = call.callee.span();
    ((call.span.start, call.span.end), (callee.start, callee.end))
}

impl<'a> Tests<'a> for Reads<'_> {
    fn tested(&mut self, object: &Expression<'a>, subject: Subject, test: &'static str, operator: Option<&'static str>, with: Option<&Expression<'a>>, at: u32) {
        if self.depth > 0 || matches!(subject, Subject::Path(_)) {
            return;
        }
        let literal = with.map(|with| spelled_literal(self.scoping, with));
        // Of what no literal spells, only a local's length ordered against it is kept, as the local's.
        let (object, subject, test, bound) = match (&literal, with) {
            (Some(None), Some(with)) => match bounded(object, &subject, operator, with) {
                Some((array, bound)) if matches!(bare(array), Expression::Identifier(_)) => (array, Subject::Length, "bound", Some(bound)),
                _ => return,
            },
            _ => (object, subject, test, None),
        };
        let span = bare(object).span();
        let constructed = || self.constructed.iter().any(|(start, end)| *start <= span.start && span.end <= *end);
        if test == "member" && (self.targets.contains(&(span.start, span.end)) || constructed()) {
            return;
        }
        let (key, local, call) = match bare(object) {
            Expression::Identifier(it) => {
                // A name the function does not bind is not its own: the `typeof` of a global must not read it.
                let Some(local) = self.symbol(it) else { return };
                if self.params.contains(&local) {
                    return;
                }
                (it.name.to_string(), Some(local), None)
            }
            // A call a bare condition tests is a predicate's truth, which the branch it takes already says.
            _ if test == "truthy" && subject == Subject::Value => return,
            _ => {
                let Some(call) = subject_call(object) else { return };
                (callee_name(call), None, Some(spans(call)))
            }
        };
        let literal = literal.flatten();
        self.out.push(Noted { start: span.start, end: span.end, key, local, call, subject, test, operator, literal, bound, at });
    }

    fn picks(&mut self, object: &Expression<'a>, at: u32) {
        if self.depth > 0 || matches!(bare(object), Expression::Identifier(_)) {
            return;
        }
        if let Some(call) = subject_call(object) {
            let span = bare(object).span();
            self.out.push(Noted { start: span.start, end: span.end, key: callee_name(call), local: None, call: Some(spans(call)), subject: Subject::Value, test: "truthy", operator: None, literal: None, bound: None, at });
        }
    }

    fn declares(&mut self, local: &BindingIdentifier<'a>) {
        if let (0, Some(symbol)) = (self.depth, local.symbol_id.get()) {
            self.declared.insert(symbol);
        }
    }

    fn holds(&mut self, local: &BindingIdentifier<'a>, object: &Expression<'a>, _: String) {
        if let (Expression::Identifier(it), Some(symbol)) = (bare(object), local.symbol_id.get()) {
            // One written again holds what was written where a guard reads it, as the guard reader holds it too.
            let written = self.scoping.get_resolved_references(symbol).any(|reference| reference.is_write());
            if self.depth == 0 && !written && self.symbol(it).is_some_and(|param| self.params.contains(&param)) {
                self.holding.insert(symbol);
            }
        }
    }

    fn writes(&mut self, member: &MemberExpression<'a>) {
        let span = bare(member.object()).span();
        self.targets.insert((span.start, span.end));
    }

    fn constructs(&mut self, callee: (u32, u32)) {
        self.constructed.push(callee);
    }

    fn entered(&mut self) {
        self.depth += 1;
    }

    fn left(&mut self) {
        self.depth -= 1;
    }
}

/// What a comparison compares with, as the values reader reads it: a number, a string as JSON, a boolean, `null`, or
/// `undefined` where no binding of the program shadows it; none for anything else, or for a number JSON cannot hold,
/// such as `1e999`. A comparison with none is no guard either side reads.
pub fn spelled_literal(scoping: &Scoping, expression: &Expression) -> Option<String> {
    let string = |text: &str| {
        let mut out = String::new();
        json_string(&mut out, text);
        out
    };
    match bare(expression) {
        Expression::NumericLiteral(it) => number(it.value),
        Expression::UnaryExpression(it) if it.operator == UnaryOperator::UnaryNegation => match bare(&it.argument) {
            Expression::NumericLiteral(it) => number(-it.value),
            _ => None,
        },
        Expression::StringLiteral(it) => it.value.as_str().map(string),
        Expression::TemplateLiteral(it) if it.expressions.is_empty() => {
            it.quasis.first().and_then(|quasi| quasi.value.cooked.as_ref()).and_then(|text| text.as_str()).map(string)
        }
        Expression::BooleanLiteral(it) => Some(it.value.to_string()),
        Expression::NullLiteral(_) => Some("null".to_owned()),
        Expression::Identifier(it) if it.name == "undefined" => {
            let declared = it.reference_id.get().and_then(|id| scoping.get_reference(id).symbol_id()).is_some();
            (!declared).then(|| "undefined".to_owned())
        }
        _ => None,
    }
}

/// A length ordered against what no literal spells, as `index >= second.length - 1`: its bound varies by case, so only
/// the empty length is told apart by it, whatever the bound. Spans are the program's.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Bound {
    /// The value whose length is ordered: `second`.
    pub array: (u32, u32),
    /// The length plus or minus a number, `second.length - 1`, where the order reads that rather than the length.
    pub offset: Option<(u32, u32)>,
    /// The order's operator, with the length on its left.
    pub operator: &'static str,
    /// What the length is ordered against: `index`.
    pub with: (u32, u32),
}

impl Bound {
    /// The order with the length on its left, as `source` spells its parts: `second.length - 1 <= index`.
    pub fn spelled(&self, source: &str) -> String {
        let text = |(start, end): (u32, u32)| source.get(start as usize..end as usize).unwrap_or("");
        let operand = self.offset.map_or_else(|| format!("{}.length", text(self.array)), |offset| text(offset).to_owned());
        format!("{operand} {} {}", self.operator, text(self.with))
    }
}

/// The value whose length a test orders against what no literal spells, with the order: `object` and `subject` as
/// [`Tests::tested`] is told them, `with` what [`spelled_literal`] spells nothing of. The length may be read plus or
/// minus a number, `second.length - 1`. An infinity, which no literal spells either, is no bound that varies: [`numeric`].
pub fn bounded<'e, 'a>(object: &'e Expression<'a>, subject: &Subject, operator: Option<&'static str>, with: &Expression<'a>) -> Option<(&'e Expression<'a>, Bound)> {
    let operator = operator.filter(|operator| matches!(*operator, "<" | "<=" | ">" | ">="))?;
    if numeric(with) {
        return None;
    }
    let span = |expression: &Expression| (expression.span().start, expression.span().end);
    let (array, offset) = match (subject, bare(object)) {
        (Subject::Length, _) => (object, None),
        (Subject::Value, Expression::BinaryExpression(it)) if matches!(it.operator, BinaryOperator::Addition | BinaryOperator::Subtraction) && numeric(&it.right) => match bare(&it.left) {
            Expression::StaticMemberExpression(member) if member.property.name == "length" => (&member.object, Some(span(object))),
            _ => return None,
        },
        _ => return None,
    };
    Some((array, Bound { array: span(array), offset, operator, with: span(with) }))
}

/// Whether an expression is a number its text fixes, `1`, `-1`, `1e999`, or an infinity by name: `Infinity` and
/// `Number.POSITIVE_INFINITY`, negated or not. A program that binds either name of its own is not asked about.
fn numeric(expression: &Expression) -> bool {
    match bare(expression) {
        Expression::NumericLiteral(_) => true,
        Expression::Identifier(it) => it.name == "Infinity",
        Expression::StaticMemberExpression(it) => {
            matches!(bare(&it.object), Expression::Identifier(object) if object.name == "Number") && matches!(it.property.name.as_str(), "POSITIVE_INFINITY" | "NEGATIVE_INFINITY")
        }
        Expression::UnaryExpression(it) => it.operator == UnaryOperator::UnaryNegation && numeric(&it.argument),
        _ => false,
    }
}

/// A number as JSON; none for one JSON cannot hold.
fn number(value: f64) -> Option<String> {
    if !value.is_finite() {
        return None;
    }
    Some(if value.fract() == 0.0 && value.abs() < 1e15 { format!("{}", value as i64) } else { format!("{value}") })
}

/// Whose guards the walk passes through the tap, of a function spanning `span`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Passes {
    /// Its own, and each nested function's as that one's.
    Own,
    /// None of its own, as a generator's, which hands nothing; each nested function's as that one's.
    Nested,
    /// Nothing in its text, which leaves the realm: `crossing.rs`.
    Nothing,
}

/// [`Passes`] of a function, given every span `crossing.rs` finds.
pub fn passes(crossing: &HashSet<(u32, u32)>, span: (u32, u32), generator: bool) -> Passes {
    if crossing.contains(&span) {
        Passes::Nothing
    } else if generator {
        Passes::Nested
    } else {
        Passes::Own
    }
}

/// What the walk needs to pass a guard's subject through the tap, asked only when a function hands its values: the
/// program's scopes, built on the first ask unless `crossing.rs` built them, and the authored line and column of an
/// offset, the program's own unless a transform's map says them.
pub(crate) struct Through<'p> {
    program: &'p Program<'p>,
    scoping: Option<Scoping>,
    lines: Option<Box<dyn Fn(u32) -> Option<(u32, u32)> + 'p>>,
}

impl<'p> Through<'p> {
    pub(crate) fn new(program: &'p Program<'p>, scoping: Option<Scoping>, lines: Option<Box<dyn Fn(u32) -> Option<(u32, u32)> + 'p>>) -> Self {
        Self { program, scoping, lines }
    }

    /// Each span [`noted`] passes through, each once, with its site; none where the lines say no authored line.
    pub(crate) fn sites<'a>(&mut self, params: &FormalParameters<'a>, body: Option<&FunctionBody<'a>>, expression: Option<&Expression<'a>>) -> Vec<(u32, u32, String)> {
        let program = self.program;
        let scoping = self.scoping.get_or_insert_with(|| SemanticBuilder::new().build(program).semantic.into_scoping());
        let lines = self.lines.get_or_insert_with(|| own_lines(program.source_text));
        reads(scoping, params, body, expression)
            .into_iter()
            .filter_map(|(start, end, name)| lines(start).map(|(line, column)| (start, end, format!("{name}@{line}:{column}"))))
            .collect()
    }
}

/// The line and column each byte offset of a text stands on, from 1, as the guard reader counts them.
fn own_lines(source: &str) -> Box<dyn Fn(u32) -> Option<(u32, u32)> + '_> {
    let lines = crate::lines::Lines::new(source);
    Box::new(move |offset| Some((lines.at(offset), lines.column(source, offset))))
}
