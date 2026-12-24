//! The recorded regions of a file paired with the regions of its text now, through the edit between the two.
//!
//! Neither an address, which counts siblings of one name, nor the cases can say
//! which sibling an edit wrote.

// compass: variance-authority.reach

use std::collections::{HashMap, HashSet};

use crate::line_map::LineMap;
use crate::order::code_unit;

/// A region as a cut or a record has it, on its own lines.
#[derive(Clone, Copy)]
pub(crate) struct Row<'a> {
    pub(crate) kind: &'a str,
    pub(crate) name: &'a str,
    pub(crate) path: &'a str,
    pub(crate) start: i64,
    pub(crate) end: i64,
    /// Whether the text has code of it: a synthesised region has none.
    pub(crate) source: bool,
}

/// Rows paired with regions, each by its place in its own list, and those the edit cannot pair and does not say are gone or new.
#[derive(Default)]
pub(crate) struct Paired {
    pub(crate) pairs: Vec<(usize, usize)>,
    /// Each row with the region it landed on, which it is not paired with.
    pub(crate) mismatched: Vec<(usize, usize)>,
    /// Rows an edit touched, or wrote against, and left without a certain region now, with the regions that may be one of them: neither gone nor written.
    pub(crate) unplaced: Vec<(Vec<usize>, Vec<usize>)>,
}

/// What a region is looked up by beside its kind, its name and its lines.
#[derive(Clone, Copy, PartialEq, Eq, Hash)]
enum Sub<'a> {
    Any,
    Path(&'a str),
    Branch(&'a str),
}

type Seat<'a> = (&'a str, &'a str, i64, i64, Sub<'a>);

/// The regions of a text under each key, last first, so the first is taken off the end.
struct Standing<'a> {
    lists: HashMap<Seat<'a>, Vec<usize>>,
    taken: Vec<bool>,
}

impl<'a> Standing<'a> {
    fn of(now: &[Row<'a>]) -> Self {
        let mut lists: HashMap<Seat<'a>, Vec<usize>> = HashMap::new();
        for (at, row) in now.iter().enumerate().rev().filter(|(_, row)| row.source) {
            for sub in [Sub::Any, Sub::Path(row.path), Sub::Branch(leaf(row.path))] {
                lists.entry((row.kind, row.name, row.start, row.end, sub)).or_default().push(at);
            }
        }
        Self { lists, taken: vec![false; now.len()] }
    }

    /// The first region under a key no row has taken. A taken one is dropped once.
    fn free(&mut self, key: Seat<'a>) -> Option<usize> {
        let list = self.lists.get_mut(&key)?;
        #[cfg(test)]
        read::add(1);
        while list.last().is_some_and(|&at| self.taken[at]) {
            #[cfg(test)]
            read::add(1);
            list.pop();
        }
        list.last().copied()
    }
}

/// The source regions both lists hold, `base` before `edit` and `now` after it.
pub(crate) fn paired<'a>(base: &[Row<'a>], now: &[Row<'a>], edit: &LineMap) -> Paired {
    let mut standing = Standing::of(now);
    let scopes = Scopes::of(base);
    let mut found = Paired::default();
    let mut left: Vec<(usize, i64, i64)> = Vec::new();
    for (at, row) in base.iter().enumerate() {
        let Some((start, end, moved)) = edit.place(row.start, row.end) else { continue };
        if moved {
            if row.source {
                left.push((at, start, end));
            }
            continue;
        }
        let seat = |sub| (row.kind, row.name, start, end, sub);
        let mut block = standing.free(seat(Sub::Path(row.path)));
        if block.is_none() && scopes.renumbered(row, edit) {
            block = standing.free(seat(Sub::Branch(leaf(row.path))));
        }
        if let Some(block) = block {
            standing.taken[block] = true;
            found.pairs.push((at, block));
        } else if let Some(other) = standing.free(seat(Sub::Any)) {
            // On a region of another path that no edit explains, it is mismatched.
            found.mismatched.push((at, other));
        } else if row.source {
            left.push((at, start, end));
        }
    }
    by_edit(base, now, edit, &standing.taken, left, &mut found);
    found
}

/// A row an edit touched or a region no row took, on its lines in the text now.
struct Edited {
    of: String,
    start: i64,
    end: i64,
    row: Option<usize>,
    block: Option<usize>,
}

