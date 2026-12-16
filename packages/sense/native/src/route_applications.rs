//! Which routes of an application a visited address is given to.
//!
//! Every page and handler competes, a page in a parallel slot with the rest:
//! Next.js gives a slot page its own address. The most specific address wins
//! ([`crate::route_match`]), and every page at it is given the visit, since the
//! framework renders them together. A catch-all page is also rendered at the
//! longer addresses below it, in the slots no page there fills ([`filled`]).
//!
//! An intercepting page stands over the page a reader came from, so it competes
//! apart, with those that intercept from its folder.

// compass: variance-authority.reach.relations

use std::collections::BTreeMap;
use std::ops::Bound;

use crate::orient_map_routes::PathRoute;
use crate::orient_map_state::State;
use crate::route_match::Patterns;

pub(crate) struct Application {
    pages: Patterns,
    /// The intercepting pages, by the folder they intercept from and their slot.
    over: Vec<Patterns>,
}

/// The text of `address` before its catch-all, with the `/`. `None` for an
/// optional catch-all, which the framework does not fill in.
fn base(address: &str) -> Option<&str> {
    address.find("[...").filter(|&at| !address[..at].ends_with('[')).map(|at| &address[..at])
}

/// The catch-all pages of `rows` at the addresses they are filled in at, by the
/// rule of `normalizeCatchAllRoutes` in Next.js: an address that starts with
/// the catch-all's text takes it when no page there has the same slots, and the
/// catch-all in the deepest folder is tried first.
fn filled<'a>(routes: &'a [PathRoute], rows: &[usize]) -> Vec<(usize, &'a str)> {
    let mut at: BTreeMap<&str, Vec<&[String]>> = BTreeMap::new();
    let mut rest = Vec::new();
    for &row in rows {
        let one = &routes[row];
        // Under `pages/` no slot is read, and beside a handler no page is shown.
        let (Some(folders), "page") = (&one.folders, one.route.kind.as_str()) else { continue };
        at.entry(&one.route.address).or_default().push(&folders.slots);
        rest.extend(base(&one.route.address).map(|base| (row, base, folders.slots.as_slice())));
    }
    rest.sort_by_key(|&(row, ..)| std::cmp::Reverse(routes[row].route.path.matches('/').count()));
    let mut filled = Vec::new();
    for (row, base, slots) in rest {
        // Past `base` itself: a catch-all needs a segment.
        for (address, taken) in at.range_mut::<str, _>((Bound::Excluded(base), Bound::Unbounded)).take_while(|(address, _)| address.starts_with(base)) {
            if !taken.contains(&slots) {
                taken.push(slots);
                filled.push((row, *address));
            }
        }
    }
    filled
}

/// The applications `routes` belong to, a package each.
pub(crate) fn applications(state: &State, routes: &[PathRoute]) -> Vec<Application> {
    type Over<'a> = BTreeMap<(&'a str, Option<&'a str>), Vec<usize>>;
    let mut owners: BTreeMap<Option<u32>, (Vec<usize>, Over<'_>)> = BTreeMap::new();
    for (row, one) in routes.iter().enumerate() {
        let (pages, over) = owners.entry(state.graph.file_index(&one.route.path).map(|at| state.graph.owner[at])).or_default();
        match one.folders.as_ref().and_then(|folders| folders.over.as_deref()) {
            Some(folder) => over.entry((folder, one.route.slot.as_deref())).or_default().push(row),
            None => pages.push(row),
        }
    }
    let own = |rows: Vec<usize>| rows.into_iter().map(|row| (row, routes[row].route.address.as_str()));
    owners
        .into_values()
        .map(|(pages, over)| {
            let filled = filled(routes, &pages);
            Application { pages: Patterns::of(own(pages).chain(filled)), over: over.into_values().map(|rows| Patterns::of(own(rows))).collect() }
        })
        .collect()
}

impl Application {
    /// The rows the visited `path` is given to; none when it fits no route.
    pub(crate) fn serving(&self, path: &str) -> Vec<usize> {
        std::iter::once(&self.pages).chain(&self.over).flat_map(|one| one.serving(path)).copied().collect()
    }
}
