//! What each function of one module tests its parameters by: the guards a
//! value handed to it passes or fails, read from the text without running it.
//! `variance grow` lays them beside what the stories say each parameter was
//! handed, so a class of value no case handed can be told apart from one that
//! changes nothing the function decides.
//!
//! A guard is one test of a parameter, of its `typeof` or `.length`, or of a
//! path one level below it — a property such as `o.constructor` or an element
//! such as `key[1]`, named by that path — as a condition reads it: its
//! truthiness, a comparison with a literal, or `??` and `?.`; and of a path,
//! a member read of it, which throws on `undefined` and `null`. A local
//! declared to hold a path and never written is that path: `const ctor =
//! o.constructor` makes `ctor === undefined` a guard of `o.constructor`. A
//! member read of a parameter itself is no guard.
//!
//! A value no parameter holds is guarded too, where the guard reads it: a
//! local the function declares, however often it is written, and a call tested
//! with no local between, `read() ?? fallback`, by more than a bare condition:
//! `if (has(v))` and `!has(v)` read a predicate's truth, which the branch taken
//! already says, where `first(v) || []` hands its value on. The instrument
//! passes it through the tap there, so a write before the guard changes nothing it is
//! said with, and the guard carries the key the tap notes it under, its site:
//! the local's name, or the call's callee's, and the line. A member read of
//! such a local is a guard of it unless another guard of the function tests
//! the local; a local whose name a parameter shares, or that holds a path of a
//! parameter, is none. A local a declaration statement assigns once from a
//! call, or an `await` of one, and never writes is said with the call.
//!
//! A parameter is a binding the parameter list makes, however
//! destructured, as the story tap hands it, by oxc's scope, so a local of the
//! same name is not one, and a test inside a function nested in its own
//! counts, since it still reads what was handed. A parameter written anywhere
//! has no guard, since a guard may test what was written rather than what was
//! handed; one whose member is written, or that a mutating method is called
//! on, keeps every guard but its `.length` ones, since only its length can
//! change that way; it loses its element guards too, and a path written has
//! none. A generator has no parameter, since the tap hands nothing
//! of its calls. The function is the instrument's region, named by the address
//! the case index carries it by.

// compass: variance-authority.reach

use std::collections::{HashMap, HashSet};

use napi_derive::napi;
use oxc_ast::ast::*;
use oxc_ast_visit::Visit;
use oxc_semantic::Scoping;
use oxc_span::GetSpan;
use oxc_syntax::operator::UnaryOperator;
use oxc_syntax::symbol::SymbolId;
use variance_sense_instrument::native::{bare, callee_name, member_path, parameters, subject_call, Block, Kind, Sites, Subject, Tests};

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
    /// `truthy`, `compare`, `nullish` (`??`, `?.`), or `member`: a member read of a path, which throws on a nullish one.
    pub test: String,
    /// A comparison's operator, with the subject on its left: `===`, `<`, ….
    pub operator: Option<String>,
    /// What a comparison compares with, as JSON: `0`, `"a"`, `null`.
    pub literal: Option<String>,
    /// The guard's line, from 1.
    pub line: u32,
    /// For a local assigned once what a call returned: the call, as its text spells it, or its callee's with `(…)`.
    pub returned: Option<String>,
    /// For a value no parameter holds, the key the tap notes it under where the guard reads it: `base@5`, a local's
    /// name, or `getQueryData@2`, a call's callee's, and the line its text starts on.
    pub site: Option<String>,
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
    let mut visit = Guards { source, scoping, params: HashMap::new(), lists: Vec::new(), generators: Vec::new(), mutated: HashSet::new(), moved: HashSet::new(), rewritten: HashSet::new(), written: HashSet::new(), held: HashMap::new(), holding: HashSet::new(), locals: HashMap::new(), returned: HashMap::new(), targets: HashSet::new(), found: Vec::new(), reads: Vec::new() };
    Sites::new(&mut visit).visit_program(program);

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
        let changed = match &found.subject {
            Subject::Length => visit.mutated.contains(&found.symbol),
            // An element moves when the array is written or reordered; a property, when it or a computed member is written.
            Subject::Path(path) => {
                visit.written.contains(&(found.symbol, path.clone()))
                    || visit.rewritten.contains(&found.symbol)
                    || (path.starts_with('[') && visit.moved.contains(&found.symbol))
            }
            Subject::Value | Subject::Typeof => false,
        };
        if changed {
            continue;
        }
        let Some(at) = own(*bound_at) else { continue };
        let guard = ParameterGuard {
            name: match &found.subject {
                Subject::Path(path) => format!("{name}{path}"),
                _ => name.clone(),
            },
            subject: found.subject.kind().to_owned(),
            test: found.test.to_owned(),
            operator: found.operator.map(str::to_owned),
            literal: found.literal,
            line: lines.at(found.at),
            returned: None,
            site: None,
        };
        if !out[at].guards.contains(&guard) {
            out[at].guards.push(guard);
        }
    }
    // A value no parameter holds is read through the tap where the guard reads it, so a write before it changes
    // nothing the guard is said with. A local is one its own function declares, as the instrument names it, and not
    // one a parameter's name or a path of a parameter it holds already says; a member read of a local another guard
    // of the function tests adds nothing to it.
    let mut reads: Vec<(usize, Read)> = Vec::new();
    for read in visit.reads {
        let Some(at) = own(read.guard.at) else { continue };
        if let Some(symbol) = read.local {
            let Some((name, declared_at)) = visit.locals.get(&symbol) else { continue };
            let shared = out[at].parameters.iter().any(|param| param == name)
                || visit.params.values().any(|(param, param_at)| param == name && own(*param_at) == Some(at));
            if own(*declared_at) != Some(at) || shared || visit.holding.contains(&symbol) {
                continue;
            }
        }
        reads.push((at, read));
    }
    let tested: HashSet<(usize, String)> = reads.iter().filter(|(_, read)| read.local.is_some() && read.guard.test != "member").map(|(at, read)| (*at, read.name.clone())).collect();
    for (at, read) in reads {
        if read.local.is_some() && read.guard.test == "member" && tested.contains(&(at, read.name.clone())) {
            continue;
        }
        let returned = read.local.and_then(|symbol| visit.returned.get(&symbol))
            .filter(|_| !read.local.is_some_and(|symbol| scoping.get_resolved_references(symbol).any(|reference| reference.is_write())))
            .map(|(_, _, call)| call.clone());
        let guard = ParameterGuard {
            name: read.name.clone(),
            subject: read.guard.subject.kind().to_owned(),
            test: read.guard.test.to_owned(),
            operator: read.guard.operator.map(str::to_owned),
            literal: read.guard.literal,
            line: lines.at(read.guard.at),
            returned,
            site: Some(format!("{}@{}", read.key, lines.at(read.from))),
        };
        if !out[at].guards.contains(&guard) {
            out[at].guards.push(guard);
        }
    }
    out
}

