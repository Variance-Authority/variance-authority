//! The JavaScript uses of a Rust item napi exports: the lines of its own
//! package that read its JavaScript name off a value, or pass that name as a
//! string, where an interface or a type of the package declares it.
//!
//! JavaScript reaches the item through a built addon, which no import leads
//! to, so the lines are matched by name and listed apart from the imports. The
//! index ties a read or a destructure to a type only where the source writes
//! that type, and it holds no other read and no passed string, so the files
//! that hold the name are parsed when the question is asked. A read the index
//! ties to a class, to a type of another package or to a module that exports
//! the name is another thing's.

// compass: variance-authority.report.agent-surface

use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;

use super::{consumer::checked_source, list, nearest, Asking};
use crate::chain_lookup::{live_records, record};
use crate::git_store::STORE_CROSSOVER;
use crate::help_grep::Reader;
use crate::help_js_export::ToJavaScript;
use crate::help_members::{member_declarations, Member, A_CLASS, A_TYPE_LITERAL};
use crate::help_member_uses::{DESTRUCTURE, READ};
use crate::help_name_reads::name_reads;
use crate::help_origin::{declaration_exported, Parsed};
use crate::read_any::{language_of, Language};

/// The JavaScript uses of `exports`: a section per package and name, and none
/// where [`ToJavaScript::sought`] looks for none.
pub(super) fn javascript_uses<'i>(asking: &Asking<'_>, exports: impl IntoIterator<Item = ToJavaScript<'i>>) -> Vec<String> {
    let mut asked: Vec<(&str, &str)> = Vec::new();
    for export in exports {
        for one in export.sought() {
            if !asked.contains(&one) { asked.push(one) }
        }
    }
    asked.into_iter().flat_map(|(home, name)| uses_of(asking, home, name)).collect()
}

fn uses_of(asking: &Asking<'_>, home: &str, name: &str) -> Vec<String> {
    let found = member_declarations(asking.owners, asking.layers, name);
    let indexed = Indexed::of(asking, home, &found);
    let mut types: Vec<_> = found.iter().filter(|member| declares_export(asking, home, member)).collect();
    let mut lines = Vec::new();
    let none = format!("\nNo JavaScript caller of `{name}` was found in {home}:");
    types.sort_by(|a, b| nearest(asking.from, &a.at, a.line, &b.at, b.line));
    let Some(first) = types.first() else {
        lines.push(format!("{none} no interface or type there declares the name."));
        return lines;
    };
    asking.listed.borrow_mut().sites.extend(types.iter().map(|one| (one.at.clone(), one.line)));
    let on = if first.on == A_TYPE_LITERAL { first.on.clone() } else { format!("`{}`", first.on) };
    let place = match types.len() {
        1 => format!("{}:{}", first.at, first.line),
        more => format!("{}:{}, and {} more there", first.at, first.line, more - 1),
    };
    let (mut sites, unread) = sites(asking, home, name, &indexed);
    if sites.is_empty() && unread.is_empty() {
        lines.push(format!("{none} {on} declares the name at {place}, and no line there reads it off a value or passes it as a string."));
    }
    sites.sort_by(|a, b| nearest(asking.from, &a.0, a.1, &b.0, b.1));
    asking.listed.borrow_mut().sites.extend(sites.iter().map(|(at, line, _)| (at.clone(), *line)));
    list(&mut lines, asking, &format!("JavaScript uses in {home}, matched by the name `{name}`, which {on} declares at {place}:"), sites.iter().map(|(at, line, how)| format!("{at}:{line} — {how}")));
    if !unread.is_empty() {
        lines.push(String::new());
        lines.extend(unread.iter().cloned());
        asking.listed.borrow_mut().unread.extend(unread);
    }
    lines
}

/// Whether the member is on an interface or a type of `home`, as the type of its addon is.
fn declares_export(asking: &Asking<'_>, home: &str, member: &Member) -> bool {
    member.by == home && language_of(&member.at) == Some(Language::Module) && !on_class(asking, member)
}

