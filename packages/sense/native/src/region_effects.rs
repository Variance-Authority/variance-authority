//! What each function of one module does that no test can see from outside it:
//! a write to module state, or a direct read of the clock, a random source or
//! `fetch`, and whether the function returns a value at all. `variance grow`
//! asks it of the files it was asked about, never of the index.
//!
//! The regions are the instrument's cut, so a function here is the region a
//! record names, by the address the case index carries it by, and every
//! function region of the text is answered, so a region the text does not hold
//! is told from one that does nothing. A site belongs to the innermost
//! function around it. A name counts by scope (oxc's): a global `fetch` or
//! `Date`, on its own or on `globalThis`, is unresolved, so a parameter, local
//! or import of that name, the seam the fix adds, is not a direct read, nor is
//! a read in a parameter's default. A direct read handed to a call a story can
//! record, directly or through a local it initialises, is shown to that call's
//! story, so it is not counted either. Such a call's callee is an import the
//! caller says lands on the repository's own source, a parameter, or a
//! function or function-valued `const` the module declares; handed to a
//! package (`pino`), a global (`Math.floor`, `JSON.stringify`) or a method of
//! a module value (`events.push`), it shows nowhere.
//!
//! A write to a module binding, or to a member of one, is seen when the
//! binding is exported, when it is handed to a call a story can record, as a
//! kept read is, or when a read of it sits in a function, at any depth
//! around the read, that returns a value and a test can reach — exported, or
//! named in a function a test reaches — or that is exported and writes it
//! nowhere within. Reads are oxc's resolved references, so a local of the same
//! name is not one. A member of an imported binding is another module's state.

// compass: variance-authority.reach

use std::collections::{HashMap, HashSet};

use napi_derive::napi;
use oxc_allocator::Allocator;
use oxc_ast::ast::*;
use oxc_ast::AstKind;
use oxc_ast_visit::{walk, Visit};
use oxc_parser::Parser;
use oxc_semantic::{AstNodes, NodeId, Scoping, Semantic, SemanticBuilder};
use oxc_span::{GetSpan, Span};
use oxc_syntax::scope::ScopeFlags;
use oxc_syntax::symbol::{SymbolFlags, SymbolId};
use variance_sense_instrument::native::{cut, dialect, Block, Kind, LeftOut, Utf16};

/// One function region of a module: whether it returns a value, and whether it
/// writes module state or reads the clock, a random source or `fetch` directly.
#[napi(object)]
#[derive(Debug, PartialEq, Eq)]
pub struct RegionEffects {
    /// `name\0path\0n`: the address the case index carries the region by.
    pub address: String,
    /// It returns a value: `return <expression>`, or an arrow's expression body.
    pub returns: bool,
    /// It assigns, updates or deletes a module-level binding, or a member of one, that the module does not
    /// export or hand to a call a story records, and no function a test reaches that returns a value, or exported one and writes it nowhere, reads.
    pub writes: bool,
    /// `Date.now()`, `Date()`, `new Date()` or `performance.now()`, on the globals, handed to no call a story records.
    pub clock: bool,
    /// `Math.random()`, `crypto.getRandomValues()` or `crypto.randomUUID()`, on the globals, handed to no call a story records.
    pub random: bool,
    /// `fetch`, `globalThis.fetch`, `window.fetch` or `self.fetch`, its result handed to no call a story records.
    pub fetch: bool,
}

