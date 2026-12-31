//! Where each line of a text starts, which the walk keys a guard's site by and the
//! addon's readers name lines by, and which of a text's spans holds an offset.

use crate::cut::Utf16;

/// The span holding an offset, of spans in order. No two overlap, so only the last to start at or before it can.
pub(crate) fn holding(spans: &[(u32, u32)], offset: u32) -> Option<(u32, u32)> {
    let after = spans.partition_point(|&(start, _)| start <= offset);
    after.checked_sub(1).map(|it| spans[it]).filter(|&(_, end)| offset < end)
}

/// Where each line of one text starts, in bytes or in UTF-16 code units; a line ends at `\n`.
pub struct Lines(Vec<usize>);

impl Lines {
    pub fn new(source: &str) -> Self {
        let mut starts = vec![0];
        starts.extend(source.match_indices('\n').map(|(at, _)| at + 1));
        Self(starts)
    }

    /// The lines of `source` for offsets counted in UTF-16 code units, as a cut's regions and a source map have them.
    pub fn in_units(source: &str) -> Self {
        let mut lines = Self::new(source);
        if !source.is_ascii() {
            let table = Utf16::new(source);
            lines.0.iter_mut().for_each(|start| *start = table.at(*start as u32) as usize);
        }
        lines
    }

    /// The line an offset stands on, from 1.
    pub fn at(&self, offset: u32) -> u32 {
        self.0.partition_point(|start| *start <= offset as usize) as u32
    }

    /// The column a byte offset of `source`, the text these lines are of, stands at, from 1, in UTF-16 code units as
    /// a source map counts them.
    pub fn column(&self, source: &str, offset: u32) -> u32 {
        let start = self.0[self.at(offset) as usize - 1];
        source.get(start..offset as usize).map_or(0, |text| text.encode_utf16().count()) as u32 + 1
    }

    /// The line a span ends on: the line of its last character, so a declaration
    /// ending at a line break ends on the line it closes, and an empty span
    /// on the line it starts.
    pub fn last(&self, span: oxc_span::Span) -> u32 {
        self.at(span.end.saturating_sub(1).max(span.start))
    }

    /// The offset each line starts at, the first line first.
    pub fn starts(&self) -> &[usize] {
        &self.0
    }
}