/// Pairs what `left` holds. An edited row is carried to an approximate range, so
/// every untouched one took its own first. Then one whose first and last lines
/// the edit left takes the region between them.
fn by_edit(base: &[Row], now: &[Row], edit: &LineMap, taken: &[bool], left: Vec<(usize, i64, i64)>, found: &mut Paired) {
    if left.is_empty() {
        return;
    }
    let landed: HashSet<usize> = found.mismatched.iter().map(|&(_, block)| block).collect();
    let mut open: Vec<usize> = (0..now.len()).filter(|at| now[*at].source && !taken[*at] && !landed.contains(at)).collect();
    let mut between: HashMap<(String, i64, i64), Vec<usize>> = HashMap::new();
    for &at in open.iter().rev() {
        between.entry((alike(&now[at]), now[at].start, now[at].end)).or_default().push(at);
    }
    let mut edited: Vec<Edited> = Vec::new();
    let mut closed: HashSet<usize> = HashSet::new();
    for (at, start, end) in left {
        let row = &base[at];
        let kept = [row.start, row.end].iter().all(|&line| edit.place(line, line).is_some_and(|(_, _, moved)| !moved));
        let of = (alike(row), start, end);
        #[cfg(test)]
        read::add(1);
        let block = if kept { between.get_mut(&of).and_then(Vec::pop) } else { None };
        // An untouched row is here only when no region stands on its lines: the edit wrote against its first or last one.
        if let Some(block) = block {
            closed.insert(block);
            found.pairs.push((at, block));
        } else {
            edited.push(Edited { of: of.0, start, end, row: Some(at), block: None });
        }
    }
    open.retain(|at| !closed.contains(at));
    edited.extend(open.into_iter().map(|at| Edited { of: alike(&now[at]), start: now[at].start, end: now[at].end, row: None, block: Some(at) }));
    by_turn(base, edited, found);
}

/// Reads the rest in runs of overlapping lines. In a run that holds as many
/// regions as rows each stands at its turn; in any other an edit wrote or
/// removed one of them, and nothing says which.
fn by_turn(base: &[Row], mut edited: Vec<Edited>, found: &mut Paired) {
    edited.sort_by(|a, b| code_unit(&a.of, &b.of).then(a.start.cmp(&b.start)).then(b.end.cmp(&a.end)));
    let mut from = 0;
    while from < edited.len() {
        let mut last = edited[from].end;
        let mut to = from + 1;
        while to < edited.len() && edited[to].of == edited[from].of && edited[to].start <= last {
            last = last.max(edited[to].end);
            to += 1;
        }
        let run = &edited[from..to];
        #[cfg(test)]
        read::add(run.len());
        // The edit can carry two rows to one first line, so their turn is the recorded one.
        let mut rows: Vec<usize> = run.iter().filter_map(|one| one.row).collect();
        rows.sort_by(|&a, &b| base[a].start.cmp(&base[b].start).then(base[b].end.cmp(&base[a].end)));
        let candidates: Vec<usize> = run.iter().filter_map(|one| one.block).collect();
        if rows.len() == candidates.len() {
            found.pairs.extend(rows.into_iter().zip(candidates));
        } else if !rows.is_empty() && !candidates.is_empty() {
            found.unplaced.push((rows, candidates));
        }
        from = to;
    }
}

/// The recorded functions of each name by first line, each with the furthest line it or one before it reaches.
struct Scopes<'a>(HashMap<&'a str, Vec<(i64, i64)>>);