/// Every function region of `source`, with what it does; `null` when it does
/// not parse. `own` holds the import specifiers `source` writes that land on
/// the repository's own source: only a call to one of those is recorded.
/// bound: the functions of the one file the caller names
#[napi(js_name = "regionEffects", catch_unwind)]
pub fn region_effects(source: String, file: String, own: Vec<String>) -> Option<Vec<RegionEffects>> {
    effects_of(&source, &file, &own)
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Site {
    Returns,
    Writes,
    Clock,
    Random,
    Fetch,
}

pub(crate) fn effects_of(source: &str, file: &str, own: &[String]) -> Option<Vec<RegionEffects>> {
    parsed(source, file, |blocks, program, semantic, at16| effects(blocks, program, semantic, at16, own))
}

/// A module's text as each reader of its functions takes it: its regions, its program, its semantic, and the UTF-16
/// offset of a byte offset, since block offsets are UTF-16 code units and the parse's are bytes. None for a file in
/// no dialect the instrument reads, since another language's regions are another cut's, or one that does not parse.
/// Each reader walks the program for its own question; this is what they share before it.
pub(crate) fn parsed<T>(source: &str, file: &str, read: impl for<'a> FnOnce(&[Block], &Program<'a>, &Semantic<'a>, &dyn Fn(u32) -> u32) -> T) -> Option<T> {
    let source_type = dialect(file)?;
    let blocks = cut(source, file, false)?.blocks;
    let allocator = Allocator::default();
    let parsed = Parser::new(&allocator, source, source_type).parse();
    if parsed.fatal_error || !parsed.diagnostics.is_empty() {
        return None;
    }
    let built = SemanticBuilder::new().with_build_nodes(true).build(&parsed.program);
    let table = (!source.is_ascii()).then(|| Utf16::new(source));
    let at16 = |at: u32| table.as_ref().map_or(at, |table| table.at(at));
    Some(read(&blocks, &parsed.program, &built.semantic, &at16))
}

fn effects(blocks: &[Block], program: &Program, semantic: &Semantic, at16: &dyn Fn(u32) -> u32, own: &[String]) -> Vec<RegionEffects> {
    let (scoping, nodes) = (semantic.scoping(), semantic.nodes());
    let handed = handed_imports(program, own);
    let exported = exported_symbols(program, scoping);
    let mut visit = Sites {
        scoping, nodes, handed: &handed, left: LeftOut::read(program), handing: 0, sites: Vec::new(), written: Vec::new(), kept: Vec::new(), functions: Vec::new(), returning: HashSet::new(),
    };
    visit.visit_program(program);

    // A read kept in a local is handed on when the local is handed to a call a story records.
    let handed_on: HashSet<u32> = visit.kept.iter().filter(|(_, local)| visit.handed_on(*local)).map(|(at, _)| *at).collect();
    visit.sites.retain(|(at, site)| *site == Site::Returns || !handed_on.contains(at));

    // A return shows the write only from a function a test can reach.
    let reached = reach::reached(nodes, scoping, &exported);
    let seen = |symbol: SymbolId| -> bool {
        exported.contains(&symbol)
            // Handed to a call a story records, its value shows there, as a kept direct read does.
            || visit.handed_on(symbol)
            || scoping.get_resolved_references(symbol).filter(|reference| reference.is_read() && !reference.is_write()).any(|reference| {
                nodes.ancestors(reference.node_id()).any(|node| {
                    let Some(span) = function_span(node.kind()) else { return false };
                    let writes = visit.written.iter().any(|(at, written)| *written == symbol && span.start <= *at && *at < span.end);
                    (visit.returning.contains(&span.start) && reached.contains(&span.start)) || (!writes && exported_function(nodes, node.id(), &exported))
                })
            })
    };
    let unseen: HashMap<SymbolId, bool> = visit.written.iter().map(|(_, symbol)| *symbol).collect::<HashSet<_>>().into_iter().map(|symbol| (symbol, !seen(symbol))).collect();

    let mut found: HashMap<usize, [bool; 5]> = HashMap::new();
    let writes = visit.written.iter().filter(|(_, symbol)| unseen[symbol]).map(|(at, _)| (*at, Site::Writes));
    for (at, site) in visit.sites.iter().copied().chain(writes) {
        let Some(block) = innermost_function(&blocks, at16(at)) else { continue };
        found.entry(block).or_default()[site as usize] = true;
    }
    let mut out = Vec::new();
    for (ordinal, address) in addresses(&blocks).into_iter().enumerate() {
        if blocks[ordinal].kind != Kind::Function {
            continue;
        }
        let [returns, writes, clock, random, fetch] = found.get(&ordinal).copied().unwrap_or_default();
        out.push(RegionEffects { address, returns, writes, clock, random, fetch });
    }
    out
}

/// Each block's address, `name\0path\0n`, by ordinal: the one the case index carries its region by.
pub(crate) fn addresses(blocks: &[Block]) -> Vec<String> {
    let mut nth: HashMap<(&str, &str), u32> = HashMap::new();
    blocks
        .iter()
        .map(|block| {
            let nth = nth.entry((&block.name, &block.path)).or_insert(0);
            *nth += 1;
            format!("{}\0{}\0{}", block.name, block.path, nth)
        })
        .collect()
}

/// The span of a function node, the key [`Sites::returning`] holds it by.
fn function_span(kind: AstKind) -> Option<Span> {
    match kind {
        AstKind::Function(it) => Some(it.span),
        AstKind::ArrowFunctionExpression(it) => Some(it.span),
        _ => None,
    }
}

/// Whether the function at `id` is exported: written in an export, or bound, by its own name or the `const` it
/// initialises, to a name the module exports.
fn exported_function(nodes: &AstNodes, id: NodeId, exported: &HashSet<SymbolId>) -> bool {
    let parent = nodes.parent_kind(id);
    if matches!(parent, AstKind::ExportDeclaration(_) | AstKind::ExportDefaultDeclaration(_)) {
        return true;
    }
    function_symbols(nodes, id).iter().any(|symbol| exported.contains(symbol))
}

/// The names the function at `id` is bound to: its own, and the `const` it initialises.
fn function_symbols(nodes: &AstNodes, id: NodeId) -> Vec<SymbolId> {
    let own = match nodes.kind(id) {
        AstKind::Function(it) => it.id.as_ref().and_then(|name| name.symbol_id.get()),
        _ => None,
    };
    let bound = match nodes.parent_kind(id) {
        AstKind::VariableDeclarator(it) => it.id.get_binding_identifier().and_then(|name| name.symbol_id.get()),
        _ => None,
    };
    own.into_iter().chain(bound).collect()
}

/// The bindings of the imports whose specifier lands on the repository's own source.
fn handed_imports(program: &Program, own: &[String]) -> HashSet<SymbolId> {
    program
        .body
        .iter()
        .filter_map(|statement| match statement {
            Statement::ImportDeclaration(it) if own.iter().any(|source| it.source.value.as_str() == Some(source.as_str())) => it.specifiers.as_ref(),
            _ => None,
        })
        .flatten()
        .filter_map(|specifier| specifier.local().symbol_id.get())
        .collect()
}

/// Every module-level binding the module exports, under any name.
fn exported_symbols(program: &Program, scoping: &Scoping) -> HashSet<SymbolId> {
    let resolved = |it: &IdentifierReference| it.reference_id.get().and_then(|id| scoping.get_reference(id).symbol_id());
    let mut exported = HashSet::new();
    for statement in &program.body {
        match statement {
            Statement::ExportDeclaration(it) => match &it.declaration {
                Declaration::VariableDeclaration(variables) => {
                    exported.extend(variables.declarations.iter().flat_map(|one| one.id.get_binding_identifiers()).filter_map(|name| name.symbol_id.get()));
                }
                declaration => exported.extend(declaration.id().and_then(|name| name.symbol_id.get())),
            },
            Statement::ExportNamedDeclaration(it) => {
                exported.extend(it.specifiers.iter().filter_map(|one| match &one.local {
                    ModuleExportName::IdentifierReference(local) => resolved(local),
                    _ => None,
                }));
            }
            Statement::ExportDefaultDeclaration(it) => match &it.declaration {
                ExportDefaultDeclarationKind::FunctionDeclaration(function) => exported.extend(function.id.as_ref().and_then(|name| name.symbol_id.get())),
                ExportDefaultDeclarationKind::ClassDeclaration(class) => exported.extend(class.id.as_ref().and_then(|name| name.symbol_id.get())),
                kind => {
                    if let Some(Expression::Identifier(local)) = kind.as_expression().map(Expression::get_inner_expression) {
                        exported.extend(resolved(local));
                    }
                }
            },
            _ => {}
        }
    }
    exported
}

/// The function region holding offset `at` most closely.
pub(crate) fn innermost_function(blocks: &[Block], at: u32) -> Option<usize> {
    blocks
        .iter()
        .enumerate()
        .filter(|(_, block)| block.kind == Kind::Function && block.start <= at && at < block.end)
        .max_by_key(|(_, block)| (block.start, u32::MAX - block.end))
        .map(|(ordinal, _)| ordinal)
}

struct Sites<'s, 'a> {
    scoping: &'s Scoping,
    nodes: &'s AstNodes<'a>,
    /// The imports whose calls a story records: those landing on the repository's own source.
    handed: &'s HashSet<SymbolId>,
    /// A function in it has no region, and what it returns is not what the one around it does.
    left: LeftOut,
    /// How many calls' arguments, or parameter lists, the walk is in, in the function it is in.
    handing: u32,
    sites: Vec<(u32, Site)>,
    /// Each write to a module-level binding or a member of one, and the binding.
    written: Vec<(u32, SymbolId)>,
    /// Each direct read a local is initialised with, by where the read is, and the local.
    kept: Vec<(u32, SymbolId)>,
    /// The start of each function the walk is in, innermost last.
    functions: Vec<u32>,
    /// The start of each function that returns a value.
    returning: HashSet<u32>,
}

impl Sites<'_, '_> {
    /// Whether `it` resolves to no binding: the global of its name.
    fn unbound(&self, it: &IdentifierReference) -> bool {
        it.reference_id.get().is_none_or(|id| self.scoping.get_reference(id).symbol_id().is_none())
    }

    /// The global an expression names: `name`, or `globalThis.name`, `window.name` or `self.name`, each unbound.
    fn global<'e>(&self, expression: &'e Expression) -> Option<&'e str> {
        match expression.get_inner_expression() {
            Expression::Identifier(it) if self.unbound(it) => Some(it.name.as_str()),
            Expression::StaticMemberExpression(member) => {
                let Expression::Identifier(object) = member.object.get_inner_expression() else { return None };
                (matches!(object.name.as_str(), "globalThis" | "window" | "self") && self.unbound(object)).then(|| member.property.name.as_str())
            }
            _ => None,
        }
    }

    /// Whether `it` names a binding this module declares at its top level: an import is another module's.
    fn module_level(&self, it: &IdentifierReference) -> bool {
        let Some(symbol) = it.reference_id.get().and_then(|id| self.scoping.get_reference(id).symbol_id()) else { return false };
        self.scoping.symbol_scope_id(symbol) == self.scoping.root_scope_id() && !self.scoping.symbol_flags(symbol).contains(SymbolFlags::Import)
    }

    /// Whether a call to `callee` is one a story can record: its root names an import of the repository's own
    /// source, a parameter, or a function or function-valued `const` the module declares.
    fn recorded(&self, callee: &Expression) -> bool {
        let mut at = callee.get_inner_expression();
        while let Some(member) = at.as_member_expression() {
            at = member.object().get_inner_expression();
        }
        let Expression::Identifier(root) = at else { return false };
        let Some(symbol) = root.reference_id.get().and_then(|id| self.scoping.get_reference(id).symbol_id()) else { return false };
        let flags = self.scoping.symbol_flags(symbol);
        if flags.contains(SymbolFlags::Import) {
            return self.handed.contains(&symbol);
        }
        if flags.contains(SymbolFlags::Function) {
            return true;
        }
        match self.nodes.kind(self.scoping.symbol_declaration(symbol)) {
            AstKind::FormalParameter(_) => true,
            AstKind::VariableDeclarator(it) => {
                matches!(it.init.as_ref().map(Expression::get_inner_expression), Some(Expression::ArrowFunctionExpression(_) | Expression::FunctionExpression(_)))
            }
            _ => false,
        }
    }

    /// The direct read a call's callee makes, if it makes one.
    fn direct(&self, callee: &Expression, arguments: usize, new: bool) -> Option<Site> {
        match self.global(callee) {
            Some("fetch") if !new => return Some(Site::Fetch),
            // `Date()` reads the clock whatever it is given; `new Date(x)` makes a date of `x`.
            Some("Date") if !new || arguments == 0 => return Some(Site::Clock),
            _ => {}
        }
        let Expression::StaticMemberExpression(member) = callee.get_inner_expression() else { return None };
        if new {
            return None;
        }
        match (self.global(&member.object)?, member.property.name.as_str()) {
            ("Date" | "performance", "now") => Some(Site::Clock),
            ("Math", "random") | ("crypto", "getRandomValues" | "randomUUID") => Some(Site::Random),
            _ => None,
        }
    }

    /// Whether `local`, or a module binding, is handed, as a call's argument, to a call a story records.
    fn handed_on(&self, local: SymbolId) -> bool {
        self.scoping.get_resolved_references(local).any(|reference| {
            let read = reference.node_id();
            let span = self.nodes.kind(read).span();
            let call = self.nodes.ancestor_kinds(read).find(|kind| {
                !matches!(kind, AstKind::ParenthesizedExpression(_) | AstKind::TSAsExpression(_) | AstKind::TSNonNullExpression(_) | AstKind::TSSatisfiesExpression(_) | AstKind::TSTypeAssertion(_))
            });
            let callee = match call {
                Some(AstKind::CallExpression(it)) => &it.callee,
                Some(AstKind::NewExpression(it)) => &it.callee,
                _ => return false,
            };
            !callee.span().contains_inclusive(span) && self.recorded(callee)
        })
    }

    fn read(&mut self, site: Option<Site>, at: u32) {
        if let Some(site) = site.filter(|_| self.handing == 0) {
            self.sites.push((at, site));
        }
    }

    /// A write to a member: counted when the member's root names a binding of this module's own.
    fn member_write(&mut self, target: Option<&MemberExpression>, at: u32) {
        let Some(mut object) = target.map(MemberExpression::object) else { return };
        loop {
            match object.get_inner_expression() {
                Expression::Identifier(it) => {
                    if self.module_level(it) {
                        let symbol = it.reference_id.get().and_then(|id| self.scoping.get_reference(id).symbol_id());
                        self.written.extend(symbol.map(|symbol| (at, symbol)));
                    }
                    return;
                }
                inner => match inner.as_member_expression() {
                    Some(member) => object = member.object(),
                    None => return,
                },
            }
        }
    }

    /// A value returned at `at` by the function starting at `from`.
    fn returns(&mut self, at: u32, from: Option<u32>) {
        if !from.is_some_and(|from| self.left.holds(from)) {
            self.sites.push((at, Site::Returns));
        }
        self.returning.extend(from);
    }

    fn in_function(&mut self, start: u32, body: impl FnOnce(&mut Self)) {
        let handing = std::mem::take(&mut self.handing);
        self.functions.push(start);
        body(self);
        self.functions.pop();
        self.handing = handing;
    }
}

