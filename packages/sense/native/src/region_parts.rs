// compass: variance-authority.reach
//! The tests a function puts a parameter through whose parts can be asked for
//! one at a time: a list and its members, a pattern and its pieces, a prefix,
//! and the steps that shape the value on the way there.
//!
//! Only what the text spells whole is read. `SENT.has(method.toUpperCase())` is,
//! where `SENT` is a constant set of literals nothing else touches; a step
//! outside the closed list, a list built elsewhere or handed out, and a value
//! written after it was bound are not, and say nothing. A reader replays what is
//! named here on the values the cases handed; no module's code runs.

use std::collections::HashSet;

use napi_derive::napi;
use oxc_ast::ast::*;
use oxc_ast::AstKind;
use oxc_ast_visit::{walk, Visit};
use oxc_semantic::{Scoping, Semantic};
use oxc_span::{GetSpan, Span};
use oxc_syntax::operator::{BinaryOperator, LogicalOperator};
use oxc_syntax::symbol::SymbolId;

use variance_sense_instrument::native::{bare, method_of, path_of, spelled_literal};

use crate::read::Lines;
use crate::region_effects::exported_symbols;
use crate::region_pattern::{pattern, TestPattern};

/// What shapes a value before a test reads it.
#[napi(object)]
#[derive(Debug, PartialEq, Eq, Clone)]
pub struct ChainStep {
    /// The string method's name; `first` for a split of which the first piece is taken; `or`, `coalesce` or `string`.
    pub op: String,
    /// The separator or the fallback, as JSON.
    pub literal: Option<String>,
    /// As the source spells it: `.toUpperCase()`.
    pub spelled: String,
    pub line: u32,
    pub column: u32,
}

/// One test of a parameter, with the steps its value goes through first.
#[napi(object)]
#[derive(Debug, PartialEq, Eq, Clone)]
pub struct ParameterTest {
    /// The parameter, or a path one level below it, as the story names it.
    pub name: String,
    pub steps: Vec<ChainStep>,
    /// `member`, `matches`, `startsWith`, `endsWith`, `includes` or `equals`.
    pub kind: String,
    /// The whole test, as the source spells it.
    pub spelled: String,
    pub line: u32,
    /// The list's members, each as JSON, in the order it lists them.
    pub members: Option<Vec<String>>,
    /// The string it is compared with or searched for, as JSON.
    pub literal: Option<String>,
    pub pattern: Option<TestPattern>,
}

/// A test, with the binding its value starts at.
pub(crate) struct Tested {
    pub symbol: SymbolId,
    pub path: Option<String>,
    pub test: ParameterTest,
}

/// Every test of the program that reads a binding `root` accepts through steps the text spells.
pub(crate) fn tested<'a>(source: &str, program: &Program<'a>, semantic: &Semantic<'a>, root: &dyn Fn(SymbolId) -> bool) -> Vec<Tested> {
    let scoping = semantic.scoping();
    let mut visit = Reader { source, lines: Lines::new(source), semantic, scoping, exported: exported_symbols(program, scoping), root, out: Vec::new() };
    visit.visit_program(program);
    visit.out
}

/// What a test compares a value with.
enum Against {
    Members(Vec<String>),
    Literal(String),
    Pattern(TestPattern),
}

/// A value's start and the steps it went through.
struct Chain {
    symbol: SymbolId,
    path: Option<String>,
    steps: Vec<ChainStep>,
}

/// How many constants a chain is followed through.
const HOPS: u32 = 8;

struct Reader<'s, 'p, 'a> {
    source: &'s str,
    lines: Lines,
    semantic: &'p Semantic<'a>,
    scoping: &'p Scoping,
    exported: HashSet<SymbolId>,
    root: &'p dyn Fn(SymbolId) -> bool,
    out: Vec<Tested>,
}

impl<'a> Reader<'_, '_, 'a> {
    fn symbol(&self, it: &IdentifierReference) -> Option<SymbolId> {
        it.reference_id.get().and_then(|id| self.scoping.get_reference(id).symbol_id())
    }

    fn global(&self, expression: &Expression, name: &str) -> bool {
        matches!(bare(expression), Expression::Identifier(it) if it.name == name && self.symbol(it).is_none())
    }

