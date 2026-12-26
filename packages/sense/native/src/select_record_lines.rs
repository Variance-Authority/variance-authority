//! The mainline's lines and the branch's, told apart in the record's text.

// compass: variance-authority.reach

use super::super::patch::{File, Range};
use crate::line_map::{Hunk, LineMap};

/// Where a later change stands in the recorded text. `record` is the change
/// since the record that ends where `change` ends, `change` the later one's
/// hunks and `whole` its own lines, which answer for it when it has no hunk.
/// No range names the whole file.
pub(super) fn in_record(record: Option<&File<'_>>, change: &[Hunk], whole: &[Range]) -> Vec<Range> {
    if change.is_empty() {
        return whole.to_vec();
    }
    let hunks = match record {
        Some(record) if record.hunks.is_empty() => return record.ranges(),
        Some(record) => record.hunks.as_slice(),
        None => &[],
    };
    let stand: LineMap = change.iter().copied().collect();
    let held: LineMap = hunks.iter().map(|hunk| hunk.at).collect();
    let mut found: Vec<_> =
        hunks.iter().filter(|hunk| stand.meets(&hunk.at)).flat_map(|hunk| hunk.ranges.iter().cloned()).collect();
    for hunk in change {
        carried(hunk, &held, &mut found);
    }
    found.sort_by_key(place);
    found
}

pub(super) fn place(range: &Range) -> (u32, u32) {
    (range.start, range.end)
}

/// The recorded lines a hunk stands on. A line written since the record has
/// none, and a removal that met no hunk since the record opens a gap there.
fn carried(hunk: &Hunk, held: &LineMap, found: &mut Vec<Range>) {
    let range = |start: i64, end: i64| Range { start: start.max(1) as u32, end: end.max(1) as u32, text: None };
    if hunk.new_count == 0 {
        if !held.meets(hunk) {
            found.extend(held.back(hunk.new_start).map(|line| range(line, line + 1)));
        }
        return;
    }
    let mut run: Option<(i64, i64)> = None;
    for line in (hunk.new_start..hunk.new_start + hunk.new_count).filter_map(|line| held.back(line)) {
        run = match run {
            Some((start, end)) if end == line - 1 => Some((start, line)),
            done => {
                found.extend(done.map(|(start, end)| range(start, end)));
                Some((line, line))
            }
        };
    }
    found.extend(run.map(|(start, end)| range(start, end)));
}

/// `ranges` without those the other side wrote whole, or nothing when it wrote
/// them all. One that holds a line more is this side's as well.
pub(super) fn without(ranges: Vec<Range>, written: &[Range]) -> Option<Vec<Range>> {
    if ranges.is_empty() {
        return Some(ranges);
    }
    let left: Vec<_> = ranges
        .into_iter()
        .filter(|range| !written.iter().any(|one| one.start <= range.start && range.end <= one.end))
        .collect();
    (!left.is_empty()).then_some(left)
}

#[cfg(test)]
#[path = "select_record_lines_tests.rs"]
mod tests;
