//! The lines of one module its author left out of the probes, and the comments
//! that asked for it and were refused: the instrument's own reading, so
//! `covering` and `grow` say of a line what the recording did with it.

// compass: variance-authority.reach

use napi_derive::napi;
use oxc_allocator::Allocator;
use oxc_ast::ast::{ArrowFunctionExpression, Function, Program};
use oxc_ast_visit::Visit;
use oxc_parser::Parser;
use oxc_span::Span;
use oxc_syntax::scope::ScopeFlags;
use variance_sense_instrument::native::{dialect, LeftOut};

use crate::read::Lines;

/// A comment the instrument did not follow.
#[napi(object)]
#[derive(Debug, PartialEq, Eq, Clone)]
pub struct RefusedComment {
    /// Its line, from 1.
    pub line: u32,
    pub why: String,
}

#[napi(object)]
#[derive(Debug, PartialEq, Eq, Clone)]
pub struct LeftOutLines {
    /// Each segment's first and last line, its comments included.
    pub lines: Vec<(u32, u32)>,
    /// The first and last line of each function left out that no other function holds. No region of its own records it.
    pub functions: Vec<(u32, u32)>,
    /// With one, `lines` is empty: the file is probed whole.
    pub refused: Vec<RefusedComment>,
}

/// What the comments of `source` leave out; `null` when it does not parse.
/// bound: the comments of the one file the caller names
#[napi(js_name = "leftOut", catch_unwind)]
pub fn left_out(source: String, file: String) -> Option<LeftOutLines> {
    if !LeftOut::asked(&source) {
        return Some(LeftOutLines { lines: Vec::new(), functions: Vec::new(), refused: Vec::new() });
    }
    read(&source, &file, |program, left| {
        let lines = Lines::new(&source);
        // An end is past the last character.
        let within = |start: u32, end: u32| (lines.at(start), lines.at(end.saturating_sub(1)));
        let spans = left.spans.iter().map(|&(start, end)| within(start, end)).collect();
        let refused = left.refused.iter().map(|&(at, why)| RefusedComment { line: lines.at(at), why: why.to_owned() }).collect();
        let functions = outermost(program, left).into_iter().map(|span| within(span.start, span.end)).collect();
        LeftOutLines { lines: spans, functions, refused }
    })
}

/// Whether each of `ranges`, first and last lines, holds a line of a function left out, as [`LeftOutLines::functions`]
/// names them: a case that ran such a line may not be on the record, so none there is not that none ran it.
/// bound: the ranges of the one file asked about, and the functions its comments leave out
#[napi]
pub fn meets_left_out(functions: Vec<(u32, u32)>, ranges: Vec<(u32, u32)>) -> Vec<bool> {
    ranges.iter().map(|&range| meets(&functions, range)).collect()
}

/// [`meets_left_out`] for one range.
pub(crate) fn meets(functions: &[(u32, u32)], range: (u32, u32)) -> bool {
    functions.iter().any(|left| left.0 <= range.1 && range.0 <= left.1)
}

/// Whether a comment of `source` asks for code to be left out of the recording.
pub(crate) fn asks(source: &str) -> bool { LeftOut::asked(source) }

/// [`LeftOutLines::functions`] of `source`: none where no comment asks, or it does not parse.
pub(crate) fn functions(source: &str, file: &str) -> Vec<(u32, u32)> {
    if !asks(source) { return Vec::new() }
    left_out(source.to_owned(), file.to_owned()).map_or_else(Vec::new, |left| left.functions)
}

fn read<T>(source: &str, file: &str, of: impl FnOnce(&Program, LeftOut) -> T) -> Option<T> {
    let allocator = Allocator::default();
    let parsed = Parser::new(&allocator, source, dialect(file)?).parse();
    (!parsed.fatal_error && parsed.diagnostics.is_empty()).then(|| of(&parsed.program, LeftOut::read(&parsed.program)))
}

/// Whether a function left out of the probes and inside no other function differs between the two texts. Its text is
/// the module's own region, so the module answers for an edit in it, and no function's region does.
pub(crate) fn module_functions_differ(file: &str, before: &str, after: &str) -> bool {
    let of = |text: &str| -> Option<Vec<String>> {
        if !LeftOut::asked(text) {
            return Some(Vec::new());
        }
        read(text, file, |program, left| {
            outermost(program, left).iter().map(|span| span.source_text(text).to_owned()).collect()
        })
    };
    of(before) != of(after)
}

/// The functions left out that no function holds.
fn outermost(program: &Program, left: LeftOut) -> Vec<Span> {
    let mut outermost = Outermost { left, found: Vec::new() };
    outermost.visit_program(program);
    outermost.found
}

struct Outermost {
    left: LeftOut,
    found: Vec<Span>,
}

impl Outermost {
    fn function(&mut self, span: Span) {
        if self.left.holds(span.start) {
            self.found.push(span);
        }
    }
}

impl<'a> Visit<'a> for Outermost {
    fn visit_function(&mut self, it: &Function<'a>, _: ScopeFlags) {
        self.function(it.span);
    }

    fn visit_arrow_function_expression(&mut self, it: &ArrowFunctionExpression<'a>) {
        self.function(it.span);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_range_meets_a_function_left_out_by_any_line_they_share() {
        assert_eq!(meets_left_out(vec![(3, 5)], vec![(1, 2), (1, 3), (4, 4), (2, 9), (5, 7), (6, 7)]), [false, true, true, true, true, false]);
        assert_eq!(meets_left_out(vec![], vec![(1, 2)]), [false]);
    }

    #[test]
    fn each_segment_is_said_by_its_lines_and_each_refused_comment_by_its_own() {
        let read = |source: &str| left_out(source.to_owned(), "f.ts".to_owned()).expect("it parses");
        assert_eq!(read("a();\n// variance-disable\nfor (;;) b();\n// variance-enable\nc();\n").lines, [(2, 4)]);
        assert_eq!(read("// variance-disable\na();\n").lines, [(1, 2)]);
        let refused = read("a();\n// variance-disable\nb();\n");
        assert_eq!((refused.lines.len(), refused.refused[0].line), (0, 2));
        assert_eq!(read("a();\n"), LeftOutLines { lines: Vec::new(), functions: Vec::new(), refused: Vec::new() });
        let functions = |source: &str| read(source).functions;
        assert_eq!(functions("// variance-disable\nconst f = () =>\n  [1].map((x) => x);\nconst two = 2;\n"), [(2, 3)]);
        assert_eq!(functions("function f() {\n  // variance-disable\n  [1].map((x) => x);\n  // variance-enable\n}\n"), []);
    }
}
