//! The routes a file convention gives: the address each page and handler is
//! served at, and the layouts that wrap a page.
//!
//! A framework that loads a file by its path leaves no import to walk, so the
//! graph answers one thing for a page, a layout and a script. The path says
//! more. A convention is a row of [`CONVENTIONS`]: the dependency that turns it
//! on, read from the package's own manifest, so `src/pages/Login.tsx` in an application without such a framework is no
//! route. It is read when asked, over the counted files the code map keeps, and
//! kept nowhere. A path the rules do not cover is unread and named, never
//! guessed at.
//!
//! An address is the file convention's alone: a rewrite or a middleware that
//! changes it at run time is not seen.

// compass: variance-authority.reach.relations

use std::collections::{BTreeMap, HashSet};

use napi_derive::napi;

use crate::orient_map_read::ByPath;
use crate::orient_map_roles::Role;
use crate::orient_map_state::State;
use crate::package_owners::Package;

/// One framework's rule: the name the root config turns it off by, what a
/// reader calls it, and the packages that bring it.
pub(crate) struct Convention {
    pub(crate) name: &'static str,
    pub(crate) title: &'static str,
    pub(crate) when: &'static [&'static str],
}

/// `vinext` serves the files Next.js reads, by the same rules.
pub(crate) const CONVENTIONS: &[Convention] = &[Convention { name: "next", title: "Next.js", when: &["next", "vinext"] }];

const COMPONENT: [&str; 4] = [".js", ".jsx", ".ts", ".tsx"];

/// A page or a handler, and the address its path gives it.
#[napi(object)]
#[derive(Clone, Debug, PartialEq)]
pub struct OrientRoute {
    /// The URL pattern, its dynamic segments as the folders spell them: `/search/[collection]`.
    pub address: String,
    pub path: String,
    /// `page` or `handler`.
    pub kind: String,
    /// The parallel slot the page fills at its address, without `@`.
    pub slot: Option<String>,
    /// Whether the page is shown over another while the address changes to this one.
    pub intercepts: bool,
    /// The layouts that wrap it, outermost first.
    pub layouts: Vec<String>,
    /// The convention it was read by, as a reader calls it: `Next.js`, `React Router`.
    pub convention: String,
    /// `file:line` of the code that declares it; absent where its path does.
    pub declared: Option<String>,
}

/// A route read from a path, with what its folders say and its address does not.
pub(crate) struct PathRoute {
    pub(crate) route: OrientRoute,
    /// `None` under `pages/`, whose folders are the address alone.
    pub(crate) folders: Option<Folders>,
}

/// What the App Router reads in the folders of a page beside its address.
#[derive(Debug, Default, PartialEq)]
pub(crate) struct Folders {
    /// Every slot on the way to the file, outermost first; `children` is none.
    pub(crate) slots: Vec<String>,
    /// For an intercepting page, the folders above its first marker.
    pub(crate) over: Option<String>,
}

/// A file the convention would serve but whose path did not read, and the layouts around it.
pub(crate) struct UnreadRoute {
    pub(crate) path: String,
    pub(crate) layouts: Vec<String>,
}

/// Every route of a checkout, and the files under a convention's folder whose path did not read.
#[derive(Default)]
pub(crate) struct Routes {
    pub(crate) routes: Vec<PathRoute>,
    pub(crate) unread: Vec<UnreadRoute>,
}

/// Every file a framework loads for `routes`: the page or handler, and its layouts.
pub(crate) fn loaded(routes: &[OrientRoute]) -> HashSet<&str> {
    routes.iter().flat_map(|route| std::iter::once(&route.path).chain(&route.layouts)).map(String::as_str).collect()
}

/// What a folder's path adds to an address.
#[derive(Debug, PartialEq)]
enum Placed {
    At { segments: Vec<String>, slot: Option<String>, folders: Folders },
    /// In a folder the convention keeps out of routing.
    Private,
    Unread,
}

/// A `[name]`, `[...name]` or `[[...name]]` segment: whether it takes the rest
/// of the address, or `None` for a bracket that closes otherwise.
pub(crate) fn dynamic(segment: &str) -> Option<bool> {
    let optional = segment.strip_prefix("[[...").and_then(|rest| rest.strip_suffix("]]"));
    let inner = optional.or_else(|| segment.strip_prefix('[').and_then(|rest| rest.strip_suffix(']')))?;
    let rest = inner.strip_prefix("...");
    let name = rest.unwrap_or(inner);
    (!name.is_empty() && !name.contains(['[', ']', '.'])).then_some(optional.is_some() || rest.is_some())
}

