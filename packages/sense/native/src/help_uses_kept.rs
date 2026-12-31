//! The declarations of a name no import reaches by it: the ones its files keep
//! to themselves or only bind, and the members of that name, each listed with
//! what reaches it, alone or after the imports of an exported one.

// compass: variance-authority.report.agent-surface

use std::collections::BTreeSet;

use crate::harvest::{is_bound, is_exported};
use crate::compact::Layer;
use crate::help_declared::{located, DeclaredName};
use crate::help_js_export::ToJavaScript;
use crate::help_members::Member;
use crate::help_surface::Value;
use crate::help_member_words::{member_stop, USES_READ_FROM};
use crate::help_reach::{Reach, Who};
use crate::help_symbol_answer::{declaration_kind_order, kept_as, unread_line};
use crate::help_symbol_published::joined_sites;
use crate::help_usage::{importers, Asked};
use crate::member_declarations::{A_CLASS, A_TYPE_LITERAL};
use crate::read_any::{language_of, Language};

use super::javascript::javascript_uses;
use super::own::list_own;
use crate::help_in_file::spelled_in_file;
use super::{list, list_kinds, narrow, nearest, order_line, places, unrun, Asking, Counts};

/// The lines a kept name opens with, its declaring files' block first, and the rest: the binding files, the imports and each file's own uses.
pub(super) struct Keeping {
    pub first: Vec<String>,
    pub rest: Vec<String>,
}

impl Keeping {
    fn all(self) -> Vec<String> {
        let mut lines = self.first;
        lines.extend(self.rest);
        lines
    }
}

/// `uses` for a name no file exports: its member declarations, after the ones its files keep when one declares it, or before them.
pub(super) fn member_uses(asking: &Asking<'_>, member: &str, members: &[Member], kept: &[&DeclaredName], unread: &[String]) -> Option<String> {
    let &Asking { name, from, file, .. } = asking;
    if members.is_empty() { return None }
    let declared = format!("declared in {}:", places(members.len()));
    let mut lines = if kept.iter().any(|held| !is_bound(&held.kind)) {
        let keeping = keeping(asking, kept)?;
        let mut lines = keeping.first;
        if file.is_none() { lines.extend(others_lines(name, Vec::new(), &[], &ordered(members, from), true, asking.layers)); }
        lines.extend(keeping.rest);
        lines.extend([String::new(), format!("`{name}` is a member too, {declared}")]);
        lines.extend(member_lines(asking, member, members));
        lines
    } else {
        let mut lines = vec![format!("`{name}` is no exported name; it is a member, {declared}")];
        lines.extend(member_lines(asking, member, members));
        if !kept.is_empty() {
            lines.push(String::new());
            lines.extend(keeping(asking, kept)?.all());
        }
        lines
    };
    lines.extend(unread_line(unread));
    let files: BTreeSet<_> = members.iter().map(|site| site.at.as_str()).chain(declaring(kept)).collect();
    if file.is_none() && files.len() > 1 { lines.push(narrow(asking.surface)); }
    Some(lines.join("\n"))
}

/// What follows the imports of an exported name: its kept declarations, the files not read, then its members.
pub(super) fn beside(asking: &Asking<'_>, member: &str, members: &[Member], kept: &[&DeclaredName], unread: &[String]) -> Option<Vec<String>> {
    let name = asking.name;
    let mut lines = Vec::new();
    if !kept.is_empty() {
        lines.push(String::new());
        lines.extend(keeping(asking, kept)?.all());
    }
    lines.extend(unread_line(unread));
    if !members.is_empty() {
        lines.extend([String::new(), format!("`{name}` is a member too, declared in {}:", places(members.len()))]);
        // The imports already said the order, so the members do not say it again.
        lines.extend(member_lines(asking, member, members).into_iter().skip(1));
    }
    Some(lines)
}