/// Whether a class declares the member: a class is written in JavaScript, and is no addon's.
fn on_class(asking: &Asking<'_>, member: &Member) -> bool {
    member.on == A_CLASS || Parsed::of(asking.layers, &member.at).is_some_and(|parsed| {
        parsed.declares(&member.on, None).is_some_and(|at| parsed.declaration(&member.at, at).kind == "class")
    })
}

/// What the index ties to a declaration of the name, by file and line.
#[derive(Default)]
struct Indexed<'m> {
    /// How a line reads or destructures it through a type that declares the export.
    own: BTreeMap<(&'m str, u32), &'static str>,
    /// Each container a line reads it off, that type or any other, by its file and name.
    read: BTreeMap<(&'m str, u32), BTreeSet<(&'m str, &'m str)>>,
}

impl<'m> Indexed<'m> {
    fn of(asking: &Asking<'_>, home: &str, found: &'m [Member]) -> Self {
        let mut indexed = Self::default();
        for member in found {
            let own = declares_export(asking, home, member);
            for one in member.uses.iter().flatten() {
                let at = (one.at.as_str(), one.line);
                if one.how == READ {
                    indexed.read.entry(at).or_default().insert((&member.at, &member.on));
                    if own { indexed.own.insert(at, READ); }
                } else if one.how == DESTRUCTURE && own {
                    indexed.own.entry(at).or_insert(DESTRUCTURE);
                }
            }
        }
        indexed
    }
}

/// The lines of `home` that use `name`, each with how, and what is said of
/// each file that holds the name and was not read.
fn sites(asking: &Asking<'_>, home: &str, name: &str, indexed: &Indexed<'_>) -> (Vec<(String, u32, &'static str)>, Vec<String>) {
    let files: Vec<String> = live_records(asking.layers).into_iter().map(|(file, _)| file)
        .filter(|file| language_of(file) == Some(Language::Module) && asking.owners.package_of(file) == home)
        .map(str::to_owned).collect();
    let held = match Reader::new(Path::new(asking.root), STORE_CROSSOVER).exact(name, &files) {
        Ok(found) => found.lines,
        Err(why) => return (Vec::new(), vec![why]),
    };
    let mut unread = held.errors;
    let mut sites = Vec::new();
    for at in held.file.into_iter().collect::<BTreeSet<_>>() {
        let file = &files[at as usize];
        let Some((_, (layer, row))) = record(asking.layers, file) else { continue };
        let layer = &asking.layers[layer];
        let source = match checked_source(asking.root, file, layer.stored.optional(layer.records.digest.at(row))) {
            Ok(source) => source,
            Err(why) => { unread.push(why); continue }
        };
        let Some(mut lines) = name_reads(file, &source, name) else {
            unread.push(format!("{file} holds `{name}` and does not parse, so its uses are not listed."));
            continue;
        };
        let imported = read_off_exporters(asking, file, name);
        for (_, line) in indexed.own.range((file.as_str(), 0)..=(file.as_str(), u32::MAX)).map(|(at, _)| at) { lines.entry(*line).or_default(); }
        sites.extend(lines.into_iter().filter_map(|(line, on)| {
            let at = (file.as_str(), line);
            let tied = indexed.read.get(&at).map_or(0, BTreeSet::len) + imported.get(&line).copied().unwrap_or(0);
            let how = match indexed.own.get(&at) {
                Some(how) => *how,
                None if on.off.len() > tied => READ,
                None if on.passed => "passed as a string",
                None => return None,
            };
            Some((file.clone(), line, how))
        }));
    }
    (sites, unread)
}

/// How many modules that export `name` each line of `file` reads it off: that read is the module's own, as the index records it.
fn read_off_exporters(asking: &Asking<'_>, file: &str, name: &str) -> BTreeMap<u32, usize> {
    let mut lines = BTreeMap::new();
    let Some(parsed) = Parsed::of(asking.layers, file) else { return lines };
    for (line, target) in parsed.reads_off_modules(name) {
        if declaration_exported(asking.layers, target, name).is_some() { *lines.entry(line).or_default() += 1 }
    }
    lines
}