/// Whether `segments` is an address: every bracket reads, and a catch-all is last.
fn reads(segments: &[String]) -> bool {
    segments.iter().enumerate().all(|(at, segment)| match segment.contains(['[', ']']) {
        true => dynamic(segment).is_some_and(|rest| !rest || at + 1 == segments.len()),
        false => true,
    })
}

/// The levels an intercepting folder climbs (`None` for `(...)`, the root), and
/// the segment after its markers; `None` when the folder carries no marker.
fn intercepting(folder: &str) -> Option<(Option<usize>, &str)> {
    if let Some(rest) = folder.strip_prefix("(...)") {
        return Some((None, rest));
    }
    if let Some(rest) = folder.strip_prefix("(.)") {
        return Some((Some(0), rest));
    }
    // Two levels are the most the framework has a marker for; a third stays in
    // the segment, which then does not read.
    if let Some(rest) = folder.strip_prefix("(..)(..)") {
        return Some((Some(2), rest));
    }
    folder.strip_prefix("(..)").map(|rest| (Some(1), rest))
}

/// Where the App Router serves what lies in `folders`, read outermost first.
fn placed(folders: &[&str]) -> Placed {
    let (mut segments, mut slot, mut read): (Vec<String>, Option<String>, Folders) = (Vec::new(), None, Folders::default());
    if folders.iter().any(|folder| folder.starts_with('_')) {
        return Placed::Private;
    }
    for (at, folder) in folders.iter().enumerate() {
        if let Some(name) = folder.strip_prefix('@') {
            // `children` is the slot every layout has, so a page there fills no other.
            slot = (name != "children").then(|| name.to_owned());
            read.slots.extend(slot.clone());
        } else if let Some((levels, segment)) = intercepting(folder) {
            let keep = match levels {
                None => 0,
                Some(levels) if levels <= segments.len() => segments.len() - levels,
                Some(_) => return Placed::Unread,
            };
            if segment.is_empty() || segment.contains(['(', ')']) {
                return Placed::Unread;
            }
            segments.truncate(keep);
            segments.push(segment.to_owned());
            read.over.get_or_insert_with(|| folders[..at].join("/"));
        } else if folder.len() > 2 && folder.starts_with('(') && folder.ends_with(')') {
            // A group: it orders files and takes no part in the address.
        } else if folder.starts_with('(') {
            return Placed::Unread;
        } else {
            // `%5F` is how a folder spells the `_` that would make it private.
            segments.push(folder.replace("%5F", "_"));
        }
    }
    if reads(&segments) { Placed::At { segments, slot, folders: read } } else { Placed::Unread }
}

/// `file` without the extension of a module the convention loads.
fn stem(file: &str) -> Option<&str> {
    COMPONENT.iter().find_map(|extension| file.strip_suffix(extension)).filter(|stem| !stem.is_empty() && !stem.ends_with(".d"))
}

fn address(segments: &[String]) -> String {
    format!("/{}", segments.join("/"))
}

/// The counted files of one package, and the convention they are read by.
struct Reading<'a> {
    title: &'a str,
    /// The folder the convention reads, from the checkout's root, with its `/`.
    folder: String,
    state: &'a State,
}

impl Reading<'_> {
    /// The file called `name` in `folder`, whichever extension it has.
    fn called(&self, folder: &str, name: &str) -> Option<String> {
        COMPONENT.iter().map(|extension| format!("{folder}{name}{extension}")).find(|path| self.state.graph.file_index(path).is_some())
    }

    fn route(&self, path: &str, segments: &[String], kind: &str, layouts: Vec<String>) -> OrientRoute {
        OrientRoute { address: address(segments), path: path.to_owned(), kind: kind.to_owned(), slot: None, intercepts: false, layouts, convention: self.title.to_owned(), declared: None }
    }

    fn app(&self, path: &str, into: &mut Routes) {
        let inside: Vec<&str> = path[self.folder.len()..].split('/').collect();
        let (file, folders) = inside.split_last().expect("a split yields one part");
        let kind = match stem(file) {
            Some("page") => "page",
            Some("route") => "handler",
            _ => return,
        };
        let layouts = if kind == "page" { self.around(folders) } else { Vec::new() };
        match placed(folders) {
            Placed::Private => {}
            Placed::Unread => into.unread.push(UnreadRoute { path: path.to_owned(), layouts }),
            Placed::At { segments, slot, folders } => {
                let route = OrientRoute { slot, intercepts: folders.over.is_some(), ..self.route(path, &segments, kind, layouts) };
                into.routes.push(PathRoute { route, folders: Some(folders) });
            }
        }
    }

    /// The layouts of the App Router around a page in `folders`, outermost first.
    fn around(&self, folders: &[&str]) -> Vec<String> {
        let mut folder = self.folder.clone();
        let mut layouts: Vec<_> = self.called(&folder, "layout").into_iter().collect();
        for next in folders {
            folder.push_str(next);
            folder.push('/');
            layouts.extend(self.called(&folder, "layout"));
        }
        layouts
    }

    fn pages(&self, path: &str, into: &mut Routes) {
        let Some(inside) = stem(&path[self.folder.len()..]) else { return };
        let mut segments: Vec<String> = inside.split('/').map(str::to_owned).collect();
        if segments.last().is_some_and(|last| last == "index") {
            segments.pop();
        }
        if ["_app", "_document", "_error", "404", "500"].contains(&segments.join("/").as_str()) {
            return;
        }
        let handler = segments.first().is_some_and(|first| first == "api");
        let layouts = if handler { Vec::new() } else { self.called(&self.folder, "_app").into_iter().collect() };
        if reads(&segments) {
            let route = self.route(path, &segments, if handler { "handler" } else { "page" }, layouts);
            into.routes.push(PathRoute { route, folders: None });
        } else {
            into.unread.push(UnreadRoute { path: path.to_owned(), layouts });
        }
    }
}

