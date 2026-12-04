//! What each function of one module does that no test can see from outside it:
//! a write to module state, or a direct read of the clock, a random source or
//! `fetch`, and whether the function returns a value at all. `variance grow`
//! asks it of the files it was asked about, never of the index.
//!
//! The regions are the instrument's cut, so a function here is the region a
//! record names, by the address the case index carries it by. A site belongs to
//! the innermost function around it. A name counts by scope (oxc's): a global
//! `fetch` or `Date` is unresolved, so a parameter, local or import of that name,
//! the seam the fix adds, is not a direct read. A direct read handed to a call a
//! story can record, one whose callee is an import, a parameter or a function
//! the module declares, is shown to that call's story, so it is not counted
//! either; handed to a global (`Math.floor`, `JSON.stringify`) or to a method of
//! a module value (`events.push`), it shows nowhere.
//!
//! A write to a module binding is seen when the binding is exported, or when a
//! function that returns a value or is exported reads it: the module's own walk
//! (`module_readers.rs`) says where each binding is read, by line. That walk
//! does not resolve shadowing, so a local of the same name read there counts
//! too: it can withhold a hole, never name one.

// compass: variance-authority.reach

use std::collections::{BTreeSet, HashMap};

use napi_derive::napi;
use oxc_allocator::Allocator;
use oxc_ast::ast::*;
use oxc_ast_visit::{walk, Visit};
use oxc_parser::Parser;
use oxc_semantic::{AstNodes, Scoping, SemanticBuilder};
use oxc_span::GetSpan;
use oxc_syntax::scope::ScopeFlags;
use oxc_syntax::symbol::SymbolFlags;
use variance_sense_instrument::native::{cut, dialect, Block, Kind, Utf16};

use crate::module_readers::OwnReading;

/// One function of a module that writes module state or reads the clock, a
/// random source or `fetch` directly.
#[napi(object)]
#[derive(Debug, PartialEq, Eq)]
pub struct RegionEffects {
    /// `name\0path\0n`: the address the case index carries the region by.
    pub address: String,
    /// It returns a value: `return <expression>`, or an arrow's expression body.
    pub returns: bool,
    /// It assigns, updates or deletes a module-level binding, or a member of one, that the module does not
    /// export and no function that returns a value or is exported reads.
    pub writes: bool,
    /// `Date.now()`, `Date()`, `new Date()` or `performance.now()`, on the globals, handed to no call a story records.
    pub clock: bool,
    /// `Math.random()`, `crypto.getRandomValues()` or `crypto.randomUUID()`, on the globals, handed to no call a story records.
    pub random: bool,
    /// `fetch`, `globalThis.fetch`, `window.fetch` or `self.fetch`, its result handed to no call a story records.
    pub fetch: bool,
}

