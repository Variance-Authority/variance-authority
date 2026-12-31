//! What each function of one module tests its parameters by: the guards a
//! value handed to it passes or fails, read from the text without running it.
//! `variance grow` lays them beside what the stories say each parameter was
//! handed, so a class of value no case handed can be told apart from one that
//! changes nothing the function decides.
//!
//! A guard is one test of a parameter, of its `typeof` or `.length`, or of a
//! path one level below it — a property such as `o.constructor` or an element
//! such as `key[1]`, named by that path — as a condition reads it: its
//! truthiness, a comparison with a literal, or `??` and `?.`; of a length, a
//! local's too, an order against a bound no literal spells, `i < xs.length - 1`; and of a
//! path, a member read of it, which throws on `undefined` and `null`. A local
//! declared to hold a path and never written is that path, wherever it is
//! tested, its `typeof` too: `const ctor = o.constructor` makes `ctor ===
//! undefined` a guard of `o.constructor`, and `const { returnFocus: r = false }
//! = props` makes `typeof r` in a callback a guard of `props.returnFocus`, of
//! the function that destructured it, whose default is a guard `=== undefined`.
//! A member read of a parameter itself is no guard.
//!
//! A value no parameter holds is guarded too, where the guard reads it: a
//! local the function declares, however often it is written, and a call tested
//! with no local between, `read() ?? fallback`, by more than a bare condition:
//! a predicate, `if (has(v))` or `!has(v)`, is read by its parts in
//! `region_parts`, where `first(v) || []` hands its value on. The instrument
//! passes it through the tap there, so a write before the guard changes nothing it is
//! said with, and the guard carries the key the tap notes it under, its site:
//! the local's name, or the call's callee's, and the line. A member read of
//! such a local is a guard of it unless another guard of the function tests
//! the local; a local whose name a parameter shares, or that holds a path of a
//! parameter, is none. A local a declaration statement assigns once from a
//! call, or an `await` of one, and never writes is said with the call. Which
//! of `undefined` and `null` the file never makes it is `region_possible`'s.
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
use oxc_semantic::{Scoping, Semantic};
use oxc_span::{GetSpan, Span};
use oxc_syntax::symbol::SymbolId;
use oxc_ast_visit::walk;
use oxc_syntax::scope::ScopeFlags;
use variance_sense_instrument::native::{bare, bounded, member_path, noted, parameters, path_of, spelled_literal, symbol_of, Block, Kind, Noted, Passes, Sites, Subject, Tests, Unprobed, MUTATING, REORDERING};

use crate::read::Lines;
use crate::block_owner::innermost_function;
use crate::region_effects::{addresses, parsed};
use crate::region_parts::{tested, ParameterTest, Tested};
use crate::region_possible::Possible;

/// What one function tests its parameters by.
#[napi(object)]
#[derive(Debug, PartialEq, Eq, Clone)]
pub struct FunctionGuards {
    /// `name\0path\0n`: the address the case index carries the function's region by.
    pub address: String,
    /// Its parameter bindings, in the order the story tap hands them; none for a generator.
    pub parameters: Vec<String>,
    pub guards: Vec<ParameterGuard>,
    /// The tests whose members, pattern pieces and steps can be asked for one at a time.
    pub tests: Vec<ParameterTest>,
    /// The members it reads of a parameter with a `||` or `??` to stand in for a missing one.
    pub reads: Vec<MemberRead>,
    /// Whether it is a generator, whose calls the story tap hands nothing of.
    pub generator: bool,
}

/// A member read of a parameter, or of a path one level below it, that a fallback stands in for: `r.method || 'GET'`.
#[napi(object)]
#[derive(Debug, PartialEq, Eq, Clone)]
pub struct MemberRead {
    /// What it is read of, as a guard names it: `r`, `ctx.request`.
    pub name: String,
    pub member: String,
    /// `||` or `??`.
    pub operator: String,
    /// The read's line, from 1.
    pub line: u32,
}

