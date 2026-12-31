//! `barrels`: the modules that export only names they take from other modules,
//! that no package entry publishes and no other package imports, each with
//! every import through it and the module to name instead. One answer, for
//! `variance ask barrels` and for the `docs_barrels` tool alike.
//!
//! The name an import takes is followed by ECMAScript's export resolution
//! (`resolve_export.rs`), so a name behind ten barrels answers with the file
//! that holds it. What a package publishes is read off the code map. This
//! answer lists and writes no code: a barrel loaded for what it does is said
//! to be one, and an import that takes the module whole is said to.

// compass: variance-authority.report.agent-surface

use std::collections::{BTreeMap, HashSet};

use napi_derive::napi;

use crate::chain_lookup::{importers, live_records, At};
use crate::compact::Layer;
use crate::help::help_origin::{export_trail, star_passes, HandedOn, Parsed, Taken};
use crate::help::help_page::Page;
use crate::help_grep_collapse::plural;
use crate::help_publish::{opened_chain, OpenedIndex};
use crate::help_surface::{Surface, Value};
use crate::orient_map_read::ByPath;
use crate::order::code_unit;
use crate::package_owners::{Ownership, NO_OWNER};
use crate::resolve_export::Hop;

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
    /// The directories of the packages that declare an entry the code map followed to no source file.
    unfollowed: HashSet<&'a str>,
}

/// Why a barrel is not listed, in the order the answer counts them.
#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum Apart { Published, Generated, Fixture, Crossed }

impl Apart {
    /// What it says of one barrel, asked about by name.
    fn one(self) -> &'static str {
        match self {
            Apart::Published => "is published by an entry of its package, so its imports may come from outside this checkout",
            Apart::Generated => "is marked generated for git, and whether an entry publishes it is not kept for a generated file",
            Apart::Fixture => "is in a fixture package, whose entries are the business of the test that loads it",
            Apart::Crossed => "is imported by another package, which should not name a module inside this one",
        }
    }

    /// Which barrels it is, and why they are left out, said before "it" or "them".
    fn many(self) -> (&'static str, &'static str) {
        match self {
            Apart::Published => ("a package entry publishes", "code outside this checkout may import"),
            Apart::Generated => ("git marks generated", "the code map does not keep whether an entry publishes"),
            Apart::Fixture => ("of a fixture package", "the test that loads the package may import"),
            Apart::Crossed => ("another package imports", "a rewrite would name a module inside"),
        }
    }
}

