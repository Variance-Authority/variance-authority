//! What a repository imports from what it publishes, read off the folded chain.
//!
//! The only reader of it: every publish of the Help value reads its uses here,
//! where the chain is already open, rather than decoding every record of it
//! into JavaScript to be handed the same columns.

// compass: variance-authority.reach.relations

use std::collections::HashSet;

use napi_derive::napi;
use rayon::prelude::*;

use crate::chain_lookup::{fold, record};
use crate::compact::Layer;
use crate::package_graph::{join_parses, Crossing};
use crate::package_owners::{Ownership, NO_OWNER};
use crate::segment::NONE;

#[path = "help_importers.rs"]
mod importers_walk;
pub(crate) use importers_walk::importers_from;

#[path = "help_usage_importers.rs"]
mod importers_answer;
pub(crate) use importers_answer::{importers, importers_holding, Asked, Group, HeldBy, Holding, Importers, Namespace};

#[cfg(test)]
thread_local! {
    /// The files whose record a question on this thread read.
    pub(crate) static READ: std::cell::RefCell<Vec<String>> = const { std::cell::RefCell::new(Vec::new()) };
}

/// The record of `file` is read: a test holds `importers` to the rows it reaches.
pub(crate) fn read_record(_file: &str) {
    #[cfg(test)]
    READ.with(|read| read.borrow_mut().push(_file.to_owned()));
}

#[napi(object)]
#[derive(Clone, serde::Serialize)]
pub struct NamedExport {
    pub name: String,
    pub at: String,
    pub by: String,
    pub line: u32,
    #[serde(rename = "type")]
    pub r#type: bool,
    pub kind: String,
    /// The name the export binds in its own file, by `own_binding`; absent for
    /// an `export … from` and for a name the file imports.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bound: Option<String>,
    /// The kind of the declaration the export binds in its own file, as the
    /// parse records it (`function`, `class`, `const` …); absent for an
    /// `export … from`, whose declaration is another file's.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub declaration: Option<String>,
    /// The line of that declaration, when the export statement is on another:
    /// absent for `export function f`, whose `line` is both.
    #[serde(rename = "boundLine", skip_serializing_if = "Option::is_none")]
    pub bound_line: Option<u32>,
    /// The doc comment above the export, or above the declaration it binds in
    /// the same file, as [`crate::text_cut::doc`] cuts it from the text the
    /// index keeps; absent when nothing documents it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub doc: Option<String>,
    /// What the declaration the export binds in the same file writes before its
    /// body, as [`crate::text_cut::head`] cuts it from the text the index
    /// keeps, its parameter comments included; absent for an
    /// `export … from` and when the parse spans none.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub signature: Option<String>,
}

/// An import of a file of a workspace package, rather than of an entry its
/// manifest opens: `Deep` in `package/src/use.ts`.
#[napi(object)]
pub struct DeepRequest {
    pub specifier: String,
    pub by: String,
    pub at: String,
    pub line: u32,
    /// The file the specifier resolved to, as the index recorded it.
    pub to: Option<String>,
    /// Every name the import takes, keyed by the requested key.
    pub names: Vec<NameUse>,
}

#[napi(object)]
#[derive(Clone)]
pub struct NameUse {
    pub key: String,
    pub name: String,
    /// The name the importing file binds it to, or passes it on as, when the
    /// binding renames it with `as`; `None` when it keeps `name`.
    pub local: Option<String>,
    pub by: String,
    pub at: String,
    pub line: u32,
    pub r#type: bool,
    pub kind: String,
    /// `dynamic` or `namespace` with the request's line, when no import named it.
    pub through: Option<String>,
    pub through_line: u32,
    /// The name is read off the module's `default`, which under interop is a
    /// CommonJS module's `module.exports`.
    pub through_default: bool,
    /// The module goes, whole, somewhere the reader does not follow: this line
    /// may read the name, and what it reads is not recorded.
    pub whole: bool,
    /// The lines of the importing file that use what this import binds, by
    /// the name it binds, in line order; `None` where the binding's uses were
    /// not read: a member read, which binds nothing, and the usage the Help
    /// value records.
    pub lines: Option<Vec<u32>>,
}

#[napi(object)]
pub struct IndexedUsage {
    pub exported: Vec<NamedExport>,
    pub deep: Vec<DeepRequest>,
    /// Imports of a package that declares no entry: every one is by path.
    pub by_path: Vec<DeepRequest>,
    /// Imports of a specifier a published manifest declares and no entry
    /// opens, because the reading could not follow it to a source file.
    pub unfollowed: Vec<DeepRequest>,
    pub unreadable: Vec<String>,
    /// Only the uses through a key in `opened`.
    pub names: Vec<NameUse>,
}

