//! `barrels`: the modules that only hand on other modules' names, that no
//! package entry publishes and no other package imports, each with every import through it and the module
//! to name instead. One answer, for `variance ask barrels` and for the
//! `docs_barrels` tool alike.
//!
//! The name an import takes is followed by ECMAScript's export resolution
//! (`resolve_export.rs`), so a name behind ten barrels answers with the file
//! that holds it. This answer lists and writes no code: a barrel loaded for
//! what it does is said to be one, and an import that takes the module whole
//! is said to.

// compass: variance-authority.report.agent-surface

use std::collections::{HashMap, HashSet};
use std::path::Path;

use napi_derive::napi;

use crate::chain_lookup::{importers, live_records, At};
use crate::compact::Layer;
use crate::help::help_origin::{export_trail, HandedOn, Parsed};
use crate::help::help_page::Page;
use crate::help_grep_collapse::plural;
use crate::help_publish::{opened_chain, OpenedIndex};
use crate::help_surface::{Surface, Value};
use crate::help_usage::{imported_locals, taken};
use crate::order::code_unit;
use crate::package_graph::{join_parses, Crossing};
use crate::package_owners::{Ownership, Package, NO_OWNER};
use crate::package_reexports::republished;

/// What `barrels` is asked: the page, and the barrel or folder to answer for alone.
pub(crate) struct Asked<'a> {
    pub page: Page,
    pub from: Option<&'a str>,
    pub surface: Surface<'a>,
}

/// The checkout an answer reads.
struct Checkout<'a> {
    owners: &'a Ownership,
    layers: &'a [Layer<'a>],
    barrels: HashSet<&'a str>,
}

/// The barrels no package entry publishes, most imported first; refused when `from` names none of them.
pub(crate) fn barrels(root: &str, owners: &Ownership, layers: &[Layer], asked: &Asked) -> Result<String, String> {
    let mut code: Vec<Crossing> = live_records(layers)
        .into_iter()
        .filter(|(file, _)| crate::journeys_graph::code(file))
        .map(|(file, at)| crossing(file, at))
        .collect();
    join_parses(layers, &mut code);
    let found: HashSet<&str> = code.iter().filter(|one| one.parse.is_some_and(|(layer, row)| is_barrel(&layers[layer], row))).map(|one| one.file).collect();
    let files: Vec<&str> = code.iter().map(|one| one.file).collect();
    let published = published(root, owners, &files, &found);
    let checkout = Checkout { owners, layers, barrels: found };

    let from = asked.from.map(|from| from.trim_start_matches("./").trim_end_matches('/')).filter(|from| !from.is_empty() && *from != ".");
    let within = |file: &str| from.is_none_or(|from| file == from || file.strip_prefix(from).is_some_and(|rest| rest.starts_with('/')));
    if let Some(from) = from.filter(|from| files.contains(from)) {
        if published.contains(from) { return Err(format!("{from} is published by an entry of its package, so its imports may come from outside this checkout and it is not listed.")) }
        if checkout.barrels.contains(from) && crossed(&checkout, from, &importers(layers, from)) { return Err(format!("{from} is imported by another package, which should not name a module inside this one, so it is not listed.")) }
        if !checkout.barrels.contains(from) { return Err(format!("{from} is no barrel: it declares something of its own, or exports nothing it takes from another module.")) }
    }
    if let Some(from) = from.filter(|_| !files.iter().any(|file| within(file))) {
        return Err(format!("The source index holds no JavaScript or TypeScript file at {from}."));
    }

    let (across, mut listed): (Vec<_>, Vec<_>) = checkout
        .barrels
        .iter()
        .filter(|file| within(file) && !published.contains(*file))
        .map(|&file| (file, importers(layers, file)))
        .partition(|(file, by)| crossed(&checkout, file, by));
    listed.sort_unstable_by(|a, b| b.1.len().cmp(&a.1.len()).then_with(|| code_unit(a.0, b.0)));

    let published = checkout.barrels.iter().filter(|file| within(file) && published.contains(*file)).count();
    let left = [(published, "a package entry publishes", "code outside this checkout may import"), (across.len(), "another package imports", "a rewrite would name a module inside")]
        .into_iter()
        .filter(|(count, ..)| *count > 0)
        .map(|(count, which, why)| format!("{} {which} {} left out: {why} {}.", counted(count, "barrel", "barrels"), if count == 1 { "is" } else { "are" }, if count == 1 { "it" } else { "them" }))
        .reduce(|one, other| format!("{one}\n{other}"));
    if listed.is_empty() {
        return Ok(["No barrel here is internal to its package.".to_owned()].into_iter().chain(left).collect::<Vec<_>>().join("\n\n"));
    }

    let total = listed.len();
    let shown = &listed[asked.page.rows(total)];
    let effects: HashSet<String> = crate::side_effects::declared_effects(root.to_owned(), shown.iter().map(|(file, _)| (*file).to_owned()).collect()).into_iter().collect();
    let offset = asked.surface.input("offset");
    let mut said = vec![format!("{} internal to one package, most imported first. Each line is an import through the barrel, then the module that holds the name:", counted(total, "barrel", "barrels"))];
    said.extend(left);
    said.extend(asked.page.above(total, &offset));
    said.extend(shown.iter().map(|(file, by)| paragraph(&checkout, file, by, effects.contains(*file), asked)));
    said.extend(asked.page.below(total, &offset));
    Ok(said.join("\n\n"))
}

