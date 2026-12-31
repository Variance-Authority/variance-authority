//! The files an Angular component names beside itself: `templateUrl`, `styleUrl`
//! and `styleUrls` in its class's `@Component` decorator, which Angular's
//! compiler reads as part of the component.
//!
//! The decorator is the one bound to `Component` of `@angular/core`, resolved by
//! scope, so another library's `Component` names no file here. Angular resolves
//! each value from the component's own file, whether or not it opens with `./`,
//! so a request is spelled with it: a bare one would be a package's name. A
//! value that is not a constant is counted and not guessed.

use std::collections::HashSet;

use oxc_ast::ast::*;
use oxc_semantic::Scoping;
use oxc_syntax::reference::ReferenceId;

use crate::loads::{constant, imported};

/// The references to `Component` of `@angular/core`: empty in a module that imports none.
pub fn decorators(program: &Program, scoping: &Scoping) -> HashSet<ReferenceId> {
    imported(program, &["@angular/core"], "Component")
        .filter_map(|local| local.symbol_id.get())
        .flat_map(|symbol| scoping.get_resolved_reference_ids(symbol).iter().copied())
        .collect()
}

/// Each file a class's `decorators` name, as `(value, start)`, and none for one no constant spells.
pub fn component_files<'c>(class: &'c Class, decorators: &HashSet<ReferenceId>) -> Vec<Option<(&'c str, u32)>> {
    let mut files = Vec::new();
    for decorator in &class.decorators {
        let Expression::CallExpression(call) = &decorator.expression else { continue };
        let Expression::Identifier(callee) = &call.callee else { continue };
        if !callee.reference_id.get().is_some_and(|id| decorators.contains(&id)) {
            continue;
        }
        let Some(Expression::ObjectExpression(options)) = call.arguments.first().and_then(Argument::as_expression).map(Expression::get_inner_expression) else { continue };
        for property in &options.properties {
            let ObjectPropertyKind::ObjectProperty(property) = property else { continue };
            let value = property.value.get_inner_expression();
            match property.key.static_name().as_ref().and_then(|name| name.as_str()) {
                Some("templateUrl" | "styleUrl") => files.push(written(value)),
                Some("styleUrls") => match value {
                    Expression::ArrayExpression(array) => files.extend(array.elements.iter().map(|element| element.as_expression().and_then(written))),
                    _ => files.push(None),
                },
                _ => {}
            }
        }
    }
    files
}

fn written<'c>(expression: &'c Expression) -> Option<(&'c str, u32)> {
    let expression = expression.get_inner_expression();
    Some((constant(expression)?, oxc_span::GetSpan::span(expression).start))
}

/// A value as a request from the component's own file.
pub fn beside(value: &str) -> String {
    if value.starts_with("./") || value.starts_with("../") || value.starts_with('/') { value.to_owned() } else { format!("./{value}") }
}

#[cfg(test)]
#[path = "component_files_tests.rs"]
mod tests;
