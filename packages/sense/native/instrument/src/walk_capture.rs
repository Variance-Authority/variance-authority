//! What a region was handed: the values a story asks for, and nothing else does.
//!
//! A function region is entered with its parameters bound, and a module region
//! ends with its top-level bindings initialized. Both are values a reader of
//! one case wants to follow — the same object handed from a provider to a
//! consumer, the component a fiber names traced back to the binding that
//! declared it — and neither is anything a recording needs. So the call that
//! hands them over is dormant: `__vaL&&__vaL(region,"a,b",a,b)`. `__vaL` is
//! what the root handed the module at registration, and only a story's root
//! hands one over. Anywhere else the call is a read of a module variable and a
//! branch not taken; measured over 1,521 modules from `node_modules`, it adds
//! 0.7 ns to a function entry once optimized and 4.8 ns cold.
//!
//! A named function's own `return` and `throw` are the exception: their value
//! passes through a call on every run, `(__vaL||__vaT)(region,"<f",value)`,
//! answered by the header's `__vaT` with the value itself where no story
//! listens. Hono's whole suite with no story ran in 9.7 s three times with the
//! call, against 9.8 to 9.9 s without it.
//!
//! A named function also says where it ends, so a story knows who is still
//! running: its `return` and `throw` values do it on the way through, and where
//! none passes, the dormant `__vaL&&__vaL(region,".")` stands in front of a
//! bare `return` and before the closing brace, and an expression body's value
//! passes through `(__vaL||__vaT)(region,".",value)`.
//!
//! The call stands in the body, after the region's probe, because that is the
//! first point every parameter has bound: a probe moved in front of the
//! parameters by `walk_params.rs` fires before they are. A generator's body is
//! not entered until its first `next()`, so a generator is left alone. The
//! names are the parameters' bindings, however destructured; `arguments` and a
//! TypeScript `this` parameter are not among them.
//!
//! A local a function's own declaration statement assigns from a call, when a
//! guard tests it, is handed the same way after that statement, its name
//! marked with `=`: what the call returned is a value the function decides
//! on that no parameter holds. The guards that ask for it are
//! `walk_guarded.rs`'. Such a function's call at entry is made even with no
//! parameter, its names led by `@`, so the tap knows the step the note
//! belongs on.
//!
//! A function bound to a name hands itself first, its names led by `^`:
//! `__vaL&&__vaL(1,"^a",List,a)`. A framework tells the tap which function it
//! is rendering, and only that tells the tap the call is the component's own,
//! not a helper's or a default's it called first.
//!
//! At the end of a module the names are the bindings its own statements
//! declare: variables, functions and classes, exported or not. An import is
//! not one — a circular import can leave it in its dead zone when this module
//! ends, and it is the declaring module's binding, which that module hands
//! over at its own end. Nor is anything TypeScript erases: a `declare`, an
//! `enum`, a namespace, an import alias.

use oxc_ast::ast::*;
use oxc_ast_visit::Visit;
use oxc_span::GetSpan;

use super::guarded::{bare, literal, Sites, Subject, Tests};
use crate::header::json_string;

/// The bindings a parameter list makes, in the order it makes them.
pub fn parameters(params: &FormalParameters) -> Vec<String> {
    let mut names = Vec::new();
    for item in &params.items {
        bound(&item.pattern, &mut names);
    }
    if let Some(rest) = &params.rest {
        bound(&rest.rest.argument, &mut names);
    }
    names
}

/// The bindings a module's own top-level statements declare.
pub fn module(program: &Program) -> Vec<String> {
    let mut names = Vec::new();
    for statement in &program.body {
        match statement {
            Statement::ExportDeclaration(it) => names.extend(declared(&it.declaration, Erased::Dropped)),
            Statement::ExportDefaultDeclaration(it) => match &it.declaration {
                ExportDefaultDeclarationKind::FunctionDeclaration(function) => function_name(function, &mut names),
                ExportDefaultDeclarationKind::ClassDeclaration(class) => class_name(class, &mut names),
                _ => {}
            },
            other => {
                if let Some(declaration) = other.as_declaration() {
                    names.extend(declared(declaration, Erased::Dropped));
                }
            }
        }
    }
    names
}

/// The step what a function was handed stands on.
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Stands {
    /// The last one taped, which is the entry's: nothing ran since.
    Last,
    /// The last one, kept for the notes of a guard that reads a value no parameter holds: `@`.
    Marks,
    /// The one [`mark`] kept in front of the parameters, whose defaults may have taped steps since: `~`.
    Marked,
}

