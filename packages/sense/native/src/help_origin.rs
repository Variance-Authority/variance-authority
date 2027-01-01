//! The declaration an export binds.
//!
//! `export const clamp = …` binds `clamp` to the file's own declaration;
//! `function taxOf…; export { taxOf as levy }` binds `levy` to `taxOf` in the
//! same file; `export { taxOf as levy } from './tax.js'` exports `levy` and
//! declares nothing: the declaration is `taxOf` in the file the request
//! resolved to. The importers of a name are walked forward from its declaration
//! (`help_usage.rs`); this walks the other way, from one export back through
//! each `export … from` that passes it on, and each import a file exports
//! again, to the file whose own export list binds the name to a top-level
//! declaration. The parse says which name each export passes on as which and
//! which name each import binds, and the file's record says which file each
//! request resolved to.
//!
//! The walk is ECMAScript's export resolution (`resolve_export.rs`), run over
//! the index's parses. The forward walk asks the same resolution whether a
//! bare `export *` passes a name on ([`star_passes`]).

// compass: variance-authority.reach.relations

use napi_derive::napi;

use crate::compact::Layer;
use crate::chain_lookup::{parse, record};
use crate::help_usage::{taken, NameUse};
use crate::package_graph::{join_parses, Crossing};
use crate::help::help_declaration_by_name::{declared, Declared};
use crate::package_reexports::{republished, Republished};
use crate::package_owners::NO_OWNER;
use crate::read_any::{language_of, Language};
use crate::resolve_export::{resolve_export, resolve_through, Bound, Exports, Modules, Passes, Passing, Reached};

/// The declaration an export binds: the file that declares it, the name it
/// has there, its line and kind, and its head and doc comment, as
/// [`crate::text_cut`] cuts them, when the parser kept them.
#[napi(object)]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ExportedDeclaration {
    pub at: String,
    pub name: String,
    pub line: u32,
    /// As the parser harvested it: `function`, `const`, …
    pub kind: String,
    pub signature: Option<String>,
    pub doc: Option<String>,
}

/// The declaration the export `name` of `file` binds: the file's own, under
/// its own name or another, or the one it passes on through every file that
/// passes it on or imports it and exports it again, renamed or not and
/// type-only or not. `None` when the walk ends anywhere but at a declaration:
/// at a namespace (`export * as`, `import * as`), at a request that resolved to
/// no file of the checkout, at a file the index holds no export list of, at a
/// file that does not export the name, back at a file it already passed
/// through, or at stars that reach different declarations.
pub(crate) fn declaration_exported(layers: &[Layer], file: &str, name: &str) -> Option<ExportedDeclaration> {
    let index = Index { layers };
    let (file, _) = record(layers, file)?;
    resolve_export(&index, &file, name).declaration()
}

/// The way the export `name` of `file` goes to what holds it, and whether that is known: ambiguous and absent names go nowhere.
pub(crate) fn export_trail<'l>(layers: &'l [Layer<'l>], file: &str, name: &str) -> Option<Vec<Passing<&'l str, HandedOn<'l>>>> {
    let (file, _) = record(layers, file)?;
    let (reached, trail) = resolve_through(&Index { layers }, &file, name);
    matches!(reached, Reached::Declaration(_) | Reached::Undecided).then_some(trail)
}

/// The text of the line an export of `file` is written on, `line`, as the
/// read the index recorded saw it; `None` when the file's newest parse holds no
/// export on that line, or kept no text of it.
pub(crate) fn export_line(layers: &[Layer], file: &str, line: u32) -> Option<String> {
    let (file, at) = record(layers, file)?;
    let mut crossings = [Crossing { file, owner: NO_OWNER, others: Vec::new(), at, parse: None }];
    join_parses(layers, &mut crossings);
    let (layer, row) = crossings[0].parse?;
    let (stored, parses) = (&layers[layer].stored, &layers[layer].parses);
    if parses.exports_present[row] != 1 {
        return None;
    }
    let export = parses.exports.range(row).find(|&export| parses.export_line.at(export) == line)?;
    stored.kept(parses.export_line_text.at(export)).map(str::to_owned)
}