/// One test a function makes of one of its parameters.
#[napi(object)]
#[derive(Debug, PartialEq, Eq, Clone)]
pub struct ParameterGuard {
    /// The parameter's binding.
    pub name: String,
    /// What is tested: `value`, its `typeof`, or its `length`.
    pub subject: String,
    /// `truthy`, `compare`, `nullish` (`??`, `?.`), `member`: a member read of a path, which throws on a nullish one, or
    /// `bound`: a length ordered against what no literal spells, which tells only the empty length apart.
    pub test: String,
    /// A comparison's operator, with the subject on its left: `===`, `<`, ….
    pub operator: Option<String>,
    /// What a comparison compares with, as JSON: `0`, `"a"`, `null`.
    pub literal: Option<String>,
    /// For a `bound` test, the comparison as its text reads, with the length on its left: `second.length - 1 <= index`.
    pub spelled: Option<String>,
    /// The guard's line, from 1.
    pub line: u32,
    /// For a local assigned once what a call returned: the call, as its text spells it, or its callee's with `(…)`.
    pub returned: Option<String>,
    /// For a value no parameter holds, the key the tap notes it under where the guard reads it: `base@5:9`, a local's
    /// name, or `getQueryData@2:17`, a call's callee's, and the line and column its text starts at.
    pub site: Option<String>,
    /// For a value no parameter holds, whether it is a local's rather than what a call returned.
    pub local: Option<bool>,
    /// For a local, where it is declared, as the resolver binds it: `base@3:7`, its name, line and column. One local's
    /// guards share it, and two locals sharing a name do not.
    pub binding: Option<String>,
    /// For a value no parameter holds, which of `undefined` and `null` the file never makes it; none where it may be either.
    pub never: Option<Vec<String>>,
}

/// Each function of `source`, with its parameters and the guards it makes of
/// them; `null` when it does not parse.
/// bound: the functions of the one file the caller names
#[napi(js_name = "regionGuards", catch_unwind)]
pub fn region_guards(source: String, file: String) -> Option<Vec<FunctionGuards>> {
    guards_of(&source, &file)
}

pub(crate) fn guards_of(source: &str, file: &str) -> Option<Vec<FunctionGuards>> {
    parsed(source, file, |blocks, program, semantic, at16| guards(source, blocks, program, semantic, at16))
}

