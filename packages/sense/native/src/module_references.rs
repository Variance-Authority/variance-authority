//! Where a file references what it imports, by the specifier each import
//! names.
//!
//! A reference is an evaluation of an imported binding: where an inline
//! `require` would load the module. Passing the value on, storing it in a map
//! or comparing it is a reference; calling it later is not another one. The
//! parse erases every type first, so a name in one is never a reference. A
//! reference inside a function runs when the function is called; any other
//! runs when the file loads.
//!
//! Shadowing is not resolved, so a parameter named like an import counts as a
//! reference to it; that charges an import more, never less.

use std::collections::{BTreeSet, HashSet};

use napi_derive::napi;
use oxc_ast::ast::{ClassElement, Expression};
use oxc_ast::AstKind;
use oxc_semantic::{NodeId, SemanticBuilder};
use oxc_span::{GetSpan, Span};

use crate::module_shape::Lines;

use super::{reading_of, Import, Reading, Reexport};

/// One reference to an imported binding.
#[napi(object)]
#[derive(PartialEq, Eq, PartialOrd, Ord)]
pub struct ModuleReference {
    /// 1-based.
    pub line: u32,
    /// The specifier the import names, as written.
    pub source: String,
    /// The name taken from it: `default`, a member read through a namespace, or `*` for a namespace used whole.
    pub name: String,
    /// Runs when the file loads, rather than when a function is called.
    pub load: bool,
}

/// A name the file hands on from a source, which its importers use.
#[napi(object)]
#[derive(PartialEq, Eq, PartialOrd, Ord)]
pub struct ModulePassed {
    pub source: String,
    /// The name taken from the source, `*` for all.
    pub name: String,
}

/// What one file references of what it imports.
#[napi(object)]
pub struct ModuleReferences {
    /// Every reference, by line.
    pub references: Vec<ModuleReference>,
    /// Imported names the file exports again, and every `export … from`.
    pub passed: Vec<ModulePassed>,
    /// Every specifier the file loads, side effects and re-exports included, and no type.
    pub sources: Vec<String>,
    /// Every specifier imported with no binding, `import './x'`: loaded for its effect.
    pub effects: Vec<String>,
    /// A `require`, an `import()` or an `import x = require()` no name reaches.
    pub untraced: bool,
}

fn references_in(reading: &Reading) -> ModuleReferences {
    let value = |local: &str| reading.imports.iter().find(|it| it.local == local);
    let mut references = BTreeSet::new();
    for read in &reading.reads {
        let taken = match read.name.split_once('.') {
            Some((namespace, member)) => value(namespace).map(|it| (it, member.to_string())),
            None => value(&read.name).map(|it| (it, it.imported.clone())),
        };
        let Some((Import { source, .. }, name)) = taken else { continue };
        references.insert(ModuleReference { line: read.line, source: source.clone(), name, load: !read.nested });
    }
    let mut passed = BTreeSet::new();
    for import in &reading.imports {
        if reading.exports.contains_key(&import.local) {
            passed.insert(ModulePassed { source: import.source.clone(), name: import.imported.clone() });
        }
    }
    for Reexport { taken, source, .. } in &reading.reexports {
        passed.insert(ModulePassed { source: source.clone(), name: taken.clone() });
    }
    ModuleReferences {
        references: references.into_iter().collect(),
        passed: passed.into_iter().collect(),
        sources: reading.sources.iter().cloned().collect(),
        effects: reading.effects.iter().cloned().collect(),
        untraced: reading.untraced,
    }
}

/// Every reference one file makes to what it imports. Nothing when the text
/// does not parse.
#[napi(catch_unwind)]
pub fn module_references(file: String, text: String) -> Option<ModuleReferences> {
    let allocator = oxc_allocator::Allocator::default();
    let program = crate::module_shape::parse(&allocator, &file, &text, true)?;
    Some(references_in(&reading_of(&program, &Lines::new(&text))))
}

/// The lines, first and last, of what the text itself declares and `wrote` lines use by name, and of what those use
/// in turn: a function they call, a value they read, a member of their own class. Nothing when the text does not
/// parse.
pub(crate) fn used_within(file: &str, text: &str, wrote: impl Fn(u32) -> bool) -> Option<Vec<[u32; 2]>> {
    let allocator = oxc_allocator::Allocator::default();
    let program = crate::module_shape::parse(&allocator, file, text, true)?;
    let lines = Lines::new(text);
    let semantic = SemanticBuilder::new().with_build_nodes(true).build(&program).semantic;
    let (nodes, scoping) = (semantic.nodes(), semantic.scoping());
    let member = |at: NodeId, name: &str, private: bool| -> Vec<Span> {
        let class = nodes.ancestors(at).find_map(|node| match node.kind() { AstKind::Class(class) => Some(class), _ => None });
        let named = |element: &&ClassElement| element.property_key().is_some_and(|key| {
            key.is_private_identifier() == private && key.name().is_some_and(|key| key == name)
        });
        class.into_iter().flat_map(|class| class.body.body.iter().filter(named).map(GetSpan::span)).collect()
    };
    let mut uses: Vec<(u32, Vec<Span>)> = Vec::new();
    for node in nodes.iter() {
        let held = match node.kind() {
            AstKind::IdentifierReference(it) => {
                let Some(symbol) = it.reference_id.get().and_then(|id| scoping.get_reference(id).symbol_id()) else { continue };
                let given = scoping.get_resolved_references(symbol).filter(|one| one.is_write()).map(|one| nodes.parent_node(one.node_id()).span());
                std::iter::once(nodes.get_node(scoping.symbol_declaration(symbol)).span()).chain(given).collect()
            }
            AstKind::StaticMemberExpression(it) if matches!(it.object, Expression::ThisExpression(_)) => member(node.id(), &it.property.name, false),
            AstKind::PrivateFieldExpression(it) => member(node.id(), &it.field.name, true),
            _ => continue,
        };
        uses.push((lines.at(node.kind().span().start), held));
    }
    let mut taken = HashSet::new();
    let mut found: Vec<[u32; 2]> = Vec::new();
    let mut take = |found: &mut Vec<[u32; 2]>, spans: &[Span]| {
        found.extend(spans.iter().filter(|span| taken.insert(**span)).map(|span| [lines.at(span.start), lines.at(span.end.saturating_sub(1))]));
    };
    uses.iter().filter(|(line, _)| wrote(*line)).for_each(|(_, spans)| take(&mut found, spans));
    let mut next = 0;
    while let Some(&[first, last]) = found.get(next) {
        uses.iter().filter(|(line, _)| (first..=last).contains(line)).for_each(|(_, spans)| take(&mut found, spans));
        next += 1;
    }
    Some(found)
}

#[cfg(test)]
#[path = "module_references_tests.rs"]
mod tests;