/// Every declaration beside the one answered first, in the order the answer
/// names them, `below` when each is answered in a section of its own; nothing
/// when there is none.
pub(super) fn others_lines(name: &str, namesakes: Vec<String>, kept: &[&DeclaredName], members: &[&Member], below: bool, layers: &[Layer]) -> Vec<String> {
    let mut others = namesakes;
    let mut kept = kept.to_vec();
    kept.sort_by_key(|held| declaration_kind_order(held));
    // The heading has said that each is declared.
    others.extend(kept.iter().filter(|held| !is_bound(&held.kind)).map(|held| format!("{}:{}{}, {}{}", held.at, held.line, spelled_as(&held.name, name), kept_as(held).trim_start_matches("declared, "), ToJavaScript::clause(listing(layers, held).as_ref()))));
    others.extend(members.iter().map(|site| format!("{}:{}, a member of `{}`", site.at, site.line, site.on)));
    if others.is_empty() { return others }
    let count = others.len();
    let times = if count == 1 { "once more, as another thing".to_owned() } else { format!("{count} more times, each another thing") };
    let mut lines = vec![format!("It is declared {times}{}:", if below { ", answered below" } else { "" })];
    lines.extend(others.into_iter().map(|one| format!("  {one}")));
    lines
}

/// The member declarations nearest `from` first, as the answer lists them.
pub(super) fn ordered<'m>(members: &'m [Member], from: Option<&str>) -> Vec<&'m Member> {
    let mut ordered: Vec<_> = members.iter().collect();
    ordered.sort_by(|a, b| nearest(from, &a.at, a.line, &b.at, b.line));
    ordered
}

/// The files that declare the name and keep it, each once.
pub(super) fn declaring<'k, 's>(kept: &'s [&'k DeclaredName]) -> impl Iterator<Item = &'k str> + use<'k, 's> {
    kept.iter().filter(|held| !is_bound(&held.kind)).map(|held| held.at.as_str())
}

/// The order line, the member declarations, the uses of each one on a named container, and where a type checker takes over.
fn member_lines(asking: &Asking<'_>, member: &str, members: &[Member]) -> Vec<String> {
    let &Asking { layers, from, surface, .. } = asking;
    let mut lines = vec![order_line(asking)];
    asking.listed.borrow_mut().sites.extend(members.iter().flat_map(|site| {
        let uses = site.uses.iter().flatten().map(|one| (one.at.clone(), one.line));
        std::iter::once((site.at.clone(), site.line)).chain(uses)
    }));
    let ordered = ordered(members, from);
    list(&mut lines, asking, "Member declarations:", ordered.iter().map(|site| format!("{}:{} — {}", site.at, site.line, site.on)));
    let mut unused = Vec::new();
    let mut unread = Vec::new();
    for site in members {
        // A Java type declared in another is imported by its own name, `import p.Limits.Paged;`.
        if site.is_type {
            let file = BTreeSet::from([site.at.as_str()]);
            let home = (!site.by.is_empty()).then_some(site.by.as_str());
            if let Some(Imported { imports, own }) = imported(asking, "Imported", member, home, &file, &file).filter(|found| !found.imports.is_empty()) {
                lines.extend([String::new(), format!("`{}.{member}`, declared at {}:{}, is imported by its own name:", site.on, site.at, site.line)]);
                lines.extend(imports.into_iter().chain(own));
            }
        }
        let Some(uses) = &site.uses else { continue };
        if !site.unread.is_empty() { unread.push(format!("`{}` at {}:{} from {}", site.on, site.at, site.line, site.unread.join(", "))); }
        if uses.is_empty() && site.unread.is_empty() {
            unused.push(format!("`{}` at {}:{}", site.on, site.at, site.line));
            continue;
        }
        if uses.is_empty() { continue; }
        let heading = format!("`{}.{member}`, declared at {}:{}, is used in {}:", site.on, site.at, site.line, places(uses.len()));
        let mut uses: Vec<_> = uses.iter().collect();
        uses.sort_by(|a, b| nearest(from, &a.at, a.line, &b.at, b.line));
        unrun::list_uses(&mut lines, asking, &heading, &uses.iter().map(|site| {
            let by = if site.by.is_empty() { String::new() } else { format!("{}, ", site.by) };
            (site.at.as_str(), site.line, format!("{}:{} — {by}{}", site.at, site.line, site.how))
        }).collect::<Vec<_>>());
    }
    if !unused.is_empty() {
        lines.extend([String::new(), format!("No line uses `{member}` through a value whose type is written as {}.", unused.join(", "))]);
    }
    if !unread.is_empty() {
        lines.extend([String::new(), format!("Lines that use a member are read from {USES_READ_FROM} only, so none is listed for {}.", unread.join("; "))]);
    }
    let (named, where_, reference) = match members {
        [site] => {
            let named = if site.on == A_TYPE_LITERAL || site.on == A_CLASS { member.to_owned() } else { format!("{}.{member}", site.on) };
            let where_ = format!("{}:{}", site.at, site.line);
            let reference = format!("`{named}` at {where_}");
            (named, where_, reference)
        }
        _ => (member.to_owned(), "the declaration you mean".into(), format!("the declaration you mean, each listed above with its file and line (`{}` narrows the declarations to one package)", surface.input("package"))),
    };
    {
        // Whose type checker answers: TypeScript's for JavaScript and TypeScript
        // alone, the language's own for one other, each one's own for several.
        let languages: BTreeSet<_> = members.iter().map(|site| language_of(&site.at).unwrap_or(Language::Module).name()).collect();
        let (checker, ask) = match (languages.len(), languages.contains("module")) {
            (1, true) => ("TypeScript's language service's", "Ask TypeScript for those: its language service's find-references"),
            (1, false) => ("its language server's", "Ask the declaration's own language for those: its language server's find-references"),
            _ => ("each declaration's own language server's", "Ask the declaration's own language's type checker for those: its find-references"),
        };
        lines.extend([
            String::new(),
            format!("An implementation of `{named}` that takes its type from where it goes — an argument, a property, a returned value — writes no type on its line and is not listed: {checker} go-to-implementation on {where_} names it."),
            "A use is listed here only where the value's type is written, on its line or on the value's declaration. A use through an inferred value, a generic, a subtype by `extends`, a JSX attribute, a utility type or an inline type literal is not: which type a value has is a type checker's answer, and none runs here.".into(),
            format!("{ask} on {reference}."),
        ]);
    }
    lines.extend(member_stop(layers, member, "there too"));
    lines
}

