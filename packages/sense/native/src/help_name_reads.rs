//! Where a JavaScript file reads a name off a value, or passes it as a string,
//! whatever the value is: the lines a name alone can give.
//!
//! The walk of [`help_member_uses`](super::help_member_uses) finds the reads,
//! with the type the source writes where there is one; the strings a call is
//! given are found here. A write, a type, a comment and a test's title are
//! neither.

// compass: variance-authority.reach.relations

use std::collections::{BTreeMap, BTreeSet};

use oxc_allocator::Allocator;
use oxc_ast::ast::*;
use oxc_ast_visit::{walk, Visit};
use oxc_parser::Parser;
use oxc_semantic::SemanticBuilder;
use oxc_span::GetSpan;

use crate::help_member_uses::{reads_of, spelled_string};
use crate::read::{dialect, Lines};

/// What a name is read off: values of one type on a line are one, as the index
/// keeps one use of a type per line.
#[derive(Debug, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) enum Off<'s> {
    /// The type the source writes for the value.
    Typed(String),
    /// The value as the source writes it, where it writes no type.
    Value(&'s str),
}

/// What one line does with the name.
#[derive(Default)]
pub(crate) struct NameLine<'s> {
    /// Each thing the line reads the name off.
    pub(crate) off: BTreeSet<Off<'s>>,
    /// Whether the line passes the name as a string.
    pub(crate) passed: bool,
}

/// Each line of `source` that reads `name` off a value or passes it as a
/// string; none when the source does not parse.
pub(crate) fn name_reads<'s>(file: &str, source: &'s str, name: &str) -> Option<BTreeMap<u32, NameLine<'s>>> {
    let allocator = Allocator::default();
    let parsed = Parser::new(&allocator, source, dialect(file)?).parse();
    if parsed.fatal_error { return None }
    let lines = Lines::new(source);
    let built = SemanticBuilder::new().build(&parsed.program);
    let mut found: BTreeMap<u32, NameLine<'s>> = BTreeMap::new();
    for read in reads_of(&parsed.program, built.semantic.scoping(), &lines, name) {
        let off = read.of.map_or_else(|| Off::Value(&source[read.off.start as usize..read.off.end as usize]), Off::Typed);
        found.entry(lines.at(read.at)).or_default().off.insert(off);
    }
    let mut passed = Passed { name, lines, found };
    passed.visit_program(&parsed.program);
    Some(passed.found)
}

/// Marks each line that passes the name as a string.
struct Passed<'s, 'n> {
    name: &'n str,
    lines: Lines,
    found: BTreeMap<u32, NameLine<'s>>,
}

impl Passed<'_, '_> {
    fn passed(&mut self, arguments: &[Argument<'_>]) {
        for argument in arguments.iter().filter_map(Argument::as_expression) {
            if spelled_string(argument) == Some(self.name) { self.found.entry(self.lines.at(argument.span().start)).or_default().passed = true }
        }
    }
}

impl<'a> Visit<'a> for Passed<'_, '_> {
    fn visit_call_expression(&mut self, it: &CallExpression<'a>) {
        if !titles(&it.callee) { self.passed(&it.arguments) }
        walk::walk_call_expression(self, it);
    }

    fn visit_new_expression(&mut self, it: &NewExpression<'a>) {
        self.passed(&it.arguments);
        walk::walk_new_expression(self, it);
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
    use super::{name_reads, Off};

    /// Each line, what it reads `start` off, a type after a colon, and whether it passes it.
    fn found(source: &str) -> Vec<(u32, Vec<String>, bool)> {
        name_reads("a.ts", source, "start").expect("the source parses").into_iter()
            .map(|(line, on)| (line, on.off.into_iter().map(|off| match off { Off::Typed(of) => format!(": {of}"), Off::Value(text) => text.to_owned() }).collect(), on.passed)).collect()
    }

    #[test]
    fn finds_a_read_and_a_passed_string() {
        let source = "addon.start();\nload()['start'];\nentry('start')(1);\nnew Entry('start');\nconst run = addon?.start;\n";
        assert_eq!(found(source), [(1, vec!["addon".to_owned()], false), (2, vec!["load()".to_owned()], false), (3, vec![], true), (4, vec![], true), (5, vec!["addon".to_owned()], false)]);
    }

    #[test]
    fn finds_a_string_spelled_as_a_template_or_with_a_type() {
        let source = "entry(`start`);\nentry('start' as const);\nentry(('start' satisfies Name));\naddon[`start`]();\nentry(`start${one}`);\n";
        assert_eq!(found(source), [(1, vec![], true), (2, vec![], true), (3, vec![], true), (4, vec!["addon".to_owned()], false)]);
    }

    #[test]
    fn keeps_each_value_a_line_reads_the_name_off() {
        assert_eq!(found("f.start(); native.start(); f.start(); entry('start');\n"), [(1, vec!["f".to_owned(), "native".to_owned()], true)]);
    }

    #[test]
    fn values_of_one_written_type_are_one() {
        let source = "const two = (a: Fence, b: Fence, c) => a.start() + b.start() + c.start();\n";
        assert_eq!(found(source), [(1, vec![": Fence".to_owned(), "c".to_owned()], false)]);
    }

    #[test]
    fn leaves_out_a_write_and_reads_what_it_is_written_on() {
        let source = "addon.start = () => 1;\n(native as any)['start'] = fake;\naddon.start.calls = 0;\nown.start = addon.start;\n[addon.start] = [fake];\naddon.start++;\n";
        assert_eq!(found(source), [(3, vec!["addon".to_owned()], false), (4, vec!["addon".to_owned()], false)]);
    }

    #[test]
    fn leaves_out_what_only_spells_the_name() {
        let source = "// addon.start()\ntype Name = 'start' | Native['start'];\nconst fake = { start() {} };\nstart();\nconst text = 'start';\ndescribe.each([1])('start', () => {});\nbench('start', () => {});\nclass Own { start() { return this.start(); } }\n";
        assert_eq!(found(source), []);
    }
}
