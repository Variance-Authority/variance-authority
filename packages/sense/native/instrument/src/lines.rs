//! Where each line of a text starts, which the walk keys a guard's site by and the
//! addon's readers name lines by.

/// The byte each line of one text starts at; a line ends at `\n`.
pub struct Lines(Vec<usize>);

impl Lines {
    pub fn new(source: &str) -> Self {
        let mut starts = vec![0];
        starts.extend(source.match_indices('\n').map(|(at, _)| at + 1));
        Self(starts)
    }

    /// The line a byte offset stands on, from 1.
    pub fn at(&self, offset: u32) -> u32 {
        self.0.partition_point(|start| *start <= offset as usize) as u32
    }

    /// The column a byte offset of `source`, the text these lines are of, stands at, from 1, in UTF-16 code units as
    /// a source map counts them.
    pub fn column(&self, source: &str, offset: u32) -> u32 {
        let start = self.0[self.at(offset) as usize - 1];
        source.get(start..offset as usize).map_or(0, |text| text.encode_utf16().count()) as u32 + 1
    }

    /// The line a span ends on: the line of its last byte, so a declaration
    /// ending at a line break ends on the line it closes, and an empty span
    /// on the line it starts.
    pub fn last(&self, span: oxc_span::Span) -> u32 {
        self.at(span.end.saturating_sub(1).max(span.start))
    }

    /// The byte each line starts at, the first line first.
    pub fn starts(&self) -> &[usize] {
        &self.0
    }
}
