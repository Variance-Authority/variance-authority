//! The roles question: what each counted file is for, read from the state the
//! code map keeps (`orient_map_roles.rs` derives them in the fold).
//!
//! The answer is counted in Rust and handed over a page at a time: the count
//! of each role, the roots with the files each reaches, and the loose ends,
//! each with its folder and the files that import it. Asked about files, it
//! names each one's role and the roots that reach it. The routes a framework's
//! file convention gives (`orient_map_routes.rs`) and those a router is given
//! in code (`orient_map_route_tables.rs`) are read beside them.

// compass: variance-authority.reach.relations

use napi_derive::napi;

use crate::entrypoints::Entrypoint;
use crate::orient_map_roles::Role;
use crate::orient_map_route_tables::{tables, OrientUnreadRoute};
use crate::orient_map_routes::{routes, OrientRoute};

/// The patterns the root config's `entrypoints` declares under one directory,
/// relative to it: `*` within one segment, `**` any number of them.
#[napi(object)]
pub struct OrientEntrypoint {
    pub directory: String,
    pub patterns: Vec<String>,
}

/// The declared entrypoints as the fold reads them; none when the config declares none.
pub(crate) fn declared(entrypoints: Option<Vec<OrientEntrypoint>>) -> Vec<Entrypoint> {
    crate::entrypoints::sorted(entrypoints.unwrap_or_default().into_iter().map(|one| Entrypoint { directory: one.directory, patterns: one.patterns }).collect())
}

#[napi(object)]
pub struct OrientRoleCount {
    /// `production`, `test`, `support` or `loose end`.
    pub role: String,
    pub files: u32,
}

#[napi(object)]
pub struct OrientRoot {
    /// The package's name, or `directory: pattern` for one `entrypoints` declares.
    pub name: String,
    /// `manifest`, `config` or `graph`: who declared it, or that it was computed.
    pub from: String,
    /// The files it starts at.
    pub starts: u32,
    /// The files asked about that it reaches, itself included.
    pub files: u32,
}

#[napi(object)]
pub struct OrientLooseEnd {
    pub path: String,
    /// Its directory, `''` at the root.
    pub folder: String,
    /// Whether a route loads it: it is a page, a handler, or a layout around one.
    pub served: bool,
    /// The counted files that import it, in code-unit order.
    pub importers: Vec<String>,
}

#[napi(object)]
pub struct OrientFileRole {
    pub path: String,
    /// `undefined` for a file the map does not count.
    pub role: Option<String>,
    /// The roots that reach it, as `OrientRoot::name`.
    pub roots: Vec<String>,
    /// Every route it serves: a file convention gives it one, a route table may give it several.
    pub serves: u32,
    /// The first `limit` of those routes, by address.
    pub routes: Vec<OrientRoute>,
    /// Every page it wraps as a layout.
    pub wraps: u32,
    /// The first `limit` of those pages, by address.
    pub wrapped: Vec<OrientRoute>,
}

#[napi(object)]
pub struct OrientRoles {
    /// Whether the roles were derived from the index as it stands now.
    pub current: bool,
    /// The counted files under `from`.
    pub files: u32,
    pub counts: Vec<OrientRoleCount>,
    /// The roots that reach a file under `from`, most files first.
    pub roots: Vec<OrientRoot>,
    /// Every loose end under `from`.
    pub loose: u32,
    /// Those of them a route loads.
    pub loose_served: u32,
    /// The loose ends of the page asked, in code-unit order of path.
    pub loose_ends: Vec<OrientLooseEnd>,
    /// Every route under `from`.
    pub routed: u32,
    /// The routes of the page asked, by address, then path.
    pub routes: Vec<OrientRoute>,
    /// Every page or handler under `from` whose path does not read as an address.
    pub unrouted: u32,
    /// The first `limit` of them.
    pub unread: Vec<String>,
    /// Every route a module under `from` declares in code whose address or page did not read.
    pub undeclared: u32,
    /// The first `limit` of them, by module, then line.
    pub unread_routes: Vec<OrientUnreadRoute>,
    /// Each file asked about, as asked.
    pub asked: Vec<OrientFileRole>,
}

