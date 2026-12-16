//! The JavaScript uses of a Rust item napi exports: the lines of its own
//! package that read its JavaScript name off a value, or pass that name as a
//! string, where an interface or a type of the package declares it.
//!
//! JavaScript reaches the item through a built addon, which no import leads
//! to, so the lines are matched by name and listed apart from the imports. The
//! index holds the declarations and not such a read or string, so the files
//! that hold the name are parsed when the question is asked. A read the index
//! credits to a class, or to a module that exports the name, is another thing's.

// compass: variance-authority.report.agent-surface

use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;

use super::{consumer::checked_source, list, nearest, Asking};
use crate::chain_lookup::{live_records, record};
use crate::git_store::STORE_CROSSOVER;
use crate::help_grep::Reader;
use crate::help_js_export::ToJavaScript;
use crate::help_members::{member_declarations, Member, A_CLASS, A_TYPE_LITERAL};
use crate::help_member_uses::READ;
use crate::help_name_reads::name_reads;
use crate::help_origin::{declaration_exported, Parsed};
use crate::read_any::{language_of, Language};

/// The JavaScript uses of `items`, each the file declaring it and its export:
/// a section per package and name, and none where [`ToJavaScript::sought`]
/// looks for none.
pub(super) fn javascript_uses<'i>(asking: &Asking<'_>, items: impl IntoIterator<Item = (&'i str, ToJavaScript<'i>)>) -> Vec<String> {
    let mut asked: Vec<(&str, &str)> = Vec::new();
    for (at, export) in items {
        let home = asking.owners.package_of(at);
        for name in export.sought(home).into_iter().flatten() {
            if !asked.contains(&(home, name)) { asked.push((home, name)) }
        }
    }
    asked.into_iter().flat_map(|(home, name)| uses_of(asking, home, name)).collect()
}

fn uses_of(asking: &Asking<'_>, home: &str, name: &str) -> Vec<String> {
    let found = member_declarations(asking.owners, asking.layers, name).into_iter()
        .filter(|member| member.by == home && language_of(&member.at) == Some(Language::Module));
    let (classes, mut types): (Vec<_>, Vec<_>) = found.partition(|member| on_class(asking, member));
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
    let mut others = Elsewhere::new();
    for one in classes.iter().flat_map(|one| one.uses.iter().flatten()).filter(|one| one.how == READ) {
        *others.entry((one.at.as_str(), one.line)).or_default() += 1;
    }
    let (mut sites, unread) = sites(asking, home, name, &others);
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

/// Whether a class declares the member: a class is written in JavaScript, and is no addon's.
fn on_class(asking: &Asking<'_>, member: &Member) -> bool {
    member.on == A_CLASS || Parsed::of(asking.layers, &member.at).is_some_and(|parsed| {
        parsed.declares(&member.on, None).is_some_and(|at| parsed.declaration(&member.at, at).kind == "class")
    })
}

/// How many values of other things each line reads the name off: the index
/// holds a line and no column, so a line is another thing's only when it reads
/// the name off no more values than these.
type Elsewhere<'m> = BTreeMap<(&'m str, u32), usize>;

/// The lines of `home` that use `name`, each with how, and what is said of
/// each file that holds the name and was not read.
fn sites(asking: &Asking<'_>, home: &str, name: &str, others: &Elsewhere<'_>) -> (Vec<(String, u32, &'static str)>, Vec<String>) {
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
        let Some(lines) = name_reads(file, &source, name) else {
            unread.push(format!("{file} holds `{name}` and does not parse, so its uses are not listed."));
            continue;
        };
        let imported = read_off_exporters(asking, file, name);
        sites.extend(lines.into_iter().filter_map(|(line, on)| {
            let elsewhere: usize = [others.get(&(file.as_str(), line)), imported.get(&line)].into_iter().flatten().sum();
            let how = if on.off.len() > elsewhere { "read" } else if on.passed { "passed as a string" } else { return None };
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