/// The dormant call for `region`, or nothing when there is nothing to hand.
///
/// `paths` are named after the bindings and handed no value: the tap reads
/// each from the binding it starts with, inside its own guard, so the call
/// runs no getter the function would not. `stands` leads the names with the
/// step the note stands on. `own` names the
/// binding the function is reached by: handed first, its names led by `^`.
pub fn call(region: u32, names: &[String], paths: &[String], stands: Stands, own: Option<&str>) -> Option<String> {
    if names.is_empty() && stands != Stands::Marks {
        return None;
    }
    let mut out = format!("__vaL&&__vaL({region},");
    let mut said = String::from(match stands {
        Stands::Last => "",
        Stands::Marks => "@",
        Stands::Marked => "~",
    });
    let own = own.filter(|_| !names.is_empty());
    if own.is_some() {
        said.push('^');
    }
    said.push_str(&names.join(","));
    for path in paths {
        said.push(',');
        said.push_str(path);
    }
    json_string(&mut out, &said);
    for name in own.into_iter().chain(names.iter().map(String::as_str)) {
        out.push(',');
        out.push_str(name);
    }
    out.push(')');
    Some(out)
}

/// The dormant call that says `region`'s function ends here, where no `return` or `throw` value passes.
pub fn exit(region: u32) -> String {
    format!("__vaL&&__vaL({region},\".\")")
}

/// The dormant call that marks `region`'s entry where a probe moved in front of its parameters stands:
/// `__vaL&&__vaL(region,"@")`.
pub fn mark(region: u32) -> String {
    format!("__vaL&&__vaL({region},\"@\")")
}

/// What opens the pass-through a guard's subject that is no parameter is read through, closed by `)`:
/// `__vaP(region,"=base@4:9",` before `base`. The `=` tells the tap the name is a guard site's, a local's name or a
/// call's callee's and the line and column the subject starts at, not a parameter's; the header's `__vaP` hands it to the tap, or with no
/// story answers with the value, so the subject is evaluated once, where it stood. It starts with a name, not a
/// parenthesis, so a statement it starts never continues one written without its `;`.
pub fn passing(region: u32, site: &str) -> String {
    let mut out = format!("__vaP({region},");
    json_string(&mut out, &format!("={site}"));
    out.push(',');
    out
}

impl super::Walker<'_> {
    /// A named function's own `return` or `throw` (`mark` `<` or `!`), its value handed back through the tap:
    /// `return (__vaL||__vaT)(1,"<add",value)`. The tap answers with `value`, and with no story the header's
    /// `__vaT` does, so the value is computed once either way. A bare `return` hands nothing: [`Self::returns`].
    pub(super) fn result(&mut self, argument: Option<&Expression>, mark: char) {
        use oxc_ast_visit::Visit;
        use oxc_span::GetSpan;
        let Some(argument) = argument else { return };
        let scope = self.scopes.last().expect("the module scope is never popped");
        let Some(region) = scope.result else { return self.visit_expression(argument) };
        // `>` is a `<` that ends no call.
        let mark = if scope.unrecorded && mark == '<' { '>' } else { mark };
        let said = format!("{mark}{}", scope.names.name);
        self.through_tap(region, &said, argument);
    }

    /// `argument` walked, inside the call that hands its value to the tap under `said`.
    pub(super) fn through_tap(&mut self, region: u32, said: &str, argument: &Expression) {
        use oxc_ast_visit::Visit;
        use oxc_span::GetSpan;
        // A sequence would be read as more arguments.
        let sequence = matches!(argument, Expression::SequenceExpression(_));
        let mut open = format!("(__vaL||__vaT)({region},");
        json_string(&mut open, said);
        open.push_str(if sequence { ",(" } else { "," });
        let span = argument.span();
        self.push(span.start, format_args!("{open}"));
        self.visit_expression(argument);
        self.push(span.end, format_args!("{}", if sequence { "))" } else { ")" }));
    }

    /// A bare `return` of a named function says it ends, in a block of its own, so `if (a) return; else b` still reads.
    pub(super) fn returns(&mut self, statement: oxc_span::Span) {
        let scope = self.scopes.last().expect("the module scope is never popped");
        let Some(region) = scope.result.filter(|_| !scope.unrecorded) else { return };
        self.push(statement.start, format_args!("{{{};", exit(region)));
        self.push(statement.end, format_args!("}}"));
    }
}

/// Whether a declaration's names include what TypeScript erases: a `declare`,
/// an overload, an `enum`, a namespace, an import alias.
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Erased {
    /// A reader of the source, which follows a type's name as it follows a value's.
    Kept,
    /// What the module holds once it has run.
    Dropped,
}

