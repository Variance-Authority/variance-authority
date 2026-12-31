//! What the parameters of a function may hold: what the file hands it, under
//! every name it goes by.
//!
//! `Passing` in the `read` crate pairs an argument with the parameter that
//! takes it, and declines a function it cannot pair. Here a call that may reach
//! the function is enough, so a wrapped, stored or returned one is followed.

use std::collections::HashMap;
use std::hash::Hash;

use oxc_ast::ast::{Class, Expression, JSXElementName};
use oxc_ast::AstKind;
use oxc_semantic::{NodeId, Semantic, SymbolId};
use oxc_span::{GetSpan, Span};

use super::members::{declares, reads, Member};

/// The function whose parameter `symbol` is, or nothing when it is declared another way.
pub(super) fn parameter_of(semantic: &Semantic, symbol: SymbolId) -> Option<NodeId> {
    let nodes = semantic.nodes();
    let declared = semantic.scoping().symbol_declaration(symbol);
    matches!(nodes.kind(declared), AstKind::FormalParameter(_) | AstKind::FormalParameterRest(_) | AstKind::FormalParameters(_)).then(|| {
        nodes.ancestors(declared).find(|one| matches!(one.kind(), AstKind::Function(_) | AstKind::ArrowFunctionExpression(_))).map(|one| one.id())
    })?
}

/// Where a function goes in one file. `within` marks a value that is not the function but may give it back when it is
/// called or read: what wraps it, stores it or returns it.
struct Trail<'s, 'a> {
    semantic: &'s Semantic<'a>,
    reads: &'s [(NodeId, Member)],
    names: HashMap<SymbolId, bool>,
    members: HashMap<Member, bool>,
    open: Vec<(NodeId, bool)>,
    found: Vec<Span>,
}

/// Every call and element that `function`, or a value that may hold it, is called or handed on in. `reads` are the
/// members the file reads. A member is followed by its name alone, whichever object it is read from.
pub(super) fn handed(semantic: &Semantic, reads: &[(NodeId, Member)], function: NodeId) -> Vec<Span> {
    let mut trail = Trail { semantic, reads, names: HashMap::new(), members: HashMap::new(), open: vec![(function, false)], found: Vec::new() };
    while let Some((start, within)) = trail.open.pop() {
        trail.follow(start, within);
    }
    trail.found
}

/// Whether `key` is new, or was met only as the function itself and may now hold it.
fn news<K: Hash + Eq>(met: &mut HashMap<K, bool>, key: K, within: bool) -> bool {
    let before = met.get(&key).copied();
    let fresh = before.is_none_or(|held| within && !held);
    if fresh {
        met.insert(key, within);
    }
    fresh
}

impl Trail<'_, '_> {
    fn name(&mut self, symbol: SymbolId, within: bool) {
        let scoping = self.semantic.scoping();
        if news(&mut self.names, symbol, within) {
            self.open.extend(scoping.get_resolved_references(symbol).filter(|one| one.is_read()).map(|one| (one.node_id(), within)));
        }
    }

    fn member(&mut self, declared: Member, within: bool) {
        if news(&mut self.members, declared.clone(), within) {
            self.open.extend(self.reads.iter().filter(|(_, read)| read.may_be(&declared)).map(|(at, _)| (*at, within)));
        }
    }

    /// Follows every name and member that `target`, a pattern written inside `at`, gives a value to.
    fn given(&mut self, at: NodeId, target: Span, within: bool) {
        let (nodes, scoping) = (self.semantic.nodes(), self.semantic.scoping());
        for node in nodes.iter().skip(at.index() + 1).take_while(|one| one.span().start < target.end).filter(|one| target.contains_inclusive(one.span())) {
            match node.kind() {
                AstKind::BindingIdentifier(id) => if let Some(symbol) = id.symbol_id.get() { self.name(symbol, within) },
                AstKind::IdentifierReference(id) => {
                    let written = id.reference_id.get().map(|id| scoping.get_reference(id)).filter(|one| one.is_write());
                    if let Some(symbol) = written.and_then(|one| one.symbol_id()) { self.name(symbol, within) }
                }
                kind => if let Some(member) = reads(kind) { self.member(member, within) },
            }
        }
    }

