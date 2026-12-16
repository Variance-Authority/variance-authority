//! Where a member of an interface, a type literal or a class is declared.
//!
//! A member is never imported, so the import graph names nobody who declares
//! or uses one. Its declarations are a fact of the parse: a property or method
//! signature, a class method, property or accessor, or a constructor parameter
//! property, each on the interface, type alias or class that holds it. The
//! scan records every one with the file's parse (`read.rs`), and a question
//! reads them off the chain the index wrote.
//!
//! A declaration on a named container is answered with its uses as well: the
//! lines that read, write or destructure the member through a value whose
//! type the line writes as that container (`help_member_uses.rs`). The name
//! the line writes is joined to the declaration the way an import is, in the
//! declaring file under its own name and in every file that imports it,
//! through each `export … from` that passes it on, under the name the import
//! binds; so `Props.size` and `Other.size` are told apart, and a same-named
//! type of another file is neither. A container with no name has no uses.

// compass: variance-authority.reach.relations

use std::collections::{BTreeSet, HashMap, HashSet};

use napi_derive::napi;
use oxc_ast::ast::*;
use oxc_ast_visit::{walk, Visit};
use oxc_span::{GetSpan, Span};
use serde::Serialize;

use crate::chain_lookup::{live_records, record};
use crate::compact::Layer;
use crate::read_any::{language_of, Language};
use crate::harvest::{Harvest, TextSpan};
use crate::help_origin::own_export;
use crate::help_usage::{importers_from, kind_of};
use crate::package_graph::{join_parses, Crossing};
use crate::package_owners::{Ownership, NO_OWNER};
use crate::read::Lines;
use crate::resolve_jvm::enclosing_types;

/// Whether a member recorded as `kind` is a type declared in another's body:
/// the kinds `languages/jvm_members.rs` records one under, which a build
/// without the grammars still reads from an index another build wrote.
pub(crate) fn declares_type(kind: &str) -> bool {
    matches!(kind, "class" | "interface" | "enum" | "record" | "annotation")
}

/// One member declaration of a parse: its name, what it is to its container,
/// the lines from its name to its end, the container it is `on`, and the doc
/// written above it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct MemberDeclaration {
    pub(crate) name: String,
    /// `property`, `method`, `getter`, `setter` or `accessor`: TypeScript's
    /// words for them, with a constructor a method, so it is never named
    /// `constructor constructor`; and for a Java type declared in another,
    /// its own kind: `class`, `interface`, `enum`, `record` or `annotation`.
    pub(crate) kind: &'static str,
    /// The line its name is written on.
    pub(crate) line: u32,
    /// The line its declaration ends on.
    #[serde(rename = "endLine")]
    pub(crate) end_line: u32,
    /// The interface, type alias or class the member is on, or how it is
    /// written when it has no name; a Java type declared in another is
    /// written as Java names it, `Outer.Inner`.
    pub(crate) on: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) doc: Option<TextSpan>,
    /// The line it is declared on, as [`crate::span_text`] keeps it.
    #[serde(rename = "lineText", skip_serializing_if = "Option::is_none")]
    pub(crate) line_text: Option<std::sync::Arc<str>>,
}

/// Every member `program` declares, in source order.
pub(crate) fn member_declarations_in(program: &Program<'_>, lines: &Lines, harvest: &Harvest) -> Vec<MemberDeclaration> {
    let mut walker = Walker { lines, harvest, containers: Vec::new(), alias: None, declared: Vec::new() };
    walker.visit_program(program);
    walker.declared
}

/// The kind a method or a method signature is, by the accessor it is.
fn method_kind(get: bool, set: bool) -> &'static str {
    if get { "getter" } else if set { "setter" } else { "method" }
}

/// What a member on a container with no name is said to be on.
pub(crate) const A_TYPE_LITERAL: &str = "a type literal";
pub(crate) const A_CLASS: &str = "a class";

/// One declaration of a member, `on` the container that declares it.
#[napi(object)]
pub struct MemberSite {
    pub at: String,
    pub line: u32,
    /// The package of the file, or empty when no package holds it.
    pub by: String,
    /// `story`, `test` or `source`, by the file's name.
    pub kind: String,
    pub on: String,
    /// The line it is declared on, as the index kept it; absent when it kept none.
    pub text: Option<String>,
    /// Its doc, cut as a declaration's is; absent when it has none.
    pub doc: Option<String>,
    /// Every use of the member through a value whose type is written as its
    /// container, ordered by file in code units, then by line; absent for a
    /// container with no name, which no line can write.
    pub uses: Option<Vec<MemberUseSite>>,
    /// The files that import its container and whose use lines are not read
    /// ([`uses_read`]), in code units; empty when every importer's are.
    pub unread: Vec<String>,
}

