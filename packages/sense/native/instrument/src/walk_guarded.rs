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
//! a path is told to each reader, which reads a test of the local's value as one
//! of the path.
//!
//! A value no parameter holds is read where a guard reads it ([`reads`]): a
//! local the function declares, however often it is written, or a call, or an
//! `await` of one. The walk wraps that subject in a pass-through the tap notes
//! under the local's name or the callee's, and the guard's line, and the reader
//! names the guard by the same key. A member read of such a local is a guard
//! too, unless another guard of the function tests the same local, and one
//! of the object an assignment, a `delete` or an update writes is none. A
//! member read of what a call returned is a chain's next link, never a guard,
//! and a local that holds a parameter's path is that path, never passed through.

use oxc_ast::ast::*;
use oxc_ast_visit::{walk, Visit};
use oxc_span::GetSpan;
use oxc_syntax::operator::{BinaryOperator, LogicalOperator, UnaryOperator};
use oxc_syntax::scope::ScopeFlags;

/// What of an expression a test reads.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Subject {
    Value,
    Typeof,
    Length,
    /// One level below it, as the story note spells it: `.constructor`, `[1]`.
    Path(String),
}

impl Subject {
    /// The guard's subject as the Values reader reads it: a path is a value of its own name.
    pub fn kind(&self) -> &'static str {
        match self {
            Subject::Typeof => "typeof",
            Subject::Length => "length",
            Subject::Value | Subject::Path(_) => "value",
        }
    }
}

/// An expression with its parentheses and TypeScript's assertions taken off.
pub fn bare<'e, 'a>(expression: &'e Expression<'a>) -> &'e Expression<'a> {
    match expression.get_inner_expression() {
        Expression::TSNonNullExpression(it) => bare(&it.expression),
        other => other,
    }
}

/// The method a call names and the object it is called on, when the callee spells the
/// name: `xs.reverse()` and `xs['reverse']()` alike.
pub fn method_of<'e, 'a>(callee: &'e Expression<'a>) -> Option<(&'e Expression<'a>, &'e str)> {
    match bare(callee) {
        Expression::StaticMemberExpression(it) => Some((&it.object, it.property.name.as_str())),
        Expression::ComputedMemberExpression(it) => match &it.expression {
            Expression::StringLiteral(name) => Some((&it.object, name.value.as_str()?)),
            _ => None,
        },
        _ => None,
    }
}

/// A member one level below its object, as the note spells it, with the object:
/// `.name` for a property named in the text, `[n]` for a whole-number index, and
/// nothing for `.length`, which is a subject of its own, or a computed key.
pub fn member_path<'e, 'a>(member: &'e MemberExpression<'a>) -> Option<(&'e Expression<'a>, String)> {
    match member {
        MemberExpression::StaticMemberExpression(it) if it.property.name != "length" => Some((&it.object, format!(".{}", it.property.name))),
        MemberExpression::ComputedMemberExpression(it) => match bare(&it.expression) {
            Expression::NumericLiteral(index) if index.value >= 0.0 && index.value.fract() == 0.0 && index.value < 4_294_967_295.0 => {
                Some((&it.object, format!("[{}]", index.value as u64)))
            }
            _ => None,
        },
        _ => None,
    }
}

/// [`member_path`] of an expression that is a member.
pub fn path_of<'e, 'a>(expression: &'e Expression<'a>) -> Option<(&'e Expression<'a>, String)> {
    bare(expression).as_member_expression().and_then(member_path)
}

/// The expression a test reads, and what of it.
pub fn subject_of<'e, 'a>(expression: &'e Expression<'a>) -> (&'e Expression<'a>, Subject) {
    match bare(expression) {
        Expression::UnaryExpression(it) if it.operator == UnaryOperator::Typeof => (&it.argument, Subject::Typeof),
        Expression::StaticMemberExpression(it) if it.property.name == "length" => (&it.object, Subject::Length),
        other => match path_of(other) {
            Some((object, path)) => (object, Subject::Path(path)),
            None => (other, Subject::Value),
        },
    }
}

/// The call an initializer is, or awaits: `split(value)`, `await split(value)` and `cache?.get(value)` alike.
pub fn call_of<'e, 'a>(init: &'e Expression<'a>) -> Option<&'e CallExpression<'a>> {
    match bare(init) {
        Expression::CallExpression(it) => Some(it),
        Expression::ChainExpression(it) => match &it.expression {
            ChainElement::CallExpression(it) => Some(it),
            _ => None,
        },
        Expression::AwaitExpression(it) => match bare(&it.argument) {
            Expression::AwaitExpression(_) => None,
            argument => call_of(argument),
        },
        _ => None,
    }
}