/// Whether a file of another package is among the importers of `barrel`: what other packages import is an entry, declared or not.
fn crossed(checkout: &Checkout, barrel: &str, by: &[(&str, At)]) -> bool {
    let home = checkout.owners.owner(barrel);
    by.iter().any(|(file, _)| checkout.owners.owner(file) != home)
}

fn counted<'a>(count: usize, one: &'a str, many: &'a str) -> String {
    format!("{count} {}", plural(count, one, many))
}

fn crossing(file: &str, at: At) -> Crossing<'_> {
    Crossing { file, owner: NO_OWNER, others: Vec::new(), at, parse: None }
}

/// Whether the parse at `row` declares nothing of its own and exports only what it takes from other modules.
fn is_barrel(layer: &Layer, row: usize) -> bool {
    let (text, parses) = (&layer.stored, &layer.parses);
    let exports = parses.exports.range(row);
    if parses.exports_present[row] != 1 || exports.is_empty() || !parses.symbols.range(row).is_empty() {
        return false;
    }
    let imported = std::cell::OnceCell::new();
    exports.into_iter().all(|export| {
        text.optional(parses.export_from.at(export)).is_some()
            || text.optional(parses.export_local.at(export)).is_some_and(|local| imported.get_or_init(|| imported_locals(layer, row)).contains(local))
    })
}

/// Of `files`, the ones an entry of a package that holds a barrel resolves to.
fn published<'a>(root: &str, owners: &Ownership, files: &[&'a str], barrels: &HashSet<&str>) -> HashSet<&'a str> {
    let packages: Vec<&Package> = owners.holding(barrels.iter().copied());
    let held: HashMap<&str, u32> = packages.iter().enumerate().map(|(at, package)| (package.directory.as_str(), at as u32)).collect();
    let (mut counted, mut owner) = (Vec::new(), Vec::new());
    for &file in files {
        let by = owners.owner(file);
        let Some(&at) = (by != NO_OWNER).then(|| held.get(owners.directory(by))).flatten() else { continue };
        counted.push(file);
        owner.push(at);
    }
    let at: HashMap<&str, usize> = counted.iter().enumerate().map(|(at, &file)| (file, at)).collect();
    let checkout = crate::resolve::checkout_root(Path::new(root));
    let config = crate::checkout_layers::root_config(&checkout).flatten();
    let tsconfig = crate::checkout_layers::tsconfig(&checkout, config.as_ref()).unwrap_or(crate::resolve::Tsconfig::Auto);
    let notes = crate::orient_map_inputs::Notes::new(&checkout, false, None, tsconfig);
    crate::orient_map_entries::declared(root, &packages, &at, &owner, &notes, |_| true).into_iter().flatten().flat_map(|declared| declared.entries).map(|entry| counted[entry]).collect()
}

/// One barrel: what loading it does, then each import through it.
fn paragraph(checkout: &Checkout, barrel: &str, by: &[(&str, At)], effects: bool, asked: &Asked) -> String {
    let mut lines = Vec::new();
    let mut importing: Vec<Crossing> = by.iter().map(|&(file, at)| crossing(file, at)).collect();
    importing.sort_unstable_by(|a, b| code_unit(a.file, b.file));
    join_parses(checkout.layers, &mut importing);
    for one in &importing {
        lines.extend(through(checkout, one, barrel));
    }
    let mut said = vec![format!("{barrel} — {}", if by.is_empty() { "nothing imports it".to_owned() } else { format!("imported by {}", counted(by.len(), "file", "files")) })];
    if effects {
        said.push("  declares side effects, so removing it changes what loads".to_owned());
    }
    let alone = loaded_alone(checkout, barrel);
    if !alone.is_empty() {
        said.push(format!("  also loads {} and takes no name from it, so removing it may change what runs", alone.join(", ")));
    }
    let rest = lines.len().saturating_sub(asked.page.limit);
    said.extend(lines.iter().take(asked.page.limit).map(|line| format!("  {line}")));
    if rest > 0 {
        let whole = lines.len().to_string();
        said.push(format!("  {rest} more not shown: {}", asked.surface.question("barrels", &[("from", Value::Text(barrel)), ("limit", Value::Text(&whole))])));
    }
    said.join("\n")
}

