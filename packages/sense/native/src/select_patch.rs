//! Old-side coordinates and preimages from a handed Git patch.

// compass: variance-authority.reach

use crate::journey_query::JourneyChange;
use crate::line_map;
use regex::Regex;
use std::collections::HashSet;
use std::sync::LazyLock;

static HEADER: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@").expect("valid hunk header"));

pub(super) struct File<'a> {
    pub change: JourneyChange,
    pub preimage: Option<&'a str>,
    pub postimage: Option<&'a str>,
    pub created: bool,
    pub deleted: bool,
    pub hunks: Vec<Hunk<'a>>,
    /// The lines charged in place of the hunks', where two changes were told
    /// apart and no one text holds the part; empty names the whole file.
    pub part: Option<Vec<Range>>,
    added: HashSet<(u32, u32)>,
}

#[derive(Clone)]
pub(super) struct Hunk<'a> {
    pub at: line_map::Hunk,
    /// The old lines this hunk alone charges.
    pub ranges: Vec<Range>,
    /// Offset into the old text, including the line before an insertion.
    begin: usize,
    lines: Vec<&'a str>,
}

/// Old lines a change is charged to, both ends included.
#[derive(Clone, Debug, PartialEq, Eq)]
pub(super) struct Range {
    pub start: u32,
    pub end: u32,
    /// What was written in the gap between them, for a range that is a gap.
    pub text: Option<String>,
}

impl<'a> File<'a> {
    /// Where each hunk stands, by line numbers alone.
    pub(super) fn at(&self) -> Vec<line_map::Hunk> {
        self.hunks.iter().map(|hunk| hunk.at).collect()
    }

    /// The part of a file's change that is one side's own, by its lines alone.
    pub(super) fn part(file: String, ranges: Vec<Range>) -> File<'static> {
        File {
            change: JourneyChange { file, ranges: ranges.iter().flat_map(|range| [range.start, range.end]).collect(), read: None },
            preimage: None,
            postimage: None,
            created: false,
            deleted: false,
            hunks: Vec::new(),
            part: Some(ranges),
            added: HashSet::new(),
        }
    }

    /// The same change, read again.
    pub(super) fn again(&self) -> File<'a> {
        File {
            change: JourneyChange { file: self.change.file.clone(), ranges: self.change.ranges.clone(), read: None },
            preimage: self.preimage,
            postimage: self.postimage,
            created: self.created,
            deleted: self.deleted,
            hunks: self.hunks.clone(),
            part: self.part.clone(),
            added: self.added.clone(),
        }
    }

    pub(super) fn ranges(&self) -> Vec<Range> {
        self.part.clone().unwrap_or_else(|| self.hunks.iter().flat_map(|hunk| hunk.ranges.iter().cloned()).collect())
    }

    pub(super) fn insertion(&self, range: (u32, u32)) -> bool {
        self.added.contains(&range)
    }

    /// Apply only when the patch's context and removals agree with the named blob.
    pub(super) fn applied(&self, before: &str) -> Option<String> {
        self.arrived(Some(before))
    }

    /// The text the change takes the file to, from the one the commit holds.
    pub(super) fn arrived(&self, held: Option<&str>) -> Option<String> {
        crate::text_diff::arrived(held, self.created, self.hunks.iter().map(|hunk| (hunk.begin, hunk.lines.as_slice())))
    }
}