/// The call a guard's subject is, when the pass-through can wrap it whole: a call, an optional chain that ends in
/// one, or an `await` of either. A call after a `?.` inside a chain is none: wrapped alone, it would step out of the
/// chain's short circuit.
pub fn subject_call<'e, 'a>(subject: &'e Expression<'a>) -> Option<&'e CallExpression<'a>> {
    let call = call_of(subject)?;
    let whole = match bare(subject) {
        Expression::AwaitExpression(it) => bare(&it.argument),
        other => other,
    };
    (matches!(whole, Expression::ChainExpression(_)) || !in_chain(&call.callee)).then_some(call)
}

/// Whether an expression holds an optional link below it, so the call it is the callee of is inside a chain.
fn in_chain(expression: &Expression) -> bool {
    match expression {
        Expression::StaticMemberExpression(it) => it.optional || in_chain(&it.object),
        Expression::ComputedMemberExpression(it) => it.optional || in_chain(&it.object),
        Expression::PrivateFieldExpression(it) => it.optional || in_chain(&it.object),
        Expression::CallExpression(it) => it.optional || in_chain(&it.callee),
        _ => false,
    }
}

/// The name a call's guard site is noted under: its callee's last name, `getQueryData` for
/// `ctx.client.getQueryData(k)`, or `call` for a callee that names none. It holds no `=` and no `,`.
pub fn callee_name(call: &CallExpression) -> String {
    match bare(&call.callee) {
        Expression::Identifier(it) => it.name.to_string(),
        Expression::StaticMemberExpression(it) => it.property.name.to_string(),
        Expression::PrivateFieldExpression(it) => it.field.name.to_string(),
        Expression::Super(_) => "super".to_owned(),
        _ => "call".to_owned(),
    }
}

/// A comparison's operator, and the same comparison read from its other side.
pub fn comparison(operator: BinaryOperator) -> Option<(&'static str, &'static str)> {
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

/// What a reader of guards is told as [`Sites`] walks a program.
pub trait Tests<'a> {
    /// One test: of `object`'s `subject`, as `test` (`truthy`, `nullish`, `compare`, `member`), with a comparison's
    /// operator read with the subject on its left and what it compares with.
    fn tested(&mut self, object: &Expression<'a>, subject: Subject, test: &'static str, operator: Option<&'static str>, with: Option<&Expression<'a>>, at: u32);
    /// A local declared to hold `object`'s `path`, as `const ctor = o.constructor`.
    fn holds(&mut self, _local: &BindingIdentifier<'a>, _object: &Expression<'a>, _path: String) {}
    /// A local a declaration statement, ending at `end`, assigns from `call`, as `const parts = split(value)`.
    fn returns(&mut self, _local: &BindingIdentifier<'a>, _call: &CallExpression<'a>, _end: u32) {}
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
    /// A method that changes an array's length, called on `object`.
    fn mutating_call(&mut self, _object: &Expression<'a>, _length: bool) {}
}

/// The methods that change the length of the array they are called on.
const MUTATING: [&str; 5] = ["push", "pop", "shift", "unshift", "splice"];
/// The methods that move or replace the elements of the array they are called on and keep its length.
const REORDERING: [&str; 4] = ["sort", "reverse", "fill", "copyWithin"];

/// The walk that tells a [`Tests`] where each test is.
pub struct Sites<'t, T>(pub &'t mut T);