/// `kindOf` in `package/src/use.ts`.
pub(crate) fn kind_of(at: &str) -> &'static str {
    let file = at.rsplit('/').next().unwrap_or(at);
    if file.contains(".stories.") { "story" }
    else if file.contains(".test.") || file.contains(".spec.") || file.contains(".check.") { "test" }
    else { "source" }
}

/// `ownBinding` in `package/src/use.ts`: the export's local name, the slot
/// `default` for an anonymous `export default`, and none for a name the file imports.
fn own_binding<'a>(local: Option<&'a str>, imported: &HashSet<&str>) -> Option<&'a str> {
    let name = local.unwrap_or("default");
    (!imported.contains(name)).then_some(name)
}

/// The names one parse binds by an import, which an export of the same name
/// passes on rather than declares. An item, a name a Java or Rust body writes
/// by its package or path, brings no simple name into scope, so a type of that
/// name the file declares stays its own export. An item that `binds` does.
pub(crate) fn imported_locals<'a>(layer: &'a Layer, row: usize) -> HashSet<&'a str> {
    let (text, parses) = (&layer.stored, &layer.parses);
    parses.requests.range(row)
        .filter(|&request| parses.request_flags[request] & 6 != 2)
        .flat_map(|request| parses.request_bindings.range(request))
        .map(|binding| text.text(parses.binding_local.at(binding)))
        .collect()
}

/// `requested` in `package/src/manifest.ts`: `"<package> .<rest>"`.
pub(crate) fn requested(specifier: &str) -> (&str, String) {
    let name = package_name(specifier);
    (name, format!("{name} .{}", &specifier[name.len()..]))
}

pub(crate) fn package_name(specifier: &str) -> &str {
    if specifier.starts_with('@') {
        specifier.match_indices('/').nth(1).map_or(specifier, |(at, _)| &specifier[..at])
    } else {
        specifier.split('/').next().unwrap_or(specifier)
    }
}

#[derive(Default)]
struct Part {
    exported: Vec<NamedExport>,
    deep: Vec<DeepRequest>,
    by_path: Vec<DeepRequest>,
    unfollowed: Vec<DeepRequest>,
    unreadable: Vec<String>,
    reasons: Vec<String>,
    names: Vec<NameUse>,
}

/// The packages an import between packages is followed into, by what each
/// declares: `ImportTargets` in `package/src/entry.ts`, keyed as `requested` keys.
struct Targets<'a> {
    /// Every package an import is followed into: published, or declaring no entry.
    packages: HashSet<&'a str>,
    opened: HashSet<&'a str>,
    unentered: HashSet<&'a str>,
    declared: HashSet<&'a str>,
}

/// `landing` in `package/src/entry.ts`, for a package already known to be followed into.
enum Landing { Opened, Unfollowed, Deep, ByPath }

impl Targets<'_> {
    fn landing(&self, package: &str, key: &str) -> Landing {
        if self.opened.contains(key) { Landing::Opened }
        else if self.unentered.contains(package) { Landing::ByPath }
        else if self.declared.contains(key) { Landing::Unfollowed }
        else { Landing::Deep }
    }
}