/// The functions of `source` that write module state or read the clock, a
/// random source or `fetch` directly; `null` when it does not parse.
/// bound: the functions of the one file the caller names
#[napi(js_name = "regionEffects", catch_unwind)]
pub fn region_effects(source: String, file: String) -> Option<Vec<RegionEffects>> {
    effects_of(&source, &file)
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Site {
    Returns,
    Writes,
    Clock,
    Random,
    Fetch,
}

pub(crate) fn effects_of(source: &str, file: &str) -> Option<Vec<RegionEffects>> {
    // Only a file the instrument reads in a dialect of its own: another language's regions are another cut's.
    let source_type = dialect(file)?;
    let blocks = cut(source, file, false)?.blocks;
    let allocator = Allocator::default();
    let parsed = Parser::new(&allocator, source, source_type).parse();
    if parsed.fatal_error || !parsed.diagnostics.is_empty() {
        return None;
    }
    let built = SemanticBuilder::new().with_build_nodes(true).build(&parsed.program);
    let mut visit = Sites { scoping: built.semantic.scoping(), nodes: built.semantic.nodes(), handing: 0, sites: Vec::new(), written: Vec::new() };
    visit.visit_program(&parsed.program);

    // Block offsets are UTF-16 code units; the parse's are bytes.
    let table = (!source.is_ascii()).then(|| Utf16::new(source));
    let at16 = |at: u32| table.as_ref().map_or(at, |table| table.at(at));
    let mut found: HashMap<usize, [bool; 5]> = HashMap::new();
    for (at, site) in visit.sites {
        let Some(block) = innermost_function(&blocks, at16(at)) else { continue };
        found.entry(block).or_default()[site as usize] = true;
    }
    let mut written: HashMap<usize, BTreeSet<String>> = HashMap::new();
    for (at, name) in visit.written {
        let Some(block) = innermost_function(&blocks, at16(at)) else { continue };
        written.entry(block).or_default().insert(name);
    }
    if !written.is_empty() {
        let own = OwnReading::of(file, source)?;
        let lines = Lines16::new(source);
        let seen = |writer: usize, name: &str| -> bool {
            let readers = own.readers(name);
            !readers.exported.is_empty()
                || readers.lines.iter().any(|(line, _)| {
                    let (from, to) = lines.span(*line);
                    innermost_on(&blocks, from, to).any(|ordinal| {
                        // A function that writes the binding too shows nothing of it by being exported: only a return would.
                        let returns = found.get(&ordinal).is_some_and(|bits| bits[Site::Returns as usize]);
                        let writes = written.get(&ordinal).is_some_and(|names| names.contains(name));
                        ordinal != writer && (returns || (own.exported.contains(&blocks[ordinal].name) && !writes))
                    })
                })
        };
        let unseen: Vec<usize> = written.iter().filter(|(block, names)| names.iter().any(|name| !seen(**block, name))).map(|(block, _)| *block).collect();
        for block in unseen {
            found.entry(block).or_default()[Site::Writes as usize] = true;
        }
    }
    let mut seen: HashMap<(&str, &str), u32> = HashMap::new();
    let mut out = Vec::new();
    for (ordinal, block) in blocks.iter().enumerate() {
        let nth = seen.entry((&block.name, &block.path)).or_insert(0);
        *nth += 1;
        let Some(bits) = found.get(&ordinal) else { continue };
        let [returns, writes, clock, random, fetch] = *bits;
        if writes || clock || random || fetch {
            out.push(RegionEffects { address: format!("{}\0{}\0{}", block.name, block.path, nth), returns, writes, clock, random, fetch });
        }
    }
    Some(out)
}

/// Where each 1-based line starts and ends, in UTF-16 code units, as block offsets are.
struct Lines16(Vec<u32>);

impl Lines16 {
    fn new(source: &str) -> Lines16 {
        let mut starts = vec![0];
        let mut at = 0u32;
        for c in source.chars() {
            at += c.len_utf16() as u32;
            if c == '\n' {
                starts.push(at);
            }
        }
        Lines16(starts)
    }

    fn span(&self, line: u32) -> (u32, u32) {
        let at = (line.max(1) - 1) as usize;
        (self.0.get(at).copied().unwrap_or(u32::MAX), self.0.get(at + 1).copied().unwrap_or(u32::MAX))
    }
}

/// The function regions on the text from `from` to `to` that hold no other function region on it: where a read there sits.
fn innermost_on(blocks: &[Block], from: u32, to: u32) -> impl Iterator<Item = usize> + '_ {
    let on = move |block: &Block| block.kind == Kind::Function && block.start < to && from < block.end;
    blocks.iter().enumerate().filter(move |(_, outer)| {
        on(outer) && !blocks.iter().any(|inner| on(inner) && !std::ptr::eq(inner, *outer) && outer.start <= inner.start && inner.end <= outer.end)
    }).map(|(ordinal, _)| ordinal)
}

/// The function region holding offset `at` most closely.
fn innermost_function(blocks: &[Block], at: u32) -> Option<usize> {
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
    /// How many calls' arguments the walk is in, in the function it is in.
    handing: u32,
    sites: Vec<(u32, Site)>,
    /// Each write to a module-level binding or a member of one, and the binding's name.
    written: Vec<(u32, String)>,
}

impl Sites<'_, '_> {
    /// Whether `name` here resolves to no binding: the global of that name.
    fn global(&self, it: &IdentifierReference, name: &str) -> bool {
        it.name == name && it.reference_id.get().is_none_or(|id| self.scoping.get_reference(id).symbol_id().is_none())
    }