/// A guard of a value no parameter holds: a local, by its binding, or a call.
struct Read {
    guard: Found,
    local: Option<SymbolId>,
    /// The local's name, or the call as [`spelled`] spells it.
    name: String,
    /// What the tap notes it under, before its line: the local's name, or the call's [`callee_name`].
    key: String,
    /// Where the subject's text starts, whose line is the site's.
    from: u32,
}

struct Found {
    symbol: SymbolId,
    subject: Subject,
    test: &'static str,
    operator: Option<&'static str>,
    literal: Option<String>,
    at: u32,
}

struct Guards<'s> {
    source: &'s str,
    scoping: &'s Scoping,
    /// Every parameter binding: its name, and where it is bound.
    params: HashMap<SymbolId, (String, u32)>,
    /// Each parameter list, by where its first binding is, as the story tap hands it.
    lists: Vec<(u32, Vec<String>)>,
    /// Where each generator's body starts.
    generators: Vec<u32>,
    /// Each parameter whose member is written, or that a mutating method is called on.
    mutated: HashSet<SymbolId>,
    /// The parameters whose elements a write or a method moved.
    moved: HashSet<SymbolId>,
    /// The parameters a member whose name is not written in the code was written on, so any path of them may be.
    rewritten: HashSet<SymbolId>,
    /// Each path below a parameter that is written, deleted or updated.
    written: HashSet<(SymbolId, String)>,
    /// Each local never written that is declared to hold a parameter's path.
    held: HashMap<SymbolId, (SymbolId, String)>,
    /// Each local declared to hold a parameter's path, written or not: what the path says, no read through the tap.
    holding: HashSet<SymbolId>,
    /// Each local a variable declaration binds: its name, and where it is bound.
    locals: HashMap<SymbolId, (String, u32)>,
    /// Each local a declaration statement assigns from a call: its name, where it is bound, and the call.
    returned: HashMap<SymbolId, (String, u32, String)>,
    /// The objects of each member written, deleted or updated, by span: a read there is a write's.
    targets: HashSet<(u32, u32)>,
    found: Vec<Found>,
    reads: Vec<Read>,
}

impl Guards<'_> {
    fn param(&self, expression: &Expression) -> Option<SymbolId> {
        let symbol = self.symbol(expression)?;
        self.params.contains_key(&symbol).then_some(symbol)
    }

    /// A guard of a local or a call, as the instrument passes it through the tap: a member read of the object a write
    /// writes is the write's, and of a name, only a local's.
    /// A guard of a subject no parameter holds; `picked` when a `||` or `&&` used for its value tests it.
    fn read(&mut self, object: &Expression, subject: Subject, test: &'static str, operator: Option<&'static str>, literal: Option<String>, at: u32, picked: bool) {
        let span = bare(object).span();
        if test == "member" && self.targets.contains(&(span.start, span.end)) {
            return;
        }
        let guard = Found { symbol: SymbolId::new(0), subject, test, operator, literal, at };
        let read = match bare(object) {
            Expression::Identifier(it) => {
                // Whether it is a local is asked once the walk is done: a loop's test is read before its head declares.
                let Some(local) = self.symbol(object) else { return };
                Read { guard, local: Some(local), name: it.name.to_string(), key: it.name.to_string(), from: span.start }
            }
            // A call a bare condition tests is a predicate's truth, which the branch it takes already says.
            _ if test == "truthy" && guard.subject == Subject::Value && !picked => return,
            _ => {
                let Some(call) = subject_call(object) else { return };
                Read { guard, local: None, name: spelled(self.source, call), key: callee_name(call), from: span.start }
            }
        };
        self.reads.push(read);
    }

    fn symbol(&self, expression: &Expression) -> Option<SymbolId> {
        let Expression::Identifier(it) = bare(expression) else { return None };
        it.reference_id.get().and_then(|id| self.scoping.get_reference(id).symbol_id())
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
}

