//! The code an author left out of the probes, by a comment.
//!
//! `// variance-disable` ahead of a module's first statement leaves the whole
//! file out; between two statements it leaves out what follows, until
//! `// variance-enable` in the same list of statements. What is left out runs
//! as it was written and belongs to the region around it, which its text
//! stays part of: an edit in it selects the tests that entered that region.
//!
//! The pair stands in one list — a module's, a block's, a function's, a
//! case's — so a segment holds whole statements and never half of a branch. A comment with no such place, with no partner, or with a
//! word this does not know is refused, and then the file is probed whole: a
//! probe too many costs time, and one too few loses evidence silently.

use oxc_ast::ast::*;
use oxc_ast_visit::{walk, Visit};
use oxc_span::GetSpan;

const DISABLE: &str = "variance-disable";
const ENABLE: &str = "variance-enable";

/// What a file's comments leave out, in bytes. Empty for a file with none.
#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub struct LeftOut {
    /// Each segment, from its opening comment to the end of its closing one, in order and apart.
    pub spans: Vec<(u32, u32)>,
    /// Each comment that could not be followed, by where it starts, and why. With one, `spans` is empty.
    pub refused: Vec<(u32, &'static str)>,
}

/// A comment that asks for something, by the list of statements it stands in.
struct Asked {
    start: u32,
    end: u32,
    enables: bool,
    home: Option<(u32, u32)>,
    /// Whether it stands ahead of everything the module holds.
    first: bool,
}

impl LeftOut {
    /// Whether a text may hold a comment this reads, told before it is parsed.
    pub fn asked(source: &str) -> bool {
        source.contains(DISABLE) || source.contains(ENABLE)
    }

    pub fn read(program: &Program) -> Self {
        let mut refused = Vec::new();
        let mut asked = Vec::new();
        for comment in &program.comments {
            let Some(text) = program.source_text.get(comment.content_span().start as usize..comment.content_span().end as usize) else { continue };
            let Some(word) = text.trim_start_matches(|it: char| it == '*' || it.is_whitespace()).split_whitespace().next() else { continue };
            if word != DISABLE && word != ENABLE {
                if word.starts_with(DISABLE) || word.starts_with(ENABLE) {
                    refused.push((comment.span.start, "the comments are `variance-disable` and `variance-enable` alone"));
                }
                continue;
            }
            asked.push(Asked { start: comment.span.start, end: comment.span.end, enables: word == ENABLE, home: None, first: false });
        }
        if asked.is_empty() {
            return Self { spans: Vec::new(), refused };
        }
        let mut homes = Homes { asked };
        homes.visit_program(program);
        let asked = homes.asked;

        let mut spans = Vec::new();
        let mut open: Vec<&Asked> = Vec::new();
        for comment in &asked {
            let Some(home) = comment.home else {
                refused.push((comment.start, "it stands inside a statement, not between two"));
                continue;
            };
            let opened = open.iter().position(|it| it.home == Some(home));
            match (comment.enables, opened) {
                (false, None) => open.push(comment),
                (false, Some(_)) => refused.push((comment.start, "the code here is left out already")),
                (true, Some(at)) => spans.push((open.remove(at).start, comment.end)),
                (true, None) => refused.push((comment.start, "no `variance-disable` in the same block is open")),
            }
        }
        for comment in open {
            if comment.first {
                spans.push((comment.start, program.source_text.len() as u32));
            } else {
                refused.push((comment.start, "no `variance-enable` follows in the same block"));
            }
        }
        if !refused.is_empty() {
            spans.clear();
        }
        refused.sort_unstable();
        // A segment inside another is the outer one's.
        spans.sort_unstable_by_key(|&(start, end)| (start, std::cmp::Reverse(end)));
        let mut reach = 0;
        spans.retain(|&(_, end)| {
            let outer = end > reach;
            reach = reach.max(end);
            outer
        });
        Self { spans, refused }
    }

    pub fn is_empty(&self) -> bool {
        self.spans.is_empty() && self.refused.is_empty()
    }

    /// Say every offset in another unit, in which their order is the same.
    pub(crate) fn map(&mut self, to: impl Fn(u32) -> u32) {
        self.spans.iter_mut().for_each(|span| *span = (to(span.0), to(span.1)));
        self.refused.iter_mut().for_each(|(at, _)| *at = to(*at));
    }

