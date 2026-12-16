//! Which route an address is served by, decided as Next.js decides it: segment
//! by segment from the left, a fixed segment before a dynamic one, that before
//! a catch-all, and an optional catch-all last.
//!
//! A pattern is an address as [`crate::orient_map_routes`] spells it. Patterns
//! are kept as a tree of segments and an address is walked down it in that
//! order, so the first end it reaches is the most specific route, and what it
//! costs is the address's length and not how many routes there are.

// compass: variance-authority.reach.relations

use std::collections::HashMap;

use crate::orient_map_routes::dynamic;

/// The segments of a path as a browser spells it, each percent-decoded after
/// the split, so an encoded `/` stays inside its segment. One slash at the end is no segment.
fn segments(path: &str) -> Vec<String> {
    let path = path.strip_prefix('/').unwrap_or(path);
    let path = path.strip_suffix('/').unwrap_or(path);
    if path.is_empty() { Vec::new() } else { path.split('/').map(crate::case_said::decoded).collect() }
}

/// Patterns that compete for an address, each with the rows that have it. Two
/// patterns that differ only in a name are one.
#[derive(Default)]
pub(crate) struct Patterns {
    /// The rows whose pattern ends here.
    here: Vec<usize>,
    fixed: HashMap<String, Patterns>,
    one: Option<Box<Patterns>>,
    /// The rows with a catch-all here, which needs a segment.
    rest: Vec<usize>,
    /// Those with `[[...name]]`, which also fits where the address has ended.
    maybe_rest: Vec<usize>,
}

impl Patterns {
    /// `addresses` as patterns, each answered by its row.
    pub(crate) fn of<'a>(addresses: impl Iterator<Item = (usize, &'a str)>) -> Self {
        let mut all = Self::default();
        for (row, address) in addresses {
            all.ends(address).push(row);
        }
        all
    }

    /// Where the rows of the pattern `address` are kept. A folder's name is
    /// taken as it is spelled: a `%20` in it is those three characters.
    fn ends(&mut self, address: &str) -> &mut Vec<usize> {
        let mut at = self;
        for text in address.split('/').filter(|text| !text.is_empty()) {
            at = match dynamic(text) {
                None => at.fixed.entry(text.to_owned()).or_default(),
                Some(false) => at.one.get_or_insert_default(),
                // A catch-all is the last segment of an address.
                Some(true) if text.starts_with("[[") => return &mut at.maybe_rest,
                Some(true) => return &mut at.rest,
            };
        }
        &mut at.here
    }

    /// The rows of the most specific pattern `path` fits; none when it fits no pattern.
    pub(crate) fn serving(&self, path: &str) -> &[usize] {
        self.walked(&segments(path)).unwrap_or_default()
    }

    fn walked(&self, segments: &[String]) -> Option<&[usize]> {
        let found = match segments.split_first() {
            None => Some(self.here.as_slice()).filter(|rows| !rows.is_empty()),
            Some((first, after)) => self
                .fixed
                .get(first)
                .and_then(|next| next.walked(after))
                .or_else(|| self.one.as_ref().and_then(|next| next.walked(after)))
                .or_else(|| Some(self.rest.as_slice()).filter(|rows| !rows.is_empty())),
        };
        found.or_else(|| Some(self.maybe_rest.as_slice()).filter(|rows| !rows.is_empty()))
    }
}

#[cfg(test)]
#[path = "route_match_tests.rs"]
mod tests;
