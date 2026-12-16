//! The displayed rows and the off-page function identities needed for step counts.

use std::collections::HashSet;

use napi_derive::napi;

use super::{Function, ScopeAsk};
use crate::journey_grade::{next_of, reach_rank, GRADES};

#[napi(object)]
pub struct ScopeRow {
    pub file: String,
    pub name: String,
    /// The path the record reads the function by, as `regionKey` keys it.
    pub path: String,
    pub start_line: u32,
    pub end_line: u32,
    /// The grade the record alone gives the function.
    pub grade: String,
    /// The requirement it still misses: `enter`, `half`, `every` or `breaks`.
    pub next: String,
    /// The regions no case entered, for a function that has some, the first `limit`.
    /// bound: the `limit` the caller asked for
    pub missing: Vec<ScopeMissing>,
}

#[napi(object)]
pub struct ScopeMissing {
    pub start_line: u32,
    pub end_line: u32,
}

#[napi(object)]
pub struct ScopeStep {
    pub file: String,
    pub name: String,
    pub path: String,
    pub start_line: u32,
    pub end_line: u32,
}

pub(super) fn rows_of(ask: &ScopeAsk, functions: Vec<Function>, judged: &HashSet<&str>) -> (Vec<ScopeRow>, Option<Vec<ScopeStep>>) {
    let mut functions = functions.into_iter();
    let rows = functions
        .by_ref()
        .take(ask.rows as usize)
        .map(|function| {
            let rank = reach_rank(!function.tests.is_empty(), &function.inner);
            let mut missing: Vec<ScopeMissing> = function.inner.values().filter(|one| !one.entered).map(|one| ScopeMissing { start_line: one.start, end_line: one.end }).collect();
            missing.sort_unstable_by_key(|one| (one.start_line, one.end_line));
            missing.truncate(ask.limit as usize);
            ScopeRow { file: function.file, name: function.name, path: function.path, start_line: function.start, end_line: function.end, grade: GRADES[rank].to_owned(), next: next_of(rank).to_owned(), missing }
        })
        .collect();
    let steps = ask.test_file.as_ref().map(|_| functions
        .filter(|function| judged.contains(function.file.as_str()))
        .map(|function| ScopeStep { file: function.file, name: function.name, path: function.path, start_line: function.start, end_line: function.end })
        .collect());
    (rows, steps)
}
