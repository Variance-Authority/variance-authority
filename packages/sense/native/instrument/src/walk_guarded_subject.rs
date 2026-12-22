//! What a guard reads of an expression: the expression itself, its `typeof`,
//! its `.length` or a path one level below it, and the calls and literals a
//! guard is spelled with. `walk_guarded.rs` walks a program by these.

use oxc_ast::ast::*;
use oxc_syntax::operator::{BinaryOperator, LogicalOperator, UnaryOperator};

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

/// A property one level down, as the note spells it: `.name`, and nothing for `length`, which is a subject of its own.
pub fn property_path(name: &str) -> Option<String> {
    (name != "length").then(|| format!(".{name}"))
}

/// A member one level below its object, as the note spells it, with the object:
/// `.name` for a property named in the text, `[n]` for a whole-number index, and
/// nothing for `.length`, which is a subject of its own, or a computed key.
pub fn member_path<'e, 'a>(member: &'e MemberExpression<'a>) -> Option<(&'e Expression<'a>, String)> {
    match member {
        MemberExpression::StaticMemberExpression(it) => property_path(&it.property.name).map(|path| (&it.object, path)),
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

/// What a `||`, `&&` or `??` chooses between, and by what of its left.
pub struct Choice<'e, 'a> {
    /// The guard its left stands before: `truthy` or `nullish`.
    pub test: &'static str,
    /// Whether the right stands in for a left that fails the test, as a default does.
    pub fallback: bool,
    pub left: &'e Expression<'a>,
    pub right: &'e Expression<'a>,
}

/// The choice a `||`, `&&` or `??` makes.
pub fn choice_of<'e, 'a>(it: &'e LogicalExpression<'a>) -> Choice<'e, 'a> {
    let (test, fallback) = match it.operator {
        LogicalOperator::Or => ("truthy", true),
        LogicalOperator::And => ("truthy", false),
        LogicalOperator::Coalesce => ("nullish", true),
    };
    Choice { test, fallback, left: &it.left, right: &it.right }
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