/// The modules a barrel imports and binds nothing of, as it writes them.
fn loaded_alone(checkout: &Checkout, barrel: &str) -> Vec<String> {
    let Some((_, at)) = crate::chain_lookup::record(checkout.layers, barrel) else { return Vec::new() };
    let mut one = [crossing(barrel, at)];
    join_parses(checkout.layers, &mut one);
    let Some((layer, row)) = one[0].parse else { return Vec::new() };
    let (text, parses) = (&checkout.layers[layer].stored, &checkout.layers[layer].parses);
    parses
        .requests
        .range(row)
        .filter(|&request| parses.request_republishes[request] != 1 && matches!(text.text(parses.request_kind.at(request)), "imports" | "asset") && parses.request_bindings.range(request).is_empty())
        .map(|request| format!("`{}`", text.text(parses.request_value.at(request))))
        .collect()
}

/// Each import of `barrel` that `importer` writes, in the order it writes them.
fn through(checkout: &Checkout, importer: &Crossing, barrel: &str) -> Vec<String> {
    let file = importer.file;
    let (stored, records) = (&checkout.layers[importer.at.0].stored, &checkout.layers[importer.at.0].records);
    let resolved: Vec<Option<&str>> = records.targets.range(importer.at.1).map(|target| stored.optional(records.target_path.at(target))).collect();
    let parsed = importer.parse.filter(|&(layer, row)| checkout.layers[layer].parses.requests.range(row).len() == resolved.len());
    let Some((layer, row)) = parsed else { return vec![format!("{file}  imports it, and which names was not read")] };
    let layer = &checkout.layers[layer];
    let (text, parses) = (&layer.stored, &layer.parses);
    let mut lines = Vec::new();
    for (request, _) in parses.requests.range(row).zip(&resolved).filter(|(_, to)| **to == Some(barrel)) {
        let line = parses.request_line.at(request);
        let kind = text.text(parses.request_kind.at(request));
        if parses.request_republishes[request] == 1 || kind == "reexports" {
            let passed = republished(layer, row).map_or_else(Vec::new, |republished| republished.passed_on(request));
            for one in passed {
                match (one.imported, one.exported) {
                    ("*", None) => {
                        let own = explicit(checkout, file);
                        let names = starred(checkout, barrel, file, &mut HashSet::new());
                        lines.extend(names.into_iter().filter(|(name, _)| !own.contains(name)).map(|(name, target)| format!("{file}:{line}  {name} → {target}, passed on by `export *`")));
                    }
                    ("*", Some(name)) => lines.push(format!("{file}:{line}  the whole module, passed on as {name}")),
                    (name, _) => lines.push(format!("{file}:{line}  {name} → {}, passed on", held(checkout, barrel, name, file))),
                }
            }
            continue;
        }
        let names = taken(layer, row, request, "", "", file, "");
        if names.is_empty() {
            let bound = !parses.request_bindings.range(request).is_empty();
            lines.push(format!("{file}:{line}  {}", if bound || kind != "imports" { "the whole module, no one name of it" } else { "no name: it loads the barrel for its effect" }));
        }
        for (name, _) in names {
            let asked = if name.through_default { "default" } else { name.name.as_str() };
            lines.push(if name.whole && !name.through_default {
                format!("{file}:{}  the whole module, no one name of it", name.line)
            } else {
                let whole = if name.through.is_some() { ", read off the whole module" } else { "" };
                format!("{file}:{}  {asked} → {}{whole}", name.line, held(checkout, barrel, asked, file))
            });
        }
    }
    lines
}

/// The names `file` exports itself, which its stars never answer for.
fn explicit<'a>(checkout: &'a Checkout, file: &str) -> HashSet<&'a str> {
    Parsed::of(checkout.layers, file).map_or_else(HashSet::new, |parsed| parsed.exports().filter_map(|export| export.exported).collect())
}

