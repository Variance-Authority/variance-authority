//! Where a JavaScript file reads a name off a value, or passes it as a string,
//! whatever the value is: the lines a name alone can give.
//!
//! [`help_member_uses`](super::help_member_uses) reads the uses whose type the
//! source writes; this reads the rest, which belong to no declaration the
//! source names. A write, a type, a comment and a test's title are no read.

// compass: variance-authority.reach.relations

use std::collections::{BTreeMap, BTreeSet};

use oxc_allocator::Allocator;
use oxc_ast::ast::*;
use oxc_ast_visit::{walk, Visit};
use oxc_parser::Parser;
use oxc_span::{GetSpan, Span};

use crate::read::{dialect, Lines};

/// What one line does with the name.
#[derive(Default)]
pub(crate) struct NameLine<'s> {
    /// Each value the line reads the name off, as the source writes it.
    pub(crate) off: BTreeSet<&'s str>,
    /// Whether the line passes the name as a string.
    pub(crate) passed: bool,
}

/// Each line of `source` that reads `name` off a value or passes it as a
/// string; none when the source does not parse.
pub(crate) fn name_reads<'s>(file: &str, source: &'s str, name: &str) -> Option<BTreeMap<u32, NameLine<'s>>> {
    let allocator = Allocator::default();
    let parsed = Parser::new(&allocator, source, dialect(file)?).parse();
    if parsed.fatal_error { return None }
    let mut reads = Reads { name, source, lines: Lines::new(source), found: BTreeMap::new() };
    reads.visit_program(&parsed.program);
    Some(reads.found)
}

struct Reads<'s, 'n> {
    name: &'n str,
    source: &'s str,
    lines: Lines,
    found: BTreeMap<u32, NameLine<'s>>,
}

impl<'s> Reads<'s, '_> {
    fn line(&mut self, at: Span) -> &mut NameLine<'s> {
        self.found.entry(self.lines.at(at.start)).or_default()
    }

    // `this` in a class is the class's own value, never another one.
    fn read(&mut self, at: Span, object: &Expression<'_>) {
        if matches!(object, Expression::ThisExpression(_)) { return }
        let off = &self.source[object.span().start as usize..object.span().end as usize];
        self.line(at).off.insert(off);
    }

    /// Whether an expression is the name as a string, however it is quoted and
    /// whatever type is written on it.
    fn spells(&self, expression: &Expression<'_>) -> bool {
        match expression.get_inner_expression() {
            Expression::StringLiteral(text) => text.value == self.name,
            Expression::TemplateLiteral(text) => text.single_quasi().is_some_and(|text| text == self.name),
            _ => false,
        }
    }

    fn passed(&mut self, arguments: &[Argument<'_>]) {
        for argument in arguments.iter().filter_map(Argument::as_expression) {
            if self.spells(argument) { self.line(argument.span()).passed = true }
        }
    }
}

impl<'a> Visit<'a> for Reads<'_, '_> {
    fn visit_call_expression(&mut self, it: &CallExpression<'a>) {
        if !titles(&it.callee) { self.passed(&it.arguments) }
        walk::walk_call_expression(self, it);
    }

    fn visit_new_expression(&mut self, it: &NewExpression<'a>) {
        self.passed(&it.arguments);
        walk::walk_new_expression(self, it);
    }

    fn visit_static_member_expression(&mut self, it: &StaticMemberExpression<'a>) {
        if it.property.name == self.name { self.read(it.property.span, &it.object) }
        walk::walk_static_member_expression(self, it);
    }

    fn visit_computed_member_expression(&mut self, it: &ComputedMemberExpression<'a>) {
        if self.spells(&it.expression) { self.read(it.expression.span(), &it.object) }
        walk::walk_computed_member_expression(self, it);
    }

    // `addon.name = fake` gives the member a value and reads none; what it is written on is read.
    fn visit_simple_assignment_target(&mut self, it: &SimpleAssignmentTarget<'a>) {
        match it {
            SimpleAssignmentTarget::StaticMemberExpression(member) => self.visit_expression(&member.object),
            SimpleAssignmentTarget::ComputedMemberExpression(member) => {
                self.visit_expression(&member.object);
                self.visit_expression(&member.expression);
            }
            _ => walk::walk_simple_assignment_target(self, it),
        }
    }
}

/// Whether a call names a test: `it('…')`, `describe.only('…')`, whose string
/// is a title. Journeys keeps a list of its own (`journeys_roots.rs`): a name
/// added there changes which functions it records as registered.
fn titles(callee: &Expression<'_>) -> bool {
    match callee {
        Expression::Identifier(name) => matches!(name.name.as_str(), "describe" | "it" | "test" | "suite" | "bench"),
        Expression::StaticMemberExpression(member) => titles(&member.object),
        Expression::CallExpression(call) => titles(&call.callee),
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use super::name_reads;

    /// Each line, the values it reads `start` off, and whether it passes it.
    fn found(source: &str) -> Vec<(u32, Vec<&str>, bool)> {
        name_reads("a.ts", source, "start").expect("the source parses").into_iter()
            .map(|(line, on)| (line, on.off.into_iter().collect(), on.passed)).collect()
    }

    #[test]
    fn finds_a_read_and_a_passed_string() {
        let source = "addon.start();\nload()['start'];\nentry('start')(1);\nnew Entry('start');\nconst run = addon?.start;\n";
        assert_eq!(found(source), [(1, vec!["addon"], false), (2, vec!["load()"], false), (3, vec![], true), (4, vec![], true), (5, vec!["addon"], false)]);
    }

    #[test]
    fn finds_a_string_spelled_as_a_template_or_with_a_type() {
        let source = "entry(`start`);\nentry('start' as const);\nentry(('start' satisfies Name));\naddon[`start`]();\nentry(`start${one}`);\n";
        assert_eq!(found(source), [(1, vec![], true), (2, vec![], true), (3, vec![], true), (4, vec!["addon"], false)]);
    }

    #[test]
    fn keeps_each_value_a_line_reads_the_name_off() {
        assert_eq!(found("f.start(); native.start(); f.start(); entry('start');\n"), [(1, vec!["f", "native"], true)]);
    }

    #[test]
    fn leaves_out_a_write_and_reads_what_it_is_written_on() {
        let source = "addon.start = () => 1;\n(native as any)['start'] = fake;\naddon.start.calls = 0;\nown.start = addon.start;\n";
        assert_eq!(found(source), [(3, vec!["addon"], false), (4, vec!["addon"], false)]);
    }

    #[test]
    fn leaves_out_what_only_spells_the_name() {
        let source = "// addon.start()\ntype Name = 'start' | Native['start'];\nconst fake = { start() {} };\nstart();\nconst text = 'start';\ndescribe.each([1])('start', () => {});\nbench('start', () => {});\nclass Own { start() { return this.start(); } }\n";
        assert_eq!(found(source), []);
    }
}