/// The export of parse `row` that names `name` and passes nothing on: the
/// file's own `export { local as name }`. `None` also when the parse never
/// recorded its export list, which its caller answers by its declarations.
pub(crate) fn own_export(layer: &Layer, row: usize, name: &str) -> Option<usize> {
    let (text, parses) = (&layer.stored, &layer.parses);
    if parses.exports_present[row] != 1 {
        return None;
    }
    parses.exports.range(row).find(|&export| text.optional(parses.export_from.at(export)).is_none() && text.optional(parses.export_exported.at(export)) == Some(name))
}

/// Whether `file`'s bare `export * from` of `star` passes `name` on: the
/// export `name` of `file` resolves to what the export `name` of `star` does.
/// A file's own export and its named `export … from` of the name decide before
/// its stars, two stars that reach different declarations leave the name to
/// neither, and no star passes `default`. Where the reading cannot say what
/// `file`'s stars export under the name — one reaches a module outside the
/// checkout, or one the index holds no export list of — the star passes it on.
pub(crate) fn star_passes<'l>(layers: &'l [Layer<'l>], file: &str, star: &str, name: &str) -> bool {
    if name == "default" {
        return false;
    }
    let index = Index { layers };
    let Some((at, _)) = record(layers, file) else { return true };
    // The file's own export and its named `export … from` decide before its
    // stars, even where the reading cannot follow what they lead to.
    match index.exports(&at, name) {
        Exports::Own(_) | Exports::Passes(Passes { named: Some(_), .. }) => return false,
        Exports::Passes(_) | Exports::Unread => {}
    }
    let resolved = |at: &str| -> Option<Reached<ExportedDeclaration>> {
        let (at, _) = record(layers, at)?;
        Some(resolve_export(&index, &at, name))
    };
    match resolved(file) {
        None | Some(Reached::Undecided) => true,
        Some(Reached::Ambiguous) => false,
        exported => exported == resolved(star),
    }
}

/// The source index's layers, read at each file's newest record.
struct Index<'l> {
    layers: &'l [Layer<'l>],
}

impl<'l> Modules for Index<'l> {
    type File = &'l str;
    type Declaration = ExportedDeclaration;
    type Line = HandedOn<'l>;

    /// A file whose parse never recorded its export list answers by its
    /// top-level declarations alone, and passes nothing on.
    fn exports(&self, file: &&'l str, name: &str) -> Exports<&'l str, ExportedDeclaration, HandedOn<'l>> {
        let Some(parsed) = Parsed::of(self.layers, file) else { return Exports::Unread };
        match parsed.exports_locally(name) {
            Some(Bound::Declared(symbol)) => Exports::Own(Bound::Declared(parsed.declaration(file, symbol))),
            Some(Bound::Imported(to, imported, line)) => Exports::Own(Bound::Imported(to, imported, line)),
            Some(Bound::Unbound(line)) => Exports::Own(Bound::Unbound(line)),
            // The compiler writes a component's `default` where its script does not.
            None if name == "default" && language_of(file) == Some(Language::Component) => Exports::Unread,
            None => parsed.passes(name).map_or(Exports::Unread, Exports::Passes),
        }
    }
}

/// One file's newest record joined to its parse: the reading this walk and
/// the published names (`help_names.rs`) both stand on.
pub(crate) struct Parsed<'a> {
    layer: &'a Layer<'a>,
    row: usize,
    /// The file each request resolved to, in the parse's request order.
    resolved: Vec<Option<&'a str>>,
    /// What its re-exports pass on, grouped on first use, and only for a file that republishes.
    grouped: std::cell::OnceCell<Option<Republished<'a>>>,
    /// Its declarations by name, read once when a name is first asked.
    declared: Declared<'a>,
}

/// One export of a parse, as the scan's `Export` holds it, with the text the
/// parse kept of the export's own head and doc.
pub(crate) struct ExportRow<'a> {
    pub exported: Option<&'a str>,
    pub local: Option<&'a str>,
    pub imported: Option<&'a str>,
    pub from: Option<&'a str>,
    pub target: Option<&'a str>,
    pub line: u32,
    pub signature: Option<&'a str>,
    pub doc: Option<&'a str>,
}

/// What an importer takes from one target, `None` being everything: the names
/// it binds, and each name it republishes as `(imported, exported)`, a `*`
/// being every name.
#[derive(Default)]
pub(crate) struct EdgeUse {
    pub imports: Option<Vec<String>>,
    pub reexports: Option<Vec<(String, String)>>,
}

