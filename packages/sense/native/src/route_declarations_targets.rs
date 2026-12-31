//! What a module holds that a route table takes from it: the strings of its
//! constants, and which of its declarations are components.
//!
//! A component is one of three shapes: a function or a class; a name of one in
//! the same module; a call whose first argument is one that draws, such as
//! `memo(Page)`. A call that loads a module, a part of a value, and a name of an
//! import are none of them: what they render is written in another file.

// compass: variance-authority.reach.source-scan

use std::collections::{HashMap, HashSet};

use oxc_ast::{ast::*, AstKind};
use oxc_ast_visit::{walk, Visit};
use oxc_semantic::ScopeFlags;

use super::{closed, declared_at, with_semantic, Bound, Module, DEEPEST};
use crate::loads::constant;

/// What a constant is written as, as far as a path can be in it.
pub(super) enum Value {
    Text(String),
    Members(HashMap<String, Value>),
    Other,
}

impl Value {
    /// An object counts only when it names every member and takes nothing in from elsewhere.
    pub(super) fn of(value: &Expression) -> Self {
        let value = value.get_inner_expression();
        if let Some(text) = constant(value) {
            return Self::Text(text.to_owned());
        }
        let Expression::ObjectExpression(object) = value else { return Self::Other };
        if !closed(object) {
            return Self::Other;
        }
        let member = |each: &ObjectPropertyKind| match each {
            ObjectPropertyKind::ObjectProperty(it) => Some((it.key.static_name()?.as_str()?.to_owned(), Self::of(&it.value))),
            ObjectPropertyKind::SpreadProperty(_) => None,
        };
        Self::Members(object.properties.iter().filter_map(member).collect())
    }

    /// The string `members` lead to.
    pub(super) fn at(&self, members: &[String]) -> Option<String> {
        match (self, members) {
            (Self::Text(text), []) => Some(text.clone()),
            (Self::Members(held), [first, rest @ ..]) => held.get(first)?.at(rest),
            _ => None,
        }
    }
}

/// What a route table can take from a module, by the names it has there.
pub(crate) struct Target {
    constants: HashMap<String, Value>,
    /// `default` is an export of that name written as an expression.
    components: HashSet<String>,
}

impl Target {
    /// The string `members` lead to in the top-level constant `name`.
    pub(crate) fn string(&self, name: &str, members: &[String]) -> Option<String> {
        self.constants.get(name)?.at(members)
    }

    pub(crate) fn holds_component(&self, name: &str) -> bool {
        self.components.contains(name)
    }
}

/// What `source`, the text of `file`, holds for a route table.
pub(crate) fn target(file: &str, source: &str) -> Result<Target, String> {
    with_semantic(file, source, &[], |module| {
        let scoping = module.semantic.scoping();
        let mut into = Target { constants: HashMap::new(), components: HashSet::new() };
        for symbol in scoping.iter_bindings_in(scoping.root_scope_id()) {
            let name = scoping.symbol_name(symbol);
            let component = match declared_at(module.semantic, symbol) {
                Some(Bound::Constant(init)) => {
                    into.constants.insert(name.to_owned(), Value::of(init));
                    module.written(init, false, 0)
                }
                Some(Bound::Declared(kind)) => Holds::of(kind).component(false),
                _ => false,
            };
            if component {
                into.components.insert(name.to_owned());
            }
        }
        for statement in &module.semantic.nodes().program().body {
            let Statement::ExportDefaultDeclaration(it) = statement else { continue };
            let component = match &it.declaration {
                ExportDefaultDeclarationKind::FunctionDeclaration(it) => Holds::of(AstKind::Function(it)).component(false),
                ExportDefaultDeclarationKind::ClassDeclaration(it) => Holds::of(AstKind::Class(it)).component(false),
                other => other.as_expression().is_some_and(|value| module.written(value, false, 0)),
            };
            if component {
                into.components.insert("default".to_owned());
            }
        }
        into
    })
}

/// What a function or a class has in it.
#[derive(Default)]
struct Holds {
    draws: bool,
    loads: bool,
}

impl Holds {
    fn of(kind: AstKind) -> Self {
        let mut holds = Self::default();
        match kind {
            AstKind::Function(it) => holds.visit_function(it, ScopeFlags::Function),
            AstKind::Class(it) => holds.visit_class(it),
            _ => {}
        }
        holds
    }

    fn within(value: &Expression) -> Self {
        let mut holds = Self::default();
        holds.visit_expression(value);
        holds
    }

    /// Whether the function is a component. One that only loads a module is a
    /// loader; one a call is given may be any callback unless it draws.
    fn component(&self, given: bool) -> bool {
        if given { self.draws && !self.loads } else { self.draws || !self.loads }
    }
}

impl<'a> Visit<'a> for Holds {
    fn visit_jsx_element(&mut self, it: &JSXElement<'a>) {
        self.draws = true;
        walk::walk_jsx_element(self, it);
    }

    fn visit_jsx_fragment(&mut self, it: &JSXFragment<'a>) {
        self.draws = true;
        walk::walk_jsx_fragment(self, it);
    }

    fn visit_import_expression(&mut self, it: &ImportExpression<'a>) {
        self.loads = true;
        walk::walk_import_expression(self, it);
    }
}

impl<'e, 'a> Module<'e, 'a> {
    /// Whether `value` is a component written in this module; `given` is
    /// whether a call is handed it.
    pub(super) fn written(&self, value: &'e Expression<'a>, given: bool, depth: u32) -> bool {
        let value = value.get_inner_expression();
        match value {
            _ if depth == DEEPEST => false,
            Expression::ArrowFunctionExpression(_) | Expression::FunctionExpression(_) | Expression::ClassExpression(_) => Holds::within(value).component(given),
            Expression::Identifier(it) => match self.bound(it) {
                Some(Bound::Constant(init)) => self.written(init, given, depth + 1),
                Some(Bound::Declared(kind)) => Holds::of(kind).component(given),
                _ => false,
            },
            Expression::CallExpression(call) => {
                let first = call.arguments.first().and_then(Argument::as_expression);
                !Holds::within(value).loads && first.is_some_and(|first| self.written(first, true, depth + 1))
            }
            _ => false,
        }
    }
}