    /// Follows what a function was handed to through a member, `held.set(run)`: `held` may give it back.
    fn receiver(&mut self, at: NodeId, callee: Span) {
        let (nodes, scoping) = (self.semantic.nodes(), self.semantic.scoping());
        for node in nodes.iter().skip(at.index() + 1).take_while(|one| one.span().start < callee.end) {
            let AstKind::IdentifierReference(id) = node.kind() else { continue };
            let symbol = id.reference_id.get().and_then(|id| scoping.get_reference(id).symbol_id());
            if let Some(symbol) = symbol.filter(|symbol| !scoping.symbol_flags(*symbol).is_import()) { self.name(symbol, true) }
        }
    }

    /// Whether the value goes on out of a call of `callee` written at `at`, reached from `from`.
    fn called(&mut self, at: NodeId, callee: &Expression, from: Span, within: bool) -> bool {
        self.found.push(self.semantic.nodes().kind(at).span());
        if callee.span() == from {
            return within;
        }
        if callee.is_member_expression() {
            self.receiver(at, callee.span());
        }
        true
    }

    fn class(&mut self, class: &Class, from: Span, within: bool) -> bool {
        // What extends the class hands it arguments in `super()`.
        if class.heritage.as_ref().is_some_and(|one| one.expression.span().contains_inclusive(from)) {
            self.found.push(class.span);
        }
        if let Some(symbol) = class.id.as_ref().and_then(|id| id.symbol_id.get()) { self.name(symbol, within) }
        class.is_expression()
    }

    fn follow(&mut self, start: NodeId, mut within: bool) {
        let nodes = self.semantic.nodes();
        let mut from = nodes.kind(start).span();
        for at in std::iter::once(start).chain(nodes.ancestors(start).map(|one| one.id())) {
            let kind = nodes.kind(at);
            let inner = at != start;
            let on = match kind {
                AstKind::CallExpression(it) => {
                    let on = self.called(at, &it.callee, from, within);
                    within = true;
                    on
                }
                AstKind::NewExpression(it) => {
                    let on = self.called(at, &it.callee, from, within);
                    within = true;
                    on
                }
                AstKind::TaggedTemplateExpression(it) => {
                    let on = self.called(at, &it.tag, from, within);
                    within = true;
                    on
                }
                AstKind::JSXElement(it) => {
                    self.found.push(it.span);
                    let name = &it.opening_element.name;
                    if matches!(name, JSXElementName::MemberExpression(_)) && !name.span().contains_inclusive(from) {
                        self.receiver(at, name.span());
                    }
                    false
                }
                AstKind::Function(it) => {
                    within |= inner;
                    if let Some(symbol) = it.id.as_ref().and_then(|id| id.symbol_id.get()) { self.name(symbol, within) }
                    !it.is_declaration()
                }
                AstKind::ArrowFunctionExpression(_) => {
                    within |= inner;
                    true
                }
                AstKind::Class(it) => self.class(it, from, within),
                AstKind::VariableDeclarator(it) => {
                    self.given(at, it.id.span(), within);
                    false
                }
                AstKind::FormalParameter(it) => {
                    self.given(at, it.pattern.span(), within);
                    false
                }
                AstKind::ForOfStatement(it) => {
                    self.given(at, it.left.span(), true);
                    false
                }
                AstKind::AssignmentExpression(it) => {
                    self.given(at, it.left.span(), within);
                    true
                }
                // A constructor is called by its class.
                AstKind::MethodDefinition(it) if it.kind.is_constructor() => true,
                AstKind::StaticMemberExpression(_) | AstKind::ComputedMemberExpression(_) | AstKind::PrivateFieldExpression(_) => {
                    within |= inner;
                    true
                }
                AstKind::ExpressionStatement(_) => false,
                AstKind::IfStatement(_) | AstKind::WhileStatement(_) | AstKind::DoWhileStatement(_) | AstKind::ForStatement(_) | AstKind::ForInStatement(_) => false,
                kind => match declares(kind) {
                    Some(member) => {
                        self.member(member, within);
                        matches!(kind, AstKind::ObjectProperty(_))
                    }
                    None => true,
                },
            };
            if !on {
                break;
            }
            from = kind.span();
        }
    }
}
