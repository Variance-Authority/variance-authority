//! Who imports a name files export and no entry publishes: the declaration
//! most places import, with its imports, and each other declaration of the name on
//! a line with how many places import it, answered alone by `--file`.

// compass: variance-authority.report.agent-surface

use std::collections::{BTreeSet, HashSet};

use crate::help_in_file::InFile;
use crate::help_js_export::{no_importer, opening, ToJavaScript};
use crate::help_name_scope::PackageScope;
use crate::help_origin::declaration_exported;
use crate::help_symbol_published::joined_sites;
use crate::help_path_landing::landing;
use crate::help_unread::{Said, STORE};
use crate::help_symbol_rows::{Export, PathSite, Rows, Site};
use crate::help_unpublished::{exported_at, Unpublished};
use crate::help_key::SLOT;
use crate::help_usage::{Asked, Group, Namespace};
use crate::order::code_unit;

use super::javascript::javascript_uses;
use super::kept::others_lines;
use super::own::{list_exported, Exported};
use super::{headline, imported, importers_of_every, list_kinds, narrow, places, primary_sites, Asking, Beside, Counts, Strays};

/// The exports of one declaration: the file declaring it, and every export of it, the declaring ones first.
pub(super) type Declaration<'e, 'a> = (&'e str, Vec<&'e Unpublished<'a>>);

/// `uses` for a name no entry publishes: each declaration its exports key,
/// the one most places import answered in full and each other one named, in
/// file order, on a line with its import count; `file` answers for the declarations it
/// declares, each in full. `Err` says why the answer did not read.
pub(super) fn exported_uses(asking: &Asking<'_>, rows: &Rows, paths: &[PathSite<'_>], exported: &[Unpublished<'_>], package: &PackageScope<'_>, beside: Beside<'_>) -> Result<String, String> {
    let &Asking { owners, layers, name, file, .. } = asking;
    // The file named answers for the declaration it binds, or, a barrel, for those its exports reach in other files.
    let binds = file.filter(|file| exported.iter().any(|held| held.export.at == *file && held.export.bound.is_some()));
    let chosen: Vec<_> = match (file, binds) {
        (None, _) => exported.iter().collect(),
        (Some(_), Some(file)) => exported.iter().filter(|held| held.export.at == file || held.export.bound.is_none()).collect(),
        (Some(file), None) => {
            let passed: Vec<&str> = exported.iter().filter(|held| held.export.at == file && held.declared_at != file).map(|held| held.declared_at.as_str()).collect();
            if passed.is_empty() { return Err(format!("{file} exports `{name}`, and the source index binds that export to no declaration")) }
            exported.iter().filter(|held| passed.contains(&held.declared_at.as_str())).collect()
        }
    };
    let mut declarations = declarations(&chosen);
    if let Some(file) = binds { declarations.retain(|(at, _)| *at == file) }
    let exports: Vec<&Export<'_>> = declarations.iter().flat_map(|(_, held)| held.iter().map(|one| &one.export)).collect();
    let asked: Vec<_> = declarations.iter().map(|(_, held)| asked_of(held)).collect();
    let mut read = importers_of_every(owners, layers, &asked);
    if read.groups.len() != declarations.len() { return Err(format!("the importers read of `{name}` are not one group per declaration of it")) }
    for group in &mut read.groups { group.uses.retain(|site| package.through(&site.key)); }
    let landed = landed(asking, paths, &exports);
    if let Some(consumer) = asking.consumer {
        let sites = declarations.iter().zip(&read.groups).map(|((_, held), group)| {
            (exported_at(held), namesake_sites(held, paths, &landed, group), Vec::new())
        });
        return Ok(super::consumer::answer(asking, consumer, sites, &super::consumer::no_import(name, consumer)))
    }
    // Asked for no file, the lead is the declaration most places import by name, then the most that may read it, then the first in file order.
    if file.is_none() {
        let rank: Vec<(usize, usize)> = declarations.iter().zip(&read.groups).map(|((_, held), group)| {
            let count = Counts::of(&namesake_sites(held, paths, &landed, group), "");
            (count.certain, count.off + count.whole)
        }).collect();
        let most = (0..rank.len()).fold(0, |best, at| if rank[at] > rank[best] { at } else { best });
        let lead = declarations.remove(most);
        declarations.insert(0, lead);
        let lead = read.groups.remove(most);
        read.groups.insert(0, lead);
    }
    // The headline is the declaration answered first's, so only the namespaces it is passed on inside are named.
    let inside = published_inside(rows, &read.groups.first().said(STORE)?.namespaces).said(STORE)?;
    let member = (!inside.is_empty()).then(|| format!("published as {}", inside.join(" and as ")));

    let ((_, primary), others) = declarations.split_first().said(STORE)?;
    let home = primary[0].export.by;
    let own = files(primary);
    // An import by path that reaches no declaration read here is no declaration's, and is listed apart.
    // An import by path of `default` is the declaration its file's default is named by, never a stray of the slot.
    let mut strays = Strays::default();
    for (site, _) in paths.iter().zip(&landed).filter(|(_, to)| file.is_none() && name != SLOT && to.is_none()) {
        if site.to.is_some() { strays.dead.push(site.site) } else { strays.unresolved.push(site.site) }
    }
    let by_path = paths.iter().zip(&landed).filter(|(_, to)| to.is_some_and(|to| own.contains(&to))).map(|(site, _)| site.site);
    let group = &read.groups[0];
    let sites = joined_sites(&[], by_path, &group.uses, &group.through);
    let passed = match primary.as_slice() {
        // A default passed on is said by the name its declaration is keyed by, which the export's key holds.
        [only] if only.export.bound.is_none() => declaration_exported(layers, only.export.at, only.export.name)
            .filter(|origin| origin.at != only.export.at)
            .map_or_else(String::new, |origin| format!(", which passes on `{}`, declared at {}:{}", if origin.name == SLOT { &only.key.named } else { &origin.name }, origin.at, origin.line)),
        _ => String::new(),
    };
    let kinds: BTreeSet<_> = primary.iter().filter_map(|held| held.declaration).collect();
    let kinds = kinds.into_iter().collect::<Vec<_>>().join(", ");
    let to_javascript = ToJavaScript::of(layers, primary).map(|export| export.listing(owners.package_of(&primary[0].declared_at)));
    // Imports by path are listed apart below, so an export no site is credited to is still imported.
    let none = if strays.dead.is_empty() && strays.unresolved.is_empty() { no_importer(to_javascript.as_ref()) } else { "no import read here is credited with it" };
    let mut lines = vec![headline(asking, &kinds, None, Some((&format!("{}{passed}", exported_at(primary)), member.as_deref())), home, &sites, none)];
    asking.listed.borrow_mut().headline = Some(crate::help_name_answer::Headline::of(&lines[0], !(sites.is_empty() && strays.dead.is_empty() && strays.unresolved.is_empty())));
    lines.extend(to_javascript.as_ref().map(|export| export.note(name)));
    // Nothing imports it: a supertype it names may reach it by dispatch.
    if sites.is_empty() { lines.extend(crate::help_supertypes::uses_notes(layers, &primary[0].declared_at, name, asking.surface)) }
    // Asked for no file, each other declaration is one line; `--file` answers the ones a file declares, each in full.
    let folded = file.is_none();
    let namesakes = others.iter().enumerate().map(|(at, (_, held))| {
        exported_line(asking, held, folded.then(|| namesake_sites(held, paths, &landed, &read.groups[at + 1])))
    }).collect();
    lines.extend(others_lines(name, namesakes, &beside.kept, &beside.members, !folded || others.is_empty(), layers));
    primary_sites(&mut lines, asking, home, (&in_file_of(&read.in_file, &own), &primary[0].key.spellings), sites, strays, &read.in_file);
    lines.extend(javascript_uses(asking, to_javascript));
    if !folded {
        for ((_, held), group) in others.iter().zip(&read.groups[1..]) { namesake(&mut lines, asking, held, paths, &landed, group, &read.in_file) }
    }
    lines.extend(beside.after);
    let declaring: HashSet<_> = exported.iter().filter(|held| held.export.bound.is_some()).map(|held| held.export.at).chain(beside.files).collect();
    if file.is_none() && declaring.len() > 1 { lines.push(narrow(asking.surface)); }
    Ok(lines.join("\n"))
}

/// The line naming a declaration exported without being published beside the one answered first, with how many of `sites` import it and its export to JavaScript; without `sites`, a section below says both.
pub(super) fn exported_line(asking: &Asking<'_>, held: &[&Unpublished<'_>], sites: Option<Vec<Site<'_>>>) -> String {
    let counted = sites.map_or_else(String::new, |sites| {
        let to_javascript = ToJavaScript::of(asking.layers, held);
        format!("{}{}", imported(asking, &sites, to_javascript.as_ref()), ToJavaScript::clause(to_javascript.as_ref()))
    });
    format!("{}, exported without being published{counted}", exported_at(held))
}