fn guards<'a>(source: &str, blocks: &[Block], program: &Program<'a>, semantic: &Semantic<'a>, at16: &dyn Fn(u32) -> u32) -> Vec<FunctionGuards> {
    let scoping = semantic.scoping();
    let mut visit = Guards { source, scoping, params: HashMap::new(), lists: Vec::new(), generators: Vec::new(), mutated: HashSet::new(), moved: HashSet::new(), rewritten: HashSet::new(), written: HashSet::new(), held: HashMap::new(), defaulted: HashSet::new(), returned: HashMap::new(), found: Vec::new(), reads: Vec::new() };
    Sites::new(&mut visit).visit_program(program);

    let mut out: Vec<FunctionGuards> = Vec::new();
    let mut at_ordinal: HashMap<usize, usize> = HashMap::new();
    for (ordinal, address) in addresses(blocks).into_iter().enumerate() {
        if blocks[ordinal].kind == Kind::Function {
            at_ordinal.insert(ordinal, out.len());
            out.push(FunctionGuards { address, parameters: Vec::new(), guards: Vec::new(), tests: Vec::new(), reads: Vec::new(), generator: false });
        }
    }
    // A function a comment leaves out has no region: what it binds is not its neighbour's.
    let unprobed = Unprobed::read(program);
    let own = |bound_at: u32| (!unprobed.left_out(bound_at)).then(|| innermost_function(blocks, at16(bound_at))).flatten().and_then(|ordinal| at_ordinal.get(&ordinal).copied());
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
    let rewritten = |symbol: SymbolId| scoping.get_resolved_references(symbol).any(|reference| reference.is_write());
    // An element moves when the array is written or reordered; a property, when it or a computed member is written.
    let moved = |symbol: SymbolId, path: Option<&str>| {
        path.is_some_and(|path| {
            visit.written.contains(&(symbol, path.to_owned())) || visit.rewritten.contains(&symbol) || (path.starts_with('[') && visit.moved.contains(&symbol))
        })
    };
    // The function that binds a parameter and what a row calls it, unless the parameter no longer holds what was handed.
    let placed = |symbol: SymbolId, path: Option<&str>, changed: bool| {
        let (name, bound_at) = visit.params.get(&symbol)?;
        if rewritten(symbol) || changed {
            return None;
        }
        Some((own(*bound_at)?, format!("{name}{}", path.unwrap_or_default())))
    };
    // A local with a default holds the path only when it is not `undefined`, so a test of it is not one of the path.
    let root = |symbol: SymbolId| match visit.held.get(&symbol) {
        Some((param, path)) => (!visit.defaulted.contains(&(*param, path.clone()))).then(|| (*param, Some(path.clone()))),
        None => visit.params.contains_key(&symbol).then_some((symbol, None)),
    };
    for Tested { symbol, path, mut test } in tested(source, program, semantic, &root) {
        let Some((at, name)) = placed(symbol, path.as_deref(), moved(symbol, path.as_deref())) else { continue };
        test.name = name;
        if !out[at].tests.contains(&test) {
            out[at].tests.push(test);
        }
    }
    visit.reads.sort_by_key(|read| read.at);
    for Read { symbol, path, member, operator, at: read_at } in visit.reads {
        let (symbol, path) = match (root(symbol), path) {
            (Some((symbol, None)), path) => (symbol, path),
            (Some(held), None) => held,
            _ => continue,
        };
        let Some((at, name)) = placed(symbol, path.as_deref(), moved(symbol, path.as_deref())) else { continue };
        let read = MemberRead { name, member, operator: operator.to_owned(), line: lines.at(read_at) };
        if !out[at].reads.contains(&read) {
            out[at].reads.push(read);
        }
    }
    for found in visit.found {
        let changed = match (&found.path, &found.subject) {
            (None, Subject::Length) => visit.mutated.contains(&found.symbol),
            (path, _) => moved(found.symbol, path.as_deref()),
        };
        let Some((at, name)) = placed(found.symbol, found.path.as_deref(), changed) else { continue };
        let guard = ParameterGuard {
            name,
            subject: found.subject.kind().to_owned(),
            test: found.test.to_owned(),
            operator: found.operator.map(str::to_owned),
            literal: found.literal,
            spelled: found.spelled,
            line: lines.at(found.at),
            returned: None,
            site: None,
            local: None,
            binding: None,
            never: None,
        };
        if !out[at].guards.contains(&guard) {
            out[at].guards.push(guard);
        }
    }
    // A value no parameter holds is read through the tap where the guard reads it, so a write before it changes
    // nothing the guard is said with; which, and under what key, the walk's own `noted` says.
    let mut functions = Functions { scoping, unprobed: &unprobed, out: Vec::new() };
    functions.visit_program(program);
    let mut possible = Possible::read(program, semantic);
    for read in functions.out {
        let Some(at) = own(read.start) else { continue };
        let returned = read.local.and_then(|symbol| visit.returned.get(&symbol))
            .filter(|_| !read.local.is_some_and(|symbol| scoping.get_resolved_references(symbol).any(|reference| reference.is_write())))
            .map(|(_, _, call)| call.clone());
        let never = possible.never(&read);
        let guard = ParameterGuard {
            name: match (read.local, read.call) {
                (Some(symbol), _) => scoping.symbol_name(symbol).to_owned(),
                (None, Some((call, callee))) => spelled(source, call, callee),
                (None, None) => continue,
            },
            subject: read.subject.kind().to_owned(),
            test: read.test.to_owned(),
            operator: read.operator.map(str::to_owned),
            literal: read.literal,
            spelled: read.bound.map(|bound| bound.spelled(source)),
            line: lines.at(read.at),
            returned,
            site: Some(format!("{}@{}:{}", read.key, lines.at(read.start), lines.column(source, read.start))),
            local: Some(read.local.is_some()),
            binding: read.local.map(|symbol| {
                let declared = scoping.symbol_span(symbol).start;
                format!("{}@{}:{}", scoping.symbol_name(symbol), lines.at(declared), lines.column(source, declared))
            }),
            never,
        };
        if !out[at].guards.contains(&guard) {
            out[at].guards.push(guard);
        }
    }
    out
}

