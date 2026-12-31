//! Where a file references what it imports, by the specifier each import
//! names, and which statements use what others of the file's own declare.
//!
//! A reference is an evaluation of an imported binding: where an inline
//! `require` would load the module. Passing the value on, storing it in a map
//! or comparing it is a reference; calling it later is not another one. The
//! parse erases every type first, so a name in one is never a reference. A
//! reference inside a function runs when the function is called; any other
//! runs when the file loads.
//!
//! A name is followed by scope, so a parameter named like an import is not a
//! reference to it. Selection alone asks by name, `references_by_name`.

use std::collections::{BTreeSet, HashSet};

use napi_derive::napi;
use oxc_ast::ast::{Expression, JSXMemberExpressionObject, Program, PropertyKey};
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

/// Where the text reads a name that some function, block or catch binds for itself, whatever the module imports.
fn bound_within(program: &Program) -> HashSet<u32> {
    let semantic = SemanticBuilder::new().with_build_nodes(true).build(program).semantic;
    let scoping = semantic.scoping();
    semantic.nodes().iter().filter_map(|node| {
        let AstKind::IdentifierReference(it) = node.kind() else { return None };
        let symbol = scoping.get_reference(it.reference_id.get()?).symbol_id()?;
        (scoping.symbol_scope_id(symbol) != scoping.root_scope_id()).then_some(it.span.start)
    }).collect()
}

