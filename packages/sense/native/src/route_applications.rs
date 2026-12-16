//! Which routes of an application a visited address is given to.
//!
//! Its ordinary pages and handlers compete, and the most specific has the
//! address ([`crate::route_match`]). Two kinds of page are shown at an address
//! beside the one that has it, so each competes apart. A page in a parallel
//! slot is rendered by the layout whose folder holds the slot, so it is given
//! an address only where that layout wraps the page served, or where no
//! ordinary route has the address. An intercepting page stands over the page a
//! reader came from, so it competes with those that intercept from its folder.

// compass: variance-authority.reach.relations

use std::collections::BTreeMap;

use crate::orient_map_routes::OrientRoute;
use crate::orient_map_state::State;
use crate::route_match::Patterns;

/// Pages shown beside the ordinary ones, which compete with each other alone.
struct Beside {
    patterns: Patterns,
    /// The folder that holds their slot, with its `/`; `None` for intercepting pages.
    holder: Option<String>,
}

pub(crate) struct Application {
    ordinary: Patterns,
    beside: Vec<Beside>,
}

/// The text of `path` before its last slot folder, as `orient_map_routes` reads the slot.
fn holder(path: &str) -> &str {
    let at = path.rfind("/@").map_or(0, |at| at + 1);
    &path[..at]
}

/// The text of `path` before the first folder with an intercepting marker.
fn intercepted_from(path: &str) -> &str {
    let at = ["/(.)", "/(..)", "/(...)"].iter().filter_map(|marker| path.find(marker)).min().map_or(0, |at| at + 1);
    &path[..at]
}

/// The applications `routes` belong to, a package each.
pub(crate) fn applications(state: &State, routes: &[OrientRoute]) -> Vec<Application> {
    type Rows = Vec<usize>;
    let mut owners: BTreeMap<Option<u32>, (Rows, BTreeMap<(bool, &str, Option<&str>), Rows>)> = BTreeMap::new();
    for (row, route) in routes.iter().enumerate() {
        let (ordinary, beside) = owners.entry(state.graph.file_index(&route.path).map(|at| state.graph.owner[at])).or_default();
        let slot = route.slot.as_deref();
        if route.intercepts {
            beside.entry((true, intercepted_from(&route.path), slot)).or_default().push(row);
        } else if slot.is_some() {
            beside.entry((false, holder(&route.path), slot)).or_default().push(row);
        } else {
            ordinary.push(row);
        }
    }
    let patterns = |rows: Rows| Patterns::of(rows.into_iter().map(|row| (row, routes[row].address.as_str())));
    owners
        .into_values()
        .map(|(ordinary, beside)| Application {
            ordinary: patterns(ordinary),
            beside: beside.into_iter().map(|((intercepts, folder, _), rows)| Beside { patterns: patterns(rows), holder: (!intercepts).then(|| folder.to_owned()) }).collect(),
        })
        .collect()
}

impl Application {
    /// The rows of `routes` the visited `path` is given to; none when it fits no route.
    pub(crate) fn serving(&self, routes: &[OrientRoute], path: &str) -> Vec<usize> {
        let ordinary = self.ordinary.serving(path);
        let wrapped = |holder: &str| ordinary.is_empty() || ordinary.iter().any(|&row| routes[row].kind == "page" && routes[row].path.starts_with(holder));
        let beside = self.beside.iter().filter(|one| one.holder.as_deref().is_none_or(wrapped)).flat_map(|one| one.patterns.serving(path));
        ordinary.iter().chain(beside).copied().collect()
    }
}
