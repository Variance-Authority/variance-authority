//! The routes an application declares in code, each with the address its
//! table gives: the join of what the modules write (`route_declarations.rs`)
//! with where the index says their imports land.
//!
//! Read when asked, in a package whose manifest depends on the router, from
//! the modules that import it; kept nowhere, so an index costs the same with a
//! router or without. A child's path joins its parents', and a constant is
//! followed to its declaration across one import. What did not read is named by
//! its line and why, and with it every child whose address it was part of.
//!
//! An address is the table's own: a `basename` given to the router is not in it.

// compass: variance-authority.reach.relations

use std::collections::{HashMap, HashSet};

use napi_derive::napi;
use rayon::prelude::*;

use crate::compact::Layer;
use crate::orient_map_read::ByPath;
use crate::orient_map_roles::Role;
use crate::orient_map_routes::{applied, Convention, OrientRoute};
use crate::orient_map_state::State;
use crate::package_owners::Package;
use crate::route_declarations::{declared, string_at, Declared, Page, Routers, Source, Written, REACT, TANSTACK};

const CONVENTIONS: &[Convention] = &[
    Convention { name: "react-router", title: "React Router", when: &REACT },
    Convention { name: "tanstack-router", title: "TanStack Router", when: &TANSTACK },
];

/// A route a module declares whose address or page did not read.
#[napi(object)]
#[derive(Clone, Debug, PartialEq)]
pub struct OrientUnreadRoute {
    /// The module that declares it.
    pub path: String,
    pub line: u32,
    /// Its address, when only its page did not read.
    pub address: Option<String>,
    pub why: String,
}

#[derive(Default)]
pub(crate) struct Tables {
    pub(crate) routes: Vec<OrientRoute>,
    pub(crate) unread: Vec<OrientUnreadRoute>,
}

/// The routes declared in code in every package that depends on a router `off` does not name.
pub(crate) fn tables(root: &str, index: &str, state: &State, off: &[String]) -> Result<Tables, String> {
    let applied = applied(state, off, CONVENTIONS);
    if applied.iter().all(Vec::is_empty) {
        return Ok(Tables::default());
    }
    let Some(chain) = crate::index_chain::read_chain(index)? else { return Ok(Tables::default()) };
    let segments: Vec<&[u8]> = chain.segments.iter().map(|segment| &segment[..]).collect();
    let layers = crate::compact::opened(&segments, "segment")?;
    let (graph, by_path) = (&state.graph, ByPath::new());
    let read: Vec<Tables> = (0..graph.paths.len())
        .into_par_iter()
        .filter_map(|at| {
            let read = applied.get(graph.owner[at] as usize).filter(|read| !read.is_empty())?;
            let on = |title: &Convention| read.iter().any(|one| one.name == title.name);
            let path = graph.paths[at].as_str();
            // A router a test builds serves no page of the application.
            if by_path.surely(path) || matches!(graph.roles.role[at], Role::Test | Role::Support) {
                return None;
            }
            module(root, &layers, path, (graph.owner[at], &state.manifests[graph.owner[at] as usize]), Routers { react: on(&CONVENTIONS[0]), tanstack: on(&CONVENTIONS[1]) })
        })
        .collect();
    let mut into = Tables::default();
    for one in read {
        into.routes.extend(one.routes);
        into.unread.extend(one.unread);
    }
    // Two routers given one table declare each entry once.
    into.unread.sort_by(|a, b| crate::order::code_unit(&a.path, &b.path).then_with(|| a.line.cmp(&b.line)));
    into.unread.dedup();
    Ok(into)
}

/// What `path` declares; `None` when it imports no router of `routers`.
fn module(root: &str, layers: &[Layer], path: &str, (owner, package): (u32, &Package), routers: Routers) -> Option<Tables> {
    let file = crate::orient_map_read::file(layers, path, owner)?;
    let router = |name: &str| (routers.react && REACT.contains(&name)) || (routers.tanstack && TANSTACK.contains(&name));
    if !file.requests.iter().any(|request| request.value.is_some_and(router)) {
        return None;
    }
    let mut into = Tables::default();
    match text(root, layers, path).and_then(|source| declared(path, &source, routers)) {
        Ok(found) => {
            let targets = file.requests.iter().filter_map(|request| Some((request.value?, request.to))).collect();
            Join { root, layers, path, package, targets }.join(found, &mut into);
        }
        Err(why) => into.unread.push(OrientUnreadRoute { path: path.to_owned(), line: 1, address: None, why }),
    }
    Some(into)
}

