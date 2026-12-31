//! Where a function tests what it was handed, and what of it: the one reading
//! of a guard's place that both its readers share. The story tap's dormant
//! call names the paths a function's guards test, so a story notes what each
//! held (`walk_capture.rs`); the addon's guard reader (`region_guards.rs`)
//! lays the same guards beside what the stories noted. Each resolves which
//! expression is a parameter its own way: the reader by oxc's scope, the walk
//! by the function's own parameter names. Where an inner declaration shadows
//! a parameter or a local that holds a path, the two disagree: the walk can
//! name a path the reader drops, which is a note nobody reads, or miss one the
//! reader keeps, which the reader sees as a case that noted the parameter and
//! not the path, and so names no class there as not handed.
//!
//! A test is a condition's truthiness — of `if`, `while`, `do`, `for`, `?:`,
//! `!`, `&&` and `||` — a comparison with what the resolver takes for a
//! literal, or `??` and `?.` — or a member read of a path, which throws on
//! `undefined` and `null` as `?.` steps past them. What it tests is a value,
//! its `typeof`, its `.length`, or a path one level below it: a property named
//! in the text, or an element at a whole-number index. A local declared to hold
//! a path, by a read of it or a destructuring, is told to each reader, which
//! reads a test of the local's value as one of the path; a destructuring's
//! default is told as a test of the path for `undefined`.
//!
//! A value no parameter holds is read where a guard reads it: [`super::reads`]
//! decides which, by scope, and under what key, for the walk and the reader both.

use std::collections::HashSet;

use oxc_ast::ast::*;
use oxc_ast_visit::{walk, Visit};
use oxc_span::GetSpan;
use oxc_syntax::operator::UnaryOperator;
use oxc_syntax::scope::ScopeFlags;

#[path = "walk_guarded_subject.rs"]
mod subject;
// `member_path` is the addon's, through `native`.
#[cfg_attr(not(feature = "addon"), allow(unused_imports))]
pub use subject::{bare, call_of, callee_name, choice_of, comparison, in_chain, literal, member_path, method_of, path_of, subject_call, subject_of, Subject};
use subject::{property_path, Choice};

/// Each local an object pattern binds one level below what it destructures, with that path as [`member_path`] spells
/// it, and where its default starts: `{ a: b = d }` binds `b` at `.a`. A rest, a computed key, a `length` and a
/// pattern nested deeper bind none, and so does an array pattern, which reads an iterator rather than `[0]`.
fn destructured<'p, 'a>(pattern: &'p BindingPattern<'a>) -> Vec<(&'p BindingIdentifier<'a>, String, Option<u32>)> {
    fn one<'p, 'a>(value: &'p BindingPattern<'a>) -> Option<(&'p BindingIdentifier<'a>, Option<u32>)> {
        match value {
            BindingPattern::BindingIdentifier(local) => Some((local, None)),
            BindingPattern::AssignmentPattern(it) => match &it.left {
                BindingPattern::BindingIdentifier(local) => Some((local, Some(it.span.start))),
                _ => None,
            },
            _ => None,
        }
    }
    match pattern {
        BindingPattern::ObjectPattern(it) => it.properties.iter()
            .filter_map(|property| match &property.key {
                PropertyKey::StaticIdentifier(key) if !property.computed => {
                    property_path(&key.name).and_then(|path| one(&property.value).map(|(local, default)| (local, path, default)))
                }
                _ => None,
            })
            .collect(),
        _ => Vec::new(),
    }
}