    /// What a constant bound to one name was initialised with.
    fn constant(&self, symbol: SymbolId) -> Option<&'a Expression<'a>> {
        if !self.scoping.symbol_flags(symbol).is_const_variable() {
            return None;
        }
        match self.semantic.nodes().kind(self.scoping.symbol_declaration(symbol)) {
            AstKind::VariableDeclarator(it) if it.id.is_binding_identifier() => it.init.as_ref(),
            _ => None,
        }
    }

    fn string(&self, expression: &Expression) -> Option<String> {
        spelled_literal(self.scoping, expression).filter(|literal| literal.starts_with('"'))
    }

    fn step(&self, op: &str, literal: Option<String>, span: Span) -> ChainStep {
        ChainStep {
            op: op.to_owned(),
            literal,
            spelled: self.source[span.start as usize..span.end as usize].trim().to_owned(),
            line: self.lines.at(span.start),
            column: self.lines.column(self.source, span.start),
        }
    }

    fn chain(&self, expression: &Expression, hops: u32) -> Option<Chain> {
        let expression = bare(expression);
        let with = |from: &Expression, step: ChainStep| {
            self.chain(from, hops).map(|mut chain| {
                chain.steps.push(step);
                chain
            })
        };
        // A step is spelled from the end of what it is taken of.
        let after = |from: &Expression| Span::new(from.span().end, expression.span().end);
        match expression {
            Expression::Identifier(it) => {
                let symbol = self.symbol(it)?;
                if (self.root)(symbol) {
                    return Some(Chain { symbol, path: None, steps: Vec::new() });
                }
                self.constant(symbol).filter(|_| hops > 0).and_then(|init| self.chain(init, hops - 1))
            }
            Expression::LogicalExpression(it) => {
                let op = match it.operator {
                    LogicalOperator::Or => "or",
                    LogicalOperator::Coalesce => "coalesce",
                    LogicalOperator::And => return None,
                };
                with(&it.left, self.step(op, Some(spelled_literal(self.scoping, &it.right)?), after(&it.left)))
            }
            Expression::CallExpression(it) if self.global(&it.callee, "String") => match it.arguments.as_slice() {
                [one] => with(one.as_expression()?, self.step("string", None, it.span)),
                _ => None,
            },
            _ => {
                if let Some((from, separator)) = self.first_piece(expression) {
                    return with(from, self.step("first", Some(separator), after(from)));
                }
                if let Some((from, op)) = shaped(expression) {
                    return with(from, self.step(op, None, after(from)));
                }
                // A path below a parameter, and no deeper: the story names one level.
                let (object, path) = path_of(expression)?;
                match bare(object) {
                    Expression::Identifier(it) => {
                        let symbol = self.symbol(it).filter(|symbol| (self.root)(*symbol))?;
                        Some(Chain { symbol, path: Some(path), steps: Vec::new() })
                    }
                    _ => None,
                }
            }
        }
    }

