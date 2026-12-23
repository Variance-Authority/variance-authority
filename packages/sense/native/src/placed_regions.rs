//! Where each recorded region of a file stands in its text now.

// compass: variance-authority.reach

use std::collections::{BTreeMap, HashMap, HashSet};

use crate::line_map::LineMap;
use crate::paired_regions::{paired, Row};
use crate::record_layout::LAYOUT;

/// Where a recorded region stands: no `lines` when the held text does not say which are its own.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct Stands {
    pub(crate) lines: Option<(i64, i64)>,
    /// An edit touched it, or wrote lines it holds now.
    pub(crate) moved: bool,
}

/// The recorded regions in the held text, each by its place among them.
pub(crate) struct PlacedRegions {
    /// Where each stands; `None` for one the edit removed.
    pub(crate) regions: Vec<Option<Stands>>,
    /// By region, the held lines where it stood that are not known to be any region's now.
    pub(crate) unsure: Vec<(usize, Vec<i64>)>,
    /// Why the run of a line of `unsure`, or of a region without lines, is not known, as every answer says it.
    pub(crate) why: String,
}

/// Where each of `rows`, recorded from the text `edit` starts at, stands in
/// `held`, the text it ends at. One the edit removed has no place; one whose own
/// lines are not known has no `lines`, because any given would credit its cases
/// to code they never ran. A region an edit touched stands where the text's own
/// cut has the one it is paired with ([`paired`]): one git hunk can join its last
/// line and a function written under it. One the edit only wrote against has no
/// lines when it took in a line that was there before. Where the cut reads no
/// function, only the module's are known. One the edit left alone in a function
/// that has no lines has none either: a loop's text does not say whose it is, and
/// a new function can hold the same.
pub(crate) fn placed_regions(file: &str, rows: &[Row], held: &str, edit: &LineMap) -> PlacedRegions {
    let why = format!("the record does not say which code of {file} as it is now is the recorded one");
    let mut regions: Vec<Option<Stands>> = rows
        .iter()
        .map(|row| edit.place(row.start, row.end).map(|(start, end, moved)| Stands { lines: Some((start, end)), moved }))
        .collect();
    if edit.is_unchanged() {
        return PlacedRegions { regions, unsure: Vec::new(), why };
    }
    let cut = crate::instrument::cut_of(held, file, false);
    let found = cut.as_ref().map(|cut| {
        let now = rows_of(held, cut);
        let found = paired(rows, &now, edit);
        let own: HashMap<usize, (i64, i64)> = found.pairs.iter().map(|&(row, block)| (row, (now[block].start, now[block].end))).collect();
        (own, found.unplaced.into_iter().flat_map(|(rows, _)| rows).collect::<HashSet<_>>())
    });
    let written = Written::of(held, edit);
    for (at, row) in rows.iter().enumerate() {
        let Some(Stands { lines: Some((start, end)), moved }) = regions[at] else { continue };
        if !row.source {
            continue;
        }
        // A text the cut does not read pairs nothing, so no edited region's own lines are known.
        let Some((own, unsure)) = &found else {
            if moved && row.kind != "module" {
                regions[at] = Some(Stands { lines: None, moved });
            }
            continue;
        };
        let stands = own.get(&at).copied();
        regions[at] = if moved {
            match stands {
                Some(_) => Some(Stands { lines: stands, moved }),
                None => unsure.contains(&at).then_some(Stands { lines: None, moved }),
            }
        } else {
            match stands {
                // Written against, not edited: a line that was there before was not this region's to run.
                Some((from, to)) if (from, to) != (start, end) => {
                    let grown = written.all(from, start - 1) && written.all(end + 1, to);
                    Some(Stands { lines: grown.then_some((from, to)), moved: true })
                }
                _ if unsure.contains(&at) => Some(Stands { lines: None, moved: true }),
                _ => continue,
            }
        };
    }
    within_placed(rows, &mut regions);
    let unsure = unsure_in(rows, &regions, edit);
    PlacedRegions { regions, unsure, why }
}

/// The regions of a cut on the lines of `text`, as `coverageBlock` in `coverage-rows.ts` has them.
fn rows_of<'a>(text: &str, cut: &'a variance_sense_instrument::native::Cut) -> Vec<Row<'a>> {
    // Offsets are UTF-16 code units, so the lines are counted in them.
    let mut starts = vec![0u32];
    let mut at = 0;
    for letter in text.chars() {
        at += letter.len_utf16() as u32;
        if letter == '\n' {
            starts.push(at);
        }
    }
    let line = |offset: u32| starts.partition_point(|&start| start <= offset) as i64;
    cut.blocks
        .iter()
        .map(|block| {
            let source = block.end > block.start;
            Row {
                kind: LAYOUT.coverage.block_kinds[block.kind as usize].as_str(),
                name: &block.name,
                path: &block.path,
                start: line(block.start),
                end: line(if source { block.end - 1 } else { block.end }),
                source,
            }
        })
        .collect()
}

