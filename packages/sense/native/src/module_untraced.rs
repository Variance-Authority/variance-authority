//! What a local may hold when its value comes from a place the text does not
//! say: a parameter, a call's answer, a member, a caught error, an awaited value.
//!
//! `Passing` in the `read` crate pairs an argument with the parameter that
//! takes it. Nothing is paired here: whatever the file hands out may be the
//! value, so a call it makes through a map, a hook or a framework counts too.

use oxc_ast::ast::{AssignmentTarget, JSXChild};
use oxc_ast::AstKind;
use oxc_semantic::{NodeId, Semantic, SymbolId};
use oxc_span::{GetSpan, Span};

fn within<'s, 'a>(semantic: &'s Semantic<'a>, at: NodeId) -> impl Iterator<Item = &'s oxc_semantic::AstNode<'a>> {
    let span = semantic.nodes().kind(at).span();
    semantic.nodes().iter().skip(at.index()).take_while(move |one| one.span().start < span.end)
}

fn function_of(semantic: &Semantic, at: NodeId) -> Option<NodeId> {
    semantic.nodes().ancestors(at).find(|one| matches!(one.kind(), AstKind::Function(_) | AstKind::ArrowFunctionExpression(_))).map(|one| one.id())
}

/// Where a write of a name takes its value from: the assignment it is in, however deep in its pattern.
pub(super) fn written_in(semantic: &Semantic, at: NodeId) -> NodeId {
    let nodes = semantic.nodes();
    nodes.ancestors(at)
        .take_while(|one| !matches!(one.kind(), AstKind::Function(_) | AstKind::ArrowFunctionExpression(_)))
        .find(|one| matches!(one.kind(), AstKind::AssignmentExpression(_)))
        .map_or_else(|| nodes.parent_id(at), |one| one.id())
}

/// Every node that gives `symbol` a value: where it is declared, declared again and written.
pub(super) fn given(semantic: &Semantic, symbol: SymbolId) -> Vec<NodeId> {
    let scoping = semantic.scoping();
    let again = scoping.symbol_redeclarations(symbol).iter().map(|one| one.declaration);
    let writes = scoping.get_resolved_references(symbol).filter(|one| one.is_write()).map(|one| written_in(semantic, one.node_id()));
    std::iter::once(scoping.symbol_declaration(symbol)).chain(again).chain(writes).collect()
}

/// Whether `symbol` is a parameter, or a local of a function, a block or a catch, whose value the text does not say.
pub(super) fn untraced(semantic: &Semantic, symbol: SymbolId) -> bool {
    let (nodes, scoping) = (semantic.nodes(), semantic.scoping());
    if scoping.symbol_scope_id(symbol) == scoping.root_scope_id() {
        return false;
    }
    given(semantic, symbol).into_iter().any(|at| match nodes.kind(at) {
        AstKind::CatchParameter(_) | AstKind::FormalParameter(_) | AstKind::FormalParameterRest(_) | AstKind::FormalParameters(_) => true,
        AstKind::VariableDeclarator(_) | AstKind::AssignmentExpression(_) => {
            let looped = matches!(nodes.parent_kind(nodes.parent_id(at)), AstKind::ForOfStatement(_));
            let function = function_of(semantic, at);
            looped || within(semantic, at).any(|one| {
                let read = matches!(
                    one.kind(),
                    AstKind::CallExpression(_) | AstKind::NewExpression(_) | AstKind::TaggedTemplateExpression(_) | AstKind::AwaitExpression(_) | AstKind::YieldExpression(_)
                        | AstKind::StaticMemberExpression(_) | AstKind::ComputedMemberExpression(_) | AstKind::PrivateFieldExpression(_)
                );
                read && function_of(semantic, one.id()) == function
            })
        }
        _ => false,
    })
}

/// Everything the text puts where a value it does not trace may come from: what it passes to a call or an element
/// or calls a member of, stores in a member, loops over or throws.
pub(super) fn handed_out(semantic: &Semantic) -> Vec<Span> {
    semantic.nodes().iter().flat_map(|node| match node.kind() {
        AstKind::CallExpression(it) => {
            let on = it.callee.get_inner_expression().as_member_expression().map(|one| one.object().span());
            it.arguments.iter().map(GetSpan::span).chain(on).collect()
        }
        AstKind::NewExpression(it) => it.arguments.iter().map(GetSpan::span).collect(),
        AstKind::TaggedTemplateExpression(it) => vec![it.quasi.span],
        AstKind::JSXElement(it) => it.children.iter().filter(|one| matches!(one, JSXChild::Element(_))).map(GetSpan::span).collect(),
        AstKind::JSXAttribute(it) => vec![it.span],
        AstKind::JSXSpreadAttribute(it) => vec![it.span],
        AstKind::JSXExpressionContainer(it) => vec![it.span],
        AstKind::AssignmentExpression(it) if !matches!(it.left, AssignmentTarget::AssignmentTargetIdentifier(_)) => vec![it.right.span()],
        AstKind::ForOfStatement(it) => vec![it.right.span()],
        AstKind::ThrowStatement(it) => vec![it.argument.span()],
        _ => Vec::new(),
    }).collect()
}