/// `uses` for a name its files keep to themselves or only bind, and nothing exports.
pub(super) fn private_uses(asking: &Asking<'_>, declarations: &[DeclaredName], unread: &[String]) -> Option<String> {
    let file = asking.file;
    let selected: Vec<_> = declarations.iter().filter(|held| file.is_none_or(|file| held.at == file)).collect();
    let mut lines = keeping(asking, &selected)?.all();
    lines.extend(unread_line(unread));
    let declaring: BTreeSet<_> = declaring(&selected).collect();
    if file.is_none() && declaring.len() > 1 { lines.push(narrow(asking.surface)); }
    Some(lines.join("\n"))
}

/// `uses --consumer` for a name its files keep: the lines of `consumer` that
/// use each declaration of `kept`, read where its kept answer reads them — the
/// files the name reaches, and the file that declares it.
pub(super) fn consumer_uses(asking: &Asking<'_>, consumer: &str, kept: &[&DeclaredName]) -> String {
    let &Asking { owners, layers, name, .. } = asking;
    let mut declaring: Vec<&DeclaredName> = kept.iter().copied().filter(|held| !is_bound(&held.kind)).collect();
    declaring.sort_by_key(|held| declaration_kind_order(held));
    let asked: Vec<Vec<Asked>> = declaring.iter().map(|held| imported_as(name, held).map(|name| Asked { file: held.at.clone(), name: name.to_owned() }).into_iter().collect()).collect();
    let read = importers(owners, layers, &asked);
    // A file's own lines are read by name, not by declaration, so they go to its first declaration alone, as the kept answer lists them once.
    let mut owned = BTreeSet::new();
    let readings = declaring.iter().zip(&read.groups).map(|(held, group)| {
        let own = if held.at == consumer && owned.insert(held.at.as_str()) {
            read.in_file.iter().filter(|site| site.at == held.at).map(|site| site.line).collect()
        } else { Vec::new() };
        (format!("{}:{}", held.at, held.line), joined_sites(&[], [], &group.uses, &group.through), own)
    });
    let reaches: Vec<String> = declaring.iter().map(|held| format!("`{name}`, declared at {}:{}{}", held.at, held.line, private_reach(asking, held, ToJavaScript::of_kept(layers, held)))).collect();
    let nothing = format!("No indexed line of {consumer} names {}.", reaches.join(", or "));
    let mut said = super::consumer::answer(asking, consumer, readings, &nothing);
    if !asking.listed.borrow().sites.is_empty() {
        let importable: Vec<_> = declaring.iter().copied().filter(|held| imported_as(name, held).is_some()).collect();
        said.extend(namesake_line(asking, &importable).map(|line| format!("\n{line}")));
    }
    said
}

