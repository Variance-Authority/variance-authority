//! Ranges of lines as runs in order, for every question of which lines two
//! lists share: the journeys reader asks it here, and selection through the
//! class in `line_runs_napi.rs`.

/// Inclusive line ranges in ascending order, none touching the next, so each
/// question about them is a binary search.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub(crate) struct LineRuns(Vec<(u32, u32)>);

impl LineRuns {
    /// The lines `ranges` hold. A range that ends above its start holds its first line.
    pub fn of(ranges: &[(u32, u32)]) -> Self {
        let mut sorted = ranges.to_vec();
        sorted.sort_unstable();
        let mut runs: Vec<(u32, u32)> = Vec::with_capacity(sorted.len());
        for (start, end) in sorted {
            let end = end.max(start);
            match runs.last_mut() {
                Some((_, last)) if start <= last.saturating_add(1) => *last = end.max(*last),
                _ => runs.push((start, end)),
            }
        }
        Self(runs)
    }

    pub fn runs(&self) -> &[(u32, u32)] {
        &self.0
    }

    /// The runs that share a line with `first..=last`.
    fn met(&self, first: u32, last: u32) -> &[(u32, u32)] {
        let from = self.0.partition_point(|(_, end)| *end < first);
        let met = self.0[from..].partition_point(|(start, _)| *start <= last);
        &self.0[from..from + met]
    }

    /// Whether `first..=last` shares a line with a run.
    pub fn meet(&self, first: u32, last: u32) -> bool {
        !self.met(first, last).is_empty()
    }

    /// The lines of `first..=last` in no run.
    pub fn outside(&self, first: u32, last: u32) -> Vec<(u32, u32)> {
        let mut rest = Vec::new();
        let mut line = Some(first);
        for (start, end) in self.met(first, last) {
            if let Some(from) = line.filter(|from| from < start) {
                rest.push((from, start - 1));
            }
            line = end.checked_add(1);
        }
        rest.extend(line.filter(|from| *from <= last).map(|from| (from, last)));
        rest
    }
}

/// Refuses a record holding a region that ends above its start: no recorder
/// writes one, and each reader would give it other lines.
pub(crate) fn in_order(starts: &[u32], ends: &[u32]) -> Result<(), String> {
    if starts.iter().zip(ends).any(|(start, end)| end < start) {
        return Err("a region ends above its start".to_owned());
    }
    Ok(())
}

#[cfg(test)]
#[path = "line_runs_tests.rs"]
mod tests;