/// One name, or with no `exported` every name, a file hands on from another module: by `export … from`, or by exporting an import again.
pub(crate) struct HandedOn<'a> {
    pub exported: Option<&'a str>,
    /// Its name in that module; `*` for the module itself, and for every name of it.
    pub imported: &'a str,
    /// The module as the file writes it.
    pub written: &'a str,
    pub target: Option<&'a str>,
}

/// What one line of a file does with a module it names.
pub(crate) enum Taken<'a> {
    /// `export … from`: the name it has there, `*` for the module itself, and the one it goes on under, absent for a bare star.
    Passed { imported: &'a str, exported: Option<&'a str> },
    /// One name, bound by an import or read off the whole module.
    Name { name: String, read_off: bool },
    /// The module as one object, no one name of it.
    Whole,
    /// An import that binds nothing.
    Nothing,
}

/// One import's target and its bindings as `(imported, local)`.
pub(crate) struct RequestRow<'a> {
    pub target: Option<&'a str>,
    pub bindings: Vec<(&'a str, &'a str)>,
}

impl<'a> Parsed<'a> {
    /// `None` when the file has no record or no parse, or when its record's
    /// targets do not line up with the parse's requests, which then answer
    /// none of them.
    pub(crate) fn of(layers: &'a [Layer<'a>], file: &str) -> Option<Self> {
        let (file, at) = record(layers, file)?;
        let (stored, records) = (&layers[at.0].stored, &layers[at.0].records);
        if records.targets_present[at.1] != 1 {
            return None;
        }
        let digest = stored.optional(records.digest.at(at.1))?;
        // Re-export resolution visits files one at a time. A batch join would
        // rebuild a layer-wide parse-key map at every visit.
        let (layer, row) = parse(layers, digest, &crate::index::way(file))?;
        let resolved: Vec<Option<&str>> = records.targets.range(at.1).map(|target| stored.optional(records.target_path.at(target))).collect();
        let layer = &layers[layer];
        if resolved.len() != layer.parses.requests.range(row).len() {
            return None;
        }
        Some(Parsed { layer, row, resolved, grouped: std::cell::OnceCell::new(), declared: declared(layer, row) })
    }

    /// The file's top-level declaration of `name`: the one written on `line`
    /// when two share the name, `interface Rate` and `const Rate`, else the
    /// first.
    // FIXME: `export { Rate }` binds both `interface Rate` and `const Rate`,
    // and answers the first alone; spec 0104 answers each declaration apart.
    pub(crate) fn declares(&self, name: &str, line: Option<u32>) -> Option<usize> {
        self.declared.of(name, line)
    }

    /// The declaration `symbol` of `file`, as [`ExportedDeclaration`] holds it.
    pub(crate) fn declaration(&self, file: &str, symbol: usize) -> ExportedDeclaration {
        let (text, parses) = (&self.layer.stored, &self.layer.parses);
        ExportedDeclaration {
            at: file.to_owned(),
            name: text.text(parses.symbol_name.at(symbol)).to_owned(),
            line: parses.symbol_line.at(symbol),
            kind: text.text(parses.symbol_kind.at(symbol)).to_owned(),
            signature: parses.signature_of_symbol(text, symbol).and_then(crate::text_cut::head),
            doc: parses.doc_of_symbol(text, symbol).and_then(crate::text_cut::doc),
        }
    }

    /// Every export of the file, in the order the parse wrote them; none when
    /// its parse never recorded its export list.
    pub(crate) fn exports(&self) -> impl Iterator<Item = ExportRow<'a>> + '_ {
        let (text, parses) = (&self.layer.stored, &self.layer.parses);
        let rows = if parses.exports_present[self.row] == 1 { parses.exports.range(self.row) } else { 0..0 };
        let mut targets = std::collections::HashMap::new();
        for (request, &target) in parses.requests.range(self.row).zip(&self.resolved) {
            let Some(target) = target else { continue };
            if self.republishes(request) {
                for export in self.grouped.get_or_init(|| republished(self.layer, self.row)).iter().flat_map(|republished| republished.exports(request)) {
                    targets.insert(export, target);
                }
            }
        }
        rows.map(move |export| ExportRow {
            exported: text.optional(parses.export_exported.at(export)),
            local: text.optional(parses.export_local.at(export)),
            imported: text.optional(parses.export_imported.at(export)),
            from: text.optional(parses.export_from.at(export)),
            target: targets.get(&export).copied(),
            line: parses.export_line.at(export),
            signature: parses.signature_of_export(text, export),
            doc: parses.doc_of_export(text, export),
        })
    }

    /// Each top-level declaration beside each type it names after `extends`,
    /// `implements` or Kotlin's `:`, as `(declaration, supertype)`.
    pub(crate) fn supertypes(&self) -> impl Iterator<Item = (&'a str, &'a str)> + '_ {
        let (text, parses) = (&self.layer.stored, &self.layer.parses);
        parses.symbols.range(self.row).flat_map(move |symbol| {
            let name = text.text(parses.symbol_name.at(symbol));
            parses.symbol_supertypes.range(symbol).map(move |at| (name, text.text(parses.supertype_name.at(at))))
        })
    }

    /// How its declaration `symbol` is exported to JavaScript: through what, and its name there.
    pub(crate) fn js_export(&self, symbol: usize) -> Option<(&'static str, &'a str)> {
        let (through, name) = self.layer.parses.js_export_of(self.row, symbol)?;
        Some((through, self.layer.stored.text(name)))
    }

    /// Everything the file hands on from another module, in the order it exports it.
    pub(crate) fn handed_on(&self) -> Vec<HandedOn<'a>> {
        let first = self.layer.parses.requests.at(self.row) as usize;
        let bound: std::collections::HashMap<_, _> = self.bindings().map(|(local, imported, request)| (local, (imported, request))).collect();
        self.exports()
            .filter_map(|export| match export.from {
                Some(written) => Some(HandedOn { exported: export.exported, imported: export.imported.unwrap_or("*"), written, target: export.target }),
                None => bound.get(export.local?).map(|&(imported, request)| {
                    HandedOn { exported: export.exported, imported, written: self.written(request), target: self.resolved[request - first] }
                }),
            })
            .collect()
    }

    /// Whether it is a barrel: it exports something, all of it handed on from other modules, and declares nothing.
    pub(crate) fn is_barrel(&self) -> bool {
        let exports = self.exports().count();
        exports > 0 && self.layer.parses.symbols.range(self.row).is_empty() && self.handed_on().len() == exports
    }

    /// What each line of `file`, this file, does with `target`, in the order it names the module.
    pub(crate) fn takes(&self, file: &str, target: &str) -> Vec<(u32, Taken<'a>)> {
        let (text, parses) = (&self.layer.stored, &self.layer.parses);
        let mut takes = Vec::new();
        for (request, _) in parses.requests.range(self.row).zip(&self.resolved).filter(|(_, to)| **to == Some(target)) {
            if self.republishes(request) {
                let republished = self.grouped.get_or_init(|| republished(self.layer, self.row));
                takes.extend(republished.iter().flat_map(|republished| republished.passed_on(request)).map(|one| (one.line, Taken::Passed { imported: one.imported, exported: one.exported })));
                continue;
            }
            let names = taken(self.layer, self.row, request, "", "", file, "");
            if names.is_empty() {
                if self.erased(request) { continue }
                let loads = text.text(parses.request_kind.at(request)) == "imports" && parses.request_bindings.range(request).is_empty();
                takes.push((parses.request_line.at(request), if loads { Taken::Nothing } else { Taken::Whole }));
            }
            takes.extend(names.into_iter().map(|(name, _)| (name.line, match name {
                NameUse { through_default: true, through, .. } => Taken::Name { name: "default".to_owned(), read_off: through.is_some() },
                NameUse { whole: true, .. } => Taken::Whole,
                NameUse { name, through, .. } => Taken::Name { name, read_off: through.is_some() },
            })));
        }
        takes
    }

    /// Whether `request` is what `import { type T } from` leaves beside the request of its types: an import that
    /// binds nothing, of a module the same line takes types of.
    fn erased(&self, request: usize) -> bool {
        let (text, parses) = (&self.layer.stored, &self.layer.parses);
        let kind = |request: usize| text.text(parses.request_kind.at(request));
        let (written, line) = (parses.request_value.at(request), parses.request_line.at(request));
        kind(request) == "imports" && parses.request_bindings.range(request).is_empty()
            && parses.requests.range(self.row).any(|other| kind(other) == "type" && parses.request_value.at(other) == written && parses.request_line.at(other) == line)
    }

    /// The modules it loads for itself, as it writes them: it binds nothing of one, or a name it uses or does not hand on.
    pub(crate) fn loads_for_itself(&self) -> impl Iterator<Item = &'a str> + '_ {
        let (text, parses) = (&self.layer.stored, &self.layer.parses);
        let given: std::collections::HashSet<(&str, &str)> = self.handed_on().into_iter().map(|line| (line.written, line.imported)).collect();
        let used: std::collections::HashSet<&str> = parses.own_uses.range(self.row).map(|at| text.text(parses.own_use_name.at(at))).collect();
        parses.requests.range(self.row)
            .filter(|&request| !self.republishes(request) && matches!(text.text(parses.request_kind.at(request)), "imports" | "asset"))
            .filter(move |&request| {
                let mut bound = parses.request_bindings.range(request).peekable();
                if bound.peek().is_none() { !self.erased(request) } else { bound.any(|at| used.contains(text.text(parses.binding_local.at(at))) || !given.contains(&(self.written(request), text.text(parses.binding_imported.at(at))))) }
            })
            .map(|request| self.written(request))
    }

    /// The module `request` names, as the file writes it.
    fn written(&self, request: usize) -> &'a str {
        self.layer.stored.text(self.layer.parses.request_value.at(request))
    }

    /// Each name an import statement binds, as `(local, imported, request)`; a dynamic import binds none.
    fn bindings(&self) -> impl Iterator<Item = (&'a str, &'a str, usize)> + '_ {
        let (text, parses) = (&self.layer.stored, &self.layer.parses);
        parses.requests.range(self.row)
            .filter(|&request| !self.republishes(request) && matches!(text.text(parses.request_kind.at(request)), "imports" | "type"))
            .flat_map(move |request| parses.request_bindings.range(request).map(move |at| (text.text(parses.binding_local.at(at)), text.text(parses.binding_imported.at(at)), request)))
    }

    /// Whether `request` is an `export … from`, `export type` included.
    fn republishes(&self, request: usize) -> bool {
        let parses = &self.layer.parses;
        parses.request_republishes[request] == 1 || self.layer.stored.text(parses.request_kind.at(request)) == "reexports"
    }

    /// The file each of its requests resolved to, where one did.
    pub(crate) fn targets(&self) -> impl Iterator<Item = &'a str> + '_ {
        self.resolved.iter().flatten().copied()
    }

    /// Each line that reads `name` off a module the file holds as an object, with the file that module is.
    pub(crate) fn reads_off_modules<'s>(&'s self, name: &'s str) -> impl Iterator<Item = (u32, &'a str)> + 's {
        let (text, parses) = (&self.layer.stored, &self.layer.parses);
        parses.members.range(self.row)
            .filter(move |&member| text.text(parses.member_name.at(member)) == name)
            .filter_map(|member| Some((parses.member_line.at(member), self.resolved[parses.member_request.at(member) as usize]?)))
    }

    /// Requests that bind imports locally, in the order the parse wrote them.
    pub(crate) fn import_requests(&self) -> impl Iterator<Item = RequestRow<'a>> + '_ {
        let (text, parses) = (&self.layer.stored, &self.layer.parses);
        let first = parses.requests.at(self.row) as usize;
        parses.requests.range(self.row).filter(|&request| !self.republishes(request)).map(move |request| RequestRow {
            target: self.resolved[request - first],
            bindings: parses
                .request_bindings
                .range(request)
                .map(|binding| (text.text(parses.binding_imported.at(binding)), text.text(parses.binding_local.at(binding))))
                .collect(),
        })
    }

    /// What the file uses of `target`, over every request that resolved to it,
    /// as `uses.ts` reads it.
    pub(crate) fn uses(&self, target: &str) -> EdgeUse {
        let (text, parses) = (&self.layer.stored, &self.layer.parses);
        let mut bound: Option<Option<Vec<String>>> = None;
        let listed = parses.exports_present[self.row] == 1;
        let mut passes: Option<Vec<(String, String)>> = None;
        for (request, _) in parses.requests.range(self.row).zip(&self.resolved).filter(|(_, to)| **to == Some(target)) {
            match text.text(parses.request_kind.at(request)) {
                "imports" => {
                    let names: Vec<_> = parses.request_bindings.range(request).map(|at| text.text(parses.binding_imported.at(at)).to_owned()).collect();
                    let named = !names.is_empty() && names.iter().all(|name| name != "*");
                    let held = bound.get_or_insert_with(|| Some(Vec::new()));
                    *held = held.take().filter(|_| named).map(|held| [held, names].concat());
                }
                "reexports" if listed => {
                    let passes = passes.get_or_insert_with(Vec::new);
                    let republished = self.grouped.get_or_init(|| republished(self.layer, self.row));
                    for passed in republished.iter().flat_map(|republished| republished.passed_on(request)).filter(|passed| !passed.type_only) {
                        passes.push((passed.imported.to_owned(), passed.exported.unwrap_or("*").to_owned()));
                    }
                }
                _ => {}
            }
        }
        EdgeUse { imports: bound.flatten(), reexports: passes }
    }

    /// How the file's own export list binds `name`, as [`Bound`] says; `None`
    /// when no export of it without a `from` names it. A file whose parse never
    /// recorded its export list answers by its top-level declarations alone.
    fn exports_locally(&self, name: &str) -> Option<Bound<&'a str, usize, HandedOn<'a>>> {
        let (text, parses) = (&self.layer.stored, &self.layer.parses);
        if parses.exports_present[self.row] != 1 {
            return self.declares(name, None).map(Bound::Declared);
        }
        let export = own_export(self.layer, self.row, name)?;
        let Some(local) = text.optional(parses.export_local.at(export)) else { return Some(Bound::Unbound(None)) };
        Some(match self.declares(local, Some(parses.export_line.at(export))) {
            Some(symbol) => Bound::Declared(symbol),
            None => self.imports(local, text.optional(parses.export_exported.at(export))),
        })
    }

    /// The import that binds `local` in the file: the file its request
    /// resolved to and the name it has there, or unbound for a namespace
    /// import and for a name no import binds.
    fn imports(&self, local: &str, exported: Option<&'a str>) -> Bound<&'a str, usize, HandedOn<'a>> {
        let first = self.layer.parses.requests.at(self.row) as usize;
        let Some((_, imported, request)) = self.bindings().find(|&(bound, ..)| bound == local) else { return Bound::Unbound(None) };
        let line = HandedOn { exported, imported, written: self.written(request), target: self.resolved[request - first] };
        if imported == "*" { Bound::Unbound(Some(line)) } else { Bound::Imported(line.target, imported.to_owned(), line) }
    }

    /// What the file passes `name` on from, as [`Passes`] holds it; `None`
    /// when its parse never recorded its export list.
    fn passes(&self, name: &str) -> Option<Passes<&'a str, HandedOn<'a>>> {
        let parses = &self.layer.parses;
        if parses.exports_present[self.row] != 1 {
            return None;
        }
        let mut passes = Passes { named: None, stars: Vec::new() };
        let first = parses.requests.at(self.row) as usize;
        for request in parses.requests.range(self.row) {
            if !self.republishes(request) {
                continue;
            }
            let to = self.resolved[request - first];
            // A walk to a declaration follows `export type { … } from` as it follows any other.
            for one in self.grouped.get_or_init(|| republished(self.layer, self.row)).iter().flat_map(|republished| republished.passed_on(request)) {
                let line = HandedOn { exported: one.exported, imported: one.imported, written: self.written(request), target: to };
                match (one.imported, one.exported) {
                    ("*", None) => passes.stars.push((to, line)),
                    // A module exports a name once; a second is a syntax error, and the
                    // first is kept. `export * as ns` binds a namespace, no declaration.
                    (imported, Some(exported)) if exported == name && passes.named.is_none() => {
                        passes.named = Some((if imported == "*" { None } else { to.map(|to| (to, imported.to_owned())) }, line));
                    }
                    _ => {}
                }
            }
        }
        Some(passes)
    }
}
