//! Which route an address is served by, decided as Next.js decides it: segment
//! by segment from the left, a fixed segment before a dynamic one, that before
//! a catch-all, and an optional catch-all last.
//!
//! A pattern is an address as [`crate::orient_map_routes`] spells it. Patterns
//! are sorted once by that rule, so the first that fits is the most specific. A
//! pattern without a dynamic segment is found by its text, ahead of the rest:
//! nothing that also fits is more specific.

// compass: variance-authority.reach.relations

use std::collections::HashMap;

use crate::orient_map_routes::dynamic;

/// A segment of a pattern, in the order a route that has it is tried.
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
enum Segment {
    Fixed(String),
    One,
    Rest,
    /// `[[...name]]`, which also fits where the address has ended.
    MaybeRest,
}

impl Segment {
    fn of(text: &str) -> Self {
        match dynamic(text) {
            None => Segment::Fixed(text.to_owned()),
            Some(false) => Segment::One,
            Some(true) if text.starts_with("[[") => Segment::MaybeRest,
            Some(true) => Segment::Rest,
        }
    }
}

fn fits(pattern: &[Segment], segments: &[String]) -> bool {
    for (at, segment) in pattern.iter().enumerate() {
        match (segment, segments.get(at)) {
            (Segment::MaybeRest, _) | (Segment::Rest, Some(_)) => return true,
            (Segment::Fixed(text), Some(asked)) if text == asked => {}
            (Segment::One, Some(_)) => {}
            _ => return false,
        }
    }
    pattern.len() == segments.len()
}

/// The segments of a path as a browser spells it, each percent-decoded after
/// the split, so an encoded `/` stays inside its segment. One slash at the end is no segment.
fn segments(path: &str) -> Vec<String> {
    let path = path.strip_prefix('/').unwrap_or(path);
    let path = path.strip_suffix('/').unwrap_or(path);
    if path.is_empty() { Vec::new() } else { path.split('/').map(crate::case_said::decoded).collect() }
}

/// Patterns that compete for an address, each with the rows that have it.
#[derive(Default)]
pub(crate) struct Patterns {
    fixed: HashMap<Vec<String>, Vec<usize>>,
    /// Sorted by specificity. Two patterns that differ only in a name are one shape.
    shaped: Vec<(Vec<Segment>, Vec<usize>)>,
}

impl Patterns {
    /// `addresses` as patterns, each answered by its row.
    pub(crate) fn of<'a>(addresses: impl Iterator<Item = (usize, &'a str)>) -> Self {
        let mut shaped: std::collections::BTreeMap<Vec<Segment>, Vec<usize>> = std::collections::BTreeMap::new();
        let mut fixed: HashMap<Vec<String>, Vec<usize>> = HashMap::new();
        for (row, address) in addresses {
            // As the folders spell it: a `%20` in a folder's name is those three characters.
            let pattern: Vec<_> = address.split('/').filter(|text| !text.is_empty()).map(Segment::of).collect();
            let texts: Option<Vec<_>> = pattern.iter().map(|one| if let Segment::Fixed(text) = one { Some(text.clone()) } else { None }).collect();
            match texts {
                Some(texts) => fixed.entry(texts).or_default().push(row),
                None => shaped.entry(pattern).or_default().push(row),
            }
        }
        Self { fixed, shaped: shaped.into_iter().collect() }
    }

    /// The rows of the most specific pattern `path` fits; none when it fits no pattern.
    pub(crate) fn serving(&self, path: &str) -> &[usize] {
        let segments = segments(path);
        self.fixed
            .get(&segments)
            .or_else(|| self.shaped.iter().find(|(pattern, _)| fits(pattern, &segments)).map(|(_, rows)| rows))
            .map_or(&[], Vec::as_slice)
    }
}

#[cfg(test)]
#[path = "route_match_tests.rs"]
mod tests;