/// What each kept row is and who can reach it, the imports that reach their files, and the lines of those files that use the name.
fn keeping(asking: &Asking<'_>, kept: &[&DeclaredName]) -> Option<Keeping> {
    let name = asking.name;
    let mut selected = kept.to_vec();
    selected.sort_by_key(|held| declaration_kind_order(held));
    let first = selected.first()?;
    asking.listed.borrow_mut().sites.extend(selected.iter().map(|held| (held.at.clone(), held.line)));
    let (bound, declaring): (Vec<_>, Vec<_>) = selected.iter().copied().partition(|held| is_bound(&held.kind));
    let (first_lines, mut rest) = if declaring.is_empty() { (kept_lines(asking, &bound), Vec::new()) } else { (kept_lines(asking, &declaring), kept_lines(asking, &bound)) };
    let home = (!first.by.is_empty()).then_some(first.by.as_str());
    // Java's own package names its type with no import, so its uses are not called imports.
    let verb = if first.reach.as_deref() == Some("package") { "Named" } else { "Imported" };
    let own = own_name(name);
    let importable: Vec<_> = selected.iter().copied().filter(|held| imported_as(name, held).is_some()).collect();
    let declared: Vec<_> = importable.iter().copied().filter(|held| !is_bound(&held.kind)).collect();
    let Imported { imports, own } = imported(asking, verb, own, home, &files_of(&importable), &files_of(&declared))?;
    if !imports.is_empty() || !own.is_empty() { rest.extend(namesake_line(asking, &declared)); }
    let unlisted = imports.is_empty();
    rest.extend(imports.into_iter().chain(own));
    rest.extend(declaring.iter().filter(|held| is_exported(held.reach.as_deref())).map(|held| unread_uses(held, unlisted)));
    rest.extend(javascript_uses(asking, declaring.iter().filter_map(|held| listing(asking.layers, held))));
    Some(Keeping { first: first_lines, rest })
}

/// The uses of an item exported on its module path that no import read here
/// covers: the index keeps an item's own-file lines for the file's top level
/// only, and follows no glob, and no path written in code, into its modules.
fn unread_uses(held: &DeclaredName, unlisted: bool) -> String {
    let none = if unlisted { "No import of it in another Rust file was read. " } else { "" };
    let deep = if held.name.matches("::").count() > 1 { ", by a path outside a `use` line" } else { "" };
    format!("\n{none}Uses of `{}` in {} itself{deep} or by a glob import are not read.", held.name, held.at)
}

/// What an import and a line write for a name asked by its module path: `plain` for `inner::plain`.
pub(super) fn own_name(name: &str) -> &str {
    name.rsplit("::").next().unwrap_or(name)
}

/// The name an import of `held` is matched by, asked as `name`: the last one of
/// its path, and none for an item asked by its path that no other file is known
/// to reach on it, since an import of that last name may be another item's.
fn imported_as<'a>(name: &'a str, held: &DeclaredName) -> Option<&'a str> {
    let own = own_name(name);
    (own == name || is_exported(held.reach.as_deref())).then_some(own)
}

/// Said of a name asked by its module path when its file declares another item
/// of the same last name: uses are matched by the file and that name, so the
/// ones listed may be the other's.
fn namesake_line(asking: &Asking<'_>, kept: &[&DeclaredName]) -> Option<String> {
    if own_name(asking.name) == asking.name { return None }
    let own = own_name(asking.name);
    let other = kept.iter().find_map(|held| {
        let others = located(asking.layers, own, Some(std::slice::from_ref(&held.at)), |_, _, nested| !nested).into_iter();
        others.filter(|other| !kept.iter().any(|one| one.at == other.at && one.name == other.name)).min_by_key(|other| other.line)
    })?;
    let (at, line) = (other.at, other.line);
    Some(format!("\n{at}:{line} gives another item the name `{own}`, and uses are matched by file and name, so one listed here may be of that one."))
}

/// The imports of a name from its files, by kind, and the lines of a file that
/// use it where it is declared, or where it is bound.
struct Imported {
    imports: Vec<String>,
    own: Vec<String>,
}

