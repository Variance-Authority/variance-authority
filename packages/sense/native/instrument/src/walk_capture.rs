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

/// The dormant call for `region`, or nothing when there is nothing to hand.
///
/// `paths` are named after the bindings and handed no value: the tap reads
/// each from the binding it starts with, inside its own guard, so the call
/// runs no getter the function would not. `marks` leads the names with `@`,
/// for a function whose guards read a value no parameter holds: the tap
/// keeps the step its entry stands on, which those notes are placed on. `own` names the
/// binding the function is reached by: handed first, its names led by `^`.
pub fn call(region: u32, names: &[String], paths: &[String], marks: bool, own: Option<&str>) -> Option<String> {
    if names.is_empty() && !marks {
        return None;
    }
    let mut out = format!("__vaL&&__vaL({region},");
    let mut said = if marks { String::from("@") } else { String::new() };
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
    /// `__vaT` does, so the value is computed once either way. A bare `return` hands nothing.
    pub(super) fn result(&mut self, argument: Option<&Expression>, mark: char) {
        use oxc_ast_visit::Visit;
        use oxc_span::GetSpan;
        let Some(argument) = argument else { return };
        let scope = self.scopes.last().expect("the module scope is never popped");
        let Some(region) = scope.result else { return self.visit_expression(argument) };
        // A sequence would be read as more arguments.
        let sequence = matches!(argument, Expression::SequenceExpression(_));
        let mut open = format!("(__vaL||__vaT)({region},");
        json_string(&mut open, &format!("{mark}{}", scope.name));
        open.push_str(if sequence { ",(" } else { "," });
        let span = argument.span();
        self.push(span.start, format_args!("{open}"));
        self.visit_expression(argument);
        self.push(span.end, format_args!("{}", if sequence { "))" } else { ")" }));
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
            Subject::Value => match self.held.iter().rev().find(|(local, _)| local == name.name.as_str()) {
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
}

#[cfg(test)]
mod tests {
    use crate::cut::cut;

    fn code(source: &str, file: &str) -> String {
        cut(source, file, false).expect("it parses").code
    }

    #[test]
    fn a_function_hands_its_bound_parameters_after_its_probe() {
        let out = code("function f(a, b, ...e) { return a }\n", "f.js");
        assert!(out.contains("{__va(1);__vaL&&__vaL(1,\"^a,b,e\",f,a,b,e); return (__vaL||__vaT)(1,\"<f\",a) }"), "{out}");
    }

    #[test]
    fn a_function_whose_probe_moved_in_front_of_its_parameters_hands_them_in_its_body() {
        let out = code("function f(a, { b, c: [d] }, ...e) { return b }\n", "f.js");
        assert!(out.contains("{__vaL&&__vaL(1,\"^a,b,d,e\",f,a,b,d,e); return (__vaL||__vaT)(1,\"<f\",b) }"), "{out}");
        let out = code("const g = (a, { b }) => a + b;\n", "f.js");
        assert!(out.contains("=> (__vaL&&__vaL(1,\"^a,b\",g,a,b),a + b)"), "{out}");
    }

    #[test]
    fn an_expression_arrow_hands_its_parameters_inside_the_expression() {
        let out = code("const g = (n) => n * 2;\n", "f.js");
        assert!(out.contains("(n) => (__va(1),__vaL&&__vaL(1,\"^n\",g,n),n * 2)"), "{out}");
    }

    #[test]
    fn a_function_hands_its_parameters_after_its_directives() {
        let out = code("function f(a) { \"use strict\"; return a }\nfunction g(b) { 'use strict'\n return b }\n", "f.js");
        assert!(out.contains("\"use strict\";;__vaL&&__vaL(1,\"^a\",f,a); return (__vaL||__vaT)(1,\"<f\",a) }"), "{out}");
        assert!(out.contains("'use strict';__vaL&&__vaL(2,\"^b\",g,b);\n return (__vaL||__vaT)(2,\"<g\",b) }"), "{out}");
    }

    #[test]
    fn a_function_names_the_paths_its_guards_test_and_hands_no_value_for_them() {
        let out = code("function f(o, key, n) {\n  if (o.constructor === undefined) return key[1] ? n : o.x;\n  return o.y?.z ?? n.length;\n}\n", "f.js");
        assert!(out.contains("__vaL&&__vaL(1,\"^o,key,n,o.constructor,key[1],o.y\",f,o,key,n);"), "{out}");
    }

    #[test]
    fn a_path_whose_member_is_read_or_that_a_local_holds_is_named() {
        let out = code("function f(o, s, k) {\n  const ctor = o.constructor;\n  delete s.copy_[k];\n  return ctor === undefined || o.a.b;\n}\n", "f.js");
        assert!(out.contains("__vaL&&__vaL(1,\"^o,s,k,s.copy_,o.constructor,o.a\",f,o,s,k);"), "{out}");
        // A local that holds a parameter's path is that path, which the entry hands: nothing passes through for it.
        assert!(!out.contains("=ctor@"), "{out}");
    }

    #[test]
    fn a_path_compared_with_no_literal_or_only_read_is_not_named() {
        let out = code("function f(o, p) {\n  return o.a === p.b ? o.c : p.d;\n}\n", "f.js");
        assert!(out.contains("__vaL&&__vaL(1,\"^o,p\",f,o,p);"), "{out}");
    }

    #[test]
    fn a_value_a_guard_tests_that_is_no_parameter_passes_through_the_tap_where_the_guard_reads_it() {
        let out = code("async function f(v) {\n  const parts = split(v), n = 1;\n  const got = await load(v)\n  if (parts.length === 0 || !got) return null;\n  const kept = keep(v);\n  let base = v;\n  for (const k of v) base = step(base, k);\n  base.x = 1;\n  delete base.y;\n  base.z++;\n  return () => { const inner = g(); return (inner ? this.a.get(kept) ?? read() : n) + base.w };\n}\n", "f.js");
        // The function marks its entry's step, and each pass-through names its region: the tap puts the note on that
        // step, whatever region numbers a transformed text gives.
        assert!(out.contains("__vaL&&__vaL(1,\"@^v\",f,v);"), "{out}");
        // Read where the guard reads it, by its name and the line and column it starts at, and nowhere after its declaration.
        assert!(out.contains("if (__vaP(1,\"=parts@4:7\",parts).length === 0 || !__vaP(1,\"=got@4:30\",got)) {__va(3);return"), "{out}");
        assert!(out.contains("const parts = split(v), n = 1;\n"), "{out}");
        // A local no guard tests, a write, a delete, an update and a read in a nested function pass through nothing.
        assert!(!out.contains("=kept"), "{out}");
        assert!(!out.contains("=base@"), "{out}");
        // A call is wrapped whole, so its receiver stays its `this`; a nested function's guards are its own.
        assert!(out.contains("__vaL&&__vaL(8,\"@\");"), "{out}");
        assert!(out.contains("return (__vaP(8,\"=inner@11:45\",inner) ? __vaP(8,\"=get@11:53\",this.a.get(kept)) ?? read() : n) + base.w"), "{out}");
    }

    #[test]
    fn a_local_written_again_passes_through_where_a_member_read_reads_it() {
        let out = code("function f(v) {\n  let base = v;\n  base = step(base);\n  return base.x;\n}\n", "f.js");
        assert!(out.contains("base = step(base);\n  return (__vaL||__vaT)(1,\"<f\",__vaP(1,\"=base@4:10\",base).x);"), "{out}");
    }

    #[test]
    fn a_call_inside_an_optional_chain_is_not_wrapped_and_the_chain_is() {
        let out = code("function f(v) {\n  return v?.get() ?? (v?.get().x ?? 0);\n}\n", "f.js");
        assert!(out.contains("__vaP(1,\"=get@2:10\",v?.get()) ?? (v?.get().x ?? 0)"), "{out}");
    }

    #[test]
    fn a_call_only_a_bare_condition_tests_passes_through_nothing_and_one_whose_value_is_picked_or_compared_does() {
        let out = code("function f(v) {\n  if (!isObjectish(v) || has(v)) return v ? ok(v) : 0;\n  while (more(v)) {}\n  const a = first(v) || [];\n  return a && size(v) > 1 && (keys(v).length || 0);\n}\n", "f.js");
        // A predicate's truth is all a condition reads of it: `if`, `!`, `?:`, `while` and the operands of a condition's `||`.
        for name in ["isObjectish", "has", "ok", "more"] {
            assert!(!out.contains(&format!("={name}@")), "{name}: {out}");
        }
        // `||` and `&&` used for their value hand the call's value on; a comparison and `.length` read more than its truth.
        assert!(out.contains("__vaP(1,\"=first@4:13\",first(v)) || []"), "{out}");
        assert!(out.contains("__vaP(1,\"=size@5:15\",size(v)) > 1"), "{out}");
        assert!(out.contains("__vaP(1,\"=keys@5:31\",keys(v)).length"), "{out}");
    }

    #[test]
    fn a_name_the_function_does_not_bind_passes_through_nothing_whatever_its_own_shadow_is_called() {
        let out = code("function getFetch() {\n  if (typeof fetch === 'undefined') { const fetch = require('x'); return fetch }\n  return fetch\n}\n", "f.js");
        // The `typeof` of a global that is not there answers `undefined`; read through the tap, it would throw.
        assert!(out.contains("if (typeof fetch === 'undefined')"), "{out}");
        assert!(!out.contains("=fetch@"), "{out}");
    }

    #[test]
    fn two_calls_of_one_callee_on_one_line_pass_through_under_two_sites() {
        let out = code("function f(ctx, k) {\n  return ctx.a.get(k) ?? ctx.b.get(k);\n}\n", "f.js");
        assert!(out.contains("__vaP(1,\"=get@2:10\",ctx.a.get(k)) ?? ctx.b.get(k)"), "{out}");
        let out = code("function f(ctx, k) {\n  return (ctx.a.get(k) ?? 0) + (ctx.b.get(k) ?? 1);\n}\n", "f.js");
        assert!(out.contains("(__vaP(1,\"=get@2:11\",ctx.a.get(k)) ?? 0) + (__vaP(1,\"=get@2:33\",ctx.b.get(k)) ?? 1)"), "{out}");
    }

    #[test]
    fn a_local_whose_member_a_new_or_a_decorator_reads_passes_through_nothing_there() {
        let out = code("function f(v, k) {\n  const ns = load(v);\n  return [new ns.Thing(v), new ns[k](), new ns.a.B()];\n}\n", "f.js");
        // Wrapped, `new ns.Thing(v)` would construct the pass-through's answer and call `Thing` on it.
        assert!(out.contains("new ns.Thing(v), new ns[k](), new ns.a.B()"), "{out}");
        assert!(!out.contains("=ns@"), "{out}");
        let out = code("function f(v) {\n  const ns = load(v);\n  class A { @ns.dec m() {} }\n  return A;\n}\n", "f.ts");
        assert!(out.contains("@ns.dec m()"), "{out}");
        assert!(!out.contains("=ns@"), "{out}");
    }

    #[test]
    fn a_class_field_a_function_declares_is_no_guard_of_that_function() {
        let out = code("function f(v) {\n  class A { p = g(v) ?? 1 }\n  return new A();\n}\n", "f.js");
        assert!(out.contains("p = g(v) ?? 1"), "{out}");
        assert!(!out.contains("=g@"), "{out}");
    }

    #[test]
    fn a_comparison_with_what_no_note_can_spell_passes_through_nothing() {
        let out = code("function f() {\n  const undefined = 1, n = g(), m = g();\n  if (n === undefined) return 0;\n  return m > 1e999;\n}\n", "f.js");
        assert!(!out.contains("=n@") && !out.contains("=m@"), "{out}");
    }

    #[test]
    fn every_call_a_chain_of_value_ors_can_give_passes_through() {
        let out = code("function f(v) {\n  return a(v) || b(v) || [];\n}\n", "f.js");
        assert!(out.contains("return (__vaL||__vaT)(1,\"<f\",__vaP(1,\"=a@2:10\",a(v)) || __vaP(1,\"=b@2:18\",b(v)) || []);"), "{out}");
    }

    #[test]
    fn a_function_bound_to_a_name_hands_itself_first_so_the_tap_knows_whose_call_it_is() {
        for (source, handed) in [
            ("function List(a) { return a }\n", "__vaL(1,\"^a\",List,a)"),
            ("const List = (a) => a;\n", "__vaL(1,\"^a\",List,a)"),
            ("const List = function (a) { return a };\n", "__vaL(1,\"^a\",List,a)"),
            ("const Shown = function List(a) { return a };\n", "__vaL(1,\"^a\",List,a)"),
            // Whatever its parameters run first, the function it hands is still itself.
            ("function List(v = def()) { return v }\n", "__vaL(1,\"^v\",List,v)"),
        ] {
            let out = code(source, "f.js");
            assert!(out.contains(handed), "{source}: {out}");
        }
        // No name, nothing handed, or a name the body declares again, which would be read in its dead zone.
        for (source, handed) in [
            ("export default function (a) { return a }\n", "__vaL(1,\"a\",a)"),
            ("items.map((a) => a);\n", "__vaL(1,\"a\",a)"),
            ("function List(a) { const List = a; return List }\n", "__vaL(1,\"a\",a)"),
        ] {
            let out = code(source, "f.js");
            assert!(out.contains(handed), "{source}: {out}");
        }
        assert!(!code("function List() { return 1 }\n", "f.js").contains("__vaL(1,"));
    }

    #[test]
    fn a_function_whose_probe_moves_in_front_of_its_parameters_marks_its_entry_there() {
        let out = code("function f(v = def()) {\n  const got = load(v);\n  if (!got) return 0;\n  return 1;\n}\n", "f.js");
        // Marked before the default calls `def`, so the note does not stand on `def`'s step; the handed call marks nothing.
        assert!(out.contains("__va(1),__vaL&&__vaL(1,\"@\")"), "{out}");
        assert!(out.contains("__vaL&&__vaL(1,\"^v\",f,v);"), "{out}");
    }

    #[test]
    fn a_generator_and_a_function_with_no_parameters_hand_nothing() {
        let out = code("function* f(a) { yield a }\nfunction g() {}\n", "f.js");
        assert!(!out.contains("__vaL&&__vaL(1,"), "{out}");
        assert!(!out.contains("__vaL&&__vaL(2,"), "{out}");
    }

    #[test]
    fn a_module_hands_what_it_declares_and_not_what_it_imports_or_erases() {
        let source = "import y from 'y';\nconst { a } = y, b = 1;\nexport function F() {}\nexport default class C {}\nclass D {}\ndeclare const z: number;\nenum E { A }\nexport type T = 1;\nfunction o(x: string): void;\nfunction o(x) {}\n";
        let out = code(source, "f.ts");
        assert!(out.ends_with(";__vaL&&__vaL(0,\"a,b,F,C,D,o\",a,b,F,C,D,o);__vaE();\n"), "{out}");
    }

    #[test]
    fn a_named_function_hands_back_what_its_own_return_and_throw_give() {
        let source = "class Router { add(p) { if (!p) throw new Error(p); return p.length } }\nfunction f(a) { return a, 1 }\nfunction g(a) { return async () => { return await a } }\n";
        let out = code(source, "f.js");
        // The tap answers with the value it was handed; with no story `__vaT` does, so the value is computed once.
        assert!(out.contains("throw (__vaL||__vaT)(1,\"!Router/add\",new Error(p));"), "{out}");
        assert!(out.contains("return (__vaL||__vaT)(1,\"<Router/add\",p.length) }"), "{out}");
        assert!(out.contains("return (__vaL||__vaT)(5,\"<f\",(a, 1)) }"), "{out}");
        // A nested function's return is its own, and one with no name hands nothing back.
        assert!(out.contains("return (__vaL||__vaT)(6,\"<g\",async () =>"), "{out}");
        assert!(!out.contains("anon#0"), "{out}");
        // A callback is named by where it is written, and hands back under that name.
        let out = code("function f(xs) { return xs.map((x) => { return x * 2 }) }\n", "f.js");
        assert!(out.contains("return (__vaL||__vaT)(2,\"<f/map.arg0\",x * 2) }"), "{out}");
        // A function with no name, a generator and a bare `return` hand nothing back.
        for source in ["(function () { return 1 })();\n", "function* f() { return 1 }\n", "function f() { return }\n"] {
            assert!(!code(source, "f.js").contains("__vaT)("), "{source}");
        }
    }

    #[test]
    fn a_module_that_declares_nothing_hands_nothing() {
        let out = code("import y from 'y';\ny();\n", "f.js");
        assert!(!out.contains("__vaL&&"), "{out}");
    }
}
