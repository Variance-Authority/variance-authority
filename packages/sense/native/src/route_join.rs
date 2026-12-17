//! The routes a set of files carries, and the visited paths put on them.
//!
//! The two joins behind [`crate::routes_reached`], apart from how they are said:
//! files to routes by what each route loads, and paths to routes by the address
//! each is served at ([`crate::route_applications`]).

// compass: variance-authority.reach.relations

use std::collections::{HashMap, HashSet};

use crate::orient_map_routes::{OrientRoute, PathRoute, UnreadRoute};
use crate::orient_map_state::State;
use crate::route_applications::applications;
use crate::route_visits::Visited;

/// A route some of the files carry.
pub(crate) struct Reached<'a> {
    /// Its row in the application's routes.
    pub(crate) row: usize,
    pub(crate) route: &'a OrientRoute,
    /// The layouts that carry it, when its own file does not.
    pub(crate) through: Vec<&'a str>,
}

/// The layouts of `path` that are among `files`, none of them when `path` is one itself; `None` when neither is.
fn carried<'a>(path: &str, layouts: &'a [String], files: &HashSet<&str>) -> Option<Vec<&'a str>> {
    if files.contains(path) {
        return Some(Vec::new());
    }
    let through: Vec<_> = layouts.iter().map(String::as_str).filter(|layout| files.contains(layout)).collect();
    (!through.is_empty()).then_some(through)
}

/// The routes `files` carry: those whose own file is one first, then by address.
pub(crate) fn reached<'a>(routes: &'a [PathRoute], files: &HashSet<&str>) -> Vec<Reached<'a>> {
    let rows = routes.iter().map(|one| &one.route).enumerate();
    let mut found: Vec<_> = rows.filter_map(|(row, route)| carried(&route.path, &route.layouts, files).map(|through| Reached { row, route, through })).collect();
    let by = crate::order::code_unit;
    found.sort_by(|a, b| b.through.is_empty().cmp(&a.through.is_empty()).then_with(|| by(&a.route.address, &b.route.address)).then_with(|| by(&a.route.path, &b.route.path)));
    found
}

/// The paths of those of `unread` that `files` carry.
pub(crate) fn unread_among(unread: Vec<UnreadRoute>, files: &HashSet<&str>) -> Vec<String> {
    unread.into_iter().filter(|one| carried(&one.path, &one.layouts, files).is_some()).map(|one| one.path).collect()
}

/// The cases on each route, and what of the paths no route took.
#[derive(Default)]
pub(crate) struct Served {
    pub(crate) cases: HashMap<usize, Vec<usize>>,
    /// The routes given a path together with another of their application.
    pub(crate) together: HashSet<usize>,
    /// Paths that fit no route, in the order they are printed.
    pub(crate) unfit: Vec<String>,
}

/// Give each visited path to the routes that serve it, in every application.
pub(crate) fn served(state: &State, routes: &[PathRoute], visited: &Visited) -> Served {
    let applications = applications(state, routes);
    let mut served = Served::default();
    for (path, cases) in &visited.paths {
        let mut fits = false;
        for rows in applications.iter().map(|one| one.serving(path)).filter(|rows| !rows.is_empty()) {
            fits = true;
            if rows.len() > 1 {
                served.together.extend(&rows);
            }
            for row in rows {
                served.cases.entry(row).or_default().extend(cases);
            }
        }
        if !fits {
            served.unfit.push(path.clone());
        }
    }
    for cases in served.cases.values_mut() {
        cases.sort_unstable();
        cases.dedup();
    }
    served.unfit.sort_by(|a, b| crate::order::code_unit(a, b));
    served
}
