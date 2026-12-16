//! The routes a set of files reaches, and the recorded cases that visited each.
//!
//! Two kinds of evidence, kept apart in the answer. That a route is reached is
//! read from imports: its page, its handler or a layout around it is one of the
//! files. That a case visited it is read from a recording, which keeps the page
//! paths a case was on, and a path is given to the most specific route of the
//! application, reached or not ([`crate::route_match`]).
//!
//! A run that was not read, or kept no path, is said as that and never as a
//! route nobody visited.

// compass: variance-authority.reach.relations

use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::Path;

use napi_derive::napi;
use serde_json::Value;

use crate::checkout_layers::{config_read, physical, Layers};
use crate::help_grep_collapse::plural;
use crate::orient_map_routes::{routed, routes, OrientRoute};
use crate::orient_map_state::{kept, kept_packages, State};
use crate::route_match::Patterns;
use crate::route_visits::{visits, Visited};

/// The cases named beside one route, and the paths named that fit none.
const NAMED: usize = 3;

/// The conventions the root config turns off.
fn off(config: Option<&Value>) -> Vec<String> {
    let named = config.and_then(|config| config.get("conventions")).and_then(Value::as_object);
    named.into_iter().flatten().filter(|(_, on)| **on == Value::Bool(false)).map(|(name, _)| name.clone()).collect()
}

/// A route some of the files carry.
struct Reached<'a> {
    /// Its row in the application's routes.
    row: usize,
    route: &'a OrientRoute,
    /// The layouts that carry it, when its own file does not.
    through: Vec<&'a str>,
}

fn reached<'a>(routes: &'a [OrientRoute], files: &HashSet<&str>) -> Vec<Reached<'a>> {
    let mut found: Vec<_> = routes
        .iter()
        .enumerate()
        .filter_map(|(row, route)| {
            let through: Vec<_> = if files.contains(route.path.as_str()) { Vec::new() } else { route.layouts.iter().map(String::as_str).filter(|layout| files.contains(layout)).collect() };
            (files.contains(route.path.as_str()) || !through.is_empty()).then_some(Reached { row, route, through })
        })
        .collect();
    let by = crate::order::code_unit;
    found.sort_by(|a, b| a.through.is_empty().cmp(&b.through.is_empty()).reverse().then_with(|| by(&a.route.address, &b.route.address)).then_with(|| by(&a.route.path, &b.route.path)));
    found
}

/// The cases on each route, and what of the paths no route took.
struct Served {
    cases: HashMap<usize, Vec<usize>>,
    /// Paths that fit no route, in the order they are printed.
    unfit: Vec<String>,
    /// Whether a path fits routes of more than one application.
    shared: bool,
}