/// The barrels no package entry publishes, most imported first; refused when `from` names none of them.
pub(crate) fn barrels(root: &str, index: &str, owners: &Ownership, layers: &[Layer], asked: &Asked) -> Result<String, String> {
    let Some((current, map)) = crate::orient_map_state::kept(index) else {
        return Err(format!("What the packages of {root} publish is not kept beside its source index: `variance index` derives it in a checkout git lists."));
    };
    let published: HashSet<&str> = map.graph.entries.iter().flatten().map(|&at| map.graph.paths[at].as_str()).collect();
    let files: HashSet<&str> = live_records(layers).into_iter().map(|(file, _)| file).filter(|file| crate::journeys_graph::code(file)).collect();
    let barrels = files.iter().copied().filter(|file| Parsed::of(layers, file).is_some_and(|parsed| parsed.is_barrel())).collect();
    let unfollowed = map.manifests.iter().zip(&map.graph.entries).filter(|(package, entries)| !package.offers.is_empty() && entries.is_empty()).map(|(package, _)| package.directory.as_str()).collect();
    let checkout = Checkout { owners, layers, barrels, unfollowed };
    let by_path = ByPath::new();
    let generated: HashSet<&str> = map.made.iter().map(String::as_str).collect();
    let apart = |file: &str| {
        let fixture = || match owners.owner(file) { NO_OWNER => false, by => by_path.fixture(owners.directory(by)) };
        if published.contains(file) { Some(Apart::Published) } else if generated.contains(file) { Some(Apart::Generated) } else if fixture() { Some(Apart::Fixture) } else { None }
    };

    let from = asked.from.map(|from| from.trim_start_matches("./").trim_end_matches('/')).filter(|from| !from.is_empty() && *from != ".");
    let within = |file: &str| from.is_none_or(|from| file == from || file.strip_prefix(from).is_some_and(|rest| rest.starts_with('/')));
    if let Some(from) = from.filter(|from| files.contains(from)) {
        if !checkout.barrels.contains(from) { return Err(format!("{from} is no barrel: it declares something of its own, or exports nothing it takes from another module.")) }
        if let Some(why) = apart(from).or_else(|| crossed(&checkout, from, &importers(layers, from)).then_some(Apart::Crossed)) { return Err(format!("{from} {}, so it is not listed.", why.one())) }
    }
    if let Some(from) = from.filter(|_| !files.iter().any(|file| within(file))) {
        return Err(format!("The source index holds no JavaScript or TypeScript file at {from}."));
    }

    let mut left: BTreeMap<Apart, usize> = BTreeMap::new();
    let mut listed = Vec::new();
    for &file in checkout.barrels.iter().filter(|file| within(file)) {
        let by = importers(layers, file);
        match apart(file).or_else(|| crossed(&checkout, file, &by).then_some(Apart::Crossed)) {
            Some(why) => *left.entry(why).or_default() += 1,
            None => listed.push((file, by)),
        }
    }
    listed.sort_unstable_by(|a, b| b.1.len().cmp(&a.1.len()).then_with(|| code_unit(a.0, b.0)));

    let left = left
        .into_iter()
        .map(|(why, count)| {
            let ((which, because), (is, them)) = (why.many(), if count == 1 { ("is", "it") } else { ("are", "them") });
            format!("{} {which} {is} left out: {because} {them}.", counted(count, "barrel", "barrels"))
        })
        .chain((!current).then(|| "What a package publishes is read from a map of an earlier source index; `variance index` folds it again.".to_owned()))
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

/// One barrel: what loading it does, then each import through it.
fn paragraph(checkout: &Checkout, barrel: &str, by: &[(&str, At)], effects: bool, asked: &Asked) -> String {
    let mut lines = Vec::new();
    let mut importing: Vec<&str> = by.iter().map(|(file, _)| *file).collect();
    importing.sort_unstable_by(|a, b| code_unit(a, b));
    for file in importing {
        lines.extend(through(checkout, file, barrel));
    }
    let mut said = vec![format!("{barrel} — {}", if by.is_empty() { "no import of it was read".to_owned() } else { format!("imported by {}", counted(by.len(), "file", "files")) })];
    let home = checkout.owners.owner(barrel);
    if home != NO_OWNER && checkout.unfollowed.contains(checkout.owners.directory(home)) {
        said.push("  its package declares an entry that leads to no source file here, so it may be published".to_owned());
    }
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
    let Some(parsed) = Parsed::of(checkout.layers, barrel) else { return Vec::new() };
    parsed.loaded_alone().map(|written| format!("`{written}`")).collect()
}

/// Each import of `barrel` that `file` writes, in the order it writes them.
fn through(checkout: &Checkout, file: &str, barrel: &str) -> Vec<String> {
    let Some(parsed) = Parsed::of(checkout.layers, file) else { return vec![format!("{file}  imports it, and which names was not read")] };
    let to = |name: &str| held(checkout, barrel, name, file).unwrap_or_else(|| UNKNOWN.to_owned());
    let mut lines = Vec::new();
    let takes = parsed.takes(file, barrel);
    let bound: HashSet<(u32, &str)> = takes.iter().filter_map(|(line, take)| match take {
        Taken::Name { name, .. } => Some((*line, name.as_str())),
        Taken::Whole => Some((*line, "*")),
        _ => None,
    }).collect();
    for (line, take) in &takes {
        let said = match take {
            // An import exported again: naming another module in the import settles both.
            Taken::Passed { imported, exported: Some(_) } if bound.contains(&(*line, *imported)) => continue,
            Taken::Passed { imported: "*", exported: None } => {
                let names = starred(checkout, barrel, file).into_iter().filter(|(name, _)| *name == "*" || star_passes(checkout.layers, file, barrel, name));
                lines.extend(names.map(|(name, target)| format!("{file}:{line}  {name} → {target}, passed on by `export *`")));
                continue;
            }
            Taken::Passed { imported: "*", exported: Some(name) } => format!("the whole module, passed on as {name}"),
            Taken::Passed { imported, .. } => format!("{imported} → {}, passed on", to(imported)),
            Taken::Name { name, read_off } => format!("{name} → {}{}", to(name), if *read_off { ", read off the whole module" } else { "" }),
            Taken::Whole => "the whole module, no one name of it".to_owned(),
            Taken::Nothing => "no name: it loads the barrel for its effect".to_owned(),
        };
        lines.push(format!("{file}:{line}  {said}"));
    }
    lines
}

/// What an `export *` of `barrel` passes on, each name beside what holds it. The barrels of its package it stars are
/// read through for the names alone: `barrel` resolves each, so its own export wins and a name two stars disagree on
/// is not passed. A star of any other module stays one.
fn starred<'a>(checkout: &'a Checkout, barrel: &'a str, importer: &str) -> Vec<(&'a str, String)> {
    let home = checkout.owners.owner(barrel);
    let (mut names, mut stars) = (Vec::new(), Vec::new());
    let (mut named, mut outside) = (HashSet::new(), HashSet::new());
    let (mut seen, mut left) = (HashSet::from([barrel]), vec![barrel]);
    while let Some(file) = left.pop() {
        let Some(parsed) = Parsed::of(checkout.layers, file) else { continue };
        for one in parsed.handed_on() {
            match (one.exported, one.target) {
                (Some("default"), _) => {}
                (Some(name), _) => if named.insert(name) { names.extend(held(checkout, barrel, name, importer).map(|target| (name, target))) },
                (None, Some(to)) if checkout.barrels.contains(to) && checkout.owners.owner(to) == home => if seen.insert(to) { left.push(to) },
                (None, _) => {
                    let target = module(checkout, barrel, file, &one);
                    if outside.insert(target.clone()) { stars.push(("*", target)) }
                }
            }
        }
    }
    names.extend(stars);
    names
}