/// The declarations of a member by one name, and the distinct extensions of
/// the files the chain holds: whose members the scan records is a fact of
/// their language, which the caller names from the extension.
#[napi(object)]
pub struct MemberDeclarations {
    pub sites: Vec<MemberSite>,
    pub extensions: Vec<String>,
}

/// One line that uses a member, `how`: `read`, `write` or `destructure`.
#[napi(object)]
#[derive(Clone)]
pub struct MemberUseSite {
    pub at: String,
    pub line: u32,
    /// The package of the file, or empty when no package holds it.
    pub by: String,
    /// `story`, `test` or `source`, by the file's name.
    pub kind: String,
    pub how: String,
}

/// A member declaration, and whether what it declares is a type, as the row
/// it was read from records: a Java file imports such a member by its own name.
pub(crate) struct Member {
    pub(crate) site: MemberSite,
    pub(crate) is_type: bool,
}

impl std::ops::Deref for Member {
    type Target = MemberSite;
    fn deref(&self) -> &MemberSite { &self.site }
}

impl std::ops::DerefMut for Member {
    fn deref_mut(&mut self) -> &mut MemberSite { &mut self.site }
}

/// Every declaration of a member named `name` on the chain, ordered by file
/// in code units, then by line. A file whose parse the chain does not hold
/// declares nothing.
pub(crate) fn member_declarations(owners: &Ownership, layers: &[Layer], name: &str) -> Vec<Member> {
    let mut found = member_sites(owners, layers, name);
    used(owners, layers, name, &mut found);
    found
}

pub(crate) fn member_sites(owners: &Ownership, layers: &[Layer], name: &str) -> Vec<Member> {
    // The digests whose parse declares the name somewhere on the chain; the
    // file's newest parse is joined below and asked again.
    let mut declaring: HashSet<&str> = HashSet::new();
    for layer in layers {
        let (stored, parses) = (&layer.stored, &layer.parses);
        for row in 0..parses.key.len() {
            if parses.member_declarations.range(row).any(|at| stored.text(parses.member_declaration_name.at(at)) == name) {
                declaring.insert(stored.text(parses.key.at(row)));
            }
        }
    }
    if declaring.is_empty() { return Vec::new(); }
    let mut crossings: Vec<Crossing> = live_records(layers)
        .into_iter()
        .filter(|&(_, (layer, row))| {
            let (stored, records) = (&layers[layer].stored, &layers[layer].records);
            stored.optional(records.digest.at(row)).is_some_and(|digest| declaring.contains(digest))
        })
        .map(|(file, at)| Crossing { file, owner: NO_OWNER, others: Vec::new(), at, parse: None })
        .collect();
    crossings.sort_unstable_by(|a, b| crate::order::code_unit(a.file, b.file));
    join_parses(layers, &mut crossings);
    let mut found = Vec::new();
    for crossing in &crossings {
        let Some((layer, row)) = crossing.parse else { continue };
        let (stored, parses) = (&layers[layer].stored, &layers[layer].parses);
        let by = owners.package_of(crossing.file);
        let mut sites: Vec<Member> = parses
            .member_declarations
            .range(row)
            .filter(|&at| stored.text(parses.member_declaration_name.at(at)) == name)
            .map(|at| Member { is_type: declares_type(stored.text(parses.member_declaration_kind.at(at))), site: MemberSite {
                at: crossing.file.to_owned(),
                line: parses.member_declaration_line.at(at),
                by: by.to_owned(),
                kind: kind_of(crossing.file).to_owned(),
                on: stored.text(parses.member_declaration_on.at(at)).to_owned(),
                text: stored.kept(parses.member_declaration_line_text.at(at)).map(|line| line.trim().to_owned()),
                doc: stored.kept(parses.member_declaration_doc[2].at(at)).and_then(crate::text_cut::doc),
                uses: None,
                unread: Vec::new(),
            } })
            .collect();
        sites.sort_by_key(|member| member.line);
        found.extend(sites);
    }
    found
}

/// The distinct extensions of the files on the chain, dot included, in code
/// units. A file with no extension adds none.
pub(crate) fn indexed_extensions(layers: &[Layer]) -> Vec<String> {
    let mut held: Vec<String> = live_records(layers)
        .into_iter()
        .filter_map(|(file, _)| {
            let name = &file[file.rfind('/').map_or(0, |at| at + 1)..];
            name.rfind('.').filter(|&at| at > 0).map(|at| name[at..].to_owned())
        })
        .collect::<HashSet<_>>()
        .into_iter()
        .collect();
    held.sort_unstable_by(|a, b| crate::order::code_unit(a, b));
    held
}