/// The names a declaration binds at top level, through any destructuring.
pub fn declared(declaration: &Declaration, erased: Erased) -> Vec<String> {
    let kept = erased == Erased::Kept;
    let mut names = Vec::new();
    match declaration {
        Declaration::VariableDeclaration(it) if kept || !it.declare => {
            it.declarations.iter().for_each(|it| bound(&it.id, &mut names))
        }
        Declaration::FunctionDeclaration(it) if kept => names.extend(it.id.as_ref().map(|id| id.name.to_string())),
        Declaration::FunctionDeclaration(it) => function_name(it, &mut names),
        Declaration::ClassDeclaration(it) if kept => names.extend(it.id.as_ref().map(|id| id.name.to_string())),
        Declaration::ClassDeclaration(it) => class_name(it, &mut names),
        Declaration::TSEnumDeclaration(it) if kept => names.push(it.id.name.to_string()),
        Declaration::TSNamespaceDeclaration(it) if kept => names.push(it.id.name.to_string()),
        Declaration::TSImportEqualsDeclaration(it) if kept => names.push(it.id.name.to_string()),
        _ => {}
    }
    names
}

fn function_name(function: &Function, names: &mut Vec<String>) {
    // An overload signature has no body and declares nothing that runs.
    if let (Some(id), false, true) = (&function.id, function.declare, function.body.is_some()) {
        names.push(id.name.to_string());
    }
}

fn class_name(class: &Class, names: &mut Vec<String>) {
    if let (Some(id), false) = (&class.id, class.declare) {
        names.push(id.name.to_string());
    }
}

/// The names a pattern binds, in the order it binds them.
pub fn bound(pattern: &BindingPattern, names: &mut Vec<String>) {
    names.extend(pattern.get_binding_identifiers().into_iter().map(|id| id.name.to_string()));
}

/// Whether a function's body declares `name` at its top: read at the body's start, the name would be that declaration's,
/// and a `let`, `const` or `class` one would throw in its dead zone.
pub fn redeclares(body: &FunctionBody, name: &str) -> bool {
    body.statements.iter().any(|statement| match statement {
        Statement::VariableDeclaration(it) => it.declarations.iter().any(|it| it.id.get_binding_identifiers().iter().any(|id| id.name == name)),
        Statement::FunctionDeclaration(it) => it.id.as_ref().is_some_and(|id| id.name == name),
        Statement::ClassDeclaration(it) => it.id.as_ref().is_some_and(|id| id.name == name),
        _ => false,
    })
}

/// The paths below its own parameters that a function's guards test, each as
/// the note spells it (`o.constructor`, `key[1]`), in the order the text first
/// tests them. A test of a name the function binds counts wherever it stands in
/// the function, inside a nested one too, as the guard reader counts it.
pub fn paths<'a>(params: &FormalParameters<'a>, body: Option<&FunctionBody<'a>>, expression: Option<&Expression<'a>>) -> Vec<String> {
    let names = crate::walk::capture::parameters(params);
    if names.is_empty() {
        return Vec::new();
    }
    let mut found = Paths { names, held: Vec::new(), out: Vec::new() };
    let mut sites = Sites::new(&mut found);
    sites.visit_formal_parameters(params);
    if let Some(body) = body {
        sites.visit_function_body(body);
    }
    if let Some(expression) = expression {
        sites.visit_expression(expression);
    }
    // In the order the source writes them, each once.
    found.out.sort_by_key(|(at, _)| *at);
    let mut named: Vec<String> = Vec::new();
    for (_, path) in found.out {
        if !named.contains(&path) {
            named.push(path);
        }
    }
    named
}

struct Paths {
    names: Vec<String>,
    /// Each local declared to hold a parameter's path, with the path; by name, so a shadow names a path more, never one less.
    held: Vec<(String, String)>,
    out: Vec<(u32, String)>,
}

impl<'a> Tests<'a> for Paths {
    fn tested(&mut self, object: &Expression<'a>, subject: Subject, test: &'static str, _: Option<&'static str>, with: Option<&Expression<'a>>, _: u32) {
        let Expression::Identifier(name) = bare(object) else { return };
        if test == "compare" && !with.is_some_and(literal) {
            return;
        }
        let named = match subject {
            Subject::Path(path) if self.names.iter().any(|it| it == name.name.as_str()) => format!("{}{path}", name.name),
            Subject::Value | Subject::Typeof => match self.held.iter().rev().find(|(local, _)| local == name.name.as_str()) {
                Some((_, path)) => path.clone(),
                None => return,
            },
            _ => return,
        };
        self.out.push((object.span().start, named));
    }

    fn holds(&mut self, local: &BindingIdentifier<'a>, object: &Expression<'a>, path: String) {
        if let Expression::Identifier(name) = bare(object) {
            if self.names.iter().any(|it| it == name.name.as_str()) {
                self.held.push((local.name.to_string(), format!("{}{path}", name.name)));
            }
        }
    }

    fn defaults(&mut self, object: &Expression<'a>, path: String, at: u32) {
        if let Expression::Identifier(name) = bare(object) {
            if self.names.iter().any(|it| it == name.name.as_str()) {
                self.out.push((at, format!("{}{path}", name.name)));
            }
        }
    }
}

#[cfg(test)]
#[path = "walk_capture_tests.rs"]
mod tests;
