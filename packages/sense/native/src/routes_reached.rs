//! The routes a set of files reaches, and the recorded cases whose page paths fit each.
//!
//! Two kinds of evidence, kept apart in the answer ([`crate::route_join`]). That
//! a route is reached is read from imports: its page, its handler or a layout
//! around it is one of the files. The visits are read from a recording, which
//! keeps the page paths a case was on and neither their origin nor an address
//! the server redirected, so a line says which paths fit and no more.
//!
//! A run that was not read, or kept no path, is said as that and never as a
//! route without a visit.

// compass: variance-authority.report.agent-surface

use std::collections::{BTreeSet, HashSet};
use std::path::Path;

use napi_derive::napi;
use serde_json::Value;

use crate::checkout_layers::{config_read, physical, Layers};
use crate::help_grep_collapse::plural;
use crate::orient_map_routes::{routes, titles, PathRoute, Routes};
use crate::orient_map_state::{kept, kept_packages, State};
use crate::package_owners::{nearest, packages_above};
use crate::route_join::{reached, served, unread_among, Reached, Served};
use crate::route_visits::{visits, Visited};

/// The cases named beside one route, and the paths named that fit none.
const NAMED: usize = 3;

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
    let Some(cases) = cases else { return unvisited(one, visited) };
    format!("  {} {} a page path that fits it: {}", cases.len(), plural(cases.len(), "case has", "cases have"), few(cases.iter().map(|&at| visited.cases[at].clone())))
}

/// A route no path read was given to, said of the cases whose paths were read and of no other.
fn unvisited(one: &Reached<'_>, visited: &Visited) -> String {
    let unread = visited.unread.len();
    let none = match (visited.kept < visited.total, unread > 0) {
        (true, _) => "no case that kept its page paths has one that fits it",
        (false, true) => "no case read here has a page path that fits it",
        (false, false) => "no recorded case has a page path that fits it",
    };
    let but = if unread == 0 { String::new() } else { format!(", and {unread} {} not read", plural(unread, "recording was", "recordings were")) };
    // Page paths are what a recording keeps, so a handler a page fetched from leaves none.
    let fetched = if one.route.kind == "handler" { "; a request a page makes is not recorded" } else { "" };
    format!("  {none}{but}{fetched}")
}

/// Why nothing is said of the routes where the index keeps no map to read them
/// from; nothing where no manifest above the files names a framework that has any.
fn unmapped(root: &Path, files: &[&str], off: &[String]) -> Vec<String> {
    let packages = root.to_str().map(|root| packages_above(root, files.iter().copied())).unwrap_or_default();
    let directories = packages.iter().enumerate().map(|(at, package)| (package.directory.as_str(), at as u32)).collect();
    if !files.iter().any(|file| nearest(&directories, file).is_some_and(|at| titles(&packages[at as usize], off).next().is_some())) {
        return Vec::new();
    }
    vec![String::new(), format!("No roles are kept beside the source index of {}: `variance index` derives them in a checkout git lists. The routes of these files are read from them.", root.display())]
}

fn joined(names: BTreeSet<&str>) -> String {
    names.into_iter().collect::<Vec<_>>().join(", ")
}