/// The section of a declaration exported without being published, beside the one answered first: its imports and the lines of its files that use it.
pub(super) fn namesake(lines: &mut Vec<String>, asking: &Asking<'_>, held: &[&Unpublished<'_>], paths: &[PathSite<'_>], landed: &[Option<&str>], group: &Group, in_file: &[InFile]) {
    let name = asking.name;
    lines.push(format!("\n`{name}` is exported, without being published, at {} as well, which is another declaration.", exported_at(held)));
    let sites = namesake_sites(held, paths, landed, group);
    let exported = Exported::of(&held[0].key.spellings, &sites);
    let to_javascript = ToJavaScript::of(asking.layers, held).map(|export| export.listing(asking.owners.package_of(&held[0].declared_at)));
    lines.extend(to_javascript.as_ref().map(|export| export.note(name)));
    if sites.is_empty() {
        lines.push(format!("{}.", opening(no_importer(to_javascript.as_ref()))));
    } else {
        let home = Some(held[0].export.by).filter(|by| !by.is_empty());
        let count = Counts::of(&sites, home.unwrap_or_default());
        let split = home.map_or_else(String::new, |home| count.split(home));
        lines.push(format!("Imported in {}{split}.{}", places(count.certain), count.may_read(name)));
        list_kinds(lines, asking, home, sites);
    }
    for at in in_file_of(in_file, &files(held)) { list_exported(lines, asking, at, &exported, in_file); }
    lines.extend(javascript_uses(asking, to_javascript));
}

