//! The guards' subjects no parameter holds, which pass through the story tap where
//! the guard reads them: the instrument's half of [`super::guarded`]'s reading of
//! them, which the guard reader (`region_guards.rs`) shares.

use oxc_ast::ast::*;
use oxc_ast_visit::Visit;
use oxc_span::GetSpan;

use super::guarded::{bare, callee_name, literal, subject_call, Sites, Subject, Tests};

/// The subjects of a function's own guards that no parameter holds, each to pass through the tap where the guard
/// reads it: its span, and the name the tap notes it under — a local's own, or a call's [`callee_name`] — in the
/// order the text reads them, each once. A local is one the function's own statements declare, by name, as the tap
/// notes it, so a shadow names one more, which is a note nobody reads; one the parameters name is a parameter's. A
/// guard of a nested function is that function's. A member read is kept only of a subject no other guard reads.
pub fn reads<'a>(params: &FormalParameters<'a>, body: Option<&FunctionBody<'a>>, expression: Option<&Expression<'a>>) -> Vec<(u32, u32, String)> {
    let mut found = Reads { depth: 0, params: crate::walk::capture::parameters(params), declared: Vec::new(), holding: Vec::new(), targets: Vec::new(), out: Vec::new() };
    let mut sites = Sites::new(&mut found);
    if let Some(body) = body {
        sites.visit_function_body(body);
    }
    if let Some(expression) = expression {
        sites.visit_expression(expression);
    }
    let Reads { mut out, declared, holding, .. } = found;
    // Asked once the walk is done: a loop's test is read before its head declares, and a `var` may be declared below.
    // A local declared to hold a parameter's path is that path, which the entry already hands.
    out.retain(|(_, _, name, _, local)| !local || (declared.contains(name) && !holding.contains(name)));
    // A local another guard tests is read there; its member reads add nothing to it.
    let tested: Vec<&str> = out.iter().filter(|(.., member, local)| !member && *local).map(|(_, _, name, ..)| name.as_str()).collect();
    let mut kept: Vec<(u32, u32, String)> = Vec::new();
    for (start, end, name, member, local) in &out {
        if *member && *local && tested.contains(&name.as_str()) {
            continue;
        }
        if !kept.iter().any(|(at, to, _)| at == start && to == end) {
            kept.push((*start, *end, name.clone()));
        }
    }
    kept.sort_by_key(|(start, ..)| *start);
    kept
}

struct Reads {
    /// How many functions inside this one the walk stands in: a guard of a nested function is that one's.
    depth: u32,
    params: Vec<String>,
    /// The locals the function's own statements declare.
    declared: Vec<String>,
    /// The locals declared to hold a path of a parameter.
    holding: Vec<String>,
    /// The objects of each member written, deleted or updated, by span: a read there is a write's.
    targets: Vec<(u32, u32)>,
    /// Each subject: its span, its name, whether a member read tests it, and whether it is a local.
    out: Vec<(u32, u32, String, bool, bool)>,
}

impl<'a> Tests<'a> for Reads {
    fn tested(&mut self, object: &Expression<'a>, subject: Subject, test: &'static str, _: Option<&'static str>, with: Option<&Expression<'a>>, _: u32) {
        if self.depth > 0 || matches!(subject, Subject::Path(_)) || (test == "compare" && !with.is_some_and(literal)) {
            return;
        }
        let member = test == "member";
        let span = bare(object).span();
        if member && self.targets.contains(&(span.start, span.end)) {
            return;
        }
        match bare(object) {
            Expression::Identifier(it) => {
                let name = it.name.as_str();
                if self.params.iter().any(|param| param == name) {
                    return;
                }
                self.out.push((span.start, span.end, name.to_owned(), member, true));
            }
            // A call a bare condition tests is a predicate's truth, which the branch it takes already says.
            _ if test == "truthy" && subject == Subject::Value => {}
            _ => {
                if let Some(call) = subject_call(object) {
                    self.out.push((span.start, span.end, callee_name(call), member, false));
                }
            }
        }
    }

    fn picks(&mut self, object: &Expression<'a>, _: u32) {
        if self.depth == 0 && !matches!(bare(object), Expression::Identifier(_)) {
            if let Some(call) = subject_call(object) {
                let span = bare(object).span();
                self.out.push((span.start, span.end, callee_name(call), false, false));
            }
        }
    }

    fn declares(&mut self, local: &BindingIdentifier<'a>) {
        if self.depth == 0 {
            self.declared.push(local.name.to_string());
        }
    }

    fn holds(&mut self, local: &BindingIdentifier<'a>, object: &Expression<'a>, _: String) {
        if let Expression::Identifier(it) = bare(object) {
            if self.depth == 0 && self.params.iter().any(|param| param == it.name.as_str()) {
                self.holding.push(local.name.to_string());
            }
        }
    }

    fn writes(&mut self, member: &MemberExpression<'a>) {
        let span = bare(member.object()).span();
        self.targets.push((span.start, span.end));
    }

    fn entered(&mut self) {
        self.depth += 1;
    }

    fn left(&mut self) {
        self.depth -= 1;
    }
}