    /// Where a transform put what is left out here: from the first position of its text a map says came from a segment
    /// to the next one that came from elsewhere. `points` are the map's, generated and original, in generated order and
    /// in UTF-16 code units as this is; the answer is in bytes of `transformed`.
    pub(crate) fn carried(&self, transformed: &str, points: impl Iterator<Item = (u32, u32)>) -> Self {
        let mut spans: Vec<(u32, u32)> = Vec::new();
        if self.spans.is_empty() {
            return Self::default();
        }
        let (mut unit, mut byte) = (0u32, 0u32);
        let mut text = transformed.chars();
        let mut bytes = |at: u32| {
            while unit < at {
                let Some(next) = text.next() else { break };
                (unit, byte) = (unit + next.len_utf16() as u32, byte + next.len_utf8() as u32);
            }
            byte
        };
        let mut within: Option<(u32, (u32, u32))> = None;
        for (generated, original) in points {
            let segment = self.of(original);
            if within.map(|(_, it)| it) == segment {
                continue;
            }
            let at = bytes(generated);
            if let Some((start, _)) = within {
                spans.push((start, at));
            }
            within = segment.map(|it| (at, it));
        }
        if let Some((start, _)) = within {
            spans.push((start, transformed.len() as u32));
        }
        spans.retain(|&(start, end)| start < end);
        Self { spans, refused: Vec::new() }
    }

    /// The segment holding an offset.
    pub fn of(&self, offset: u32) -> Option<(u32, u32)> {
        let after = self.spans.partition_point(|&(start, _)| start <= offset);
        after.checked_sub(1).map(|it| self.spans[it]).filter(|&(_, end)| offset < end)
    }

    pub fn holds(&self, offset: u32) -> bool {
        self.of(offset).is_some()
    }
}

/// Finds the list each comment stands in: the one that spans it, while no item of that list does.
struct Homes {
    asked: Vec<Asked>,
}

impl Homes {
    fn list(&mut self, span: (u32, u32), items: &[(u32, u32)]) {
        for comment in &mut self.asked {
            let within = |(start, end): (u32, u32)| start <= comment.start && comment.end <= end;
            if within(span) && !items.iter().copied().any(within) {
                comment.home = Some(span);
            }
        }
    }
}

fn spans(items: &[impl GetSpan]) -> impl Iterator<Item = (u32, u32)> + '_ {
    items.iter().map(|it| (it.span().start, it.span().end))
}

impl<'a> Visit<'a> for Homes {
    fn visit_program(&mut self, it: &Program<'a>) {
        let items: Vec<_> = spans(&it.directives).chain(spans(&it.body)).collect();
        let first = it.body.first().map_or(u32::MAX, |item| item.span().start);
        for comment in &mut self.asked {
            comment.first = comment.start < first;
        }
        self.list((0, it.source_text.len() as u32), &items);
        walk::walk_program(self, it);
    }

    fn visit_function_body(&mut self, it: &FunctionBody<'a>) {
        let items: Vec<_> = spans(&it.directives).chain(spans(&it.statements)).collect();
        self.list((it.span.start, it.span.end), &items);
        walk::walk_function_body(self, it);
    }

    fn visit_block_statement(&mut self, it: &BlockStatement<'a>) {
        self.list((it.span.start, it.span.end), &spans(&it.body).collect::<Vec<_>>());
        walk::walk_block_statement(self, it);
    }

    fn visit_static_block(&mut self, it: &StaticBlock<'a>) {
        self.list((it.span.start, it.span.end), &spans(&it.body).collect::<Vec<_>>());
        walk::walk_static_block(self, it);
    }

    /// A clause ends where the next one starts: a comment after its last statement is its own.
    fn visit_switch_statement(&mut self, it: &SwitchStatement<'a>) {
        for (index, clause) in it.cases.iter().enumerate() {
            let start = clause.test.as_ref().map_or(clause.span.start, |test| test.span().end);
            let end = it.cases.get(index + 1).map_or(it.span.end - 1, |next| next.span.start);
            self.list((start, end), &spans(&clause.consequent).collect::<Vec<_>>());
        }
        walk::walk_switch_statement(self, it);
    }
}

#[cfg(test)]
#[path = "left_out_tests.rs"]
mod tests;
