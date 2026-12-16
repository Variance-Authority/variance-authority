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

use std::collections::HashMap;
use std::sync::{Arc, Mutex, OnceLock, PoisonError};

use napi_derive::napi;
use rayon::prelude::*;

use crate::compact::Layer;
use crate::help_origin::Parsed;
use crate::orient_map_read::{ByPath, Request};
use crate::orient_map_roles::Role;
use crate::orient_map_routes::{applied, Convention, OrientRoute};
use crate::orient_map_state::State;
use crate::orient_map_tables::{package_of, Context};
use crate::package_owners::Package;
use crate::route_declarations::{declared, target, Declared, FileRoute, Page, Rendered, Router, Source, Target, Written, REACT, TANSTACK};

const REACT_ROUTER: Convention = Convention { name: "react-router", title: "React Router", when: REACT.packages };
const TANSTACK_ROUTER: Convention = Convention { name: "tanstack-router", title: "TanStack Router", when: TANSTACK.packages };
pub(crate) const CONVENTIONS: &[Convention] = &[REACT_ROUTER, TANSTACK_ROUTER];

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
    let context = crate::orient_map_read::context(&graph.paths, &[], &[], &state.manifests);
    let targets = Targets::default();
    let read: Vec<Tables> = (0..graph.paths.len())
        .into_par_iter()
        .filter_map(|at| {
            let read = applied.get(graph.owner[at] as usize).filter(|read| !read.is_empty())?;
            let routers: Vec<&Router> = [(&REACT_ROUTER, &REACT), (&TANSTACK_ROUTER, &TANSTACK)].into_iter().filter(|(one, _)| read.iter().any(|on| on.name == one.name)).map(|(_, router)| router).collect();
            let path = graph.paths[at].as_str();
            // A router a test builds serves no page of the application.
            if by_path.surely(path) || matches!(graph.roles.role[at], Role::Test | Role::Support) {
                return None;
            }
            module(Ask { root, layers: &layers, context: &context, targets: &targets }, path, graph.owner[at], &state.manifests, &routers)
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

/// What `path` declares; `None` when it imports no name of `routers` that makes routes.
fn module(ask: Ask, path: &str, owner: u32, manifests: &[Package], routers: &[&Router]) -> Option<Tables> {
    let file = crate::orient_map_read::file(ask.layers, path, owner)?;
    let declares = |request: &Request| request.kind != "type" && request.value.is_some_and(|value| routers.iter().any(|router| router.declares(value, &request.names)));
    if !file.requests.iter().any(declares) {
        return None;
    }
    let mut into = Tables::default();
    match text(ask.root, ask.layers, path).and_then(|source| declared(path, &source, routers)) {
        Ok(found) => {
            // A type import resolves by other rules, so where it leads says
            // nothing of the value of the same specifier.
            let resolved = file.requests.iter().filter(|request| request.kind != "type").filter_map(|request| Some((request.value?, request.to?))).collect();
            Join { ask, path, package: &manifests[owner as usize], resolved }.join(found, &mut into);
        }
        Err(why) => into.unread.push(OrientUnreadRoute { path: path.to_owned(), line: 1, address: None, why }),
    }
    Some(into)
}

/// The text of `file`, when it is the one the index read.
fn text(root: &str, layers: &[Layer], file: &str) -> Result<String, String> {
    let digest = crate::chain_lookup::record(layers, file).and_then(|(_, (layer, row))| layers[layer].stored.optional(layers[layer].records.digest.at(row)));
    crate::parse_origin::checked_source(root, file, digest).map_err(|_| format!("{file} is not the text the index read: run `variance index`"))
}

/// Where a component comes from.
enum Came {
    /// A file of the checkout.
    File(String),
    /// A package that is installed, not written here.
    Installed(String),
}

/// Each file that constants or components are taken from, read once for every module that does.
#[derive(Default)]
struct Targets(Mutex<HashMap<String, Arc<OnceLock<Result<Target, String>>>>>);

/// What every module of one ask is read with.
#[derive(Clone, Copy)]
struct Ask<'a> {
    root: &'a str,
    layers: &'a [Layer<'a>],
    context: &'a Context<'a>,
    targets: &'a Targets,
}

impl Ask<'_> {
    /// What `said` finds in `file`, or why the file did not read.
    fn target<T>(&self, file: &str, said: impl FnOnce(&Target) -> T) -> Result<T, String> {
        let held = Arc::clone(self.targets.0.lock().unwrap_or_else(PoisonError::into_inner).entry(file.to_owned()).or_default());
        let read = held.get_or_init(|| target(file, &text(self.root, self.layers, file)?).map_err(|why| format!("{file} did not read: {why}")));
        read.as_ref().map(said).map_err(Clone::clone)
    }
}