/// `bound` holds the places whose name is not the module's own.
fn references_in(reading: &Reading, bound: &HashSet<u32>) -> ModuleReferences {
    let value = |local: &str| reading.imports.iter().find(|it| it.local == local);
    let mut references = BTreeSet::new();
    for read in reading.reads.iter().filter(|read| !bound.contains(&read.start)) {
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
    Some(references_in(&reading_of(&program, &Lines::new(&text)), &bound_within(&program)))
}

/// The same with no scope read, for selection: a parameter named like an import counts, which selects more, never less.
pub(crate) fn references_by_name(file: &str, text: &str) -> Option<ModuleReferences> {
    let allocator = oxc_allocator::Allocator::default();
    let program = crate::module_shape::parse(&allocator, file, text, true)?;
    Some(references_in(&reading_of(&program, &Lines::new(text)), &HashSet::new()))
}

/// The lines, first and last, of what the text itself declares and `wrote` lines use by name, and of what those use
/// in turn: a function they call, a value they read, a member they name. Nothing when the text does not parse.
pub(crate) fn used_within(file: &str, text: &str, wrote: impl Fn(u32) -> bool) -> Option<Vec<[u32; 2]>> {
    let allocator = oxc_allocator::Allocator::default();
    let program = crate::module_shape::parse(&allocator, file, text, true)?;
    let lines = Lines::new(text);
    let semantic = SemanticBuilder::new().with_build_nodes(true).build(&program).semantic;
    let (nodes, scoping) = (semantic.nodes(), semantic.scoping());
    // Which class or object a call lands in is settled when it runs, so a name means every member of the file that has
    // it or whose own name the code does not spell, `[key]() {}` and `...rest`. Where the read names nothing, as in
    // `held[key]` or `this` handed on, it means all of them. `this` also means what its class inherits, where that
    // class does not declare the name.
    let declared: Vec<(Option<&PropertyKey>, Span)> = nodes.iter().filter_map(|node| match node.kind() {
        AstKind::MethodDefinition(it) => Some((Some(&it.key), it.span)),
        AstKind::PropertyDefinition(it) => Some((Some(&it.key), it.span)),
        AstKind::AccessorProperty(it) => Some((Some(&it.key), it.span)),
        AstKind::ObjectProperty(it) => Some((Some(&it.key), it.span)),
        AstKind::SpreadElement(it) if matches!(nodes.parent_node(node.id()).kind(), AstKind::ObjectExpression(_)) => Some((None, it.span)),
        _ => None,
    }).collect();
    let is = |key: Option<&PropertyKey>, name: Option<&str>, private: bool| key.is_some_and(|key| {
        key.is_private_identifier() == private && key.name().is_some_and(|key| name.is_some_and(|name| key == name))
    });
    let read = |name: Option<&str>| -> Vec<Span> {
        let may = |key: Option<&PropertyKey>| name.is_none() || key.is_none_or(|key| key.name().is_none()) || is(key, name, false);
        declared.iter().filter(|(key, _)| may(*key)).map(|(_, span)| *span).collect()
    };
    let this = |at: NodeId, name: Option<&str>| -> Vec<Span> {
        let class = nodes.ancestors(at).find_map(|node| match node.kind() { AstKind::Class(class) => Some(class), _ => None });
        let from = class.filter(|class| !class.body.body.iter().any(|one| is(one.property_key(), name, false))).and_then(|class| class.heritage.as_ref());
        read(name).into_iter().chain(from.map(|from| from.expression.span())).collect()
    };
    let span_lines = |span: Span| [lines.at(span.start), lines.at(span.end.saturating_sub(1))];
    let mut uses: Vec<([u32; 2], Vec<Span>)> = Vec::new();
    for node in nodes.iter() {
        let held = match node.kind() {
            AstKind::IdentifierReference(it) => {
                let Some(symbol) = it.reference_id.get().and_then(|id| scoping.get_reference(id).symbol_id()) else { continue };
                let given = scoping.get_resolved_references(symbol).filter(|one| one.is_write()).map(|one| nodes.parent_node(one.node_id()).span());
                std::iter::once(nodes.get_node(scoping.symbol_declaration(symbol)).span()).chain(given).collect()
            }
            AstKind::StaticMemberExpression(it) => match it.object {
                Expression::ThisExpression(_) | Expression::Super(_) => this(node.id(), Some(&it.property.name)),
                _ => read(Some(&it.property.name)),
            },
            AstKind::JSXMemberExpression(it) => match it.object {
                JSXMemberExpressionObject::ThisExpression(_) => this(node.id(), Some(&it.property.name)),
                _ => read(Some(&it.property.name)),
            },
            AstKind::ComputedMemberExpression(it) => read(it.static_property_name().as_ref().and_then(|name| name.as_str())),
            AstKind::BindingProperty(it) => read(it.key.name().as_ref().and_then(|name| name.as_str())),
            AstKind::AssignmentTargetPropertyIdentifier(it) => read(Some(&it.binding.name)),
            AstKind::AssignmentTargetPropertyProperty(it) => read(it.name.name().as_ref().and_then(|name| name.as_str())),
            AstKind::PrivateFieldExpression(it) => declared.iter().filter(|(key, _)| is(*key, Some(&it.field.name), true)).map(|(_, span)| *span).collect(),
            AstKind::ThisExpression(_) | AstKind::Super(_) => match nodes.parent_node(node.id()).kind() {
                AstKind::PrivateFieldExpression(_) | AstKind::StaticMemberExpression(_) | AstKind::JSXMemberExpression(_) => continue,
                _ => this(node.id(), None),
            },
            _ => continue,
        };
        // A read is written on each line from the object to the name, and what is destructured names its object last.
        let destructured = matches!(node.kind(), AstKind::BindingProperty(_) | AstKind::AssignmentTargetPropertyIdentifier(_) | AstKind::AssignmentTargetPropertyProperty(_));
        let at = nodes.ancestors(node.id()).take_while(|one| destructured && !matches!(one.kind(), AstKind::Function(_) | AstKind::ArrowFunctionExpression(_)))
            .find(|one| matches!(one.kind(), AstKind::VariableDeclarator(_) | AstKind::AssignmentExpression(_))).unwrap_or(node);
        uses.push((span_lines(at.span()), held));
    }
    let mut taken = HashSet::new();
    let mut found: Vec<[u32; 2]> = Vec::new();
    let mut take = |found: &mut Vec<[u32; 2]>, spans: &[Span]| {
        found.extend(spans.iter().filter(|span| taken.insert(**span)).map(|span| span_lines(*span)));
    };
    uses.iter().filter(|([from, to], _)| (*from..=*to).any(&wrote)).for_each(|(_, spans)| take(&mut found, spans));
    let mut next = 0;
    while let Some(&[first, last]) = found.get(next) {
        uses.iter().filter(|([from, _], _)| (first..=last).contains(from)).for_each(|(_, spans)| take(&mut found, spans));
        next += 1;
    }
    Some(found)
}

#[cfg(test)]
#[path = "module_references_tests.rs"]
mod tests;
