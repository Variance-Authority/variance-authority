//! The same-file source definitions a declaration's conditions depend on.
//! Scope identity belongs to oxc. Returned initializers are source facts and
//! establish no runtime value, object immutability or execution order.

// compass: variance-authority.reach.source-scan

use std::collections::{HashSet, VecDeque};

use napi_derive::napi;
use oxc_allocator::Allocator;
use oxc_ast::{ast::*, AstKind};
use oxc_ast_visit::Visit;
use oxc_parser::Parser;
use oxc_semantic::{Scoping, SemanticBuilder};
use oxc_span::{GetSpan, SourceType};
use oxc_syntax::symbol::SymbolId;

use crate::read::Lines;

#[napi(object)]
pub struct ConditionDefinition {
    pub name: String,
    pub line: u32,
    pub end: u32,
}

#[napi(object)]
pub struct ConditionDefinitions {
    pub definitions: Vec<ConditionDefinition>,
    pub unresolved: Vec<String>,
    pub more: u32,
    pub unread: Option<String>,
}

/// Bind condition references in `first..=last` to same-file const declarations.
/// The caller supplies source only after checking its indexed locations.
/// bound: the supplied source and line range, with at most 64 followed lexical bindings
#[napi(catch_unwind)]
pub fn condition_definitions(file: String, source: String, first: u32, last: u32) -> ConditionDefinitions {
    let mut answer = ConditionDefinitions { definitions: Vec::new(), unresolved: Vec::new(), more: 0, unread: None };
    let Ok(source_type) = SourceType::from_path(&file) else {
        answer.unread = Some("condition bindings are read from JavaScript and TypeScript".to_owned());
        return answer;
    };
    let allocator = Allocator::default();
    let parsed = Parser::new(&allocator, &source, source_type).parse();
    if parsed.fatal_error || !parsed.diagnostics.is_empty() {
        answer.unread = Some("condition bindings are unavailable because the source has parse errors".to_owned());
        return answer;
    }
    let built = SemanticBuilder::new().with_build_nodes(true).build(&parsed.program);
    let semantic = &built.semantic;
    let lines = Lines::new(&source);
    let mut refs = References { scoping: semantic.scoping(), symbols: VecDeque::new(), unresolved: HashSet::new() };
    for node in semantic.nodes().iter() {
        let span = node.span();
        if lines.at(span.start) < first || lines.last(span) > last { continue; }
        match node.kind() {
            AstKind::IfStatement(it) => refs.visit_expression(&it.test),
            AstKind::ConditionalExpression(it) => refs.visit_expression(&it.test),
            AstKind::SwitchStatement(it) => refs.visit_expression(&it.discriminant),
            AstKind::SwitchCase(it) => { if let Some(test) = &it.test { refs.visit_expression(test); } }
            AstKind::WhileStatement(it) => refs.visit_expression(&it.test),
            AstKind::DoWhileStatement(it) => refs.visit_expression(&it.test),
            AstKind::ForStatement(it) => { if let Some(test) = &it.test { refs.visit_expression(test); } }
            _ => {}
        }
    }
    let mut seen = HashSet::new();
    let mut spans = HashSet::new();
    while let Some(symbol) = refs.symbols.pop_front() {
        if !seen.insert(symbol) { continue; }
        if seen.len() > 64 { answer.more += 1; continue; }
        let declaration = semantic.symbol_declaration(symbol);
        let flags = semantic.scoping().symbol_flags(symbol);
        let name = semantic.scoping().symbol_name(symbol).to_string();
        let local = lines.at(declaration.span().start) >= first && lines.last(declaration.span()) <= last;
        let AstKind::VariableDeclarator(variable) = declaration.kind() else {
            if !local { refs.unresolved.insert(name); }
            continue;
        };
        if !flags.is_const_variable() {
            refs.unresolved.insert(name);
            continue;
        }
        let Some(initializer) = &variable.init else {
            refs.unresolved.insert(name);
            continue;
        };
        // Defaults and computed keys in a destructuring pattern also read values.
        refs.visit_binding_pattern(&variable.id);
        refs.visit_expression(initializer);
        if local { continue; }
        let AstKind::VariableDeclaration(statement) = semantic.nodes().parent_kind(declaration.id()) else {
            refs.unresolved.insert(name);
            continue;
        };
        if spans.insert((statement.span.start, statement.span.end)) {
            answer.definitions.push(ConditionDefinition { name, line: lines.at(statement.span.start), end: lines.last(statement.span) });
        }
    }
    answer.definitions.sort_by(|a, b| a.line.cmp(&b.line).then_with(|| crate::order::code_unit(&a.name, &b.name)));
    answer.unresolved = refs.unresolved.into_iter().collect();
    answer.unresolved.sort_by(|a, b| crate::order::code_unit(a, b));
    answer
}

struct References<'s> {
    scoping: &'s Scoping,
    symbols: VecDeque<SymbolId>,
    unresolved: HashSet<String>,
}

impl<'a> Visit<'a> for References<'_> {
    fn visit_identifier_reference(&mut self, it: &IdentifierReference<'a>) {
        let symbol = it.reference_id.get().and_then(|id| self.scoping.get_reference(id).symbol_id());
        if let Some(symbol) = symbol { self.symbols.push_back(symbol); }
        else { self.unresolved.insert(it.name.to_string()); }
    }

    // A type annotation does not contribute a runtime condition value.
    fn visit_ts_type(&mut self, _: &TSType<'a>) {}

}

#[cfg(test)]
#[path = "condition_definitions_tests.rs"]
mod tests;
