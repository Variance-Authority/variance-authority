//! Which functions of one module a test can reach: one the module exports, and
//! one named, or written inline, in a function a test reaches or in an export's
//! own text. A function only other module-level code names, or only functions
//! nothing reaches name, is not reached: its return shows a test nothing. One
//! walk over the module's functions and the references to their names.

// compass: variance-authority.reach

use std::collections::{HashMap, HashSet};

use oxc_ast::AstKind;
use oxc_semantic::{AstNodes, NodeId, Scoping};
use oxc_syntax::symbol::SymbolId;

use super::{exported_function, function_span, function_symbols};

/// The start of every function a test can reach.
pub(super) fn reached(nodes: &AstNodes, scoping: &Scoping, exported: &HashSet<SymbolId>) -> HashSet<u32> {
    // The function around a node, or `None` at module level, where an export's own text counts as reached.
    let around = |id: NodeId| -> Result<NodeId, bool> {
        match nodes.ancestors(id).find(|node| function_span(node.kind()).is_some() || is_export(node.kind())) {
            Some(node) if function_span(node.kind()).is_some() => Ok(node.id()),
            found => Err(found.is_some()),
        }
    };
    let mut named_in: HashMap<NodeId, Vec<NodeId>> = HashMap::new();
    let mut queue = Vec::new();
    for node in nodes.iter().filter(|node| function_span(node.kind()).is_some()) {
        let id = node.id();
        let symbols = function_symbols(nodes, id);
        let mut places: Vec<NodeId> = symbols.iter().flat_map(|symbol| scoping.get_resolved_references(*symbol)).map(|reference| reference.node_id()).collect();
        // A function with no name is reached through the place it is written.
        if symbols.is_empty() {
            places.push(id);
        }
        let mut root = exported_function(nodes, id, exported);
        for place in places {
            match around(place) {
                Ok(from) => named_in.entry(from).or_default().push(id),
                Err(exported) => root |= exported,
            }
        }
        if root {
            queue.push(id);
        }
    }
    let mut seen: HashSet<NodeId> = queue.iter().copied().collect();
    while let Some(id) = queue.pop() {
        for next in named_in.get(&id).into_iter().flatten() {
            if seen.insert(*next) {
                queue.push(*next);
            }
        }
    }
    seen.into_iter().filter_map(|id| function_span(nodes.kind(id))).map(|span| span.start).collect()
}

fn is_export(kind: AstKind) -> bool {
    matches!(kind, AstKind::ExportDeclaration(_) | AstKind::ExportNamedDeclaration(_) | AstKind::ExportDefaultDeclaration(_))
}
