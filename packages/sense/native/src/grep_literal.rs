//! An ASCII literal can require its folded trigrams without changing its regex match.

use grep_matcher::{LineMatchKind, LineTerminator, Match, Matcher};
use grep_regex::RegexMatcher;
use crate::grep_signatures::{fold, holds};
use super::Reading;

pub(super) struct Literal<'a> {
    matcher: &'a RegexMatcher,
    runs: Vec<[u8; 3]>,
}

impl<'a> Literal<'a> {
    pub(super) fn of(pattern: &str, matcher: &'a RegexMatcher) -> Option<Self> {
        if pattern.is_empty() || !pattern.bytes().all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-' | b' ')) { return None; }
        let runs = fold(pattern.as_bytes()).windows(3).map(|run| run.try_into().unwrap()).collect::<Vec<_>>();
        (!runs.is_empty()).then_some(Self { matcher, runs })
    }
}

impl Reading for Literal<'_> {
    fn signed(&self) -> bool { true }
    fn passes(&self, signature: &[u32]) -> bool { self.runs.iter().all(|run| holds(signature, run)) }
}

impl Matcher for Literal<'_> {
    type Captures = <RegexMatcher as Matcher>::Captures;
    type Error = <RegexMatcher as Matcher>::Error;
    fn find_at(&self, bytes: &[u8], at: usize) -> Result<Option<Match>, Self::Error> { self.matcher.find_at(bytes, at) }
    fn new_captures(&self) -> Result<Self::Captures, Self::Error> { self.matcher.new_captures() }
    fn line_terminator(&self) -> Option<LineTerminator> { self.matcher.line_terminator() }
    fn find_candidate_line(&self, bytes: &[u8]) -> Result<Option<LineMatchKind>, Self::Error> { self.matcher.find_candidate_line(bytes) }
}
