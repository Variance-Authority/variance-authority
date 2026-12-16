//! Where a module hands a name it declares on as a value: the lines that give
//! the function itself to other code, or keep it where other code reads it.
//! What is called from there is called under another name, so no reader of
//! names counts it.
//!
//! An argument, a value written to a property, an element of an array and a
//! value of an object, a class field or a JSX attribute hand it on. A call, a
//! tag, a `typeof`, a comparison, a spread, an export and a type do not; nor
//! does what keeps it in the file under another name, a variable, a default
//! or a returned value, which is not followed.

// compass: variance-authority.reach.relations

use std::collections::BTreeSet;

use oxc_allocator::Allocator;
use oxc_ast::ast::*;
use oxc_ast::AstKind;
use oxc_ast_visit::{walk, Visit};
use oxc_parser::Parser;
use oxc_semantic::{Semantic, SemanticBuilder};
use oxc_syntax::symbol::SymbolId;

use crate::read::{dialect, Lines};

/// Each line of `source` that hands on the top-level declaration it calls one
/// of `names`; none of a declaration no call can go through, and `None` when
/// the source does not parse.
pub(crate) fn handed_on(file: &str, source: &str, names: &[String]) -> Option<BTreeSet<u32>> {
    let allocator = Allocator::default();
    let parsed = Parser::new(&allocator, source, dialect(file)?).parse();
    if parsed.fatal_error { return None }
    let semantic = SemanticBuilder::new().with_build_nodes(true).build(&parsed.program).semantic;
    let root = semantic.scoping().get_bindings(semantic.scoping().root_scope_id());
    let declared = root.iter().filter(|(name, symbol)| names.iter().any(|one| one == name.as_str()) && callable(&semantic, **symbol)).map(|(_, symbol)| *symbol).collect();
    let mut handing = Handing { semantic: &semantic, declared, lines: Lines::new(source), found: BTreeSet::new() };
    handing.visit_program(&parsed.program);
    Some(handing.found)
}

/// Whether a call may go through the value of `symbol`: not through an enum, nor a constant written as a primitive.
fn callable(semantic: &Semantic<'_>, symbol: SymbolId) -> bool {
    match semantic.symbol_declaration(symbol).kind() {
        AstKind::TSEnumDeclaration(_) => false,
        AstKind::VariableDeclarator(it) => !it.init.as_ref().map(Expression::get_inner_expression).is_some_and(|value| {
            value.is_literal() || matches!(value, Expression::TemplateLiteral(_) | Expression::UnaryExpression(_) | Expression::BinaryExpression(_))
        }),
        _ => true,
    }
}

struct Handing<'s, 'a> {
    semantic: &'s Semantic<'a>,
    declared: Vec<SymbolId>,
    lines: Lines,
    found: BTreeSet<u32>,
}

impl Handing<'_, '_> {
    /// The declaration where `value` is it, or may be: a branch of a conditional, a side of `??` or `||`, the right of `&&`.
    fn hand(&mut self, value: &Expression<'_>) {
        match value.get_inner_expression() {
            Expression::Identifier(it) => {
                let symbol = it.reference_id.get().and_then(|at| self.semantic.scoping().get_reference(at).symbol_id());
                if symbol.is_some_and(|symbol| self.declared.contains(&symbol)) { self.found.insert(self.lines.at(it.span.start)); }
            }
            Expression::ConditionalExpression(it) => {
                self.hand(&it.consequent);
                self.hand(&it.alternate);
            }
            Expression::LogicalExpression(it) => {
                if it.operator != LogicalOperator::And { self.hand(&it.left) }
                self.hand(&it.right);
            }
            _ => {}
        }
    }

    fn arguments(&mut self, arguments: &[Argument<'_>]) {
        for value in arguments.iter().filter_map(Argument::as_expression) { self.hand(value) }
    }
}

impl<'a> Visit<'a> for Handing<'_, '_> {
    fn visit_call_expression(&mut self, it: &CallExpression<'a>) {
        self.arguments(&it.arguments);
        walk::walk_call_expression(self, it);
    }

