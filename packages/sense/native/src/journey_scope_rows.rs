// compass: variance-authority.reach
//! The displayed page of recorded functions, with grade policy applied to its rows.

use std::collections::HashMap;

use super::{Function, ScopeMissing, ScopeRow};
use crate::journey_grade::policy::FilePolicy;
use crate::journey_grade::{next_of, reach_rank, GRADES};
use crate::order::code_unit;

pub(super) fn listed(mut functions: Vec<Function>, rules: &HashMap<&str, FilePolicy>, rows: u32, limit: u32) -> Vec<ScopeRow> {
    functions.sort_unstable_by(|a, b| {
        let length = |one: &Function| one.end.saturating_sub(one.start);
        length(b)
            .cmp(&length(a))
            .then_with(|| code_unit(&a.file, &b.file))
            .then(a.start.cmp(&b.start))
            .then_with(|| code_unit(&a.name, &b.name))
            .then_with(|| code_unit(&a.path, &b.path))
    });
    functions.into_iter().take(rows as usize).map(|function| {
        let rule = &rules[function.file.as_str()];
        let rank = rule.eligible.then(|| reach_rank(!function.tests.is_empty(), &function.inner));
        let next = rank.filter(|_| !rule.flexible);
        let missing = next.map(|_| {
            let mut lines: Vec<ScopeMissing> = function.inner.values().filter(|one| !one.entered)
                .map(|one| ScopeMissing { start_line: one.start, end_line: one.end }).collect();
            lines.sort_unstable_by_key(|one| (one.start_line, one.end_line));
            lines.truncate(limit as usize);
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
    }).collect()
}