impl<'a> Visit<'a> for Sites<'_, '_> {
    fn visit_function(&mut self, it: &Function<'a>, flags: ScopeFlags) {
        self.in_function(it.span.start, |this| walk::walk_function(this, it, flags));
    }

    fn visit_arrow_function_expression(&mut self, it: &ArrowFunctionExpression<'a>) {
        if !matches!(it.body, ArrowFunctionBody::FunctionBody(_)) {
            self.returns(it.body.span().start, Some(it.span.start));
        }
        self.in_function(it.span.start, |this| walk::walk_arrow_function_expression(this, it));
    }

    /// A parameter's default is the seam a test hands the read through, not a direct read.
    fn visit_formal_parameters(&mut self, it: &FormalParameters<'a>) {
        self.handing += 1;
        walk::walk_formal_parameters(self, it);
        self.handing -= 1;
    }

    fn visit_return_statement(&mut self, it: &ReturnStatement<'a>) {
        if it.argument.is_some() {
            self.returns(it.span.start, self.functions.last().copied());
        }
        walk::walk_return_statement(self, it);
    }

    fn visit_variable_declarator(&mut self, it: &VariableDeclarator<'a>) {
        let local = it.id.get_binding_identifier().and_then(|name| name.symbol_id.get());
        let mut init = it.init.as_ref().map(Expression::get_inner_expression);
        if let Some(Expression::AwaitExpression(awaited)) = init {
            init = Some(awaited.argument.get_inner_expression());
        }
        let read = match init {
            Some(Expression::CallExpression(call)) => self.direct(&call.callee, call.arguments.len(), false).map(|_| call.span.start),
            Some(Expression::NewExpression(call)) => self.direct(&call.callee, call.arguments.len(), true).map(|_| call.span.start),
            _ => None,
        };
        if let (Some(at), Some(local)) = (read, local) {
            self.kept.push((at, local));
        }
        walk::walk_variable_declarator(self, it);
    }

