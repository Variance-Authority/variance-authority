//! Where an edit leaves the lines of a text: git's `-U0` hunks as one line
//! map, for the case layer, the journeys reader and, through
//! the class in `line_map_napi.rs`, selection.
//!
//! Git lists hunks in order with an unchanged line between any two, so one pass
//! counts how far the hunks before each move a line, and every question is a
//! binary search. Hunks that touch are read too, but `wrote` and `meets` take
//! each for its own.

/// One `-U0` hunk: the old lines it replaced and the new lines it wrote.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct Hunk {
    pub old_start: i64,
    pub old_count: i64,
    pub new_start: i64,
    pub new_count: i64,
}

impl Hunk {
    /// The last old line it replaced, or the one a pure insertion follows.
    fn old_last(&self) -> i64 {
        self.old_start + self.old_count.max(1) - 1
    }

    /// Its new side as offsets between the lines. Git names the line a pure
    /// removal follows, so that offset is the line's end.
    fn span(&self) -> (i64, i64) {
        let start = if self.new_count == 0 { self.new_start } else { self.new_start - 1 };
        (start, start + self.new_count)
    }
}

/// An edit's hunks, each with how far the ones before it move a line.
#[derive(Clone, Debug, Default)]
pub(crate) struct LineMap {
    hunks: Vec<(Hunk, i64)>,
    whole: i64,
}

impl LineMap {
    /// The map of an edit that changed nothing.
    pub const UNCHANGED: Self = Self { hunks: Vec::new(), whole: 0 };

    pub fn is_unchanged(&self) -> bool {
        self.hunks.is_empty()
    }

    /// How far the first `count` hunks move a line after them.
    fn shift(&self, count: usize) -> i64 {
        self.hunks.get(count).map_or(self.whole, |(_, before)| *before)
    }

    /// Where the edit leaves `start..=end`, and whether it touched it; `None`
    /// where it removed every line of it and wrote nothing in its place.
    ///
    /// A hunk that replaces none of the lines and inserts none between them
    /// leaves the range whole. A touched one spans from where its first line
    /// went to where its last went. Git writes a pure insertion after old line
    /// `old_start`, and a pure removal before new line `new_start + 1`.
    ///
    /// A range that ends above its start holds its first line, and an edit to
    /// that line touches it.
    pub fn place(&self, start: i64, end: i64) -> Option<(i64, i64, bool)> {
        let held = end.max(start);
        let before = self.hunks.partition_point(|(hunk, _)| hunk.old_last() < start);
        let rest = &self.hunks[before..];
        let reached = rest.partition_point(|(hunk, _)| if hunk.old_count == 0 { hunk.old_start < held } else { hunk.old_start <= held });
        let shift = self.shift(before);
        let (Some((first, _)), Some((last, _))) = (rest[..reached].first(), rest[..reached].last()) else {
            return Some((start + shift, end + shift, false));
        };
        let holds_start = first.old_count > 0 && first.old_start <= start;
        let holds_end = last.old_count > 0 && last.old_last() >= held;
        if reached == 1 && holds_start && holds_end && first.new_count == 0 {
            return None;
        }
        let placed_start = if holds_start { first.span().0 + 1 } else { start + shift };
        let placed_end = if holds_end { last.span().1 } else { end + self.shift(before + reached) };
        Some((placed_start, placed_end.max(placed_start), true))
    }

    /// The old line a new one was, or `None` where the edit wrote it.
    pub fn back(&self, line: i64) -> Option<i64> {
        let before = self.hunks.partition_point(|(hunk, _)| hunk.span().1 < line);
        let wrote = self.hunks.get(before).is_some_and(|(hunk, _)| hunk.span().0 < line);
        (!wrote).then(|| line - self.shift(before))
    }

    /// Whether one hunk wrote every one of the new lines `start..=end`.
    pub fn wrote(&self, start: i64, end: i64) -> bool {
        let at = self.hunks.partition_point(|(hunk, _)| hunk.span().1 < end);
        self.hunks.get(at).is_some_and(|(hunk, _)| hunk.span().0 < start && end <= hunk.span().1)
    }

    /// The new line each hunk that only removed, among the old lines
    /// `start..=end`, left its gap after.
    pub fn gaps(&self, start: i64, end: i64) -> Vec<i64> {
        let from = self.hunks.partition_point(|(hunk, _)| hunk.old_last() < start);
        let met = self.hunks[from..].iter().take_while(|(hunk, _)| hunk.old_start <= end);
        met.filter(|(hunk, _)| hunk.new_count == 0).map(|(hunk, _)| hunk.new_start).collect()
    }

    /// Whether a hunk of another edit to the same new text shares a line with
    /// one of these. A pure removal has no line, so its position meets what
    /// touches it.
    pub fn meets(&self, other: &Hunk) -> bool {
        let (start, end) = other.span();
        let from = self.hunks.partition_point(|(hunk, _)| hunk.span().1 < start);
        self.hunks[from..].iter().map(|(hunk, _)| (hunk, hunk.span())).take_while(|(_, span)| span.0 <= end).any(|(hunk, span)| {
            let gap = hunk.new_count == 0 || other.new_count == 0;
            gap || (span.0 < end && start < span.1)
        })
    }
}

/// The map of one file's `git diff -U0`. A header that does not read is skipped.
impl From<&str> for LineMap {
    fn from(diff: &str) -> Self {
        let side = |part: Option<&str>| -> Option<(i64, i64)> {
            let part = part?.get(1..)?;
            let (from, count) = part.split_once(',').unwrap_or((part, "1"));
            Some((from.parse().ok()?, count.parse().ok()?))
        };
        let hunk = |header: &str| -> Option<Hunk> {
            let mut parts = header.split(' ').skip(1);
            let ((old_start, old_count), (new_start, new_count)) = (side(parts.next())?, side(parts.next())?);
            Some(Hunk { old_start, old_count, new_start, new_count })
        };
        diff.lines().filter(|text| text.starts_with("@@ ")).filter_map(hunk).collect()
    }
}

impl FromIterator<Hunk> for LineMap {
    fn from_iter<I: IntoIterator<Item = Hunk>>(hunks: I) -> Self {
        let mut whole = 0;
        let hunks = hunks
            .into_iter()
            .map(|hunk| {
                let before = whole;
                whole += hunk.new_count - hunk.old_count;
                (hunk, before)
            })
            .collect();
        Self { hunks, whole }
    }
}

#[cfg(test)]
#[path = "line_map_tests.rs"]
mod tests;