/// Those of `rows` each package's manifest brings, in the order of `State::manifests`; `off` names the ones the root config turns off.
pub(crate) fn applied<'c>(state: &State, off: &[String], rows: &'c [Convention]) -> Vec<Vec<&'c Convention>> {
    state.manifests.iter().map(|package| brought(package, off, rows)).collect()
}

fn brought<'c>(package: &Package, off: &[String], rows: &'c [Convention]) -> Vec<&'c Convention> {
    let brings = |one: &&Convention| package.depends.iter().chain(&package.develops).any(|name| one.when.contains(&name.as_str()));
    rows.iter().filter(|one| !off.iter().any(|name| name == one.name)).filter(brings).collect()
}

/// The file conventions that read `package`, as a reader calls them; none when its files are no routes.
pub(crate) fn titles(package: &Package, off: &[String]) -> impl Iterator<Item = &'static str> {
    brought(package, off, CONVENTIONS).into_iter().map(|one| one.title)
}

/// The routes of every package a convention reads, by address, then path;
/// `off` names the conventions the root config turns off.
///
/// A file that is surely a test is no route; a folder merely called `test` or
/// `e2e` is part of an address. Where `entrypoints` covers the file, it says
/// what starts, so a page it does not make production is none either.
pub(crate) fn routes(state: &State, off: &[String]) -> Routes {
    let graph = &state.graph;
    let by_path = ByPath::new();
    let applied = applied(state, off, CONVENTIONS);
    let mut by_package: BTreeMap<u32, Vec<usize>> = BTreeMap::new();
    for (at, &owner) in graph.owner.iter().enumerate().filter(|(_, &owner)| applied.get(owner as usize).is_some_and(|read| !read.is_empty())) {
        by_package.entry(owner).or_default().push(at);
    }
    let mut into = Routes::default();
    for (owner, files) in &by_package {
        let package = &state.manifests[*owner as usize];
        for convention in &applied[*owner as usize] {
            let base = if package.directory.is_empty() { String::new() } else { format!("{}/", package.directory) };
            // Both routers lie in one folder, the package's or its `src`: the
            // framework refuses an `app` and a `pages` that lie apart, and where
            // only one is its own, the other is the application's own code.
            let holds = |folder: &str| files.iter().any(|&at| graph.paths[at].starts_with(folder));
            let parent = ["app/", "pages/"].iter().find_map(|router| [base.clone(), format!("{base}src/")].into_iter().find(|parent| holds(&format!("{parent}{router}"))));
            let Some(parent) = parent else { continue };
            for (router, app) in [("app/", true), ("pages/", false)] {
                let reading = Reading { title: convention.title, folder: format!("{parent}{router}"), state };
                for &at in files.iter().filter(|&&at| graph.paths[at].starts_with(reading.folder.as_str())) {
                    let path = graph.paths[at].as_str();
                    let starts = graph.roles.role[at] == Role::Production || !graph.entrypoints.iter().any(|one| one.covers(path));
                    if by_path.surely(path) || !starts {
                        continue;
                    }
                    if app { reading.app(path, &mut into) } else { reading.pages(path, &mut into) }
                }
            }
        }
    }
    into.unread.sort_by(|a, b| crate::order::code_unit(&a.path, &b.path));
    into
}