/// Each function's guards of values no parameter holds, as the walk's `noted` reads them.
struct Functions<'s> {
    scoping: &'s Scoping,
    /// The walk passes nothing in these through.
    unprobed: &'s Unprobed,
    out: Vec<Noted>,
}

impl Functions<'_> {
    /// One function's guards, as the walk passes them; whether to read the functions inside it.
    fn function<'a>(&mut self, span: Span, generator: bool, params: &FormalParameters<'a>, body: Option<&FunctionBody<'a>>, expression: Option<&Expression<'a>>) -> bool {
        match self.unprobed.passes((span.start, span.end), generator) {
            Passes::Own => self.out.extend(noted(self.scoping, params, body, expression).into_iter().filter(|read| !self.unprobed.left_out(read.start))),
            Passes::Nested => {}
            Passes::Nothing => return false,
        }
        true
    }
}

impl<'a> Visit<'a> for Functions<'_> {
    fn visit_function(&mut self, it: &Function<'a>, flags: ScopeFlags) {
        if self.function(it.span, it.generator, &it.params, it.body.as_deref(), None) {
            walk::walk_function(self, it, flags);
        }
    }

    fn visit_arrow_function_expression(&mut self, it: &ArrowFunctionExpression<'a>) {
        let (body, expression) = match &it.body {
            ArrowFunctionBody::FunctionBody(body) => (Some(&**body), None),
            expression => (None, Some(expression.to_expression())),
        };
        if self.function(it.span, false, &it.params, body, expression) {
            walk::walk_arrow_function_expression(self, it);
        }
    }
}

struct Found {
    symbol: SymbolId,
    /// The path below the parameter it tests, if any: `.constructor`, `[1]`.
    path: Option<String>,
    /// What of the parameter or its path it tests: never a [`Subject::Path`], which `path` holds.
    subject: Subject,
    test: &'static str,
    operator: Option<&'static str>,
    literal: Option<String>,
    spelled: Option<String>,
    at: u32,
}

/// A member a fallback stands in for, read of a local or parameter, or of its `path`.
struct Read {
    symbol: SymbolId,
    path: Option<String>,
    member: String,
    operator: &'static str,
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
    /// The paths a destructuring gives a default.
    defaulted: HashSet<(SymbolId, String)>,
    /// Each local a declaration statement assigns from a call: its name, where it is bound, and the call.
    returned: HashMap<SymbolId, (String, u32, String)>,
    found: Vec<Found>,
    reads: Vec<Read>,
}

impl Guards<'_> {
    fn param(&self, expression: &Expression) -> Option<SymbolId> {
        let symbol = self.symbol(expression)?;
        self.params.contains_key(&symbol).then_some(symbol)
    }

    fn symbol(&self, expression: &Expression) -> Option<SymbolId> {
        let Expression::Identifier(it) = bare(expression) else { return None };
        symbol_of(self.scoping, it)
    }

    /// A parameter's length ordered against what no literal spells, as `index >= second.length - 1`: [`bounded`].
    fn bounded(&mut self, object: &Expression, subject: Subject, operator: Option<&'static str>, with: &Expression, at: u32) {
        let Some((array, bound)) = bounded(object, &subject, operator, with) else { return };
        let Some(symbol) = self.param(array) else { return };
        let spelled = Some(bound.spelled(self.source));
        self.found.push(Found { symbol, path: None, subject: Subject::Length, test: "bound", operator: Some(bound.operator), literal: None, spelled, at });
    }
}