/// The text of `file`, when it is the one the index read.
fn text(root: &str, layers: &[Layer], file: &str) -> Result<String, String> {
    let digest = crate::chain_lookup::record(layers, file).and_then(|(_, (layer, row))| layers[layer].stored.optional(layers[layer].records.digest.at(row)));
    crate::help::help_uses_answer::consumer::checked_source(root, file, digest).map_err(|_| format!("{file} is not the text the index read: run `variance index`"))
}

struct Join<'a> {
    root: &'a str,
    layers: &'a [Layer<'a>],
    path: &'a str,
    /// The package the module is in.
    package: &'a Package,
    /// Each specifier the module writes, and the file it resolved to.
    targets: HashMap<&'a str, Option<&'a str>>,
}

impl Join<'_> {
    fn join(&self, found: Declared, into: &mut Tables) {
        let mut addresses: Vec<Result<String, String>> = Vec::new();
        for entry in &found.entries {
            let above = entry.parent.map_or(Ok(""), |parent| match &addresses[parent] {
                Ok(address) => Ok(address.as_str()),
                Err(_) => Err(format!("its parent's path, line {}, did not read", found.entries[parent].line)),
            });
            let address = match (&entry.path, above) {
                // An entry that says why it did not read says more than its parent does.
                (Written::Unread(why), _) => Err(why.clone()),
                (_, Err(why)) => Err(why),
                (Written::Absent, Ok(above)) => under(above, ""),
                (Written::Text(text), Ok(above)) => under(above, text),
                (Written::Imported { specifier, name, members }, Ok(above)) => self.constant(specifier, name, members).and_then(|text| under(above, &text)),
            };
            let shown = address.as_ref().ok().map(|address| shown(address));
            let mut unread = |address, why| into.unread.push(OrientUnreadRoute { path: self.path.to_owned(), line: entry.line, address, why });
            match (&address, &entry.page) {
                (Err(why), _) => unread(None, why.clone()),
                // No path and no index: a layout, which no address leads to by itself.
                (Ok(_), _) if entry.path == Written::Absent && !entry.index => {}
                (Ok(_), Page::Absent) if entry.children => {}
                (Ok(_), Page::Absent) => unread(shown, "it has no `element`, `Component` or `lazy`".to_owned()),
                (Ok(_), Page::Unread(why)) => unread(shown, why.clone()),
                (Ok(_), Page::Renders(components)) => match self.page(components) {
                    Ok(page) => {
                        let route = self.route(shown.unwrap_or_default(), page, &CONVENTIONS[0], entry.line);
                        if !into.routes.contains(&route) {
                            into.routes.push(route);
                        }
                    }
                    Err(why) => unread(shown, why),
                },
            }
            addresses.push(address);
        }
        for (line, id) in found.files {
            match id.and_then(|id| file_route(&id)) {
                Ok(Some(address)) => into.routes.push(self.route(address, self.path.to_owned(), &CONVENTIONS[1], line)),
                Ok(None) => {}
                Err(why) => into.unread.push(OrientUnreadRoute { path: self.path.to_owned(), line, address: None, why }),
            }
        }
    }

    fn route(&self, address: String, page: String, convention: &Convention, line: u32) -> OrientRoute {
        OrientRoute {
            address,
            path: page,
            kind: "page".to_owned(),
            slot: None,
            intercepts: false,
            layouts: Vec::new(),
            convention: convention.title.to_owned(),
            declared: Some(format!("{}:{line}", self.path)),
        }
    }

    /// The string the constant `name` of `specifier` holds at `members`.
    fn constant(&self, specifier: &str, name: &str, members: &[String]) -> Result<String, String> {
        // Off a whole module, the first member is the name it exports.
        let (name, members) = match (name, members) {
            ("*", [first, rest @ ..]) => (first.as_str(), rest),
            _ => (name, members),
        };
        let said = std::iter::once(name).chain(members.iter().map(String::as_str)).collect::<Vec<_>>().join(".");
        let Some(target) = self.targets.get(specifier).copied().flatten() else {
            return Err(format!("`{said}` is imported from `{specifier}`, which resolved to no file"));
        };
        let Some(declaration) = crate::help_origin::declaration_exported(self.layers, target, name) else {
            return Err(format!("`{said}` has no declaration in {target}"));
        };
        if declaration.at != target {
            return Err(format!("`{said}` is declared in {}, more than one import away", declaration.at));
        }
        let source = text(self.root, self.layers, target)?;
        string_at(target, &source, &declaration.name, members).ok_or_else(|| format!("`{said}` is not written as a string in {target}"))
    }

    fn installed(&self, specifier: &str) -> bool {
        let name = crate::specifier::package_of(specifier, &HashSet::new());
        self.package.depends.iter().chain(&self.package.develops).any(|one| Some(one.as_str()) == name)
    }

    /// The one file of the checkout among those `components` come from: a
    /// component of a package the manifest declares, such as `Suspense`, is
    /// around the page, and any other import that did not resolve may be it.
    fn page(&self, components: &[(String, Source)]) -> Result<String, String> {
        let (mut here, mut away): (Vec<(&str, String)>, Vec<String>) = (Vec::new(), Vec::new());
        for (called, source) in components {
            match source {
                Source::Here => here.push((called, self.path.to_owned())),
                Source::Import { specifier, name } => match self.targets.get(specifier.as_str()).copied().flatten() {
                    Some(target) => {
                        let declared = Some(name).filter(|name| *name != "*").and_then(|name| crate::help_origin::declaration_exported(self.layers, target, name));
                        here.push((called, declared.map_or_else(|| target.to_owned(), |one| one.at)));
                    }
                    None if self.installed(specifier) => away.push(format!("`{called}` of `{specifier}`")),
                    None => return Err(format!("`{specifier}`, which it renders, resolved to no file")),
                },
            }
        }
        match &here[..] {
            [(_, page)] => Ok(page.clone()),
            [] if away.is_empty() => Err("its `element` renders no component".to_owned()),
            [] => Err(format!("it renders only {}", away.join(" and "))),
            several => Err(format!("it renders {}, and which of them is the page is not written", several.iter().map(|(called, _)| format!("`{called}`")).collect::<Vec<_>>().join(" and "))),
        }
    }
}