/// One member a container declares: its name, its line, and that line's text.
#[napi(object)]
pub struct ContainerMember {
    pub name: String,
    pub line: u32,
    /// The line as the read the index recorded saw it, its line end dropped;
    /// absent when the index kept none.
    pub text: Option<String>,
}

/// Every member the interface, type alias or class named `on` declares in
/// `file`, by line, as the file's newest parse on the chain records them; a
/// member of a type literal inside it is the literal's, not the container's.
/// Empty when the chain holds no parse of the file.
pub(crate) fn members_on(layers: &[Layer], file: &str, on: &str) -> Vec<ContainerMember> {
    let Some((layer, row)) = newest_parse(layers, file) else { return Vec::new() };
    members_of_row(&layers[layer], row).into_iter().filter(|(of, _)| *of == on).map(|(_, member)| member).collect()
}

/// The layer and row of `file`'s newest parse on the chain.
fn newest_parse(layers: &[Layer], file: &str) -> Option<(usize, usize)> {
    let (file, at) = record(layers, file)?;
    let mut crossings = [Crossing { file, owner: NO_OWNER, others: Vec::new(), at, parse: None }];
    join_parses(layers, &mut crossings);
    crossings[0].parse
}

/// Every member the container `file` exports as `exported` declares: the one
/// its own `export { Internal as Public }` or `export default` names, by the
/// name it is declared under. A file whose parse records no exports, as a Java
/// file's does not, exports each container under its own name.
pub(crate) fn members_exported(layers: &[Layer], file: &str, exported: &str) -> Vec<ContainerMember> {
    let Some((layer, row)) = newest_parse(layers, file) else { return Vec::new() };
    let (stored, parses) = (&layers[layer].stored, &layers[layer].parses);
    let local = if parses.exports_present[row] != 1 {
        Some(exported)
    } else {
        own_export(&layers[layer], row, exported).and_then(|export| stored.optional(parses.export_local.at(export)))
    };
    let Some(local) = local else { return Vec::new() };
    members_of_row(&layers[layer], row).into_iter().filter(|(of, _)| *of == local).map(|(_, member)| member).collect()
}

