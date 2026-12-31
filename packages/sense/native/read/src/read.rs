//! One module's cacheable facts, extracted without letting its AST cross N-API.

use std::collections::HashMap;

use oxc_allocator::Allocator;
use oxc_ast::ast::{Program, Statement};
use oxc_parser::Parser;
use oxc_semantic::SemanticBuilder;
use oxc_span::SourceType;
use oxc_syntax::module_record::{ExportExportName, ExportImportName, ExportLocalName, ImportImportName, ModuleRecord};
use serde::Serialize;
use variance_sense_instrument::native;

use crate::declarations::declarations;
use crate::declared_role::DeclaredRoles;
use crate::language::{language_of, Language};
use crate::harvest::{Harvest, SourceSymbol, TextSpan};
use crate::help_member_uses::{member_uses_in, MemberUse};
use crate::help_own_uses::{own_uses_in, OwnUse};
use crate::member_declarations::{member_declarations_in, MemberDeclaration};
use crate::members::{members_and_loads_in, BindingMember, Member};
use crate::mocks::{mocks_in, Mocks};
use crate::source_size::{size_of, Size};

pub use crate::read_rows::{Binding, Export, Kind, Request};
use crate::read_rows::{is_false};

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct Read {
    pub requests: Vec<Request>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub exports: Vec<Export>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub symbols: Vec<SourceSymbol>,
    /// Every function a function's body declares, apart from the top level.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub nested: Vec<crate::harvest::NestedSymbol>,
    #[serde(skip_serializing_if = "is_false")]
    pub harvested: bool,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub declares: Vec<String>,
    #[serde(skip_serializing_if = "Mocks::is_empty")]
    pub mocks: Mocks,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub members: Vec<Member>,
    /// Every name read off a binding a named import takes.
    #[serde(rename = "bindingMembers", skip_serializing_if = "Vec::is_empty")]
    pub binding_members: Vec<BindingMember>,
    /// Every member of an interface, a type literal or a class the module declares.
    #[serde(rename = "memberDeclarations", skip_serializing_if = "Vec::is_empty")]
    pub member_declarations: Vec<MemberDeclaration>,
    /// Every use of a member through a value whose type the module writes.
    #[serde(rename = "memberUses", skip_serializing_if = "Vec::is_empty")]
    pub member_uses: Vec<MemberUse>,
    /// Every line that uses a name the module declares at its top level or binds by an import.
    #[serde(rename = "ownUses", skip_serializing_if = "Vec::is_empty")]
    pub own_uses: Vec<OwnUse>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub unknown: Option<String>,
    /// The checkout leaves the file out of the working tree and git's objects
    /// hold no blob for it (`git_store::Committed::NotHeld`).
    #[doc(hidden)]
    #[serde(rename = "notHeld", skip_serializing_if = "is_false")]
    pub not_held: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub size: Option<Size>,
    /// The module's own doc comment, inside its marks, as [`Harvest`] reads it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub doc: Option<TextSpan>,
    /// What `ask grep` rules the file out by (`grep_signatures.rs`), signed from the
    /// bytes this read: kept beside the parse, never in it.
    #[doc(hidden)]
    #[serde(skip)]
    pub signature: Option<Vec<u32>>,
}

pub use variance_sense_instrument::native::Lines;

struct ImportGroup {
    at: u32,
    value: String,
    bindings: Vec<Binding>,
}

/// The parser of the module code in a file as it is on disk, or nothing for a
/// file that holds none. Offsets in the tree are offsets in `source`.
pub fn parser<'a>(allocator: &'a Allocator, file: &str, source: &'a str) -> Option<Parser<'a>> {
    crate::component::parser(allocator, file, source).or_else(|| native::parser(allocator, file, source))
}