/// `path` under the address `above`, as React Router joins them: an absolute
/// child must start with its parent's address, or the router throws.
fn under(above: &str, path: &str) -> Result<String, String> {
    let path = if path.starts_with('/') {
        path.strip_prefix(above).ok_or_else(|| format!("its path `{path}` does not start with its parent's, `{above}`, and the router refuses it"))?
    } else {
        path
    };
    let mut joined = String::new();
    for next in format!("{above}/{path}").chars() {
        if next != '/' || !joined.ends_with('/') {
            joined.push(next);
        }
    }
    Ok(joined)
}

fn shown(address: &str) -> String {
    match address.trim_end_matches('/') {
        "" => "/".to_owned(),
        rest => rest.to_owned(),
    }
}

/// The address of a TanStack Router route id, or `None` for a layout's, which
/// ends in a segment that takes no part in an address: `_signed`, `(admin)`.
fn file_route(id: &str) -> Result<Option<String>, String> {
    if !id.starts_with('/') || id.contains(['[', ']']) {
        return Err(format!("its route id `{id}` does not read"));
    }
    let silent = |segment: &str| segment.starts_with('_') || (segment.starts_with('(') && segment.ends_with(')'));
    let segments: Vec<&str> = id[1..].split('/').collect();
    if segments.last().is_some_and(|last| silent(last)) {
        return Ok(None);
    }
    // `posts_` is the address `posts`, outside the layout of `posts`.
    let kept: Vec<&str> = segments.into_iter().filter(|segment| !segment.is_empty() && !silent(segment)).map(|segment| segment.strip_suffix('_').unwrap_or(segment)).collect();
    Ok(Some(format!("/{}", kept.join("/"))))
}

#[cfg(test)]
#[path = "orient_map_route_tables_tests.rs"]
mod tests;