    /// Whether `it` names a binding declared at the module's top level.
    fn module_level(&self, it: &IdentifierReference) -> bool {
        let Some(symbol) = it.reference_id.get().and_then(|id| self.scoping.get_reference(id).symbol_id()) else { return false };
        self.scoping.symbol_scope_id(symbol) == self.scoping.root_scope_id()
    }

    /// Whether a call to `callee` is one a story can record: its root names an import, a parameter or a function declaration.
    fn recorded(&self, callee: &Expression) -> bool {
        let mut at = callee.get_inner_expression();
        while let Some(member) = at.as_member_expression() {
            at = member.object().get_inner_expression();
        }
        let Expression::Identifier(root) = at else { return false };
        let Some(symbol) = root.reference_id.get().and_then(|id| self.scoping.get_reference(id).symbol_id()) else { return false };
        let flags = self.scoping.symbol_flags(symbol);
        if flags.intersects(SymbolFlags::Import | SymbolFlags::Function) {
            return true;
        }
        matches!(self.nodes.kind(self.scoping.symbol_declaration(symbol)), oxc_ast::AstKind::FormalParameter(_))
    }

    /// The direct read a call's callee makes, if it makes one.
    fn direct(&self, callee: &Expression, arguments: usize, new: bool) -> Option<Site> {
        match callee.get_inner_expression() {
            Expression::Identifier(it) if !new && self.global(it, "fetch") => Some(Site::Fetch),
            // `Date()` reads the clock whatever it is given; `new Date(x)` makes a date of `x`.
            Expression::Identifier(it) if (!new || arguments == 0) && self.global(it, "Date") => Some(Site::Clock),
            Expression::StaticMemberExpression(member) if !new => {
                let Expression::Identifier(object) = member.object.get_inner_expression() else { return None };
                match (object.name.as_str(), member.property.name.as_str()) {
                    ("globalThis" | "window" | "self", "fetch") if self.global(object, &object.name) => Some(Site::Fetch),
                    ("Date" | "performance", "now") if self.global(object, &object.name) => Some(Site::Clock),
                    ("Math", "random") | ("crypto", "getRandomValues" | "randomUUID") if self.global(object, &object.name) => Some(Site::Random),
                    _ => None,
                }
            }
            _ => None,
        }
    }

    fn read(&mut self, site: Option<Site>, at: u32) {
        if let Some(site) = site.filter(|_| self.handing == 0) {
            self.sites.push((at, site));
        }
    }

    /// A write to a member: counted when the member's root names a module-level binding.
    fn member_write(&mut self, target: Option<&MemberExpression>, at: u32) {
        let Some(mut object) = target.map(MemberExpression::object) else { return };
        loop {
            match object.get_inner_expression() {
                Expression::Identifier(it) => {
                    if self.module_level(it) {
                        self.written.push((at, it.name.to_string()));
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

    fn in_function(&mut self, body: impl FnOnce(&mut Self)) {
        let handing = std::mem::take(&mut self.handing);
        body(self);
        self.handing = handing;
    }
}

impl<'a> Visit<'a> for Sites<'_, '_> {
    fn visit_function(&mut self, it: &Function<'a>, flags: ScopeFlags) {
        self.in_function(|this| walk::walk_function(this, it, flags));
    }

    fn visit_arrow_function_expression(&mut self, it: &ArrowFunctionExpression<'a>) {
        if !matches!(it.body, ArrowFunctionBody::FunctionBody(_)) {
            self.sites.push((it.body.span().start, Site::Returns));
        }
        self.in_function(|this| walk::walk_arrow_function_expression(this, it));
    }

    fn visit_return_statement(&mut self, it: &ReturnStatement<'a>) {
        if it.argument.is_some() {
            self.sites.push((it.span.start, Site::Returns));
        }
        walk::walk_return_statement(self, it);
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
            self.written.push((it.span.start, it.name.to_string()));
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

#[cfg(test)]
#[path = "region_effects_tests.rs"]
mod tests;