    fn visit_call_expression(&mut self, it: &CallExpression<'a>) {
        let direct = self.direct(&it.callee, it.arguments.len(), false);
        self.read(direct, it.span.start);
        self.visit_expression(&it.callee);
        // A call a story records is handed what it is given, and its story shows it; a global's or a module value's is not.
        let handing = u32::from(direct.is_none() && self.recorded(&it.callee));
        self.handing += handing;
        self.visit_arguments(&it.arguments);
        self.handing -= handing;
    }

    fn visit_new_expression(&mut self, it: &NewExpression<'a>) {
        let direct = self.direct(&it.callee, it.arguments.len(), true);
        self.read(direct, it.span.start);
        self.visit_expression(&it.callee);
        let handing = u32::from(direct.is_none() && self.recorded(&it.callee));
        self.handing += handing;
        self.visit_arguments(&it.arguments);
        self.handing -= handing;
    }

    fn visit_identifier_reference(&mut self, it: &IdentifierReference<'a>) {
        let written = it.reference_id.get().is_some_and(|id| self.scoping.get_reference(id).flags().is_write());
        if written && self.module_level(it) {
            let symbol = it.reference_id.get().and_then(|id| self.scoping.get_reference(id).symbol_id());
            self.written.extend(symbol.map(|symbol| (it.span.start, symbol)));
        }
    }

    fn visit_assignment_expression(&mut self, it: &AssignmentExpression<'a>) {
        self.member_write(it.left.as_member_expression(), it.span.start);
        walk::walk_assignment_expression(self, it);
    }

    fn visit_update_expression(&mut self, it: &UpdateExpression<'a>) {
        self.member_write(it.argument.as_member_expression(), it.span.start);
        walk::walk_update_expression(self, it);
    }

    fn visit_unary_expression(&mut self, it: &UnaryExpression<'a>) {
        if it.operator == UnaryOperator::Delete {
            self.member_write(it.argument.get_inner_expression().as_member_expression(), it.span.start);
        }
        walk::walk_unary_expression(self, it);
    }
}

#[path = "region_effects_reach.rs"]
mod reach;

#[cfg(test)]
#[path = "region_effects_tests.rs"]
mod tests;