/// The names one request of the parse at `row` takes, each a use of `key`,
/// with the name it binds in the file, empty for a member read: every binding
/// but `*`, and every member read off the module the request holds whole,
/// through `import()` or `import * as`.
pub(crate) fn taken<'a>(layer: &'a Layer, row: usize, request: usize, key: &str, by: &str, at: &str, kind: &str) -> Vec<(NameUse, &'a str)> {
    let (text, parses) = (&layer.stored, &layer.parses);
    let first = parses.requests.at(row) as usize;
    let line = parses.request_line.at(request);
    let mut names = Vec::new();
    for binding in parses.request_bindings.range(request) {
        let imported = text.text(parses.binding_imported.at(binding));
        if imported == "*" { continue; }
        let local = text.text(parses.binding_local.at(binding));
        let renamed = (local != imported).then(|| local.to_owned());
        names.push((NameUse { key: key.to_owned(), name: imported.to_owned(), local: renamed, by: by.to_owned(), at: at.to_owned(), line: parses.binding_line.at(binding), r#type: parses.binding_type[binding] == 1, kind: kind.to_owned(), through: None, through_line: 0, through_default: false, whole: false, lines: None }, local));
    }
    // Only an `import()` type holds a module through a `type` request, since a
    // type-only namespace holds nothing: it is an `import()`, and its reads are types.
    let kind_written = text.text(parses.request_kind.at(request));
    let typed = kind_written == "type";
    let through = if kind_written == "dynamic" || typed { "dynamic" } else { "namespace" };
    for member in parses.members.range(row) {
        if parses.member_request.at(member) as usize != request - first { continue; }
        let name = text.text(parses.member_name.at(member));
        let (through_default, whole) = (parses.member_through_default[member] == 1, name == "*");
        names.push((NameUse { key: key.to_owned(), name: name.to_owned(), local: None, by: by.to_owned(), at: at.to_owned(), line: parses.member_line.at(member), r#type: typed, kind: kind.to_owned(), through: Some(through.to_owned()), through_line: line, through_default, whole, lines: None }, ""));
    }
    names
}

fn collect(layers: &[Layer], crossing: &Crossing, by: &str, targets: &Targets) -> Part {
    let mut part = Part::default();
    let (stored, records) = (&layers[crossing.at.0].stored, &layers[crossing.at.0].records);
    let at = crossing.file;
    if let Some(reason) = records.unknown_of(stored, crossing.at.1) { part.reasons.push(reason.to_owned()); }
    let Some((layer, row)) = crossing.parse else { return part };
    let (text, parses) = (&layers[layer].stored, &layers[layer].parses);
    if text.optional(parses.unknown.at(row)).is_some() { part.unreadable.push(at.to_owned()); }
    let kind = kind_of(at);
    if parses.exports_present[row] == 1 {
        // The index keeps each span's text; a span it holds no text of is a
        // file the parse could not read back, and its docs are unknown.
        let unkept = |[start, _, kept]: [crate::stored::U32s; 3], at: usize| start.at(at) != NONE && kept.at(at) == NONE;
        let mut unread = false;
        let imported_here = imported_locals(&layers[layer], row);
        let declared = std::cell::OnceCell::new();
        for export in parses.exports.range(row) {
            let id = parses.export_exported.at(export);
            let Some(name) = text.optional(id) else { continue };
            let local = text.optional(parses.export_local.at(export));
            let passed_on = text.optional(parses.export_from.at(export)).is_some();
            let own = if passed_on { None } else { own_binding(local, &imported_here) };
            // The TypeScript reader spans an export's doc on the export; the
            // others span it on the declaration the export binds, by its name.
            let bound = local.filter(|_| !passed_on).and_then(|local| {
                // One name may be declared twice, `const Kind` and `type Kind`: an
                // export takes the declaration on its own line, else the first.
                declared.get_or_init(|| crate::help::help_declaration_by_name::declared(&layers[layer], row)).of(local, Some(parses.export_line.at(export)))
            });
            let declaration = bound.map(|symbol| text.text(parses.symbol_kind.at(symbol)).to_owned());
            let bound_line = bound.map(|symbol| parses.symbol_line.at(symbol)).filter(|&line| line != parses.export_line.at(export));
            unread |= unkept(parses.export_doc, export)
                || bound.is_some_and(|symbol| unkept(parses.symbol_doc, symbol) || unkept(parses.symbol_signature, symbol));
            let doc = parses.doc_of_export(text, export).or_else(|| bound.and_then(|symbol| parses.doc_of_symbol(text, symbol)));
            let doc = doc.and_then(crate::text_cut::doc);
            let signature = bound.and_then(|symbol| parses.signature_of_symbol(text, symbol)).and_then(crate::text_cut::head);
            part.exported.push(NamedExport { name: name.to_owned(), at: at.to_owned(), by: by.to_owned(), line: parses.export_line.at(export), r#type: parses.export_type[export] == 1, kind: kind.to_owned(), bound: own.map(str::to_owned), declaration, bound_line, doc, signature });
        }
        if unread && part.unreadable.last().map(String::as_str) != Some(at) { part.unreadable.push(at.to_owned()); }
    }
    let first = parses.requests.at(row) as usize;
    // The index resolved each request when it wrote the record; a record whose
    // targets do not line up with the parse's requests answers none of them.
    let resolved: Vec<Option<&str>> = if records.targets_present[crossing.at.1] == 1 {
        records.targets.range(crossing.at.1).map(|target| stored.optional(records.target_path.at(target))).collect()
    } else {
        Vec::new()
    };
    let aligned = resolved.len() == parses.requests.range(row).len();
    for request in parses.requests.range(row) {
        let value = text.text(parses.request_value.at(request));
        let (package, key) = requested(value);
        if !targets.packages.contains(package) { continue; }
        let line = parses.request_line.at(request);
        let names: Vec<NameUse> = taken(&layers[layer], row, request, &key, by, at, kind).into_iter().map(|(taken, _)| taken).collect();
        let into = match targets.landing(package, &key) {
            Landing::Opened => {
                part.names.extend(names);
                continue;
            }
            Landing::Unfollowed => &mut part.unfollowed,
            Landing::Deep => &mut part.deep,
            Landing::ByPath => &mut part.by_path,
        };
        let to = if aligned { resolved[request - first].map(str::to_owned) } else { None };
        into.push(DeepRequest { specifier: value.to_owned(), by: by.to_owned(), at: at.to_owned(), line, to, names });
    }
    part
}

/// What the reading of one file could not say: that its parse is unreadable, or why a request in it is.
#[derive(Clone, Debug, PartialEq, serde::Serialize, serde::Deserialize)]
pub(crate) struct Fault {
    pub(crate) file: String,
    pub(crate) unread: bool,
    pub(crate) reason: Option<String>,
}

/// The faults of a reading as it lists them: every unread file, then every reason, each in the files' order.
pub(crate) fn told(faults: &[Fault]) -> Vec<String> {
    faults.iter().filter(|fault| fault.unread).map(|fault| fault.file.clone())
        .chain(faults.iter().filter_map(|fault| fault.reason.clone())).collect()
}

/// What the files on the chain import from the workspace's packages, and each file's fault. `opened`
/// and `declared` are `requested` keys; `published` and `unentered` are names.
pub(crate) fn usage(layers: &[Layer], owners: &Ownership, opened: &[String], targets: [&[String]; 3]) -> (IndexedUsage, Vec<Fault>) {
    read(layers, fold(layers).into_iter(), owners, opened, targets)
}

/// [`usage`] of `files` alone, one the chain no longer holds left out.
pub(crate) fn usage_of<'f>(layers: &[Layer], files: impl Iterator<Item = &'f str>, owners: &Ownership, opened: &[String], targets: [&[String]; 3]) -> (IndexedUsage, Vec<Fault>) {
    read(layers, files.filter_map(|file| record(layers, file)), owners, opened, targets)
}

fn read<'l>(layers: &'l [Layer], files: impl Iterator<Item = (&'l str, (usize, usize))>, owners: &Ownership, opened: &[String], [published, unentered, declared]: [&[String]; 3]) -> (IndexedUsage, Vec<Fault>) {
    let mut crossings: Vec<Crossing> = files.map(|(file, at)| Crossing { file, owner: NO_OWNER, others: Vec::new(), at, parse: None }).collect();
    crossings.sort_unstable_by(|a, b| crate::order::code_unit(a.file, b.file));
    join_parses(layers, &mut crossings);
    let targets = Targets {
        // A published package whose entry opens nothing is still one its importers reach past.
        packages: published.iter().chain(unentered).map(String::as_str).collect(),
        opened: opened.iter().map(String::as_str).collect(),
        unentered: unentered.iter().map(String::as_str).collect(),
        declared: declared.iter().map(String::as_str).collect(),
    };
    let parts: Vec<Part> = crossings.par_iter().map(|crossing| collect(layers, crossing, owners.package_of(crossing.file), &targets)).collect();
    let mut out = IndexedUsage { exported: Vec::new(), deep: Vec::new(), by_path: Vec::new(), unfollowed: Vec::new(), unreadable: Vec::new(), names: Vec::new() };
    let mut faults = Vec::new();
    for (crossing, part) in crossings.iter().zip(parts) {
        // A file is unread or not, and says at most one reason.
        let (unread, reason) = (!part.unreadable.is_empty(), part.reasons.into_iter().next());
        if unread || reason.is_some() { faults.push(Fault { file: crossing.file.to_owned(), unread, reason }); }
        out.exported.extend(part.exported);
        out.deep.extend(part.deep);
        out.by_path.extend(part.by_path);
        out.unfollowed.extend(part.unfollowed);
        out.names.extend(part.names);
    }
    out.unreadable = told(&faults);
    (out, faults)
}

#[cfg(test)]
#[path = "help_usage_tests.rs"]
mod tests;