/// The counted files that import each of `shown`, in code-unit order, read off
/// the source index at `index` (`importers` in `chain_lookup.rs`); none when no
/// index is published there.
fn importers(index: &str, paths: &[String], shown: &[usize]) -> napi::Result<Vec<Vec<String>>> {
    let unread = |error: String| napi::Error::from_reason(format!("the source index at {index} did not read: {error}"));
    let Some(chain) = crate::index_chain::read_chain(index).map_err(unread)? else { return Ok(vec![Vec::new(); shown.len()]) };
    let segments: Vec<&[u8]> = chain.segments.iter().map(|segment| &segment[..]).collect();
    let layers = crate::compact::opened(&segments, "segment").map_err(unread)?;
    Ok(shown
        .iter()
        .map(|&at| {
            let mut by: Vec<String> = crate::chain_lookup::importers(&layers, &paths[at])
                .into_iter()
                .map(|(file, _)| file)
                .filter(|file| crate::order::index_of(paths, file).is_some())
                .map(str::to_owned)
                .collect();
            by.sort_by(|a, b| crate::order::code_unit(a, b));
            by.dedup();
            by
        })
        .collect())
}

/// The roles kept beside the index at `index`, of the files under the
/// directory `from` (every counted file when it is empty or absent): counted,
/// with the roots that reach them, and the first `limit` loose ends and routes.
/// `files` are each answered with their role, roots and routes. `root` is the
/// checkout, whose modules are read for the routes they declare, and `off`
/// names the conventions not to read. `undefined` when no map with roles is kept there.
/// bound: the files the caller names, one root per package or declared pattern, and at most `limit` loose ends, routes, unread paths, unread routes, routes of one file and pages of one layout
#[napi(catch_unwind)]
pub fn orient_roles(root: String, index: String, from: Option<String>, files: Option<Vec<String>>, limit: u32, off: Option<Vec<String>>) -> napi::Result<Option<OrientRoles>> {
    let Some((current, state)) = crate::orient_map_state::kept(&index) else { return Ok(None) };
    let graph = &state.graph;
    let roles = &graph.roles;
    let prefix = from.map(|from| from.trim_matches('/').to_owned()).filter(|from| !from.is_empty() && from != ".");
    let under = |path: &str| prefix.as_ref().is_none_or(|prefix| path.strip_prefix(prefix.as_str()).is_some_and(|rest| rest.starts_with('/')));
    let inside: Vec<usize> = (0..graph.paths.len()).filter(|&at| under(&graph.paths[at])).collect();
    let mut counts = [0u32; 4];
    let mut reached = vec![0u32; roles.roots.len()];
    for &at in &inside {
        counts[roles.role[at] as usize] += 1;
        for &root in &roles.reach[at] {
            reached[root as usize] += 1;
        }
    }
    let name = |root: usize| roles.roots[root].name(&state.shown);
    let unmatched = |root: &crate::orient_map_roles::Root| {
        root.from == crate::orient_map_roles::Origin::Config && root.starts == 0 && root.declared.split_once(": ").is_some_and(|(directory, _)| meets(directory, prefix.as_deref()))
    };
    let mut roots: Vec<OrientRoot> = (0..roles.roots.len())
        // A declared pattern that starts at nothing, matching no file or only
        // tests, is named where its directory meets the folder, so a mistyped
        // declaration shows.
        .filter(|&root| reached[root] > 0 || unmatched(&roles.roots[root]))
        .map(|root| OrientRoot { name: name(root), from: roles.roots[root].from.word().to_owned(), starts: roles.roots[root].starts, files: reached[root] })
        .collect();
    roots.sort_by(|a, b| b.files.cmp(&a.files).then_with(|| crate::order::code_unit(&a.name, &b.name)));
    let loose: Vec<usize> = inside.iter().copied().filter(|&at| roles.role[at] == Role::Loose).collect();
    let off = off.unwrap_or_default();
    let mut served = routes(&state, &off);
    let declared = tables(&root, &index, &state, &off).map_err(|error| napi::Error::from_reason(format!("the source index at {index} did not read: {error}")))?;
    served.routes.extend(declared.routes);
    served.routes.sort_by(|a, b| crate::order::code_unit(&a.address, &b.address).then_with(|| crate::order::code_unit(&a.path, &b.path)));
    let loaded = served.served();
    let shown: Vec<usize> = loose.iter().copied().take(limit as usize).collect();
    let importing = if shown.is_empty() { Vec::new() } else { importers(&index, &graph.paths, &shown)? };
    let loose_ends = shown
        .iter()
        .zip(importing)
        .map(|(&at, by)| {
            let path = &graph.paths[at];
            OrientLooseEnd { path: path.clone(), folder: path.rsplit_once('/').map_or_else(String::new, |(folder, _)| folder.to_owned()), served: loaded.contains(path.as_str()), importers: by }
        })
        .collect();
    let asked = files
        .unwrap_or_default()
        .into_iter()
        .map(|path| match graph.file_index(&path) {
            Some(at) => {
                let under_it = |route: &&OrientRoute| route.layouts.contains(&path);
                OrientFileRole {
                    role: Some(roles.role[at].word().to_owned()),
                    roots: roles.reach[at].iter().map(|&root| name(root as usize)).collect(),
                    serves: served.routes.iter().filter(|route| route.path == path).count() as u32,
                    routes: served.routes.iter().filter(|route| route.path == path).take(limit as usize).cloned().collect(),
                    wraps: served.routes.iter().filter(under_it).count() as u32,
                    wrapped: served.routes.iter().filter(under_it).take(limit as usize).cloned().collect(),
                    path,
                }
            }
            None => OrientFileRole { path, role: None, roots: Vec::new(), serves: 0, routes: Vec::new(), wraps: 0, wrapped: Vec::new() },
        })
        .collect();
    let routed: Vec<&OrientRoute> = served.routes.iter().filter(|route| under(&route.path)).collect();
    let unread_routes: Vec<&OrientUnreadRoute> = declared.unread.iter().filter(|route| under(&route.path)).collect();
    let unread: Vec<&String> = served.unread.iter().filter(|path| under(path)).collect();
    Ok(Some(OrientRoles {
        current,
        files: inside.len() as u32,
        counts: counted(&counts),
        roots,
        loose: loose.len() as u32,
        loose_served: loose.iter().filter(|&&at| loaded.contains(graph.paths[at].as_str())).count() as u32,
        loose_ends,
        routed: routed.len() as u32,
        routes: routed.into_iter().take(limit as usize).cloned().collect(),
        unrouted: unread.len() as u32,
        unread: unread.into_iter().take(limit as usize).cloned().collect(),
        undeclared: unread_routes.len() as u32,
        unread_routes: unread_routes.into_iter().take(limit as usize).cloned().collect(),
        asked,
    }))
}