/// What an `export *` of `barrel` passes on, each name beside what holds it: a star of another barrel is
/// read through, and a star of any other module stays one.
fn starred<'a>(checkout: &'a Checkout, barrel: &str, importer: &str, seen: &mut HashSet<&'a str>) -> Vec<(&'a str, String)> {
    let Some(parsed) = Parsed::of(checkout.layers, barrel) else { return Vec::new() };
    let mut names = Vec::new();
    for one in parsed.handed_on() {
        match (one.exported, one.target) {
            (Some("default"), _) => {}
            (Some(name), _) => names.push((name, held(checkout, barrel, name, importer))),
            (None, Some(to)) if checkout.barrels.contains(to) => {
                if seen.insert(to) { names.extend(starred(checkout, to, importer, seen)) }
            }
            (None, _) => names.push(("*", written(checkout, barrel, barrel, &one, "*"))),
        }
    }
    let mut once = HashSet::new();
    names.retain(|(name, target)| if *name == "*" { once.insert(target.clone()) } else { once.insert((*name).to_owned()) });
    names
}

/// The module that holds what `barrel` exports as `name`, and its name there when that is another. A module of another
/// package is said as the file that reaches across writes it.
fn held(checkout: &Checkout, barrel: &str, name: &str, importer: &str) -> String {
    const UNKNOWN: &str = "cannot be told from the source";
    let Some(trail) = export_trail(checkout.layers, barrel, name) else { return UNKNOWN.to_owned() };
    let home = checkout.owners.owner(barrel);
    if let Some((file, there)) = trail.held.as_ref().filter(|(file, _)| checkout.owners.owner(file) == home) {
        return renamed(if *file == importer { "this file itself" } else { file }, there, name);
    }
    let ends: HashSet<&str> = trail.through.iter().chain(&trail.held).map(|(file, _)| *file).collect();
    // With nothing held in this package, the way leaves it, or leaves the checkout, at one of these files: the outermost
    // that does is the one a file of this package can write as it does.
    for (file, asked) in trail.through.iter().rev().filter(|(file, _)| checkout.owners.owner(file) == home) {
        let Some(parsed) = Parsed::of(checkout.layers, file) else { continue };
        let handed = parsed.handed_on();
        let star = |leads: &dyn Fn(Option<&str>) -> bool| handed.iter().find(|one| one.exported.is_none() && leads(one.target));
        let row = handed.iter().find(|one| one.exported == Some(asked)).or_else(|| star(&|to| to.is_some_and(|to| ends.contains(to)))).or_else(|| star(&|to| to.is_none()));
        let Some(row) = row else { continue };
        let namespace = row.imported == "*" && row.exported.is_some();
        if !namespace && row.target.is_some_and(|to| checkout.owners.owner(to) == home) { continue }
        let there = if row.exported.is_none() { asked } else { row.imported };
        return renamed(&module(checkout, barrel, file, row), there, name);
    }
    UNKNOWN.to_owned()
}

fn written(checkout: &Checkout, barrel: &str, file: &str, row: &HandedOn, name: &str) -> String {
    renamed(&module(checkout, barrel, file, row), "*", name)
}

/// The module `row` of `file` names, as a file beside `barrel` can name it: the checkout's file when the package holds
/// it or the specifier is a path, else the specifier.
fn module(checkout: &Checkout, barrel: &str, file: &str, row: &HandedOn) -> String {
    let home = checkout.owners.owner(barrel);
    match row.target {
        Some(to) if row.written.starts_with('.') || checkout.owners.owner(to) == home => to.to_owned(),
        None if row.written.starts_with('.') => format!("'{}' as {file} writes it", row.written),
        _ => format!("'{}'", row.written),
    }
}

fn renamed(module: &str, there: &str, name: &str) -> String {
    if there == name { module.to_owned() } else { format!("{module} as {there}") }
}

/// [`barrels`] for a tool, over the source index the question holds open; absent when none is published.
///
/// bound: one read of the open index's rows of code, and one answer of at most `limit` barrels of `limit` lines each
#[napi(catch_unwind)]
pub fn answer_barrels(root: String, index: &OpenedIndex, offset: u32, limit: u32, from: Option<String>, shell: Option<String>) -> napi::Result<Option<String>> {
    let said = opened_chain(index, |layers| {
        let owners = Ownership::indexed(&root, index.path(), layers);
        barrels(&root, &owners, layers, &Asked { page: Page { offset: offset as usize, limit: limit as usize }, from: from.as_deref(), surface: Surface(shell.as_deref()) })
    })?;
    said.transpose().map_err(napi::Error::from_reason)
}