/// A call as its text spells it, when that is one short line; else its callee's text with `(…)`.
fn spelled(source: &str, call: &CallExpression) -> String {
    let text = |span: oxc_span::Span| source.get(span.start as usize..span.end as usize).unwrap_or("");
    let whole = text(call.span);
    let short = |text: &str| text.chars().count() <= 40 && !text.contains('\n');
    if short(whole) {
        return whole.to_owned();
    }
    let callee = text(call.callee.span());
    let callee = if short(callee) { callee } else { "a call" };
    format!("{callee}(…)")
}

/// A number as JSON; none for one JSON cannot hold, such as `1e999`, which overflows to infinity.
fn number(value: f64) -> Option<String> {
    if !value.is_finite() { return None; }
    Some(if value.fract() == 0.0 && value.abs() < 1e15 { format!("{}", value as i64) } else { format!("{value}") })
}

impl<'a> Tests<'a> for Guards<'_> {
    fn tested(&mut self, object: &Expression<'a>, subject: Subject, test: &'static str, operator: Option<&'static str>, with: Option<&Expression<'a>>, at: u32) {
        let literal = match with {
            Some(with) => match self.literal(with) {
                Some(literal) => Some(literal),
                None => return,
            },
            None => None,
        };
        let (symbol, subject) = match (self.param(object), subject) {
            (Some(symbol), subject) => (symbol, subject),
            (None, Subject::Path(_)) => return,
            (None, subject) => {
                if let Some(symbol) = self.symbol(object).filter(|local| self.held.contains_key(local)).filter(|_| subject == Subject::Value) {
                    let (symbol, path) = self.held[&symbol].clone();
                    (symbol, Subject::Path(path))
                } else {
                    self.read(object, subject, test, operator, literal, at, false);
                    return;
                }
            }
        };
        if test == "member" && !matches!(subject, Subject::Path(_)) {
            return;
        }
        self.found.push(Found { symbol, subject, test, operator, literal, at });
    }

    fn picks(&mut self, object: &Expression<'a>, at: u32) {
        if !matches!(bare(object), Expression::Identifier(_)) {
            self.read(object, Subject::Value, "truthy", None, None, at, true);
        }
    }

    fn holds(&mut self, local: &BindingIdentifier<'a>, object: &Expression<'a>, path: String) {
        let (Some(local), Some(symbol)) = (local.symbol_id.get(), self.param(object)) else { return };
        self.holding.insert(local);
        if !self.scoping.get_resolved_references(local).any(|reference| reference.is_write()) {
            self.held.insert(local, (symbol, path));
        }
    }

    fn declares(&mut self, local: &BindingIdentifier<'a>) {
        if let Some(symbol) = local.symbol_id.get() {
            self.locals.insert(symbol, (local.name.to_string(), local.span.start));
        }
    }

    fn returns(&mut self, local: &BindingIdentifier<'a>, call: &CallExpression<'a>, _: u32) {
        let Some(symbol) = local.symbol_id.get() else { return };
        self.returned.insert(symbol, (local.name.to_string(), local.span.start, spelled(self.source, call)));
    }

    fn bind(&mut self, params: &FormalParameters<'a>) {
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

    fn generator(&mut self, body_at: u32) {
        self.generators.push(body_at);
    }

    fn writes(&mut self, member: &MemberExpression<'a>) {
        let object = bare(member.object()).span();
        self.targets.insert((object.start, object.end));
        if let Some(symbol) = self.param(member.object()) {
            self.mutated.insert(symbol);
            self.moved.insert(symbol);
            if member_path(member).is_none() && matches!(member, MemberExpression::ComputedMemberExpression(_)) {
                self.rewritten.insert(symbol);
            }
        }
        // A path written is the member of a parameter; one written below it changes what it holds, not which value.
        if let Some((object, path)) = member_path(member) {
            if let Some(symbol) = self.param(object) {
                self.written.insert((symbol, path));
            }
        }
    }

    fn mutating_call(&mut self, object: &Expression<'a>, length: bool) {
        if let Some(symbol) = self.param(object) {
            if length {
                self.mutated.insert(symbol);
            }
            self.moved.insert(symbol);
        }
    }
}

#[cfg(test)]
#[path = "region_guards_tests.rs"]
mod tests;
