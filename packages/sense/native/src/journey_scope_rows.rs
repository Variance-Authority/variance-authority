// compass: variance-authority.reach
//! The displayed grades and the off-page function identities needed for step counts.

use std::collections::{HashMap, HashSet};

use napi_derive::napi;

use super::{Function, LeftOut, ScopeAsk};
use crate::journey_grade::policy::FilePolicy;
use crate::journey_grade::{next_of, reach_rank, GRADES};
use crate::order::code_unit;

#[napi(object)]
pub struct ScopeRow {
    pub file: String,
    pub name: String,
    /// The path the record reads the function by, as `regionKey` keys it.
    pub path: String,
    pub start_line: u32,
    pub end_line: u32,
    /// The grade the record alone gives the function.
    pub grade: Option<String>,
    /// The requirement it still misses: `enter`, `half`, `every` or `breaks`.
    pub next: Option<String>,
    /// The regions no case entered, for a function that has some, the first `limit`.
    /// bound: the `limit` the caller asked for
    pub missing: Option<Vec<ScopeMissing>>,
    pub flexible: Option<bool>,
    pub provisional: Option<bool>,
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

pub(super) fn rows_of(ask: &ScopeAsk, mut functions: Vec<Function>, judged: &HashSet<&str>, rules: &HashMap<&str, FilePolicy>, left: &LeftOut) -> (Vec<ScopeRow>, Option<Vec<ScopeStep>>) {
    functions.sort_unstable_by(|a, b| {
        let length = |one: &Function| one.end.saturating_sub(one.start);
        length(b)
            .cmp(&length(a))
            .then_with(|| code_unit(&a.file, &b.file))
            .then(a.start.cmp(&b.start))
            .then_with(|| code_unit(&a.name, &b.name))
            .then_with(|| code_unit(&a.path, &b.path))
    });
    let mut functions = functions.into_iter();
    let rows = functions
        .by_ref()
        .take(ask.rows as usize)
        .map(|function| {
            let rule = &rules[function.file.as_str()];
            let graded = rule.eligible && !left.function(&function.file, function.start, function.end);
            let rank = graded.then(|| reach_rank(!function.tests.is_empty(), &function.inner));
            let next = rank.filter(|_| !rule.flexible);
            let missing = next.map(|_| {
                let mut lines: Vec<ScopeMissing> = function.inner.values().filter(|one| !one.entered)
                    .map(|one| ScopeMissing { start_line: one.start, end_line: one.end }).collect();
                lines.sort_unstable_by_key(|one| (one.start_line, one.end_line));
                lines.truncate(ask.limit as usize);
                lines
            });
            ScopeRow {
                file: function.file,
                name: function.name,
                path: function.path,
                start_line: function.start,
                end_line: function.end,
                grade: rank.map(|rank| GRADES[rank].to_owned()),
                next: next.map(|rank| next_of(rank).to_owned()),
                missing,
                flexible: rule.flexible.then_some(true),
                provisional: rule.provisional.then_some(true),
            }
        })
        .collect();
    let steps = ask.test_file.as_ref().map(|_| functions
        .filter(|function| judged.contains(function.file.as_str()))
        .map(|function| ScopeStep { file: function.file, name: function.name, path: function.path, start_line: function.start, end_line: function.end })
        .collect());
    (rows, steps)
}