/// How many files of one package are for what.
#[napi(object)]
pub struct OrientPackageRoles {
    pub package: String,
    /// One count for each role, in the order `orient_roles` counts them.
    pub counts: Vec<OrientRoleCount>,
}

/// Every package's files counted by role, from the state kept beside the index
/// at `index`, in code-unit order of name: one pass over the kept roles, where
/// asking `orient_roles` a directory at a time reads the state once for each.
/// A file no package owns is counted in none.
/// `undefined` when no map with roles is kept there.
/// bound: one row per package
#[napi(catch_unwind)]
pub fn orient_package_roles(index: String) -> Option<Vec<OrientPackageRoles>> {
    let (_, state) = crate::orient_map_state::kept(&index)?;
    let mut counts = vec![[0u32; 4]; state.shown.len()];
    for (role, &owner) in state.graph.roles.role.iter().zip(&state.graph.owner) {
        // A file no package owns stands at `NO_OWNER`, past the last row.
        if let Some(row) = counts.get_mut(owner as usize) {
            row[*role as usize] += 1;
        }
    }
    Some(state.shown.iter().zip(counts).map(|(named, counts)| OrientPackageRoles { package: named.name.clone(), counts: counted(&counts) }).collect())
}

fn counted(counts: &[u32; 4]) -> Vec<OrientRoleCount> {
    Role::ALL.iter().map(|role| OrientRoleCount { role: role.word().to_owned(), files: counts[*role as usize] }).collect()
}

/// Whether a declaration under `directory` covers some of the folder `prefix`
/// asked about: the folder lies under it, or it lies under the folder. The
/// repository root is `""` as the config reader spells it, or `.`.
fn meets(directory: &str, prefix: Option<&str>) -> bool {
    let inside = |path: &str, folder: &str| path.strip_prefix(folder).is_some_and(|rest| rest.starts_with('/'));
    prefix.is_none_or(|prefix| directory.is_empty() || directory == "." || directory == prefix || inside(directory, prefix) || inside(prefix, directory))
}

#[cfg(test)]
mod tests {
    #[test]
    fn a_declaration_meets_a_folder_it_covers_or_holds_the_root_included() {
        for (directory, prefix, met) in [("", Some("src"), true), (".", Some("src"), true), ("apps/web", Some("apps"), true), ("apps", Some("apps/web"), true), ("apps/web", Some("apps/webby"), false), ("lib", None, true)] {
            assert_eq!(super::meets(directory, prefix), met, "{directory} against {prefix:?}");
        }
    }
}