impl<'a> Scopes<'a> {
    fn of(base: &[Row<'a>]) -> Self {
        let mut named: HashMap<&'a str, Vec<(i64, i64)>> = HashMap::new();
        for row in base.iter().filter(|row| row.path == "entry") {
            named.entry(row.name).or_default().push((row.start, row.end));
        }
        for reach in named.values_mut() {
            reach.sort_by_key(|&(start, _)| start);
            let mut furthest = 0;
            for (_, end) in reach {
                furthest = furthest.max(*end);
                *end = furthest;
            }
        }
        Self(named)
    }

    /// Whether the edit can have renumbered an untouched row's branch: it wrote or
    /// removed a line inside the function holding the row, before it. Only an edit
    /// before a region in its own function moves its occurrence or its depth: a
    /// sibling written or removed, an `else if` added, a statement wrapped. An edit
    /// above the function moves its lines and leaves its path alone. A row no
    /// function holds is renumbered by any edit above it.
    fn renumbered(&self, row: &Row, edit: &LineMap) -> bool {
        // The first that reaches the row's end starts first of those that do, so it is the outermost holding the row, or none is.
        let outer = self.0.get(row.name).and_then(|reach| reach.get(reach.partition_point(|&(_, end)| end < row.end)));
        let from = outer.map_or(0, |&(start, _)| if start <= row.start { start } else { 0 });
        edit.place(from, row.start).is_some_and(|(_, _, moved)| moved)
    }
}

/// What an edit leaves alone in a region: its kind, its name and its branch
/// ([`leaf`]). A function with no name is numbered by its turn in the text
/// (`anon#0`), and one written above it takes the number, so that is left out.
fn alike(row: &Row) -> String {
    let mut of = format!("{}\0", row.kind);
    let mut rest = row.name;
    while let Some(at) = rest.find('#') {
        let after = rest[at + 1..].trim_start_matches(|digit: char| digit.is_ascii_digit());
        // A `#` no digit follows is the name's own.
        of.push_str(&rest[..if after.len() == rest.len() - at - 1 { at + 1 } else { at }]);
        rest = after;
    }
    of.push_str(rest);
    of.push('\0');
    of.push_str(leaf(row.path));
    of
}

/// The last segment of a structural path without its occurrence: `if#1/then` and
/// `for#0/body/if#0/then` are `then`, and never `else`. An edit can renumber a
/// branch or nest it deeper; it cannot turn one branch into another.
fn leaf(path: &str) -> &str {
    let last = path.rsplit('/').next().unwrap_or(path);
    let named = last.trim_end_matches(|digit: char| digit.is_ascii_digit());
    match named.strip_suffix('#') {
        Some(kept) if named.len() < last.len() => kept,
        _ => last,
    }
}

/// How many regions a test's pairing looked at.
#[cfg(test)]
mod read {
    thread_local!(static READ: std::cell::Cell<usize> = const { std::cell::Cell::new(0) });

    pub(super) fn add(count: usize) {
        READ.with(|read| read.set(read.get() + count));
    }

    pub(super) fn take() -> usize {
        READ.with(|read| read.replace(0))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Regions looked at to pair `count` regions of three lines, a line apart, with themselves `down` lines lower.
    fn looked(count: usize, name: impl Fn(usize) -> String, path: impl Fn(usize) -> String, diff: &str, down: usize) -> usize {
        let names: Vec<String> = (0..count).map(name).collect();
        let paths: Vec<String> = (0..count + down).map(path).collect();
        let cut = |down: usize| -> Vec<Row> {
            let line = |at: usize| i64::try_from(at * 4 + 2 + down).unwrap();
            (0..count).map(|at| Row { kind: "function", name: &names[at], path: &paths[at + down], start: line(at), end: line(at) + 2, source: true }).collect()
        };
        read::take();
        assert_eq!(paired(&cut(0), &cut(down), &LineMap::from(diff)).pairs.len(), count);
        read::take()
    }

    #[test]
    fn pairing_looks_at_regions_linear_in_them() {
        let above = "@@ -1,0 +2,1 @@\n+\n";
        let edits = |count: usize| (0..count).map(|at| format!("@@ -{0} +{0} @@\n-a\n+b\n", at * 4 + 3)).collect::<String>();
        let shapes: [(&str, &dyn Fn(usize) -> usize); 3] = [
            ("share one name under a line inserted above", &|count| looked(count, |_| "map.arg0".into(), |_| "entry".into(), above, 1)),
            ("are branches a line above renumbered", &|count| looked(count, |_| "total".into(), |at| format!("if#{at}/then"), above, 1)),
            ("were each edited", &|count| looked(count, |at| format!("f{at}"), |_| "entry".into(), &edits(count), 0)),
        ];
        for (shape, looks) in shapes {
            let (small, large) = (looks(200), looks(1600));
            // Eight times the regions: linear looks at eight times as many, n² sixty-four.
            assert!(small > 0 && large < small * 12, "regions that {shape}: {small} looked at among 200, {large} among 1600");
        }
    }

    fn row<'a>(name: &'a str, path: &'a str) -> Row<'a> {
        Row { kind: "function", name, path, start: 1, end: 1, source: true }
    }

    #[test]
    fn a_number_is_left_out_of_what_an_edit_leaves_alone_and_a_private_name_is_not() {
        assert_eq!(alike(&row("Menu/anon#0/anon#12", "if#1/then")), "function\0Menu/anon/anon\0then");
        assert_eq!(alike(&row("Menu/#open", "entry")), "function\0Menu/#open\0entry");
    }

    #[test]
    fn a_branch_is_its_last_segment_without_its_occurrence() {
        assert_eq!(leaf("for#0/body/if#0/then"), "then");
        assert_eq!(leaf("switch#0/case#3"), "case");
        assert_eq!(leaf("entry"), "entry");
        assert_eq!(leaf("v2"), "v2");
    }
}