/// Every member one parse row records, each with the name of the container it
/// is declared on, by line; a member of a type literal inside a container is
/// the literal's, not the container's.
pub(crate) fn members_of_row<'a>(layer: &'a Layer, row: usize) -> Vec<(&'a str, ContainerMember)> {
    let (stored, parses) = (&layer.stored, &layer.parses);
    // FIXME: `member-declarations.on` is the container's name alone, so a
    // container nested in a function shares its members with a top-level one of
    // the same name in the file; telling them apart needs the container's place
    // in the index (`ask-symbol-members.test.ts`, the `it.todo`).
    let mut members: Vec<(&'a str, ContainerMember)> = parses
        .member_declarations
        .range(row)
        .map(|at| (stored.text(parses.member_declaration_on.at(at)), ContainerMember {
            name: stored.text(parses.member_declaration_name.at(at)).to_owned(),
            line: parses.member_declaration_line.at(at),
            text: stored.kept(parses.member_declaration_line_text.at(at)).map(str::to_owned),
        }))
        .collect();
    members.sort_by_key(|(_, member)| member.line);
    members
}

/// Whether the lines of `file` that use a member are read: the module and Java
/// readers record them, so an importer in another language, such as a Kotlin
/// file importing a Java class, has none to list.
pub(crate) fn uses_read(file: &str) -> bool {
    matches!(language_of(file), Some(Language::Module | Language::Java) | None)
}

/// Each declaration of `name` on a named container given its uses: the
/// member-use rows of member `name` whose type is written as the container, in
/// the declaring file, or as the name an import of it or of a container it is
/// nested in binds, followed by the parts after that one, in a file that
/// imports it.
fn used(owners: &Ownership, layers: &[Layer], name: &str, found: &mut [Member]) {
    // One origin per declaring file and container, which several declarations can share.
    let mut origins: Vec<(String, String)> = Vec::new();
    let mut of: Vec<Option<usize>> = Vec::new();
    for site in found.iter() {
        if site.on == A_TYPE_LITERAL || site.on == A_CLASS { of.push(None); continue; }
        let origin = origins.iter().position(|(at, on)| *at == site.at && *on == site.on).unwrap_or_else(|| {
            origins.push((site.at.clone(), site.on.clone()));
            origins.len() - 1
        });
        of.push(Some(origin));
    }
    if origins.is_empty() { return; }
    // Where each origin is written, by file and by the name the file writes it as.
    let mut written: HashMap<String, HashMap<String, HashSet<usize>>> = HashMap::new();
    for (origin, (at, on)) in origins.iter().enumerate() {
        written.entry(at.clone()).or_default().entry(on.clone()).or_default().insert(origin);
    }
    // A container nested in another, `Outer.Middle`, is written as the name an
    // import of any of its parts binds, followed by the parts after it: as
    // `Outer.Middle` through `Outer`, and as `Middle` through `Middle`. Each
    // part is asked once, with its origin, the types around it and the parts
    // after it. A binding answers a part only when the types its import passes
    // through, as the resolver reads them, are the types around it, so
    // `import p.Outer.Foo.Builder;` binds `Outer.Foo.Builder` and never a
    // sibling `Outer.Bar.Builder` that shares the simple name. The part itself
    // is the walk's to match, through any name a re-export gives it.
    let mut parts: Vec<(usize, String, String)> = Vec::new();
    let mut asked: HashMap<String, HashMap<String, HashSet<usize>>> = HashMap::new();
    for (origin, (at, on)) in origins.iter().enumerate() {
        let names: Vec<&str> = on.split('.').collect();
        for (index, part) in names.iter().enumerate() {
            parts.push((origin, names[..index].join("."), names[index + 1..].iter().map(|after| format!(".{after}")).collect()));
            asked.entry(at.clone()).or_default().entry((*part).to_owned()).or_default().insert(parts.len() - 1);
        }
    }
    let mut unread: Vec<BTreeSet<String>> = vec![BTreeSet::new(); origins.len()];
    for one in importers_from(owners, layers, asked).taken {
        let (origin, around, after) = &parts[one.origin];
        if enclosing_types(&one.taken.key, &origins[*origin].0).join(".") != *around { continue; }
        if !uses_read(&one.taken.at) { unread[*origin].insert(one.taken.at); continue; }
        // A name read off a namespace is `ns.Props`, which no member-use row writes.
        if one.taken.through.is_some() || one.local.is_empty() { continue; }
        written.entry(one.taken.at).or_default().entry(format!("{}{after}", one.local)).or_default().insert(*origin);
    }
    let mut crossings: Vec<Crossing> = written
        .keys()
        .filter_map(|file| record(layers, file))
        .map(|(file, at)| Crossing { file, owner: NO_OWNER, others: Vec::new(), at, parse: None })
        .collect();
    crossings.sort_unstable_by(|a, b| crate::order::code_unit(a.file, b.file));
    join_parses(layers, &mut crossings);
    let mut uses: Vec<Vec<MemberUseSite>> = vec![Vec::new(); origins.len()];
    for crossing in &crossings {
        let (Some((layer, row)), Some(names)) = (crossing.parse, written.get(crossing.file)) else { continue };
        let (stored, parses) = (&layers[layer].stored, &layers[layer].parses);
        for at in parses.member_uses.range(row) {
            if stored.text(parses.member_use_name.at(at)) != name { continue; }
            let Some(origins) = names.get(stored.text(parses.member_use_of.at(at))) else { continue };
            for &origin in origins {
                uses[origin].push(MemberUseSite {
                    at: crossing.file.to_owned(),
                    line: parses.member_use_line.at(at),
                    by: owners.package_of(crossing.file).to_owned(),
                    kind: kind_of(crossing.file).to_owned(),
                    how: stored.text(parses.member_use_how.at(at)).to_owned(),
                });
            }
        }
    }
    for list in &mut uses {
        list.sort_by(|a, b| crate::order::code_unit(&a.at, &b.at).then(a.line.cmp(&b.line)).then(a.how.cmp(&b.how)));
        list.dedup_by(|a, b| a.at == b.at && a.line == b.line && a.how == b.how);
    }
    for (site, origin) in found.iter_mut().zip(of) {
        if let Some(origin) = origin {
            site.uses = Some(uses[origin].clone());
            let mut files: Vec<String> = unread[origin].iter().cloned().collect();
            files.sort_by(|a, b| crate::order::code_unit(a, b));
            site.unread = files;
        }
    }
}

struct Walker<'n> {
    lines: &'n Lines,
    harvest: &'n Harvest,
    /// The containers the walk is inside, innermost last.
    containers: Vec<String>,
    /// The type alias whose own body is the type literal visited next.
    alias: Option<String>,
    declared: Vec<MemberDeclaration>,
}