/// A call as its text spells it, when that is one short line; else its callee's text with `(…)`.
fn spelled(source: &str, call: (u32, u32), callee: (u32, u32)) -> String {
    let text = |(start, end): (u32, u32)| source.get(start as usize..end as usize).unwrap_or("");
    let whole = text(call);
    let short = |text: &str| text.chars().count() <= 40 && !text.contains('\n');
    if short(whole) {
        return whole.to_owned();
    }
    let callee = text(callee);
    let callee = if short(callee) { callee } else { "a call" };
    format!("{callee}(…)")
}

impl<'a> Tests<'a> for Guards<'_> {
    fn tested(&mut self, object: &Expression<'a>, subject: Subject, test: &'static str, operator: Option<&'static str>, with: Option<&Expression<'a>>, at: u32) {
        let literal = match with {
            Some(with) => match spelled_literal(self.scoping, with) {
                Some(literal) => Some(literal),
                None => return self.bounded(object, subject, operator, with, at),
            },
            None => None,
        };
        let (symbol, path, subject) = match (self.param(object), subject) {
            (Some(symbol), Subject::Path(path)) => (symbol, Some(path), Subject::Value),
            (Some(symbol), subject) => (symbol, None, subject),
            // A local that holds a path, wherever it is tested, tests that path, its `typeof` too.
            (None, subject @ (Subject::Value | Subject::Typeof)) => match self.symbol(object).and_then(|local| self.held.get(&local)) {
                Some((symbol, path)) => (*symbol, Some(path.clone()), subject),
                None => return,
            },
            (None, _) => return,
        };
        if test == "member" && path.is_none() {
            return;
        }
        self.found.push(Found { symbol, path, subject, test, operator, literal, spelled: None, at });
    }

    fn holds(&mut self, local: &BindingIdentifier<'a>, object: &Expression<'a>, path: String) {
        let (Some(local), Some(symbol)) = (local.symbol_id.get(), self.param(object)) else { return };
        if !self.scoping.get_resolved_references(local).any(|reference| reference.is_write()) {
            self.held.insert(local, (symbol, path));
        }
    }

    fn defaults(&mut self, object: &Expression<'a>, path: String, at: u32) {
        if let Some(symbol) = self.param(object) {
            self.defaulted.insert((symbol, path.clone()));
            let literal = Some("undefined".to_owned());
            self.found.push(Found { symbol, path: Some(path), subject: Subject::Value, test: "compare", operator: Some("==="), literal, spelled: None, at });
        }
    }

    fn falls_back(&mut self, object: &Expression<'a>, member: &str, operator: &'static str, at: u32) {
        let (object, path) = path_of(object).map_or((object, None), |(object, path)| (object, Some(path)));
        if let Some(symbol) = self.symbol(object) {
            self.reads.push(Read { symbol, path, member: member.to_owned(), operator, at });
        }
    }

    fn returns(&mut self, local: &BindingIdentifier<'a>, call: &CallExpression<'a>, _: u32) {
        let Some(symbol) = local.symbol_id.get() else { return };
        let callee = call.callee.span();
        self.returned.insert(symbol, (local.name.to_string(), local.span.start, spelled(self.source, (call.span.start, call.span.end), (callee.start, callee.end))));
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

    fn calls(&mut self, object: &Expression<'a>, method: &str, _: u32) {
        let length = MUTATING.contains(&method);
        if let Some(symbol) = self.param(object).filter(|_| length || REORDERING.contains(&method)) {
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