impl<'a, T: Tests<'a>> Sites<'_, T> {
    fn condition(&mut self, expression: &Expression<'a>) {
        match bare(expression) {
            Expression::UnaryExpression(it) if it.operator == UnaryOperator::LogicalNot => self.condition(&it.argument),
            Expression::LogicalExpression(it) if it.operator != LogicalOperator::Coalesce => {
                self.condition(&it.left);
                self.condition(&it.right);
            }
            other => {
                let (object, subject) = subject_of(other);
                self.0.tested(object, subject, "truthy", None, None, other.span().start);
            }
        }
    }

    /// `object.…`: a member test of a path, or of a name that may hold one; the reader drops the rest. A member of
    /// what a call returned is a chain's next link, which nobody wrote as a test.
    fn member(&mut self, object: &Expression<'a>, at: u32) {
        let (object, subject) = subject_of(object);
        if matches!(subject, Subject::Path(_)) || (subject == Subject::Value && matches!(bare(object), Expression::Identifier(_))) {
            self.0.tested(object, subject, "member", None, None, at);
        }
    }

    /// `object?.…`: a nullish test of what stands before the `?.`.
    fn optional(&mut self, object: &Expression<'a>, at: u32) {
        let (object, subject) = subject_of(object);
        if subject != Subject::Typeof && subject != Subject::Length {
            self.0.tested(object, subject, "nullish", None, None, at);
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
                        self.0.returns(local, call, declaration.span.end);
                    }
                }
            }
        }
        walk::walk_statements(self, it);
    }

    fn visit_function(&mut self, it: &Function<'a>, flags: ScopeFlags) {
        if it.generator {
            if let Some(body) = &it.body {
                self.0.generator(body.span.start);
            }
        } else {
            self.0.bind(&it.params);
        }
        self.0.entered();
        walk::walk_function(self, it, flags);
        self.0.left();
    }

    fn visit_arrow_function_expression(&mut self, it: &ArrowFunctionExpression<'a>) {
        self.0.bind(&it.params);
        self.0.entered();
        walk::walk_arrow_function_expression(self, it);
        self.0.left();
    }

    fn visit_variable_declarator(&mut self, it: &VariableDeclarator<'a>) {
        for local in it.id.get_binding_identifiers() {
            self.0.declares(local);
        }
        if let (BindingPattern::BindingIdentifier(local), Some(init)) = (&it.id, &it.init) {
            if let Some((object, path)) = path_of(init) {
                self.0.holds(local, object, path);
            }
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
                self.0.writes(member);
            }
        }
        walk::walk_unary_expression(self, it);
    }

    fn visit_logical_expression(&mut self, it: &LogicalExpression<'a>) {
        if it.operator == LogicalOperator::Coalesce {
            let (object, subject) = subject_of(&it.left);
            self.0.tested(object, subject, "nullish", None, None, it.left.span().start);
        } else {
            self.condition(&it.left);
        }
        walk::walk_logical_expression(self, it);
    }

    fn visit_binary_expression(&mut self, it: &BinaryExpression<'a>) {
        if let Some((left, right)) = comparison(it.operator) {
            let (object, subject) = subject_of(&it.left);
            self.0.tested(object, subject, "compare", Some(left), Some(&it.right), it.span.start);
            let (object, subject) = subject_of(&it.right);
            self.0.tested(object, subject, "compare", Some(right), Some(&it.left), it.span.start);
        }
        walk::walk_binary_expression(self, it);
    }

    fn visit_simple_assignment_target(&mut self, it: &SimpleAssignmentTarget<'a>) {
        if let Some(member) = it.as_member_expression() {
            self.0.writes(member);
        }
        walk::walk_simple_assignment_target(self, it);
    }

    fn visit_call_expression(&mut self, it: &CallExpression<'a>) {
        if it.optional {
            self.optional(&it.callee, it.span.start);
        }
        if let Some((object, method)) = method_of(&it.callee) {
            if MUTATING.contains(&method) || REORDERING.contains(&method) {
                self.0.mutating_call(object, MUTATING.contains(&method));
            }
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
    let mut sites = Sites(&mut found);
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

/// The subjects of a function's own guards that no parameter holds, each to pass through the tap where the guard
/// reads it: its span, and the name the tap notes it under — a local's own, or a call's [`callee_name`] — in the
/// order the text reads them, each once. A local is one the function's own statements declare, by name, as the tap
/// notes it, so a shadow names one more, which is a note nobody reads; one the parameters name is a parameter's. A
/// guard of a nested function is that function's. A member read is kept only of a subject no other guard reads.
pub fn reads<'a>(params: &FormalParameters<'a>, body: Option<&FunctionBody<'a>>, expression: Option<&Expression<'a>>) -> Vec<(u32, u32, String)> {
    let mut found = Reads { depth: 0, params: crate::walk::capture::parameters(params), declared: Vec::new(), holding: Vec::new(), targets: Vec::new(), out: Vec::new() };
    let mut sites = Sites(&mut found);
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
            _ => {
                if let Some(call) = subject_call(object) {
                    self.out.push((span.start, span.end, callee_name(call), member, false));
                }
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

/// Whether an expression is a literal a guard compares with: a number, a
/// string, a template with no expression, a boolean, `null` or `undefined`.
pub fn literal(expression: &Expression) -> bool {
    match bare(expression) {
        Expression::NumericLiteral(_) | Expression::StringLiteral(_) | Expression::BooleanLiteral(_) | Expression::NullLiteral(_) => true,
        Expression::UnaryExpression(it) if it.operator == UnaryOperator::UnaryNegation => matches!(bare(&it.argument), Expression::NumericLiteral(_)),
        Expression::TemplateLiteral(it) => it.expressions.is_empty(),
        Expression::Identifier(it) => it.name == "undefined",
        _ => false,
    }
}
