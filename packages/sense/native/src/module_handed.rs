//! What the parameters of a function may hold: what the file hands it, under
//! every name it goes by.

use std::collections::HashSet;

use oxc_ast::ast::{AssignmentTarget, PropertyKey};
use oxc_ast::AstKind;
use oxc_semantic::{NodeId, Semantic, SymbolId};
use oxc_span::{GetSpan, Span};

/// The function whose parameter `symbol` is, or nothing when it is declared another way.
pub(super) fn parameter_of(semantic: &Semantic, symbol: SymbolId) -> Option<NodeId> {
    let nodes = semantic.nodes();
    let declared = semantic.scoping().symbol_declaration(symbol);
    matches!(nodes.kind(declared), AstKind::FormalParameter(_) | AstKind::FormalParameterRest(_) | AstKind::FormalParameters(_)).then(|| {
        nodes.ancestors(declared).find(|one| matches!(one.kind(), AstKind::Function(_) | AstKind::ArrowFunctionExpression(_))).map(|one| one.id())
    })?
}

/// Every call and element that `function`, or a value made from it, is called or handed on in.
///
/// The function is followed out of the expression it is written in to the name that takes it, then to each read of
/// that name, and so on. A member is followed by its name alone, whichever object it is read from.
pub(super) fn handed(semantic: &Semantic, function: NodeId) -> Vec<Span> {
    let (nodes, scoping) = (semantic.nodes(), semantic.scoping());
    let mut found = Vec::new();
    let (mut names, mut members) = (HashSet::new(), HashSet::new());
    let mut open = vec![function];
    while let Some(start) = open.pop() {
        let mut bind = |open: &mut Vec<NodeId>, symbol: Option<SymbolId>| {
            let Some(symbol) = symbol.filter(|symbol| names.insert(*symbol)) else { return };
            open.extend(scoping.get_resolved_references(symbol).filter(|one| one.is_read()).map(|one| one.node_id()));
        };
        let mut name = |open: &mut Vec<NodeId>, name: &str| {
            if members.insert(name.to_owned()) {
                open.extend(nodes.iter().filter(|one| member(one.kind()).as_deref() == Some(name)).map(|one| one.id()));
            }
        };
        let mut from = nodes.kind(start).span();
        for at in std::iter::once(start).chain(nodes.ancestors(start).map(|one| one.id())) {
            let kind = nodes.kind(at);
            match kind {
                AstKind::CallExpression(it) => {
                    found.push(it.span);
                    if it.callee.span() == from { break; }
                }
                AstKind::NewExpression(it) => {
                    found.push(it.span);
                    if it.callee.span() == from { break; }
                }
                AstKind::TaggedTemplateExpression(it) => {
                    found.push(it.span);
                    if it.tag.span() == from { break; }
                }
                AstKind::JSXOpeningElement(it) => {
                    found.push(nodes.parent_kind(at).span());
                    if it.name.span() == from { break; }
                }
                AstKind::Function(it) if it.id.is_some() => {
                    bind(&mut open, it.id.as_ref().and_then(|id| id.symbol_id.get()));
                    if it.is_declaration() { break; }
                }
                AstKind::Class(it) if it.id.is_some() => {
                    bind(&mut open, it.id.as_ref().and_then(|id| id.symbol_id.get()));
                    if it.is_declaration() { break; }
                }
                AstKind::VariableDeclarator(it) => {
                    it.id.get_binding_identifiers().iter().for_each(|id| bind(&mut open, id.symbol_id.get()));
                    break;
                }
                AstKind::AssignmentExpression(it) => match &it.left {
                    AssignmentTarget::AssignmentTargetIdentifier(id) => {
                        bind(&mut open, id.reference_id.get().and_then(|id| scoping.get_reference(id).symbol_id()));
                    }
                    left => if let Some(taken) = left.as_member_expression().and_then(|it| it.static_property_name()).and_then(|name| name.as_str().map(str::to_owned)) { name(&mut open, &taken) },
                },
                // A constructor is called by its class.
                AstKind::MethodDefinition(it) if !it.kind.is_constructor() => {
                    key(&it.key).into_iter().for_each(|key| name(&mut open, &key));
                    break;
                }
                AstKind::PropertyDefinition(it) => {
                    key(&it.key).into_iter().for_each(|key| name(&mut open, &key));
                    break;
                }
                AstKind::ObjectProperty(it) => key(&it.key).into_iter().for_each(|key| name(&mut open, &key)),
                AstKind::ExpressionStatement(_) => break,
                _ => {}
            }
            from = kind.span();
        }
    }
    found
}

fn key(key: &PropertyKey) -> Option<String> {
    key.name().and_then(|name| name.as_str().map(str::to_owned))
}

/// The member a read names.
fn member(kind: AstKind) -> Option<String> {
    match kind {
        AstKind::StaticMemberExpression(it) => Some(it.property.name.to_string()),
        AstKind::PrivateFieldExpression(it) => Some(it.field.name.to_string()),
        AstKind::JSXMemberExpression(it) => Some(it.property.name.to_string()),
        AstKind::ComputedMemberExpression(it) => it.static_property_name().and_then(|name| name.as_str().map(str::to_owned)),
        AstKind::BindingProperty(it) => key(&it.key),
        _ => None,
    }
}