struct Join<'a> {
    ask: Ask<'a>,
    path: &'a str,
    /// The package the module is in.
    package: &'a Package,
    /// Each specifier the module takes a value by that resolved, and the file it did to.
    resolved: HashMap<&'a str, &'a str>,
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
                        let route = self.route(shown.unwrap_or_default(), page, &REACT_ROUTER, entry.line);
                        if !into.routes.contains(&route) {
                            into.routes.push(route);
                        }
                    }
                    Err(why) => unread(shown, why),
                },
            }
            addresses.push(address);
        }
        for FileRoute { line, id, page } in found.files {
            let mut unread = |address, why| into.unread.push(OrientUnreadRoute { path: self.path.to_owned(), line, address, why });
            match (id.and_then(|id| file_route(&id)), page) {
                (Ok(Some(address)), Ok(())) => into.routes.push(self.route(address, self.path.to_owned(), &TANSTACK_ROUTER, line)),
                (Ok(Some(address)), Err(why)) => unread(Some(address), why),
                (Ok(None), _) => {}
                (Err(why), _) => unread(None, why),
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
        let Some(target) = self.resolved.get(specifier).copied() else {
            return Err(format!("`{said}` is imported from `{specifier}`, which resolved to no file"));
        };
        let Some(declaration) = crate::help_origin::declaration_exported(self.ask.layers, target, name) else {
            return Err(format!("`{said}` has no declaration in {target}"));
        };
        if declaration.at != target {
            return Err(format!("`{said}` is declared in {}, more than one import away", declaration.at));
        }
        self.ask.target(target, |held| held.string(&declaration.name, members))?.ok_or_else(|| format!("`{said}` is not followed to a string in {target}"))
    }

    /// Whether `specifier`, which resolved to no file, names a package the
    /// manifest declares and this checkout does not hold: one it holds is its
    /// own code, left unresolved.
    fn installed(&self, specifier: &str) -> bool {
        let name = package_of(specifier);
        !self.ask.context.named.contains_key(name) && self.package.depends.iter().chain(&self.package.develops).any(|one| one == name)
    }

    /// Where the component `source` is written.
    fn came(&self, source: &Source) -> Result<Came, String> {
        let (specifier, name) = match source {
            Source::Here => return Ok(Came::File(self.path.to_owned())),
            Source::Import { specifier, name } => (specifier, Some(name)),
            Source::Module { specifier } => (specifier, None),
        };
        match self.resolved.get(specifier.as_str()).copied() {
            Some(target) if crate::orient_map_read::installed(target) => Ok(Came::Installed(specifier.clone())),
            Some(target) => name.map_or_else(|| self.handed(target), |name| self.declaring(target, name)).map(Came::File),
            None if self.installed(specifier) => Ok(Came::Installed(specifier.clone())),
            None => Err(format!("`{specifier}`, which it renders, resolved to no file")),
        }
    }

    /// Whether `target` itself exports `name` as an expression, such as
    /// `export default memo(Page)`, which no declaration stands for.
    fn exports(&self, target: &str, name: &str, expression: bool) -> bool {
        Parsed::of(self.ask.layers, target).is_some_and(|parsed| parsed.exports().any(|one| one.exported == Some(name) && (!expression || (one.from.is_none() && one.local.is_none()))))
    }

    /// The file that declares the component `target` exports as `name`.
    fn declaring(&self, target: &str, name: &str) -> Result<String, String> {
        let (at, declared) = match crate::help_origin::declaration_exported(self.ask.layers, target, name) {
            Some(one) => (one.at, one.name),
            None if self.exports(target, name, true) => (target.to_owned(), name.to_owned()),
            None => return Err(format!("`{name}` is not followed to a component in {target}")),
        };
        if self.ask.target(&at, |held| held.holds_component(&declared))? { Ok(at) } else { Err(format!("`{declared}` is not followed to a component in {at}")) }
    }

    /// `target`, loaded and handed to a function: the page, when what a route
    /// takes from a module, its `default` or `Component`, is a component written
    /// there, and it passes on nothing other files declare.
    fn handed(&self, target: &str) -> Result<String, String> {
        let passes = crate::orient_map_read::file(self.ask.layers, target, 0).is_none_or(|file| file.requests.iter().any(|request| request.republishes));
        let mut given = ["default", "Component"].into_iter().filter(|name| self.exports(target, name, false)).peekable();
        let own = !passes && given.peek().is_some() && given.all(|name| self.declaring(target, name).is_ok_and(|at| at == target));
        if own { Ok(target.to_owned()) } else { Err(format!("which component it takes from {target} is not followed")) }
    }

    /// The file of the one component of the checkout an entry renders. One of an
    /// installed package, such as `Suspense`, may stand around it; anywhere else
    /// it may be the page itself.
    fn page(&self, renders: &[Rendered]) -> Result<String, String> {
        let (mut here, mut away): (Vec<(usize, String)>, Vec<(usize, String)>) = (Vec::new(), Vec::new());
        for (at, one) in renders.iter().enumerate() {
            match self.came(&one.source)? {
                Came::File(path) => here.push((at, path)),
                Came::Installed(specifier) => away.push((at, format!("`{}` of `{specifier}`", one.called))),
            }
        }
        // One component written twice is one page.
        here.dedup_by(|b, a| renders[a.0].source == renders[b.0].source);
        let open = "and which of them is the page is not written";
        let [(at, page)] = &here[..] else {
            let said = |list: Vec<String>| list.join(" and ");
            return Err(match (&here[..], &away[..]) {
                ([], []) => "its `element` renders no component".to_owned(),
                ([], _) => format!("it renders only {}", said(away.into_iter().map(|(_, one)| one).collect())),
                _ => format!("it renders {}, {open}", said(here.iter().map(|(at, _)| format!("`{}`", renders[*at].called)).collect())),
            });
        };
        match away.iter().find(|(around, _)| !renders[*at].within.contains(around)) {
            None => Ok(page.clone()),
            Some((other, said)) => {
                let place = if renders[*other].within.contains(at) { "inside" } else { "beside" };
                Err(format!("it renders {said} {place} `{}`, {open}", renders[*at].called))
            }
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