const UNKNOWN: &str = "cannot be told from the source";

/// The module that holds what `barrel` exports as `name`, and its name there when that is another. A module of another
/// package is said as the file that reaches across writes it. `None` for a name `barrel` does not export.
fn held(checkout: &Checkout, barrel: &str, name: &str, importer: &str) -> Option<String> {
    let trail = export_trail(checkout.layers, barrel, name)?;
    let home = checkout.owners.owner(barrel);
    if let Some((file, there)) = trail.held.as_ref().filter(|(file, _)| checkout.owners.owner(file) == home) {
        return Some(renamed(if *file == importer { "this file itself" } else { file }, there, name));
    }
    // Nothing in this package holds it, so the way leaves the package, or ends at a namespace: go by the line each file
    // hands the name on with, up to the one that does.
    let (mut file, mut asked) = (barrel, name.to_owned());
    while let Some(passing) = trail.through.iter().find(|passing| passing.file == file && passing.name == asked) {
        let handed = Parsed::of(checkout.layers, file)?.handed_on();
        let row = handed.into_iter().find(|one| match passing.by {
            Hop::Named => one.exported == Some(asked.as_str()),
            Hop::Star(to) => one.exported.is_none() && one.target == to,
        });
        let Some(row) = row else { break };
        let there = if row.exported.is_none() { asked } else { row.imported.to_owned() };
        match row.target.filter(|to| checkout.owners.owner(to) == home) {
            Some(to) if row.exported.is_none() || row.imported != "*" => (file, asked) = (to, there),
            _ => return Some(renamed(&module(checkout, barrel, file, &row), &there, name)),
        }
    }
    Some(UNKNOWN.to_owned())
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
    match there {
        "*" => format!("the whole of {module}"),
        _ if there == name => module.to_owned(),
        _ => format!("{module} as {there}"),
    }
}

/// [`barrels`] for a tool, over the source index the question holds open; absent when none is published.
///
/// bound: one read of the open index's rows of code, and one answer of at most `limit` barrels of `limit` lines each
#[napi(catch_unwind)]
pub fn answer_barrels(root: String, index: &OpenedIndex, offset: u32, limit: u32, from: Option<String>, shell: Option<String>) -> napi::Result<Option<String>> {
    let said = opened_chain(index, |layers| {
        let owners = Ownership::indexed(&root, index.path(), layers);
        barrels(&root, index.path(), &owners, layers, &Asked { page: Page { offset: offset as usize, limit: limit as usize }, from: from.as_deref(), surface: Surface(shell.as_deref()) })
    })?;
    said.transpose().map_err(napi::Error::from_reason)
}
