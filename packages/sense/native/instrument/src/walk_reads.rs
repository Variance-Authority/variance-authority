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
//! that function's, and a parameter's default is read by neither. A member read
//! of a local is kept only when no other guard tests the local, and one of the
//! object an assignment, a `delete` or an update writes is none. A local declared
//! to hold a parameter's path is that path, never passed through.
//!
//! The key is the local's name or the call's [`callee_name`]; the site the tap
//! notes is the key and the authored line and column the subject starts at.

use std::collections::HashSet;

use oxc_ast::ast::*;
use oxc_ast_visit::Visit;
use oxc_semantic::Scoping;
use oxc_span::GetSpan;
use oxc_syntax::symbol::SymbolId;

use super::guarded::{bare, callee_name, literal, subject_call, Sites, Subject, Tests};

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
    pub test: &'static str,
    pub operator: Option<&'static str>,
    /// What a comparison compares with, as `spell` spells it.
    pub literal: Option<String>,
    /// Where the guard starts.
    pub at: u32,
}

/// Each guard of a subject no parameter holds, in the order the text reads the subjects, of the function whose
/// parameters, body and expression body these are; `spell` spells what a comparison compares with. `scoping` is
/// the program's, built before the walk.
pub fn noted<'a>(
    scoping: &Scoping,
    params: &FormalParameters<'a>,
    body: Option<&FunctionBody<'a>>,
    expression: Option<&Expression<'a>>,
    spell: &dyn Fn(&Expression<'a>) -> Option<String>,
) -> Vec<Noted> {
    let own = params.items.iter().map(|item| &item.pattern).chain(params.rest.iter().map(|rest| &rest.rest.argument))
        .flat_map(|pattern| pattern.get_binding_identifiers()).filter_map(|name| name.symbol_id.get()).collect();
    let mut found = Reads { scoping, spell, depth: 0, params: own, declared: HashSet::new(), holding: HashSet::new(), targets: HashSet::new(), out: Vec::new() };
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
    // A local another guard tests is read there; its member reads add nothing to it.
    let tested: HashSet<SymbolId> = out.iter().filter(|it| it.test != "member").filter_map(|it| it.local).collect();
    let mut out: Vec<Noted> = out.into_iter().filter(|it| it.test != "member" || it.local.is_none_or(|local| !tested.contains(&local))).collect();
    out.sort_by_key(|it| it.start);
    out
}

/// The spans [`noted`] passes through, each once, with its key.
pub fn reads<'a>(scoping: &Scoping, params: &FormalParameters<'a>, body: Option<&FunctionBody<'a>>, expression: Option<&Expression<'a>>) -> Vec<(u32, u32, String)> {
    let mut out: Vec<(u32, u32, String)> = Vec::new();
    for it in noted(scoping, params, body, expression, &|_| None) {
        if !out.iter().any(|(start, end, _)| *start == it.start && *end == it.end) {
            out.push((it.start, it.end, it.key));
        }
    }
    out
}

struct Reads<'s, 'a> {
    scoping: &'s Scoping,
    spell: &'s dyn Fn(&Expression<'a>) -> Option<String>,
    /// How many functions inside this one the walk stands in: a guard of a nested function is that one's.
    depth: u32,
    params: HashSet<SymbolId>,
    /// The locals the function's own statements declare.
    declared: HashSet<SymbolId>,
    /// The locals declared to hold a path of a parameter.
    holding: HashSet<SymbolId>,
    /// The objects of each member written, deleted or updated, by span: a read there is a write's.
    targets: HashSet<(u32, u32)>,
    out: Vec<Noted>,
}

impl<'a> Reads<'_, 'a> {
    fn symbol(&self, it: &IdentifierReference<'a>) -> Option<SymbolId> {
        it.reference_id.get().and_then(|id| self.scoping.get_reference(id).symbol_id())
    }
}

fn spans(call: &CallExpression) -> ((u32, u32), (u32, u32)) {
    let callee = call.callee.span();
    ((call.span.start, call.span.end), (callee.start, callee.end))
}

impl<'a> Tests<'a> for Reads<'_, 'a> {
    fn tested(&mut self, object: &Expression<'a>, subject: Subject, test: &'static str, operator: Option<&'static str>, with: Option<&Expression<'a>>, at: u32) {
        if self.depth > 0 || matches!(subject, Subject::Path(_)) || (test == "compare" && !with.is_some_and(literal)) {
            return;
        }
        let span = bare(object).span();
        if test == "member" && self.targets.contains(&(span.start, span.end)) {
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
        let literal = with.and_then(|with| (self.spell)(with));
        self.out.push(Noted { start: span.start, end: span.end, key, local, call, subject, test, operator, literal, at });
    }

    fn picks(&mut self, object: &Expression<'a>, at: u32) {
        if self.depth > 0 || matches!(bare(object), Expression::Identifier(_)) {
            return;
        }
        if let Some(call) = subject_call(object) {
            let span = bare(object).span();
            self.out.push(Noted { start: span.start, end: span.end, key: callee_name(call), local: None, call: Some(spans(call)), subject: Subject::Value, test: "truthy", operator: None, literal: None, at });
        }
    }

    fn declares(&mut self, local: &BindingIdentifier<'a>) {
        if let (0, Some(symbol)) = (self.depth, local.symbol_id.get()) {
            self.declared.insert(symbol);
        }
    }

    fn holds(&mut self, local: &BindingIdentifier<'a>, object: &Expression<'a>, _: String) {
        if let (Expression::Identifier(it), Some(symbol)) = (bare(object), local.symbol_id.get()) {
            if self.depth == 0 && self.symbol(it).is_some_and(|param| self.params.contains(&param)) {
                self.holding.insert(symbol);
            }
        }
    }

    fn writes(&mut self, member: &MemberExpression<'a>) {
        let span = bare(member.object()).span();
        self.targets.insert((span.start, span.end));
    }

    fn entered(&mut self) {
        self.depth += 1;
    }

    fn left(&mut self) {
        self.depth -= 1;
    }
}