/// [`parser`], reading a file that holds no module code as `otherwise`.
pub fn parser_or<'a>(allocator: &'a Allocator, file: &str, source: &'a str, otherwise: SourceType) -> Parser<'a> {
    crate::component::parser(allocator, file, source).unwrap_or_else(|| native::parser_or(allocator, file, source, otherwise))
}

/// One module's `Parsed` value, from OXC's native module record.
pub fn read_module(file: &str, source: &str, allocator: &Allocator, symbols: bool) -> Read {
    read_module_and_tree(file, source, allocator, symbols).0
}

/// [`read_module`]'s value and the tree it was read from, for a caller that asks
/// the tree what the module record does not hold, so the file is parsed once.
pub fn read_module_and_tree<'a>(file: &str, source: &'a str, allocator: &'a Allocator, symbols: bool) -> (Read, Program<'a>) {
    read_parsed(file, source, parser_or(allocator, file, source, SourceType::tsx()), symbols)
}

/// [`read_module_and_tree`], from the parser its caller chose.
pub(crate) fn read_parsed<'a>(file: &str, source: &str, parser: Parser<'a>, symbols: bool) -> (Read, Program<'a>) {
    let parsed = parser.parse();
    let source_type = parsed.program.source_type;
    let record = &parsed.module_record;
    let lines = Lines::new(source);
    let mut harvest = Harvest::new(&parsed.program, source, &lines, symbols);
    // A module's own top level is its alone; a script's is global, or handed
    // out through `module.exports`, and `export =` hands out what it names,
    // neither of which the record holds. A component's script is a module
    // whatever it holds.
    let assigned = parsed.program.body.iter().any(|statement| crate::assigned_object::handed_out(statement).is_some());
    let module = record.has_module_syntax || language_of(file) == Some(Language::Component);
    if module && !assigned {
        for symbol in &mut harvest.symbols {
            symbol.reach = Some("file");
        }
    }
    let roles = DeclaredRoles::new(&parsed.program, std::mem::take(&mut harvest.tagged));
    // The statement keyword decides whether a runtime load is possible. Its
    // inline type bindings can still need a separately resolved declaration.
    let mut typed: Vec<u32> = record
        .requested_modules
        .values()
        .flatten()
        .filter(|occurrence| occurrence.is_type)
        .map(|occurrence| occurrence.statement_span.start)
        .collect();
    typed.sort_unstable();
    let declared_type = |at: u32| typed.binary_search(&at).is_ok();

    let mut requests = import_requests(record, &lines, |at| source_type.is_typescript_definition() || declared_type(at));

    let mut entries: Vec<_> = record
        .local_export_entries
        .iter()
        .chain(record.indirect_export_entries.iter())
        .chain(record.star_export_entries.iter())
        .collect();
    entries.sort_by_key(|entry| (entry.statement_span.start, entry.span.start));

    // A namespace a module imports and exports by its local name, `import * as
    // g from 'm'; export { g }`, is the module passed on as `export * as g from
    // 'm'`, and is recorded as that: the binding is the module record.
    //
    // A name a module imports and exports as its default, `import a from 'm';
    // export default a`, is passed on as `export { a as default }` passes it.
    // The record keeps it a local export, since the statement exports an
    // expression. A namespace exported so stays one, which `uses` answers as a
    // module passed on whole. So does a value the file declares beside a type
    // import of the same name: the default is that value. A `type` or an
    // `interface` of the name is no value, and leaves the import passed on.
    let bound: HashMap<_, _> = record.import_entries.iter().map(|entry| (entry.local_name.name.as_str(), entry)).collect();

    // For a local re-export of a named import, OXC keeps the import's type flag
    // and the export specifier's span. The export can erase that binding too.
    let mut local_exports = HashMap::new();
    for statement in &parsed.program.body {
        let Statement::ExportNamedDeclaration(export) = statement else { continue };
        for specifier in &export.specifiers {
            local_exports.insert(specifier.span.start, export.export_kind.is_type() || specifier.export_kind.is_type());
        }
    }

    let mut exports = Vec::with_capacity(entries.len());
    let mut groups = HashMap::new();
    for entry in entries {
        let line = lines.at(entry.statement_span.start);
        let mut from = entry
            .module_request
            .as_ref()
            .map(|name| name.name.to_string());
        let exported = export_name(&entry.export_name);
        let mut imported = source_name(&entry.import_name);
        // The record's own bound name, which for `export default name` is
        // `name`: `exported` already says `default`, and the identifier is what
        // a reader follows to the declaration this file makes of it.
        // An anonymous `export default function () {}` binds the declaration
        // the harvest names `default`, so the export is bound like any other.
        let mut local = entry.local_name.name().map(|name| name.to_string()).or_else(|| (from.is_none() && exported.as_deref() == Some("default")).then(|| "default".to_owned()));
        let local_export = local_exports.get(&entry.span.start);
        let mut type_only = entry.is_type || local_export == Some(&true);
        let import = entry.local_name.name().and_then(|name| bound.get(name.as_str())).filter(|import| {
            let mut declared = false;
            if matches!(entry.local_name, ExportLocalName::Default(_)) {
                crate::top_level::top_level(&parsed.program, |it| declared |= it.name == import.local_name.name.as_str() && !matches!(it.kind, "type" | "interface"));
            }
            !declared
        });
        let passed = match (&entry.local_name, import.map(|it| &it.import_name)) {
            (ExportLocalName::Name(_), Some(ImportImportName::NamespaceObject)) => Some("*"),
            (ExportLocalName::Default(_), Some(ImportImportName::Name(name))) => Some(name.name.as_str()),
            (ExportLocalName::Default(_), Some(ImportImportName::Default(_))) => Some("default"),
            _ => None,
        };
        if let Some((import, name)) = import.zip(passed) {
            (from, imported, local) = (Some(import.module_request.name.to_string()), Some(name.to_owned()), None);
            type_only |= import.is_type;
        }

        let tags = roles.of(entry.statement_span.start, local.as_deref());
        exports.push(Export {
            exported: exported.clone(),
            local,
            from: from.clone(),
            imported: imported.clone(),
            type_only,
            line,
            signature: Some(harvest.span(entry.statement_span)),
            doc: harvest.doc(entry.statement_span.start),
            assigned: false,
            tags,
            line_text: None,
        });

        let Some(value) = from else { continue };
        let erased = source_type.is_typescript_definition()
            || declared_type(entry.statement_span.start)
            || ((local_export.is_some() || passed.is_some()) && type_only);
        let mut group = |value: String, erased| *groups.entry((value, erased)).or_insert_with_key(|(value, _)| {
            let index = requests.len();
            requests.push(static_request(value.clone(), if erased { Kind::Type } else { Kind::Reexports }, Vec::new(), line, true));
            index
        });
        if type_only && !erased {
            // A direct `export { type T } from` can still load the module.
            group(value.clone(), false);
        }
        let request = group(value, erased || type_only);
        if let (Some(local), Some(imported)) = (exported, imported) {
            requests[request].bindings.push(Binding {
                imported,
                local,
                type_only,
                line,
            });
        }
    }
    // A named function or class the module hands out whole is what an importer's
    // default gets, as `export default function name` is.
    if let Some((statement, (id, _, _))) = crate::assigned_object::handed_out_named(&parsed.program.body) {
        let at = oxc_span::GetSpan::span(statement);
        let local = id.name.to_string();
        let tags = roles.of(at.start, Some(&local));
        exports.push(Export {
            exported: Some("default".to_owned()),
            local: Some(local),
            from: None,
            imported: None,
            type_only: false,
            line: lines.at(at.start),
            signature: Some(harvest.span(at)),
            doc: harvest.doc(at.start),
            assigned: false,
            tags,
            line_text: None,
        });
    }
    // An object the module hands out whole exports each key, when it spells them all.
    for statement in &parsed.program.body {
        let Some(object) = crate::assigned_object::assigned(statement).filter(|it| crate::assigned_object::spelled(it)) else { continue };
        let at = oxc_span::GetSpan::span(statement);
        for key in crate::assigned_object::keys(object) {
            let local = key.local.map(|it| it.name.to_string());
            let tags = roles.of(at.start, local.as_deref());
            // A key is declared where it is written, and documented there or on the statement.
            let doc = harvest.doc(key.span.start).or_else(|| harvest.doc(at.start));
            exports.push(Export {
                exported: Some(key.name),
                local,
                from: None,
                imported: None,
                type_only: false,
                line: lines.at(key.span.start),
                signature: Some(harvest.span(key.span)),
                doc,
                tags,
                assigned: true,
                line_text: None,
            });
        }
    }
    let mut reasons = Vec::new();
    // One scope tree serves every reader that resolves a name by scope.
    let built = SemanticBuilder::new().build(&parsed.program);
    let scoping = built.semantic.scoping();
    // A name destructured off a module it holds is harvested as a binding, as
    // any top-level destructure is, so it stays a declaration of that kind.
    let (members, binding_members, loads) = members_and_loads_in(&parsed.program, scoping, &lines, &requests);
    requests.extend(loads.dynamic);
    reasons.extend((0..loads.unread_dynamic).map(|_| "an `import()` whose specifier is not a literal".to_owned()));
    requests.extend(loads.required);
    if loads.unread_required > 0 {
        reasons.push(format!("{} `require()` call(s) with a specifier this cannot read", loads.unread_required));
    }
    requests.extend(loads.typed);
    let unread = loads.unread_typed + parsed.program.body.iter().filter(|statement| unread_statement(statement)).count();
    if unread > 0 {
        reasons.push(format!("{unread} import(s) or export(s) with a specifier this cannot read"));
    }
    // Past every request a member read is indexed by.
    requests.extend(loads.globs);
    if loads.unread_globs > 0 {
        reasons.push(format!("{} `import.meta.glob()` call(s) with a pattern or an option this cannot read", loads.unread_globs));
    }
    requests.extend(loads.files);
    if loads.unread_files > 0 {
        reasons.push(format!("{} value(s) or option(s) of an Angular component that this cannot read", loads.unread_files));
    }
    let depends = crate::depends::depends_in(source, &parsed.program.comments, &lines);
    requests.extend(depends.requests);
    if depends.pathless > 0 {
        reasons.push(format!("{} `/// <depends>` directive(s) that name no `path`", depends.pathless));
    }
    if let Some(first) = parsed.diagnostics.first() {
        let count = parsed.diagnostics.len();
        reasons.push(format!("{count} parse error(s): {}", first.message));
    }

    if source_type.is_typescript_definition() {
        for request in &mut requests { request.kind = Kind::Type; }
    }
    let clean = !parsed.fatal_error && parsed.diagnostics.is_empty();
    let size = size_of(source, &parsed.program, source_type.is_typescript(), clean);
    let member_declarations = member_declarations_in(&parsed.program, &lines, &harvest);
    let read = Read {
        requests,
        exports,
        symbols: harvest.symbols,
        nested: harvest.nested,
        harvested: symbols,
        declares: declarations(file, &parsed.program),
        mocks: mocks_in(source, &parsed.program, scoping),
        members,
        binding_members,
        member_declarations,
        member_uses: member_uses_in(&parsed.program, scoping, &lines),
        own_uses: own_uses_in(&parsed.program, scoping, &lines),
        unknown: (!reasons.is_empty()).then(|| reasons.join("; ")),
        not_held: false,
        size: Some(size),
        doc: harvest.module_doc,
        signature: None,
    }.texted(&mut crate::span_text::Source::new(source, lines.starts()));
    drop(built);
    (read, parsed.program)
}