/// Give each visited path to the route that serves it. The pages of one
/// application compete, and those filling a parallel slot compete apart: the
/// framework renders both at one address.
fn served(state: &State, routes: &[OrientRoute], visited: &Visited) -> Served {
    let owner = |route: &OrientRoute| state.graph.file_index(&route.path).map(|at| state.graph.owner[at]);
    let mut groups: BTreeMap<(Option<u32>, Option<&str>), Vec<usize>> = BTreeMap::new();
    for (row, route) in routes.iter().enumerate() {
        groups.entry((owner(route), route.slot.as_deref())).or_default().push(row);
    }
    let groups: Vec<_> = groups.into_iter().map(|((owner, _), rows)| (owner, Patterns::of(rows.into_iter().map(|row| (row, routes[row].address.as_str()))))).collect();
    let mut served = Served { cases: HashMap::new(), unfit: Vec::new(), shared: false };
    for (path, cases) in &visited.paths {
        let mut first = None;
        for (owner, patterns) in &groups {
            for &row in patterns.serving(path) {
                served.shared |= *first.get_or_insert(*owner) != *owner;
                served.cases.entry(row).or_default().extend(cases);
            }
        }
        if first.is_none() {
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

/// `first` few of `names`, and how many more there are.
fn few(names: impl ExactSizeIterator<Item = String>) -> String {
    let rest = names.len().saturating_sub(NAMED);
    let named = names.take(NAMED).collect::<Vec<_>>().join(", ");
    if rest > 0 { format!("{named} and {rest} more") } else { named }
}

fn said(one: &Reached<'_>) -> String {
    let route = one.route;
    let slot = route.slot.as_ref().map_or_else(String::new, |slot| format!(" in slot @{slot}"));
    let intercepts = if route.intercepts { ", intercepting" } else { "" };
    let through = if one.through.is_empty() { String::new() } else { format!(", only through layout {}", one.through.join(", ")) };
    format!("- {}{slot}{intercepts} — {} {}{through}", route.address, route.kind, route.path)
}

fn visited_by(one: &Reached<'_>, cases: Option<&Vec<usize>>, visited: &Visited) -> String {
    match cases {
        Some(cases) => format!("  visited by {} {}: {}", cases.len(), plural(cases.len(), "case", "cases"), few(cases.iter().map(|&at| visited.cases[at].clone()))),
        // Page paths are what a recording keeps, so a handler a page fetched from leaves none.
        None if one.route.kind == "handler" => "  no recorded case opened it as a page; a request a page makes is not recorded".to_owned(),
        None => "  no recorded case visited it".to_owned(),
    }
}

/// The lines that end `discover`'s answer about `files`: the routes they reach,
/// at most `limit`, and the cases that visited each. None when no package that
/// holds one of them has routes, so the answer there is the files alone.
pub(crate) fn lines(root: &Path, index: &str, files: &[&str], limit: usize) -> Vec<String> {
    let config = config_read(root).ok().flatten();
    let off = off(config.as_ref());
    // The packages lead the state, so a checkout without a routed application reads no further.
    if files.is_empty() || !kept_packages(index).is_some_and(|(_, packages)| packages.iter().any(|package| routed(package, &off))) {
        return Vec::new();
    }
    let Some((current, state)) = kept(index) else { return Vec::new() };
    let owned = |file: &&str| state.graph.file_index(file).is_some_and(|at| state.manifests.get(state.graph.owner[at] as usize).is_some_and(|package| routed(package, &off)));
    let all = routes(&state, &off).routes;
    if all.is_empty() || !files.iter().any(owned) {
        return Vec::new();
    }
    let asked: HashSet<&str> = files.iter().copied().collect();
    let found = reached(&all, &asked);
    let mut lines = vec![String::new()];
    if found.is_empty() {
        lines.push("No route has one of these files as its page, handler or layout (Next.js, read from imports).".to_owned());
    } else {
        let wrapped = found.iter().filter(|one| !one.through.is_empty()).count();
        let only = if wrapped == 0 { String::new() } else { format!(", {wrapped} of them through a layout only") };
        lines.push(format!("{} {} one of these files as page, handler or layout{only} (Next.js, read from imports):", found.len(), plural(found.len(), "route has", "routes have")));
        rows(&mut lines, &found, limit, &served_by(root, config.as_ref(), &state, &all));
    }
    if !current {
        lines.push("The routes are read from a map of an earlier source index; `variance index` folds it again.".to_owned());
    }
    lines
}

/// What was read of the recordings, and the visits put on the routes when a case kept any.
struct Read {
    visited: Visited,
    served: Option<Served>,
}

fn served_by(root: &Path, config: Option<&Value>, state: &State, all: &[OrientRoute]) -> Read {
    let visited = match Layers::found(root) {
        Ok(layers) => visits(root, &layers, config),
        Err(why) => Visited { unread: vec![format!("The recorded runs were not read: {why}.")], ..Visited::default() },
    };
    let served = (visited.kept > 0).then(|| served(state, all, &visited));
    Read { visited, served }
}

fn rows(lines: &mut Vec<String>, found: &[Reached<'_>], limit: usize, read: &Read) {
    let Read { visited, served } = read;
    for one in found.iter().take(limit) {
        lines.push(said(one));
        if let Some(served) = served {
            lines.push(visited_by(one, served.cases.get(&one.row), visited));
        }
    }
    if found.len() > limit {
        let rest = &found[limit..];
        let unvisited = served.as_ref().map_or_else(String::new, |served| {
            format!(", {} of them visited by a recorded case", rest.iter().filter(|one| served.cases.contains_key(&one.row)).count())
        });
        lines.push(format!("{} more {} not shown{unvisited}; a larger limit shows them.", rest.len(), plural(rest.len(), "route", "routes")));
    }
    lines.extend(visited.unread.iter().cloned());
    let Some(served) = served else {
        if visited.total > 0 {
            lines.push("No recorded case kept the page paths it visited, so which cases visit these routes is not known.".to_owned());
        } else if visited.unread.is_empty() {
            lines.push("No recorded run was read, so which cases visit these routes is not known.".to_owned());
        }
        return;
    };
    let (kept, total) = (visited.kept, visited.total);
    lines.push(format!("Visits are read from the recording, where {kept} of {total} {} kept {} page paths.", plural(total, "case", "cases"), plural(kept, "its", "their")));
    if !served.unfit.is_empty() {
        let count = served.unfit.len();
        lines.push(format!("{count} visited {} no route read here: {}", plural(count, "path fits", "paths fit"), few(served.unfit.iter().cloned())));
    }
    if served.shared {
        lines.push("A visited path that fits routes of several applications is listed under each: a recording does not say which one served it.".to_owned());
    }
}

/// [`lines`] over the files `discover` found in the checkout at `root`, for the tool that renders it here.
///
/// bound: `limit` routes, and a few cases beside each
#[napi(catch_unwind)]
pub fn routes_reached_of(root: String, index: String, files: Vec<String>, limit: u32) -> Vec<String> {
    let files: Vec<&str> = files.iter().map(String::as_str).collect();
    lines(&physical(Path::new(&root)), &index, &files, limit as usize)
}