    /// The value split and its separator, where only the first piece is taken.
    fn first_piece<'e>(&self, expression: &'e Expression<'a>) -> Option<(&'e Expression<'a>, String)> {
        let split = match expression {
            Expression::CallExpression(it) => match (called(it)?, it.arguments.as_slice()) {
                ((from, "shift"), []) => from,
                ((from, "at"), [at]) if spelled_literal(self.scoping, at.as_expression()?).as_deref() == Some("0") => from,
                _ => return None,
            },
            _ => match path_of(expression)? {
                (from, path) if path == "[0]" => from,
                _ => return None,
            },
        };
        let Expression::CallExpression(it) = bare(split) else { return None };
        match (called(it)?, it.arguments.as_slice()) {
            ((from, "split"), [separator]) => Some((from, self.string(separator.as_expression()?)?)),
            _ => None,
        }
    }

    /// The expression a name of a fixed list or pattern stands for: itself, or the initialiser of a constant that is
    /// only ever asked, so nothing adds to it or hands it out.
    fn fixed<'e>(&self, expression: &'e Expression<'a>) -> Option<&'e Expression<'a>>
    where
        'a: 'e,
    {
        let Expression::Identifier(it) = bare(expression) else { return Some(bare(expression)) };
        let symbol = self.symbol(it).filter(|symbol| !self.exported.contains(symbol))?;
        let nodes = self.semantic.nodes();
        let asked = self.scoping.get_resolved_references(symbol).all(|reference| {
            matches!(nodes.parent_kind(reference.node_id()), AstKind::StaticMemberExpression(member)
                if matches!(member.property.name.as_str(), "has" | "includes" | "test" | "size"))
        });
        self.constant(symbol).filter(|_| asked).map(bare)
    }

    /// A list's members, where each is a literal.
    fn members(&self, list: &Expression<'a>, set: bool) -> Option<Vec<String>> {
        match list {
            Expression::NewExpression(it) if set && self.global(&it.callee, "Set") => match it.arguments.as_slice() {
                [one] => self.members(bare(one.as_expression()?), false),
                _ => None,
            },
            Expression::CallExpression(it) => match (called(it)?, it.arguments.as_slice()) {
                ((object, "freeze"), [one]) if self.global(object, "Object") => self.members(bare(one.as_expression()?), set),
                _ => None,
            },
            Expression::ArrayExpression(it) if !set => {
                it.elements.iter().map(|one| one.as_expression().and_then(|one| spelled_literal(self.scoping, one))).collect()
            }
            _ => None,
        }
    }

    fn call(&mut self, it: &CallExpression<'a>) {
        let (Some((object, name)), [argument]) = (called(it), it.arguments.as_slice()) else { return };
        let Some(argument) = argument.as_expression() else { return };
        let read = match name {
            "has" => self.fixed(object).and_then(|list| self.members(list, true)).map(|members| ("member", argument, Against::Members(members))),
            "test" => match self.fixed(object) {
                Some(Expression::RegExpLiteral(it)) => pattern(it).map(|pattern| ("matches", argument, Against::Pattern(pattern))),
                _ => None,
            },
            "includes" => match self.fixed(object).and_then(|list| self.members(list, false)) {
                Some(members) => Some(("member", argument, Against::Members(members))),
                None => self.string(argument).map(|literal| ("includes", object, Against::Literal(literal))),
            },
            "startsWith" => self.string(argument).map(|literal| ("startsWith", object, Against::Literal(literal))),
            "endsWith" => self.string(argument).map(|literal| ("endsWith", object, Against::Literal(literal))),
            _ => None,
        };
        if let Some((kind, value, against)) = read {
            self.test(kind, value, against, it.span);
        }
    }

    fn test(&mut self, kind: &str, value: &Expression<'a>, against: Against, span: Span) {
        let Some(Chain { symbol, path, steps }) = self.chain(value, HOPS) else { return };
        let (members, literal, pattern) = match against {
            Against::Members(members) => (Some(members), None, None),
            Against::Literal(literal) => (None, Some(literal), None),
            Against::Pattern(pattern) => (None, None, Some(pattern)),
        };
        let test = ParameterTest {
            name: String::new(),
            steps,
            kind: kind.to_owned(),
            spelled: self.source[span.start as usize..span.end as usize].split_whitespace().collect::<Vec<_>>().join(" "),
            line: self.lines.at(span.start),
            members,
            literal,
            pattern,
        };
        self.out.push(Tested { symbol, path, test });
    }
}

/// The method a call names and what it is called on, where neither may be skipped by `?.`.
fn called<'e, 'a>(it: &'e CallExpression<'a>) -> Option<(&'e Expression<'a>, &'e str)> {
    let skipped = it.optional || it.callee.as_member_expression().is_some_and(MemberExpression::optional);
    if skipped { None } else { method_of(&it.callee) }
}

/// The value a string method of the closed list shapes, and the method.
fn shaped<'e, 'a>(expression: &'e Expression<'a>) -> Option<(&'e Expression<'a>, &'e str)> {
    let Expression::CallExpression(it) = expression else { return None };
    called(it).filter(|(_, name)| it.arguments.is_empty() && matches!(*name, "toLowerCase" | "toUpperCase" | "trim" | "trimStart" | "trimEnd"))
}

impl<'a> Visit<'a> for Reader<'_, '_, 'a> {
    fn visit_call_expression(&mut self, it: &CallExpression<'a>) {
        self.call(it);
        walk::walk_call_expression(self, it);
    }

    fn visit_binary_expression(&mut self, it: &BinaryExpression<'a>) {
        if matches!(it.operator, BinaryOperator::StrictEquality | BinaryOperator::StrictInequality) {
            for (value, literal) in [(&it.left, &it.right), (&it.right, &it.left)] {
                if let Some(literal) = self.string(literal) {
                    self.test("equals", value, Against::Literal(literal), it.span);
                }
            }
        }
        walk::walk_binary_expression(self, it);
    }
}

#[cfg(test)]
#[path = "region_parts_tests.rs"]
mod tests;
