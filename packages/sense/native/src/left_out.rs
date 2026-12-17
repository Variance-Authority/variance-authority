//! The lines of one module its author left out of the probes, and the comments
//! that asked for it and were refused: the instrument's own reading, so
//! `covering` and `grow` say of a line what the recording did with it.

// compass: variance-authority.reach

use napi_derive::napi;
use oxc_allocator::Allocator;
use oxc_parser::Parser;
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
    /// With one, `lines` is empty: the file is probed whole.
    pub refused: Vec<RefusedComment>,
}

/// What the comments of `source` leave out; `null` when it does not parse.
/// bound: the comments of the one file the caller names
#[napi(js_name = "leftOut", catch_unwind)]
pub fn left_out(source: String, file: String) -> Option<LeftOutLines> {
    if !source.contains("variance-disable") && !source.contains("variance-enable") {
        return Some(LeftOutLines { lines: Vec::new(), refused: Vec::new() });
    }
    let allocator = Allocator::default();
    let parsed = Parser::new(&allocator, &source, dialect(&file)?).parse();
    if parsed.fatal_error || !parsed.diagnostics.is_empty() {
        return None;
    }
    let left = LeftOut::read(&parsed.program);
    let lines = Lines::new(&source);
    Some(LeftOutLines {
        // A segment's end is past its last character.
        lines: left.spans.iter().map(|&(start, end)| (lines.at(start), lines.at(end.saturating_sub(1)))).collect(),
        refused: left.refused.iter().map(|&(at, why)| RefusedComment { line: lines.at(at), why: why.to_owned() }).collect(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_segment_is_said_by_its_lines_and_each_refused_comment_by_its_own() {
        let read = |source: &str| left_out(source.to_owned(), "f.ts".to_owned()).expect("it parses");
        assert_eq!(read("a();\n// variance-disable\nfor (;;) b();\n// variance-enable\nc();\n").lines, [(2, 4)]);
        assert_eq!(read("// variance-disable\na();\n").lines, [(1, 2)]);
        let refused = read("a();\n// variance-disable\nb();\n");
        assert_eq!((refused.lines.len(), refused.refused[0].line), (0, 2));
        assert_eq!(read("a();\n"), LeftOutLines { lines: Vec::new(), refused: Vec::new() });
    }
}