/// The held lines that were there before the edit and hold text.
struct Written(Vec<i64>);

impl Written {
    fn of(held: &str, edit: &LineMap) -> Self {
        let blank = |line: &str| line.chars().all(|letter| letter.is_whitespace() || letter == '\u{feff}');
        Self((1..).zip(held.split('\n')).filter(|&(at, line)| !blank(line) && edit.back(at).is_some()).map(|(at, _)| at).collect())
    }

    /// Whether the edit wrote every line of `from..=to` that holds text.
    fn all(&self, from: i64, to: i64) -> bool {
        self.0.get(self.0.partition_point(|&line| line < from)).is_none_or(|&line| line > to)
    }
}

const fn holds(outer: (i64, i64), inner: (i64, i64)) -> bool {
    outer.0 <= inner.0 && inner.1 <= outer.1
}

const fn extent(row: &Row) -> (i64, i64) {
    (row.start, row.end)
}

fn lines_of(regions: &[Option<Stands>], at: usize) -> Option<(i64, i64)> {
    regions[at].and_then(|region| region.lines)
}

/// The held lines each recorded region stood on that no region is known to have
/// now: one with no known lines, or none left, did, or a placed one was recorded
/// with them and no longer holds them. A line another placed region holds is that
/// one's, unless the record has it around this one.
fn unsure_in(rows: &[Row], regions: &[Option<Stands>], edit: &LineMap) -> Vec<(usize, Vec<i64>)> {
    let holding = innermost(rows, regions);
    let mut unsure = Vec::new();
    for (at, row) in rows.iter().enumerate().filter(|(_, row)| row.source && row.kind != "module") {
        let Some((start, end, _)) = edit.place(row.start, row.end) else { continue };
        let now = lines_of(regions, at);
        if now.is_some_and(|now| holds(now, (start, end))) {
            continue;
        }
        let open = |line: &i64| {
            holding.get(line).is_none_or(|&holder| holds(extent(&rows[holder]), extent(row)))
                && now.is_none_or(|now| !holds(now, (*line, *line)) && edit.back(*line).is_some())
        };
        let lines: Vec<i64> = (start..=end).filter(open).collect();
        if !lines.is_empty() {
            unsure.push((at, lines));
        }
    }
    unsure
}

/// The innermost recorded region that holds each held line.
fn innermost(rows: &[Row], regions: &[Option<Stands>]) -> BTreeMap<i64, usize> {
    let size = |(start, end): (i64, i64)| end - start;
    let mut placed: Vec<(usize, (i64, i64))> =
        (0..rows.len()).filter(|&at| rows[at].source).filter_map(|at| Some((at, lines_of(regions, at)?))).collect();
    // Widest first, so one inside another is written over it.
    placed.sort_by_key(|&(at, lines)| std::cmp::Reverse((size(lines), size(extent(&rows[at])))));
    let mut holding = BTreeMap::new();
    for (at, (start, end)) in placed {
        holding.extend((start..=end).map(|line| (line, at)));
    }
    holding
}

/// Leaves each region in a function that has no lines, or is gone, as that
/// function is, and with no lines one standing outside its function: an edit can
/// carry a branch unchanged into another.
fn within_placed(rows: &[Row], regions: &mut [Option<Stands>]) {
    let mut functions: HashMap<&str, Vec<usize>> = HashMap::new();
    for (at, row) in rows.iter().enumerate().filter(|(_, row)| row.source && row.kind == "function") {
        functions.entry(row.name).or_default().push(at);
    }
    // Outermost first, and a function before the branches in it, so what a function is given reaches all it holds.
    let mut outward: Vec<usize> = (0..rows.len()).filter(|&at| regions[at].is_some() && rows[at].source && rows[at].kind != "module").collect();
    outward.sort_by_key(|&at| (rows[at].name.matches('/').count(), rows[at].kind != "function"));
    for at in outward {
        let row = &rows[at];
        let holder = if row.kind == "function" { row.name.rsplit_once('/').map_or("", |(holder, _)| holder) } else { row.name };
        let Some(&around) = functions.get(holder).and_then(|named| named.iter().find(|&&one| holds(extent(&rows[one]), extent(row)))) else { continue };
        let own = lines_of(regions, at);
        if lines_of(regions, around).is_some_and(|around| own.is_none_or(|own| holds(around, own))) {
            continue;
        }
        regions[at] = regions[around].map(|_| Stands { lines: None, moved: true });
    }
}
