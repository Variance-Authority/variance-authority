//! Where a file references what it imports, by the specifier each import
//! names, and which statements use what others of the file's own declare.
//!
//! A reference is an evaluation of an imported binding: where an inline
//! `require` would load the module. Passing the value on, storing it in a map
//! or comparing it is a reference; calling it later is not another one. The
//! parse erases every type first, so a name in one is never a reference. A
//! reference inside a function runs when the function is called; any other
//! runs when the file loads.

use std::collections::{BTreeSet, HashSet};

use napi_derive::napi;
use oxc_ast::ast::{Expression, JSXMemberExpressionObject, Program};
use oxc_ast::AstKind;
use oxc_semantic::{NodeId, SemanticBuilder, SymbolId};
use oxc_span::{GetSpan, Span};

use crate::module_shape::Lines;

use super::{reading_of, Import, Reexport};

#[path = "module_handed.rs"]
mod handed;
#[path = "module_members.rs"]
mod members;
#[path = "module_untraced.rs"]
mod untraced;
use handed::{handed, parameter_of};
use members::{declares, of_key, reads, Member};
use untraced::{given, handed_out, untraced};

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

fn references_in(program: &Program, text: &str) -> ModuleReferences {
    let reading = reading_of(program, &Lines::new(text));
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
    Some(references_in(&program, &text))
}

/// Where a name a line reads may take its value from, past the nodes that write it.
#[derive(Clone, Copy, PartialEq, Eq, Hash)]
enum Local {
    /// A parameter of this function.
    Given(NodeId),
    Named(SymbolId),
}

/// The lines, first and last, of what the text itself declares and `wrote` lines use by name, and of what those use
/// in turn: a function they call, a value they read, a member they name, and what the
/// text hands a function whose parameter they read. A local whose value the text does not say may be anything it
/// hands out. Nothing when the text does not parse.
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
    let declared: Vec<(Member, Span)> = nodes.iter().filter_map(|node| match node.kind() {
        AstKind::SpreadElement(it) if matches!(nodes.parent_node(node.id()).kind(), AstKind::ObjectExpression(_)) => Some((Member::Any, it.span)),
        kind => declares(kind).map(|member| (member, kind.span())),
    }).collect();
    let taken_from: Vec<(NodeId, Member)> = nodes.iter().filter_map(|node| reads(node.kind()).map(|member| (node.id(), member))).collect();
    let read = |member: &Member| -> Vec<Span> { declared.iter().filter(|(one, _)| member.may_be(one)).map(|(_, span)| *span).collect() };
    let this = |at: NodeId, member: &Member| -> Vec<Span> {
        let class = nodes.ancestors(at).find_map(|node| match node.kind() { AstKind::Class(class) => Some(class), _ => None });
        let declares = |class: &&oxc_ast::ast::Class| class.body.body.iter().any(|one| one.property_key().is_some_and(|key| *member != Member::Any && of_key(key) == *member));
        let from = class.filter(|class| !declares(class)).and_then(|class| class.heritage.as_ref());
        read(member).into_iter().chain(from.map(|from| from.expression.span())).collect()
    };
    let span_lines = |span: Span| [lines.at(span.start), lines.at(span.end.saturating_sub(1))];
    let mut uses: Vec<([u32; 2], Vec<Span>, Option<Local>)> = Vec::new();
    for node in nodes.iter() {
        let mut called = None;
        let held = match node.kind() {
            AstKind::IdentifierReference(it) => {
                let Some(symbol) = it.reference_id.get().and_then(|id| scoping.get_reference(id).symbol_id()) else {
                    // `arguments` is every parameter of the function it is read in.
                    let Some(function) = nodes.ancestors(node.id()).find(|one| it.name == "arguments" && matches!(one.kind(), AstKind::Function(_))) else { continue };
                    uses.push((span_lines(it.span), Vec::new(), Some(Local::Given(function.id()))));
                    continue;
                };
                called = Some(parameter_of(&semantic, symbol).map_or(Local::Named(symbol), Local::Given));
                given(&semantic, symbol).into_iter().map(|one| nodes.get_node(one).span()).collect()
            }
            AstKind::ThisExpression(_) | AstKind::Super(_) => match nodes.parent_node(node.id()).kind() {
                AstKind::PrivateFieldExpression(_) | AstKind::StaticMemberExpression(_) | AstKind::JSXMemberExpression(_) => continue,
                _ => this(node.id(), &Member::Any),
            },
            kind => {
                let Some(member) = reads(kind) else { continue };
                let own = match kind {
                    AstKind::StaticMemberExpression(it) => matches!(it.object, Expression::ThisExpression(_) | Expression::Super(_)),
                    AstKind::JSXMemberExpression(it) => matches!(it.object, JSXMemberExpressionObject::ThisExpression(_)),
                    _ => false,
                };
                if own { this(node.id(), &member) } else { read(&member) }
            }
        };
        // A read is written on each line from the object to the name, and what is destructured names its object last.
        let destructured = matches!(node.kind(), AstKind::BindingProperty(_) | AstKind::AssignmentTargetPropertyIdentifier(_) | AstKind::AssignmentTargetPropertyProperty(_));
        let at = nodes.ancestors(node.id()).take_while(|one| destructured && !matches!(one.kind(), AstKind::Function(_) | AstKind::ArrowFunctionExpression(_)))
            .find(|one| matches!(one.kind(), AstKind::VariableDeclarator(_) | AstKind::AssignmentExpression(_))).unwrap_or(node);
        uses.push((span_lines(at.span()), held, called));
    }
    let mut taken = HashSet::new();
    let mut asked = HashSet::new();
    let mut out = false;
    let mut found: Vec<[u32; 2]> = Vec::new();
    let mut take = |found: &mut Vec<[u32; 2]>, spans: &[Span], called: Option<Local>| {
        let given = match called.filter(|one| asked.insert(*one)) {
            Some(Local::Given(function)) => handed(&semantic, &taken_from, function),
            Some(Local::Named(symbol)) if !out && untraced(&semantic, symbol) => {
                out = true;
                handed_out(&semantic)
            }
            _ => Vec::new(),
        };
        found.extend(spans.iter().chain(&given).filter(|span| taken.insert(**span)).map(|span| span_lines(*span)));
    };
    uses.iter().filter(|([from, to], ..)| (*from..=*to).any(&wrote)).for_each(|(_, spans, called)| take(&mut found, spans, *called));
    let mut next = 0;
    while let Some(&[first, last]) = found.get(next) {
        uses.iter().filter(|([from, _], ..)| (first..=last).contains(from)).for_each(|(_, spans, called)| take(&mut found, spans, *called));
        next += 1;
    }
    Some(found)
}

#[cfg(test)]
#[path = "module_references_tests.rs"]
mod tests;