/// The request each import statement makes, in source order, with the names it
/// binds; one a statement marks `type` inside its braces is a request beside it.
/// `erased` says whether the statement at an offset imports types alone.
pub fn import_requests(record: &ModuleRecord, lines: &Lines, erased: impl Fn(u32) -> bool) -> Vec<Request> {
    let mut requests = Vec::new();
    let mut imports: Vec<ImportGroup> = Vec::new();
    for entry in &record.import_entries {
        let at = entry.statement_span.start;
        let binding = Binding {
            imported: import_name(&entry.import_name),
            local: entry.local_name.name.to_string(),
            type_only: entry.is_type,
            line: lines.at(at),
        };
        match imports.last_mut() {
            Some(group) if group.at == at => group.bindings.push(binding),
            _ => imports.push(ImportGroup {
                at,
                value: entry.module_request.name.to_string(),
                bindings: vec![binding],
            }),
        }
    }

    let claimed: Vec<u32> = imports.iter().map(|group| group.at).collect();
    for (specifier, occurrences) in &record.requested_modules {
        for occurrence in occurrences {
            if occurrence.is_import
                && claimed
                    .binary_search(&occurrence.statement_span.start)
                    .is_err()
            {
                imports.push(ImportGroup {
                    at: occurrence.statement_span.start,
                    value: specifier.to_string(),
                    bindings: Vec::new(),
                });
            }
        }
    }
    imports.sort_by_key(|group| group.at);
    for mut group in imports {
        let line = lines.at(group.at);
        let erased = erased(group.at);
        let inline = if erased { Vec::new() } else {
            group.bindings.extract_if(.., |binding| binding.type_only).collect::<Vec<_>>()
        };
        let typed = (!inline.is_empty()).then(|| static_request(group.value.clone(), Kind::Type, inline, line, false));
        requests.push(static_request(group.value, if erased { Kind::Type } else { Kind::Imports }, group.bindings, line, false));
        requests.extend(typed);
    }
    requests
}