/// The imports of `name` from `files`, headed by `verb`, and each line of a
/// file that uses it where it is declared, or where it is bound.
fn imported(asking: &Asking<'_>, verb: &str, name: &str, home: Option<&str>, files: &BTreeSet<&str>, declaring: &BTreeSet<&str>) -> Option<Imported> {
    let &Asking { owners, layers, .. } = asking;
    let asked: Vec<_> = files.iter().map(|&file| Asked { file: file.to_owned(), name: name.to_owned() }).collect();
    let at: Vec<_> = files.iter().map(|&file| file.to_owned()).collect();
    let read = importers(owners, layers, &[asked]);
    let group = read.groups.first()?;
    let mut imports = Vec::new();
    if !group.uses.is_empty() {
        let sites = joined_sites(&[], [], &group.uses, &group.through);
        let count = Counts::of(&sites, home.unwrap_or(""));
        let split = home.map_or_else(String::new, |home| count.split(home));
        imports.push(format!("\n{verb} in {}{split}.{}", places(count.certain), count.may_read(name)));
        list_kinds(&mut imports, asking, home, sites);
    }
    // The file may export another declaration under the name, whose lines are not this one's.
    let spelled = spelled_in_file(owners, layers, &at, name);
    let mut own = Vec::new();
    let mut at = None;
    for site in &spelled {
        if at == Some(site.at.as_str()) { continue }
        list_own(&mut own, asking, &site.at, if declaring.contains(site.at.as_str()) { "declares" } else { "binds" }, &spelled);
        at = Some(&site.at);
    }
    Some(Imported { imports, own })
}

fn files_of<'d>(rows: &[&'d DeclaredName]) -> BTreeSet<&'d str> {
    rows.iter().map(|held| held.at.as_str()).collect()
}

/// What each row is, where it is written and who can reach it there; every row is declared, or every one is bound.
fn kept_lines(asking: &Asking<'_>, rows: &[&DeclaredName]) -> Vec<String> {
    let name = asking.name;
    match rows {
        [] => Vec::new(),
        [only] => vec![format!("`{name}` [{}] is {}, at {}:{}{}{}.", only.kind, kept_as(only), only.at, only.line, spelled(only, name), private_reach(asking, only, listing(asking.layers, only)))],
        [first, ..] => {
            let files = files_of(rows).len();
            let count = if files == rows.len() { format!("{files} files") } else { places(rows.len()) };
            let kept = kept_as(first);
            // Where one is exported and another is not, each line says which.
            let kept = if rows.iter().all(|held| kept_as(held) == kept) { format!("{kept},") } else { "declared".into() };
            let mut lines = vec![format!("`{name}` is {kept} in {count}:")];
            lines.extend(rows.iter().map(|held| format!("  {}:{}{} [{}]{}", held.at, held.line, spelled(held, name), held.kind, private_reach(asking, held, listing(asking.layers, held)))));
            lines
        }
    }
}

fn spelled(held: &DeclaredName, name: &str) -> String {
    if held.name == name { String::new() } else { format!(" as `{}`", held.name) }
}

/// How a declaration's own name differs from the one asked: its default, or another name.
pub(super) fn spelled_as(spelled: &str, asked: &str) -> String {
    match spelled {
        _ if spelled == asked => String::new(),
        "default" => " as its default".into(),
        _ => format!(" as `{spelled}`"),
    }
}

/// The export to JavaScript of a kept declaration, in an answer that lists its uses there.
fn listing<'a>(layers: &'a [Layer<'a>], held: &'a DeclaredName) -> Option<ToJavaScript<'a>> {
    ToJavaScript::of_kept(layers, held).map(|export| export.listing(&held.by))
}

/// Who can name a kept declaration, and its export to JavaScript, where Rust's rule does not hold.
fn private_reach(asking: &Asking<'_>, held: &DeclaredName, to_javascript: Option<ToJavaScript<'_>>) -> String {
    let reach = Reach::of(held, to_javascript);
    let within = reach.within();
    let said = match &reach.who {
        Who::Holder { named, again } => format!(", so only {named} can name it: it is declared inside {again}"),
        Who::File => ", so nothing outside that file can import it".into(),
        Who::Module => format!(", so only its module and the modules inside it can name it{within}"),
        Who::Package => ", so only its package can name it".into(),
        Who::Exported => ", and another file can import it on that path".into(),
        Who::ByName(_) => {
            let file = &held.at;
            let query = format!(r"\b{}\b", held.name);
            let ask = asking.surface.question("grep", &[("query", Value::Text(&query)), ("to", Value::Text(file))]);
            format!("; another module can still import it by name, which {ask} finds")
        }
        Who::Unrecorded => format!("; who can reach it{within} is not recorded"),
    };
    said + &ToJavaScript::clause(reach.to_javascript.as_ref())
}