/// What a reader of guards is told as [`Sites`] walks a program.
pub trait Tests<'a> {
    /// One test: of `object`'s `subject`, as `test` (`truthy`, `nullish`, `compare`, `member`), with a comparison's
    /// operator read with the subject on its left and what it compares with.
    fn tested(&mut self, object: &Expression<'a>, subject: Subject, test: &'static str, operator: Option<&'static str>, with: Option<&Expression<'a>>, at: u32);
    /// A local declared to hold `object`'s `path`, as `const ctor = o.constructor`.
    fn holds(&mut self, _local: &BindingIdentifier<'a>, _object: &Expression<'a>, _path: String) {}
    /// A destructuring default of `object`'s `path`, starting at `at`: a test of it `=== undefined`.
    fn defaults(&mut self, _object: &Expression<'a>, _path: String, _at: u32) {}
    /// A local a declaration statement, ending at `end`, assigns from `call`, as `const parts = split(value)`.
    fn returns(&mut self, _local: &BindingIdentifier<'a>, _call: &CallExpression<'a>, _end: u32) {}
    /// A `||` or `&&` used for its value, not as a condition, picks `object` by its truth and may hand it on, as
    /// `return first(v) || []` does: a test of more than the truth a condition reads.
    fn picks(&mut self, _object: &Expression<'a>, _at: u32) {}
    /// `object`'s `member`, starting at `at`, that the right of an `operator`, `||` or `??`, stands in for.
    fn falls_back(&mut self, _object: &Expression<'a>, _member: &str, _operator: &'static str, _at: u32) {}
    /// A local a variable declaration binds, however destructured.
    fn declares(&mut self, _local: &BindingIdentifier<'a>) {}
    /// A function's parameter list, unless it is a generator's.
    fn bind(&mut self, _params: &FormalParameters<'a>) {}
    /// Where a generator's body starts.
    fn generator(&mut self, _body_at: u32) {}
    /// A function, generator or not, entered.
    fn entered(&mut self) {}
    /// The function last entered, left.
    fn left(&mut self) {}
    /// A member written, deleted or updated.
    fn writes(&mut self, _member: &MemberExpression<'a>) {}
    /// The method a call names, called on `object`, whatever it does; `at` is where the text that names it ends.
    fn calls(&mut self, _object: &Expression<'a>, _method: &str, _at: u32) {}
    /// What a `new` constructs, or a decorator: a member read there is the callee's, which nothing may stand in for,
    /// since `new f().C` and `@f().d` read another member than `new o.C` and `@o.d`.
    fn constructs(&mut self, _callee: (u32, u32)) {}
}

/// The methods that change the length of the array they are called on.
pub const MUTATING: [&str; 5] = ["push", "pop", "shift", "unshift", "splice"];
/// The methods that move or replace the elements of the array they are called on and keep its length.
pub const REORDERING: [&str; 4] = ["sort", "reverse", "fill", "copyWithin"];

/// The walk that tells a [`Tests`] where each test is.
pub struct Sites<'t, T> {
    tests: &'t mut T,
    /// Each `||` and `&&` a condition reads, by span: its operands are conditions too, not values it hands on.
    conditions: HashSet<(u32, u32)>,
}

impl<'t, 'a, T: Tests<'a>> Sites<'t, T> {
    pub fn new(tests: &'t mut T) -> Self {
        Sites { tests, conditions: HashSet::new() }
    }

    fn condition(&mut self, expression: &Expression<'a>) {
        match bare(expression) {
            Expression::UnaryExpression(it) if it.operator == UnaryOperator::LogicalNot => self.condition(&it.argument),
            Expression::LogicalExpression(it) if choice_of(it).test == "truthy" => {
                self.conditions.insert((it.span.start, it.span.end));
                self.condition(&it.left);
                self.condition(&it.right);
            }
            other => {
                let (object, subject) = subject_of(other);
                self.tests.tested(object, subject, "truthy", None, None, other.span().start);
            }
        }
    }

    /// The members the right of `operator` stands in for: `b.y` of `a && b.y`, and both of `a.x || b.y`, which the walk
    /// takes for a condition once it is the left of another choice.
    fn stood_in(&mut self, left: &Expression<'a>, operator: &'static str) {
        if let Expression::LogicalExpression(it) = bare(left) {
            if it.operator == LogicalOperator::Or {
                self.stood_in(&it.left, it.operator.as_str());
            }
            return self.stood_in(&it.right, operator);
        }
        let Some(member) = bare(left).get_member_expr() else { return };
        let Some(name) = member.static_property_name() else { return };
        if let Some(name) = name.as_str() {
            self.tests.falls_back(member.object(), name, operator, left.span().start);
        }
    }

    /// The left of a `||` or `&&` whose value is handed on: each operand a chain of them can give is picked, so in
    /// `a() || b() || []` both calls are.
    fn pick(&mut self, expression: &Expression<'a>) {
        match bare(expression) {
            Expression::LogicalExpression(it) if choice_of(it).test == "truthy" => {
                self.pick(&it.left);
                self.pick(&it.right);
            }
            other => {
                let (object, subject) = subject_of(other);
                if subject == Subject::Value {
                    self.tests.picks(object, other.span().start);
                }
            }
        }
    }

    /// `object.…`: a member test of a path, or of a name that may hold one; the reader drops the rest. A member of
    /// what a call returned is a chain's next link, which nobody wrote as a test.
    fn member(&mut self, object: &Expression<'a>, at: u32) {
        let (object, subject) = subject_of(object);
        if matches!(subject, Subject::Path(_)) || (subject == Subject::Value && matches!(bare(object), Expression::Identifier(_))) {
            self.tests.tested(object, subject, "member", None, None, at);
        }
    }

    /// `object?.…`: a nullish test of what stands before the `?.`.
    fn optional(&mut self, object: &Expression<'a>, at: u32) {
        let (object, subject) = subject_of(object);
        if subject != Subject::Typeof && subject != Subject::Length {
            self.tests.tested(object, subject, "nullish", None, None, at);
        }
    }
}

impl<'a, T: Tests<'a>> Visit<'a> for Sites<'_, T> {
    /// A declaration in a list of statements, not a loop's head, which the tap can note after.
    fn visit_statements(&mut self, it: &oxc_allocator::Vec<'a, Statement<'a>>) {
        for statement in it {
            if let Statement::VariableDeclaration(declaration) = statement {
                for declarator in &declaration.declarations {
                    if let (BindingPattern::BindingIdentifier(local), Some(call)) = (&declarator.id, declarator.init.as_ref().and_then(call_of)) {
                        self.tests.returns(local, call, declaration.span.end);
                    }
                }
            }
        }
        walk::walk_statements(self, it);
    }

    fn visit_function(&mut self, it: &Function<'a>, flags: ScopeFlags) {
        if it.generator {
            if let Some(body) = &it.body {
                self.tests.generator(body.span.start);
            }
        } else {
            self.tests.bind(&it.params);
        }
        self.tests.entered();
        walk::walk_function(self, it, flags);
        self.tests.left();
    }

    fn visit_arrow_function_expression(&mut self, it: &ArrowFunctionExpression<'a>) {
        self.tests.bind(&it.params);
        self.tests.entered();
        walk::walk_arrow_function_expression(self, it);
        self.tests.left();
    }

    /// A class field's initializer runs as each instance is made, or as the class is: no guard of the function the
    /// class stands in.
    fn visit_property_definition(&mut self, it: &PropertyDefinition<'a>) {
        self.tests.entered();
        walk::walk_property_definition(self, it);
        self.tests.left();
    }

    fn visit_accessor_property(&mut self, it: &AccessorProperty<'a>) {
        self.tests.entered();
        walk::walk_accessor_property(self, it);
        self.tests.left();
    }

    fn visit_new_expression(&mut self, it: &NewExpression<'a>) {
        let callee = it.callee.span();
        self.tests.constructs((callee.start, callee.end));
        walk::walk_new_expression(self, it);
    }

    fn visit_decorator(&mut self, it: &Decorator<'a>) {
        let expression = it.expression.span();
        self.tests.constructs((expression.start, expression.end));
        walk::walk_decorator(self, it);
    }

    fn visit_variable_declarator(&mut self, it: &VariableDeclarator<'a>) {
        for local in it.id.get_binding_identifiers() {
            self.tests.declares(local);
        }
        match (&it.id, &it.init) {
            (BindingPattern::BindingIdentifier(local), Some(init)) => {
                if let Some((object, path)) = path_of(init) {
                    self.tests.holds(local, object, path);
                }
            }
            // `const { a: b = d } = o` declares `b` to hold `o.a`, as `const b = o.a` does, and its default compares `o.a`
            // with `undefined`.
            (pattern, Some(init)) if matches!(bare(init), Expression::Identifier(_)) => {
                for (local, path, default) in destructured(pattern) {
                    if let Some(at) = default {
                        self.tests.defaults(init, path.clone(), at);
                    }
                    self.tests.holds(local, init, path);
                }
            }
            _ => {}
        }
        walk::walk_variable_declarator(self, it);
    }

    fn visit_if_statement(&mut self, it: &IfStatement<'a>) {
        self.condition(&it.test);
        walk::walk_if_statement(self, it);
    }

    fn visit_while_statement(&mut self, it: &WhileStatement<'a>) {
        self.condition(&it.test);
        walk::walk_while_statement(self, it);
    }

    fn visit_do_while_statement(&mut self, it: &DoWhileStatement<'a>) {
        self.condition(&it.test);
        walk::walk_do_while_statement(self, it);
    }

    fn visit_for_statement(&mut self, it: &ForStatement<'a>) {
        if let Some(test) = &it.test {
            self.condition(test);
        }
        walk::walk_for_statement(self, it);
    }

    fn visit_conditional_expression(&mut self, it: &ConditionalExpression<'a>) {
        self.condition(&it.test);
        walk::walk_conditional_expression(self, it);
    }

    fn visit_unary_expression(&mut self, it: &UnaryExpression<'a>) {
        if it.operator == UnaryOperator::LogicalNot {
            self.condition(&it.argument);
        }
        if it.operator == UnaryOperator::Delete {
            if let Some(member) = bare(&it.argument).as_member_expression() {
                self.tests.writes(member);
            }
        }
        walk::walk_unary_expression(self, it);
    }

    fn visit_logical_expression(&mut self, it: &LogicalExpression<'a>) {
        let Choice { test, fallback, left, .. } = choice_of(it);
        let handed_on = !self.conditions.contains(&(it.span.start, it.span.end));
        if test == "nullish" {
            let (object, subject) = subject_of(left);
            self.tests.tested(object, subject, test, None, None, left.span().start);
        } else {
            self.condition(left);
            if handed_on {
                self.pick(left);
            }
        }
        if fallback && handed_on {
            self.stood_in(left, it.operator.as_str());
        }
        walk::walk_logical_expression(self, it);
    }

    fn visit_binary_expression(&mut self, it: &BinaryExpression<'a>) {
        if let Some((left, right)) = comparison(it.operator) {
            let (object, subject) = subject_of(&it.left);
            self.tests.tested(object, subject, "compare", Some(left), Some(&it.right), it.span.start);
            let (object, subject) = subject_of(&it.right);
            self.tests.tested(object, subject, "compare", Some(right), Some(&it.left), it.span.start);
        }
        walk::walk_binary_expression(self, it);
    }

    fn visit_simple_assignment_target(&mut self, it: &SimpleAssignmentTarget<'a>) {
        // `(o.p as T) = v` writes `o.p` too.
        if let Some(member) = it.as_member_expression().or_else(|| bare(it.get_expression()?).as_member_expression()) {
            self.tests.writes(member);
        }
        walk::walk_simple_assignment_target(self, it);
    }

    fn visit_call_expression(&mut self, it: &CallExpression<'a>) {
        if it.optional {
            self.optional(&it.callee, it.span.start);
        }
        if let Some((object, method)) = method_of(&it.callee) {
            self.tests.calls(object, method, it.callee.span().end);
        }
        walk::walk_call_expression(self, it);
    }

    fn visit_static_member_expression(&mut self, it: &StaticMemberExpression<'a>) {
        if it.optional {
            self.optional(&it.object, it.span.start);
        } else {
            self.member(&it.object, it.span.start);
        }
        walk::walk_static_member_expression(self, it);
    }

    fn visit_computed_member_expression(&mut self, it: &ComputedMemberExpression<'a>) {
        if it.optional {
            self.optional(&it.object, it.span.start);
        } else {
            self.member(&it.object, it.span.start);
        }
        walk::walk_computed_member_expression(self, it);
    }
}
