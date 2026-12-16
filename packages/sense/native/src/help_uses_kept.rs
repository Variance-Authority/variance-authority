//! The declarations of a name no import reaches by it: the ones its files keep
//! to themselves or only bind, and the members of that name, each listed with
//! what reaches it, alone or after the imports of an exported one.

// compass: variance-authority.report.agent-surface

use std::collections::BTreeSet;

use crate::harvest::is_bound;
use crate::compact::Layer;
use crate::help_declared::DeclaredName;
use crate::help_js_export::ToJavaScript;
use crate::help_members::{Member, A_CLASS, A_TYPE_LITERAL};
use crate::help_surface::Value;
use crate::help_member_words::{member_stop, USES_READ_FROM};
use crate::help_symbol_answer::{declaration_kind_order, kept_as, unread_line};
use crate::help_symbol_published::joined_sites;
use crate::help_usage::{importers, Asked};
use crate::read_any::{language_of, Language};

use super::javascript::javascript_uses;
use super::{list_kinds, list_own, more_line, narrow, nearest, order_line, places, Asking, Counts};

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
    others.extend(kept.iter().filter(|held| !is_bound(&held.kind)).map(|held| format!("{}:{}{}, not exported{}", held.at, held.line, spelled_as(&held.name, name), ToJavaScript::clause_in(ToJavaScript::of_kept(layers, held).as_ref(), &held.by))));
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
    member_list(&mut lines, asking, "Member declarations:", ordered.len(), ordered.iter().map(|site| format!("{}:{} — {}", site.at, site.line, site.on)));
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
        member_list(&mut lines, asking, &heading, uses.len(), uses.iter().map(|site| {
            let by = if site.by.is_empty() { String::new() } else { format!("{}, ", site.by) };
            format!("{}:{} — {by}{}", site.at, site.line, site.how)
        }));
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

fn member_list(lines: &mut Vec<String>, asking: &Asking<'_>, heading: &str, count: usize, rows: impl Iterator<Item = String>) {
    let limit = asking.shown();
    lines.extend([String::new(), heading.to_owned(), String::new()]);
    lines.extend(rows.take(limit));
    if count > limit { lines.push(more_line(asking, count - limit)); }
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
    let asked: Vec<Vec<Asked>> = declaring.iter().map(|held| vec![Asked { file: held.at.clone(), name: name.to_owned() }]).collect();
    let read = importers(owners, layers, &asked);
    // A file's own lines are read by name, not by declaration, so they go to its first declaration alone, as the kept answer lists them once.
    let mut owned = BTreeSet::new();
    let readings = declaring.iter().zip(&read.groups).map(|(held, group)| {
        let own = if held.at == consumer && owned.insert(held.at.as_str()) {
            read.in_file.iter().filter(|site| site.at == held.at).map(|site| site.line).collect()
        } else { Vec::new() };
        (format!("{}:{}", held.at, held.line), joined_sites(&[], [], &group.uses, &group.through), own)
    });
    let reaches: Vec<String> = declaring.iter().map(|held| format!("`{name}`, declared at {}:{}{}", held.at, held.line, private_reach(asking, held, |export| ToJavaScript::clause(export)))).collect();
    let nothing = format!("No indexed line of {consumer} names {}.", reaches.join(", or "));
    super::consumer::answer(asking, consumer, readings, &nothing)
}

/// What each kept row is and who can reach it, the imports that reach their files, and the lines of those files that use the name.
fn keeping(asking: &Asking<'_>, kept: &[&DeclaredName]) -> Option<Keeping> {
    let name = asking.name;
    let mut selected = kept.to_vec();
    selected.sort_by_key(|held| declaration_kind_order(held));
    let first = selected.first()?;
    asking.listed.borrow_mut().sites.extend(selected.iter().map(|held| (held.at.clone(), held.line)));
    let files = files_of(&selected);
    let (bound, declaring): (Vec<_>, Vec<_>) = selected.iter().copied().partition(|held| is_bound(&held.kind));
    let (opening, mut rest) = if declaring.is_empty() { (kept_lines(asking, &bound), Vec::new()) } else { (kept_lines(asking, &declaring), kept_lines(asking, &bound)) };
    let home = (!first.by.is_empty()).then_some(first.by.as_str());
    // Java's own package names its type with no import, so its uses are not called imports.
    let verb = if first.reach.as_deref() == Some("package") { "Named" } else { "Imported" };
    let Imported { imports, own } = imported(asking, verb, name, home, &files, &files_of(&declaring))?;
    rest.extend(imports.into_iter().chain(own));
    rest.extend(javascript_uses(asking, declaring.iter().filter_map(|held| Some((held.at.as_str(), ToJavaScript::of_kept(asking.layers, held)?)))));
    Some(Keeping { first: opening, rest })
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
    let asked = files.iter().map(|&file| Asked { file: file.to_owned(), name: name.to_owned() }).collect();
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
    let mut own = Vec::new();
    let mut at = None;
    for site in &read.in_file {
        if at == Some(site.at.as_str()) { continue }
        list_own(&mut own, asking, &site.at, if declaring.contains(site.at.as_str()) { "declares" } else { "binds" }, &read.in_file);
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
        [only] => vec![format!("`{name}` [{}] is {}, at {}:{}{}{}.", only.kind, kept_as(only), only.at, only.line, spelled(only, name), private_reach(asking, only, |export| ToJavaScript::clause_in(export, &only.by)))],
        [first, ..] => {
            let files = files_of(rows).len();
            let count = if files == rows.len() { format!("{files} files") } else { places(rows.len()) };
            let mut lines = vec![format!("`{name}` is {}, in {count}:", kept_as(first))];
            lines.extend(rows.iter().map(|held| format!("  {}:{}{} [{}]{}", held.at, held.line, spelled(held, name), held.kind, private_reach(asking, held, |export| ToJavaScript::clause_in(export, &held.by)))));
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

/// Who can name a kept declaration, and its export to JavaScript, where Rust's
/// rule does not hold, as `clause` words it: the answer that lists the uses
/// there says it otherwise than the one that does not.
fn private_reach(asking: &Asking<'_>, held: &DeclaredName, clause: impl Fn(Option<&ToJavaScript<'_>>) -> String) -> String {
    if let Some(line) = held.holder_line {
        let holder = held.holder.as_ref().map(|name| format!("`{name}`"));
        let who = holder.clone().unwrap_or_else(|| format!("the function written at {}:{line}", held.at));
        let inside = holder.as_deref().unwrap_or("that function");
        return format!(", so only {who} can name it: it is declared inside {inside}");
    }
    let to_javascript = ToJavaScript::of_kept(asking.layers, held);
    let exported = to_javascript.is_some();
    let reach = match held.reach.as_deref() {
        Some("file") => ", so nothing outside that file can import it".into(),
        Some("module") if exported => ", so in Rust only its module and the modules inside it can name it".into(),
        Some("module") => ", so only its module and the modules inside it can name it".into(),
        Some("package") => ", so only its package can name it".into(),
        Some("underscore" | "all") => {
            let file = &held.at;
            let query = format!(r"\b{}\b", held.name);
            let ask = asking.surface.question("grep", &[("query", Value::Text(&query)), ("to", Value::Text(file))]);
            format!("; another module can still import it by name, which {ask} finds")
        }
        _ if exported => "; who can reach it in Rust is not recorded".into(),
        _ => "; who can reach it is not recorded".into(),
    };
    reach + &clause(to_javascript.as_ref())
}