    fn visit_new_expression(&mut self, it: &NewExpression<'a>) {
        self.arguments(&it.arguments);
        walk::walk_new_expression(self, it);
    }

    fn visit_assignment_expression(&mut self, it: &AssignmentExpression<'a>) {
        if it.left.is_member_expression() { self.hand(&it.right) }
        walk::walk_assignment_expression(self, it);
    }

    fn visit_array_expression(&mut self, it: &ArrayExpression<'a>) {
        for value in it.elements.iter().filter_map(ArrayExpressionElement::as_expression) { self.hand(value) }
        walk::walk_array_expression(self, it);
    }

    fn visit_object_property(&mut self, it: &ObjectProperty<'a>) {
        self.hand(&it.value);
        walk::walk_object_property(self, it);
    }

    fn visit_property_definition(&mut self, it: &PropertyDefinition<'a>) {
        if let Some(value) = &it.value { self.hand(value) }
        walk::walk_property_definition(self, it);
    }

    fn visit_jsx_attribute(&mut self, it: &JSXAttribute<'a>) {
        if let Some(JSXAttributeValue::ExpressionContainer(held)) = &it.value {
            if let Some(value) = held.expression.as_expression() { self.hand(value) }
        }
        walk::walk_jsx_attribute(self, it);
    }
}

#[cfg(test)]
mod tests {
    use super::handed_on;

    const DECLARED: &str = "export function greet() {}\n";

    /// Whether one line, after the declaration, hands `greet` on.
    fn hands(line: &str) -> bool {
        let found = handed_on("a.tsx", &format!("{DECLARED}{line}\n"), &["greet".to_owned()]).expect("the source parses");
        assert!(found.iter().all(|at| *at == 2), "{line}: {found:?}");
        !found.is_empty()
    }

    #[test]
    fn a_value_given_to_other_code_is_handed_on() {
        for line in [
            "register(greet);", "new Registry('a', greet);", "registry.push(greet);", "addon?.use(greet as Handler);", "use((greet)!);",
            "realm.greet = greet;", "realm[KEY] ??= greet;", "class Own { #on; static { Own.#on = greet } }",
            "const all = [...before, greet];", "const table = { run: greet };", "const table = { greet };",
            "use(on ? greet : other);", "use(mine ?? greet);", "use(on && greet);", "class Own { run = greet }",
            "const view = <Button onClick={greet} />;",
        ] {
            assert!(hands(line), "{line}");
        }
    }

    #[test]
    fn a_use_that_gives_no_other_code_the_value_is_not() {
        for line in [
            "greet();", "new greet();", "use(greet());", "use(greet.name);", "const view = <greet.Part />;", "use(typeof greet);", "type Of = typeof greet;",
            "use<typeof greet>(1);", "use(greet === other);", "use(`${greet}`);", "use(...greet);", "const all = { ...greet };", "const all = { [greet]: 1 };",
            "use(greet && other);", "export { greet as hello };", "export default greet;", "const held = greet;", "let held; held = greet;",
            "const run = (on = greet) => on();", "const give = () => greet;", "const own = (greet) => use(greet);",
        ] {
            assert!(!hands(line), "{line}");
        }
    }

    #[test]
    fn a_constant_no_call_goes_through_is_not() {
        let handed = |declared: &str| !handed_on("a.ts", &format!("{declared}\nuse(greet);\n"), &["greet".to_owned()]).expect("the source parses").is_empty();
        for constant in ["const greet = 3;", "const greet = 'a' as const;", "const greet = -1;", "const greet = 60 * 1000;", "const greet = `a${b}`;", "enum greet { A }"] {
            assert!(!handed(constant), "{constant}");
        }
        for value in ["const greet = () => 1;", "const greet = memo(run);", "const greet = { run() {} };", "class greet {}", "let greet;"] {
            assert!(handed(value), "{value}");
        }
    }
}