/// The imports of a declaration exported without being published: those its group read, and the imports by path that land on its files.
pub(super) fn namesake_sites<'s>(held: &[&Unpublished<'_>], paths: &[PathSite<'s>], landed: &[Option<&str>], group: &'s Group) -> Vec<Site<'s>> {
    let at = files(held);
    let by_path = paths.iter().zip(landed).filter(|(_, to)| to.is_some_and(|to| at.contains(&to))).map(|(site, _)| site.site);
    joined_sites(&[], by_path, &group.uses, &group.through)
}

/// The imports to read for the exports of one declaration: out of each of their files, under every name its key spells it by.
pub(super) fn asked_of(held: &[&Unpublished<'_>]) -> Vec<Asked> {
    files(held).into_iter().flat_map(|at| held[0].key.spellings.iter().map(move |name| Asked { file: at.to_owned(), name: name.clone() })).collect()
}

/// The doors that publish the name only inside a namespace, `shout.greet` by
/// `@acme/lib` for an entry doing `export * as shout`: each namespace the walk
/// followed it into, at a file an entry opens.
fn published_inside(rows: &Rows, namespaces: &[Namespace]) -> Option<Vec<String>> {
    if namespaces.is_empty() { return Some(Vec::new()) }
    let doors = rows.openings_in(&namespaces.iter().map(|one| one.at.as_str()).collect())?;
    let mut inside: Vec<String> = Vec::new();
    for one in namespaces {
        for (_, door) in doors.iter().filter(|(at, _)| *at == one.at) {
            let named = format!("`{}` by {door}", dotted(one));
            if !inside.contains(&named) { inside.push(named) }
        }
    }
    Some(inside)
}

/// A namespace and the members read off it to reach the name, joined by dots.
fn dotted(one: &Namespace) -> String {
    std::iter::once(one.name.as_str()).chain(one.members.iter().map(String::as_str)).collect::<Vec<_>>().join(".")
}

/// The exports grouped by the declaration they reach, its file and the name
/// it is keyed by, in code-unit order of that file, then of that name, each
/// group's declaring exports first.
pub(super) fn declarations<'e, 'a>(exported: &[&'e Unpublished<'a>]) -> Vec<Declaration<'e, 'a>> {
    let mut declarations: Vec<Declaration<'e, 'a>> = Vec::new();
    for &held in exported {
        match declarations.iter_mut().find(|(at, group)| *at == held.declared_at && group[0].key.named == held.key.named) {
            Some((_, group)) => group.push(held),
            None => declarations.push((&held.declared_at, vec![held])),
        }
    }
    declarations.sort_by(|a, b| code_unit(a.0, b.0).then_with(|| code_unit(&a.1[0].key.named, &b.1[0].key.named)));
    for (_, group) in &mut declarations { group.sort_by_key(|held| held.export.bound.is_none()); }
    declarations
}

/// The files `held` are exported from, each once, in the order they come.
/// The file of the export each of `paths` lands on, among `exports`; `None` where it reaches none.
pub(super) fn landed<'e>(asking: &Asking<'_>, paths: &[PathSite<'_>], exports: &[&'e Export<'_>]) -> Vec<Option<&'e str>> {
    paths.iter().map(|site| landing(asking.layers, asking.name, site, exports).map(|export| export.at)).collect()
}

fn files<'a>(held: &[&Unpublished<'a>]) -> Vec<&'a str> {
    let mut files = Vec::new();
    for one in held {
        if !files.contains(&one.export.at) { files.push(one.export.at) }
    }
    files
}

/// The files among `asked` whose own lines use the name, in the order the index lists them.
fn in_file_of<'u>(uses: &'u [InFile], asked: &[&str]) -> Vec<&'u str> {
    let mut files: Vec<&str> = Vec::new();
    for site in uses {
        if asked.contains(&site.at.as_str()) && files.last() != Some(&site.at.as_str()) { files.push(&site.at) }
    }
    files
}