/// The lines that end `discover`'s answer about `files`: the routes they reach,
/// at most `limit`, and the cases whose page paths fit each. None when no package that
/// holds one of them has routes, so the answer there is the files alone.
pub(crate) fn lines(root: &Path, index: &str, files: &[&str], limit: usize) -> Vec<String> {
    let config = config_read(root).ok().flatten();
    let (off, refused) = match crate::conventions::off(root, config.as_ref()) {
        Ok(off) => (off, None),
        Err(why) => (Vec::new(), Some(why)),
    };
    if files.is_empty() {
        return Vec::new();
    }
    // The packages lead the state, so a checkout without a routed application reads no further.
    let packages = kept_packages(index);
    if packages.as_ref().is_some_and(|(_, packages)| !packages.iter().any(|package| titles(package, &off).next().is_some())) {
        return Vec::new();
    }
    let Some((current, state)) = packages.and_then(|_| kept(index)) else { return unmapped(root, files, &off) };
    let owners: BTreeSet<u32> = files.iter().filter_map(|file| state.graph.file_index(file)).map(|at| state.graph.owner[at]).collect();
    let conventions: BTreeSet<_> = owners.iter().filter_map(|&owner| state.manifests.get(owner as usize)).flat_map(|package| titles(package, &off)).collect();
    if conventions.is_empty() {
        return Vec::new();
    }
    if let Some(why) = refused {
        return vec![String::new(), format!("The routes of these files were not read: {why}.")];
    }
    let Routes { routes: all, unread } = routes(&state, &off);
    let asked: HashSet<&str> = files.iter().copied().collect();
    let unread = unread_among(unread, &asked);
    if all.is_empty() && unread.is_empty() {
        return Vec::new();
    }
    let found = reached(&all, &asked);
    let mut lines = vec![String::new()];
    if !found.is_empty() {
        let conventions: BTreeSet<_> = found.iter().map(|one| one.route.convention.as_str()).collect();
        let wrapped = found.iter().filter(|one| !one.through.is_empty()).count();
        let only = if wrapped == 0 { String::new() } else { format!(", {wrapped} of them through a layout only") };
        lines.push(format!("{} {} one of these files as page, handler or layout{only} ({}, read from imports):", found.len(), plural(found.len(), "route has", "routes have"), joined(conventions)));
        rows(&mut lines, &found, limit, &served_by(root, config.as_ref(), &state, &all));
    } else if unread.is_empty() {
        lines.push(format!("No route has one of these files as its page, handler or layout ({}, read from imports).", joined(conventions)));
    }
    if !unread.is_empty() {
        let rest = unread.len().saturating_sub(limit);
        let more = if rest > 0 { format!(" and {rest} more") } else { String::new() };
        lines.push(format!("Not read as routes, because the path does not follow the file convention: {}{more}", unread[..unread.len() - rest].join(", ")));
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

fn served_by(root: &Path, config: Option<&Value>, state: &State, all: &[PathRoute]) -> Read {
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
            format!(", {} of them with a page path of a recorded case", rest.iter().filter(|one| served.cases.contains_key(&one.row)).count())
        });
        lines.push(format!("{} more {} not shown{unvisited}; a larger limit shows them.", rest.len(), plural(rest.len(), "route", "routes")));
    }
    lines.extend(visited.unread.iter().cloned());
    let Some(served) = served else {
        if visited.total > 0 {
            let none = if visited.unread.is_empty() { "No recorded case" } else { "No case read here" };
            lines.push(format!("{none} kept the page paths it visited, so which cases visit these routes is not known."));
        } else if visited.unread.is_empty() {
            lines.push("No recorded run was read, so which cases visit these routes is not known.".to_owned());
        }
        return;
    };
    let (kept, total) = (visited.kept, visited.total);
    lines.push(format!("Visits are read from the recording, where {kept} of {total} {} kept {} page paths; a path that fits several routes is given to the most specific.", plural(total, "case", "cases"), plural(kept, "its", "their")));
    let shown = || found.iter().take(limit).map(|one| one.row);
    if shown().any(|row| served.together.contains(&row)) {
        lines.push("A recording does not say which of the pages at one address was shown.".to_owned());
    }
    if shown().any(|row| served.cases.contains_key(&row)) {
        lines.push("A recording keeps no origin, so the same path in another application or on another site counts too.".to_owned());
    }
    if shown().any(|row| !served.cases.contains_key(&row)) {
        lines.push("An address the server redirects is not recorded.".to_owned());
    }
    if !served.unfit.is_empty() {
        let count = served.unfit.len();
        lines.push(format!("{count} visited {} no route read here: {}", plural(count, "path fits", "paths fit"), few(served.unfit.iter().cloned())));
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
