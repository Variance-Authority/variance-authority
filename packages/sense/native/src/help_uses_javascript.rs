//! The JavaScript uses of a Rust item napi exports: the lines of its own
//! package that read its JavaScript name off a value, or pass that name as a
//! string, where an interface or a type of the package declares it.
//!
//! JavaScript reaches the item through a built addon, which no import leads
//! to, so the lines are matched by name and listed apart from the imports. The
//! index holds the declarations and not such a read or string, so the files
//! that hold the name are parsed when the question is asked. A line the index
//! credits to a class, or to a module that exports the name, is another thing's.

// compass: variance-authority.reach.relations

use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;

use oxc_allocator::Allocator;
use oxc_ast::ast::*;
use oxc_ast_visit::{walk, Visit};
use oxc_parser::Parser;
use oxc_span::{GetSpan, Span};

use super::{consumer::checked_source, list, nearest, Asking};
use crate::chain_lookup::{live_records, record};
use crate::git_store::STORE_CROSSOVER;
use crate::help_grep::Reader;
use crate::help_js_export::ToJavaScript;
use crate::help_members::{member_declarations, Member, A_CLASS, A_TYPE_LITERAL};
use crate::help_origin::{declaration_exported, Parsed};
use crate::read::{dialect, Lines};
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
    let others: BTreeSet<(&str, u32)> = classes.iter().flat_map(|one| one.uses.iter().flatten()).map(|one| (one.at.as_str(), one.line)).collect();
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

/// The lines of `home` that use `name`, each with how, and what is said of
/// each file that holds the name and was not read.
fn sites(asking: &Asking<'_>, home: &str, name: &str, others: &BTreeSet<(&str, u32)>) -> (Vec<(String, u32, &'static str)>, Vec<String>) {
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
        let Some(lines) = named_in(file, &source, name) else {
            unread.push(format!("{file} holds `{name}` and does not parse, so its uses are not listed."));
            continue;
        };
        let imported = read_off_exporters(asking, file, name);
        sites.extend(lines.into_iter()
            .filter(|(line, _)| !imported.contains(line) && !others.contains(&(file.as_str(), *line)))
            .map(|(line, how)| (file.clone(), line, how)));
    }
    (sites, unread)
}

/// The lines of `file` that read `name` off a module which exports it: that module's own, as the index records them.
fn read_off_exporters(asking: &Asking<'_>, file: &str, name: &str) -> BTreeSet<u32> {
    let Some(parsed) = Parsed::of(asking.layers, file) else { return BTreeSet::new() };
    parsed.reads_off_modules(name).filter(|(_, target)| declaration_exported(asking.layers, target, name).is_some()).map(|(line, _)| line).collect()
}

/// Each line of `source` that reads `name` off a value or passes it as a string, with how; none when it does not parse.
fn named_in(file: &str, source: &str, name: &str) -> Option<BTreeMap<u32, &'static str>> {
    let allocator = Allocator::default();
    let parsed = Parser::new(&allocator, source, dialect(file)?).parse();
    if parsed.fatal_error { return None }
    let mut named = Named { name, lines: Lines::new(source), found: BTreeMap::new() };
    named.visit_program(&parsed.program);
    Some(named.found)
}

struct Named<'n> {
    name: &'n str,
    lines: Lines,
    found: BTreeMap<u32, &'static str>,
}

impl Named<'_> {
    fn add(&mut self, span: Span, how: &'static str) {
        self.found.entry(self.lines.at(span.start)).or_insert(how);
    }

    fn passed(&mut self, arguments: &[Argument<'_>]) {
        for argument in arguments {
            if let Argument::StringLiteral(text) = argument {
                if text.value == self.name { self.add(text.span, "passed as a string") }
            }
        }
    }
}

impl<'a> Visit<'a> for Named<'_> {
    fn visit_call_expression(&mut self, it: &CallExpression<'a>) {
        if !titles(&it.callee) { self.passed(&it.arguments) }
        walk::walk_call_expression(self, it);
    }

    fn visit_new_expression(&mut self, it: &NewExpression<'a>) {
        self.passed(&it.arguments);
        walk::walk_new_expression(self, it);
    }

    // `this` in a class is the class's own value, never the addon.
    fn visit_static_member_expression(&mut self, it: &StaticMemberExpression<'a>) {
        if it.property.name == self.name && !matches!(it.object, Expression::ThisExpression(_)) { self.add(it.property.span, "read") }
        walk::walk_static_member_expression(self, it);
    }

    fn visit_computed_member_expression(&mut self, it: &ComputedMemberExpression<'a>) {
        if matches!(&it.expression, Expression::StringLiteral(text) if text.value == self.name) { self.add(it.expression.span(), "read") }
        walk::walk_computed_member_expression(self, it);
    }

    // `addon.name = fake` gives the member a value and reads none.
    fn visit_assignment_expression(&mut self, it: &AssignmentExpression<'a>) {
        match &it.left {
            AssignmentTarget::StaticMemberExpression(member) if it.operator.is_assign() => self.visit_expression(&member.object),
            left => self.visit_assignment_target(left),
        }
        self.visit_expression(&it.right);
    }
}

/// Whether a call names a test: `it('…')`, `describe.only('…')`, whose string is a title.
fn titles(callee: &Expression<'_>) -> bool {
    match callee {
        Expression::Identifier(name) => matches!(name.name.as_str(), "describe" | "it" | "test" | "suite"),
        Expression::StaticMemberExpression(member) => titles(&member.object),
        Expression::CallExpression(call) => titles(&call.callee),
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use super::named_in;

    fn found(source: &str) -> Vec<(u32, &'static str)> {
        named_in("a.ts", source, "start").expect("the source parses").into_iter().collect()
    }

    #[test]
    fn lists_a_read_and_a_passed_string() {
        let source = "addon.start();\nload()['start'];\nentry('start')(1);\nnew Entry('start');\nconst run = addon?.start;\n";
        assert_eq!(found(source), [(1, "read"), (2, "read"), (3, "passed as a string"), (4, "passed as a string"), (5, "read")]);
    }

    #[test]
    fn leaves_out_what_only_spells_the_name() {
        let source = "// addon.start()\ntype Name = 'start' | Native['start'];\nconst fake = { start() {} };\naddon.start = () => 1;\nstart();\nconst text = 'start';\ndescribe.each([1])('start', () => {});\nclass Own { start() { return this.start(); } }\n";
        assert_eq!(found(source), []);
    }
}