pub(crate) fn static_request(value: String, kind: Kind, bindings: Vec<Binding>, line: u32, republishes: bool) -> Request {
    Request { value, kind, bindings, line, republishes, guessed: false, item: false, binds: false, prefix: false, glob: false }
}

/// Whether a statement names its module by a specifier no text holds, which
/// the module record leaves out, so nothing else in a read says it is there.
fn unread_statement(statement: &Statement) -> bool {
    let source = match statement {
        Statement::ImportDeclaration(it) => &it.source,
        Statement::ExportFromDeclaration(it) => &it.source,
        Statement::ExportAllDeclaration(it) => &it.source,
        _ => return false,
    };
    source.value.as_str().is_none()
}

fn import_name(name: &ImportImportName<'_>) -> String {
    match name {
        ImportImportName::Name(name) => name.name.to_string(),
        ImportImportName::NamespaceObject => "*".to_owned(),
        ImportImportName::Default(_) => "default".to_owned(),
    }
}

fn export_name(name: &ExportExportName<'_>) -> Option<String> {
    match name {
        ExportExportName::Name(name) => Some(name.name.to_string()),
        ExportExportName::Default(_) => Some("default".to_owned()),
        ExportExportName::Null => None,
    }
}

fn source_name(name: &ExportImportName<'_>) -> Option<String> {
    match name {
        ExportImportName::Name(name) => Some(name.name.to_string()),
        ExportImportName::All | ExportImportName::AllButDefault => Some("*".to_owned()),
        ExportImportName::Null => None,
    }
}

#[cfg(test)]
#[path = "read_tests.rs"]
mod tests;

#[cfg(test)]
#[path = "read_objects_tests.rs"]
mod objects_tests;

#[cfg(test)]
#[path = "read_binding_members_tests.rs"]
mod binding_members_tests;

#[cfg(test)]
#[path = "read_passed_tests.rs"]
mod passed_tests;

#[cfg(test)]
#[path = "read_required_tests.rs"]
mod required_tests;

#[cfg(test)]
#[path = "read_written_tests.rs"]
mod written_tests;