/// Read complete, same-path hunks. Other patch shapes need the whole-file
/// and rename readers.
pub(super) fn changes(patch: &str) -> Option<Vec<File<'_>>> {
    let mut changes = Vec::new();
    let mut seen = HashSet::new();
    let mut lines = patch.lines().peekable();
    while let Some(header) = lines.next() {
        let paths = header.strip_prefix("diff --git ")?;
        let half = paths.len().checked_sub(1)? / 2;
        let file = paths.get(..half)?.strip_prefix("a/")?;
        if paths.get(half..)?.strip_prefix(" b/")? != file {
            return None;
        }
        if file.split('/').any(|part| part.is_empty() || part == "." || part == "..")
            || file.contains(['\t', '\\', '"', '\0'])
            || !seen.insert(file)
        {
            return None;
        }
        if lines.next_if(|line| line.starts_with("old mode ")).is_some() {
            lines.next_if(|line| line.starts_with("new mode "))?;
        }
        // A file named with no hunk is charged whole.
        if lines.peek().is_none_or(|next| next.starts_with("diff --git ")) {
            changes.push(File::part(file.to_owned(), Vec::new()));
            continue;
        }
        let mut line = lines.next()?;
        let (created, deleted) = (line.starts_with("new file mode "), line.starts_with("deleted file mode "));
        if created || deleted {
            line = lines.next()?;
        }
        let (preimage, postimage, old) = if let Some(index) = line.strip_prefix("index ") {
            let (old, new) = index.split(' ').next()?.split_once("..")?;
            for (oid, absent) in [(old, created), (new, deleted)] {
                if !(4..=64).contains(&oid.len())
                    || !oid.bytes().all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
                    || oid.bytes().all(|byte| byte == b'0') != absent
                {
                    return None;
                }
            }
            ((!created).then_some(old), (!deleted).then_some(new), lines.next_if(|line| line.starts_with("--- ")))
        } else {
            (None, None, Some(line))
        };
        // Git prints no line of a binary file, so it is charged whole.
        let binary = old.is_none() && lines.next_if(|line| line.starts_with("Binary files ")).is_some();
        let (hunks, ranges, added) = match old {
            None if binary => Hunks::default(),
            // An empty file is added or deleted by its header alone.
            None if created || deleted => Hunks::default(),
            None => return None,
            Some(old) => {
                let new = lines.next()?;
                let from = if created { old == "--- /dev/null" } else { old.strip_prefix("--- a/") == Some(file) };
                let to = if deleted { new == "+++ /dev/null" } else { new.strip_prefix("+++ b/") == Some(file) };
                if !from || !to {
                    return None;
                }
                read_hunks(&mut lines)?
            }
        };
        changes.push(File {
            change: JourneyChange { file: file.to_owned(), ranges, read: None },
            preimage,
            postimage,
            created,
            deleted,
            hunks,
            part: binary.then(Vec::new),
            added,
        });
    }
    Some(changes)
}

/// The hunks of one file, the old lines they touch, and the gaps they only insert into.
type Hunks<'a> = (Vec<Hunk<'a>>, Vec<u32>, HashSet<(u32, u32)>);

/// The hunks `lines` start with. None where one does not read, or there is none.
fn read_hunks<'a>(lines: &mut std::iter::Peekable<impl Iterator<Item = &'a str>>) -> Option<Hunks<'a>> {
    let (mut hunks, mut ranges, mut added) = Hunks::default();
    while lines.peek().is_some_and(|line| line.starts_with("@@ ")) {
        hunks.push(read_hunk(lines, &mut ranges, &mut added)?);
    }
    (!ranges.is_empty()).then_some((hunks, ranges, added))
}

fn read_hunk<'a>(
    lines: &mut std::iter::Peekable<impl Iterator<Item = &'a str>>,
    ranges: &mut Vec<u32>,
    insertions: &mut HashSet<(u32, u32)>,
) -> Option<Hunk<'a>> {
    let header = HEADER.captures(lines.next()?)?;
    let number = |at| header.get(at).map_or(Some(1), |s| s.as_str().parse::<u32>().ok());
    let (mut old_left, mut new_left) = (number(2)?, number(4)?);
    let at = line_map::Hunk {
        old_start: number(1)?.into(),
        old_count: old_left.into(),
        new_start: number(3)?.into(),
        new_count: new_left.into(),
    };
    let begin = crate::text_diff::begin(number(1)?, old_left)?;
    let mut old = u32::try_from(begin).ok()?.checked_add(1)?;
    let (mut removed, mut added) = (0u32, 0u32);
    let before = ranges.len();
    let mut body = Vec::new();
    let mut charged: Vec<Range> = Vec::new();
    while old_left != 0 || new_left != 0 {
        let line = lines.next()?;
        match line.as_bytes().first()? {
            b'-' => {
                old_left = old_left.checked_sub(1)?;
                ranges.extend([old, old]);
                charged.push(Range { start: old, end: old, text: None });
                old = old.checked_add(1)?;
                removed += 1;
            }
            b'+' => {
                new_left = new_left.checked_sub(1)?;
                added += 1;
                if added > removed {
                    let gap = [(old - 1).max(1), old];
                    if ranges.len() == before || !ranges.ends_with(&gap) {
                        ranges.extend(gap);
                        insertions.insert((gap[0], gap[1]));
                        charged.push(Range { start: gap[0], end: gap[1], text: Some(line[1..].to_owned()) });
                    } else if let Some(text) = charged.last_mut().and_then(|last| last.text.as_mut()) {
                        text.push('\n');
                        text.push_str(&line[1..]);
                    }
                }
            }
            b' ' => {
                old_left = old_left.checked_sub(1)?;
                new_left = new_left.checked_sub(1)?;
                old = old.checked_add(1)?;
                (removed, added) = (0, 0);
            }
            _ => return None,
        }
        body.push(line);
        if lines.peek() == Some(&r"\ No newline at end of file") {
            lines.next();
        }
    }
    (ranges.len() > before).then_some(Hunk { at, ranges: charged, begin, lines: body })
}

#[cfg(test)]
#[path = "select_patch_tests.rs"]
mod tests;