impl Walker<'_> {
    /// `at` is where its name is written, and `span` the whole member: a doc
    /// is above its modifiers.
    fn declare(&mut self, key: Option<oxc_ast::StaticPropertyName<'_>>, kind: &'static str, at: u32, span: Span) {
        let Some(key) = key.and_then(|name| name.into_cow_str()) else { return };
        let on = self.containers.last().cloned().unwrap_or_default();
        let (line, end_line) = (self.lines.at(at), self.lines.last(span));
        self.declared.push(MemberDeclaration { name: key.into_owned(), kind, line, end_line, on, doc: self.harvest.doc(span.start), line_text: None });
    }

    fn within(&mut self, container: String, walk: impl FnOnce(&mut Self)) {
        self.containers.push(container);
        walk(self);
        self.containers.pop();
    }
}

impl<'a> Visit<'a> for Walker<'_> {
    fn visit_ts_interface_declaration(&mut self, it: &TSInterfaceDeclaration<'a>) {
        self.within(it.id.name.to_string(), |walker| walk::walk_ts_interface_declaration(walker, it));
    }

    // The alias names its own body only: a type literal in a type parameter's
    // constraint is walked first and is not the alias. Its body is the literal
    // it is, or each literal its intersection or union joins: TypeScript reads
    // `type X = Base & { m }` for `X.m`, and a line writes a union's `u.m` once
    // `u` is narrowed to the arm that declares `m`; a literal any deeper is not.
    fn visit_ts_type_alias_declaration(&mut self, it: &TSTypeAliasDeclaration<'a>) {
        if let Some(parameters) = &it.type_parameters { self.visit_ts_type_parameter_declaration(parameters); }
        let name = it.id.name.to_string();
        let joined = match &it.type_annotation {
            TSType::TSIntersectionType(joined) => Some(&joined.types),
            TSType::TSUnionType(joined) => Some(&joined.types),
            _ => None,
        };
        match joined {
            Some(types) => {
                for one in types {
                    if matches!(one, TSType::TSTypeLiteral(_)) { self.alias = Some(name.clone()); }
                    self.visit_ts_type(one);
                    self.alias = None;
                }
            }
            None => {
                if matches!(it.type_annotation, TSType::TSTypeLiteral(_)) { self.alias = Some(name); }
                self.visit_ts_type(&it.type_annotation);
                self.alias = None;
            }
        }
    }

    fn visit_ts_type_literal(&mut self, it: &TSTypeLiteral<'a>) {
        let container = self.alias.take().unwrap_or_else(|| A_TYPE_LITERAL.to_owned());
        self.within(container, |walker| walk::walk_ts_type_literal(walker, it));
    }

    fn visit_class(&mut self, it: &Class<'a>) {
        let container = it.id.as_ref().map_or_else(|| A_CLASS.to_owned(), |id| id.name.to_string());
        self.within(container, |walker| walk::walk_class(walker, it));
    }

    fn visit_ts_property_signature(&mut self, it: &TSPropertySignature<'a>) {
        self.declare(it.key.static_name(), "property", it.key.span().start, it.span);
        walk::walk_ts_property_signature(self, it);
    }

    fn visit_ts_method_signature(&mut self, it: &TSMethodSignature<'a>) {
        let kind = method_kind(it.kind == TSMethodSignatureKind::Get, it.kind == TSMethodSignatureKind::Set);
        self.declare(it.key.static_name(), kind, it.key.span().start, it.span);
        walk::walk_ts_method_signature(self, it);
    }

    fn visit_method_definition(&mut self, it: &MethodDefinition<'a>) {
        let kind = method_kind(it.kind == MethodDefinitionKind::Get, it.kind == MethodDefinitionKind::Set);
        self.declare(it.key.static_name(), kind, it.key.span().start, it.span);
        walk::walk_method_definition(self, it);
    }

    fn visit_property_definition(&mut self, it: &PropertyDefinition<'a>) {
        self.declare(it.key.static_name(), "property", it.key.span().start, it.span);
        walk::walk_property_definition(self, it);
    }

    fn visit_accessor_property(&mut self, it: &AccessorProperty<'a>) {
        self.declare(it.key.static_name(), "accessor", it.key.span().start, it.span);
        walk::walk_accessor_property(self, it);
    }

    // `constructor(private m: T)` declares the member `m` on the class.
    fn visit_formal_parameter(&mut self, it: &FormalParameter<'a>) {
        if it.accessibility.is_some() || it.readonly || it.r#override {
            if let Some(id) = it.pattern.get_binding_identifier() {
                self.declare(Some(id.name.as_str().into()), "property", id.span.start, it.span);
            }
        }
        walk::walk_formal_parameter(self, it);
    }
}

#[cfg(test)]
#[path = "help_members_tests.rs"]
mod tests;
