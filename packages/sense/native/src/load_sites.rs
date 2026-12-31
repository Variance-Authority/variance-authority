//! What one module runs as it is loaded: each call, construction or `extends`
//! that stands where loading the module evaluates it, by the name written
//! there and its line. `variance coverage --at-load` asks it of the modules
//! the record says ran, never of the index, and joins each to the test files
//! that entered its region before their first test.
//!
//! Loading a module evaluates its top level, and of a class its `extends`, its
//! static fields and blocks, its decorators and its computed keys. A
//! function's body, an instance field's value and a method wait for a call.
//! Two kinds of function the text cannot place: one handed to a call that
//! loading makes, at any depth of the literals handed to it, and one called
//! where it is written. What stands in one is answered, under the address of
//! its own region, and the record says whether that region ran at load.
//!
//! A site is answered when what it names is written here or imported: the root
//! of its name is an import, a function or a class of this module, or a value
//! one of those made. A global's own call, `Object.freeze` or `new Map()`, is
//! code of the runtime, which no record holds. Of a chain, `z.object({}).strict()`,
//! the first call is the one named. A function handed over by its name,
//! `names.map(toRow)`, is not named: only the call it is handed to is written.

// compass: variance-authority.reach

use napi_derive::napi;
use oxc_ast::ast::*;
use oxc_ast::AstKind;
use oxc_ast_visit::{walk, Visit};
use oxc_semantic::{AstNodes, Scoping};
use oxc_span::GetSpan;
use oxc_syntax::scope::ScopeFlags;
use oxc_syntax::symbol::{SymbolFlags, SymbolId};
use variance_sense_instrument::native::{symbol_of, LeftOut};

use crate::block_owner::innermost_block;
use crate::module_shape::Lines;
use crate::region_effects::{addresses, global_of, parsed};

/// One use that loading its module evaluates.
#[napi(object)]
#[derive(Debug, PartialEq, Eq)]
pub struct LoadSite {
    /// `name\0path\0n` of the innermost region around it: the address the record carries that region by.
    pub address: String,
    /// The name used, as it is written: `freezeClockAt`, `z.object`; `(function)` for a function called where it is written.
    pub name: String,
    /// The line it starts on, from 1.
    pub line: u32,
    /// `call`, `new` or `extends`.
    pub kind: String,
    /// The specifier the name is imported by, or that made the value it is a member of; none for this module's own.
    pub from: Option<String>,
}

/// Each use `source` evaluates as it loads, in the order it is written; `null` when it does not parse.
/// bound: the uses of the one file the caller names
#[napi(js_name = "loadSites", catch_unwind)]
pub fn load_sites(source: String, file: String) -> Option<Vec<LoadSite>> {
    sites_of(&source, &file)
}

pub(crate) fn sites_of(source: &str, file: &str) -> Option<Vec<LoadSite>> {
    parsed(source, file, |blocks, program, semantic, at16| {
        let mut visit = Loading {
            scoping: semantic.scoping(), nodes: semantic.nodes(), left: LeftOut::read(program), deferred: false, handing: false, found: Vec::new(),
        };
        visit.visit_program(program);
        visit.found.sort_by_key(|one| one.at);
        let (addresses, lines) = (addresses(blocks), Lines::new(source));
        visit
            .found
            .into_iter()
            .filter_map(|Found { at, name, kind, from }| {
                let address = addresses.get(innermost_block(blocks, at16(at))? as usize)?.clone();
                Some(LoadSite { address, name, line: lines.at(at), kind: kind.to_owned(), from })
            })
            .collect()
    })
}

struct Found {
    at: u32,
    name: String,
    kind: &'static str,
    from: Option<String>,
}

/// Where the code a name leads to is written.
enum Origin {
    Here,
    Imported(String),
}

struct Loading<'s, 'a> {
    scoping: &'s Scoping,
    nodes: &'s AstNodes<'a>,
    /// What an author's comment leaves out has no region a record could hold.
    left: LeftOut,
    /// Inside code that waits for a call of its own.
    deferred: bool,
    /// Inside what a call is handed, outside any function handed with it.
    handing: bool,
    found: Vec<Found>,
}

/// The specifier `require('<specifier>')` names.
fn required(scoping: &Scoping, call: &CallExpression) -> Option<String> {
    match (global_of(scoping, &call.callee)?, call.arguments.first()?) {
        ("require", Argument::StringLiteral(it)) => it.value.as_str().map(str::to_owned),
        _ => None,
    }
}

/// The name `expression` writes, as far as it is one: `a.b.c`, and `a` of `a[key]`.
fn written(expression: &Expression) -> Option<String> {
    match expression.get_inner_expression() {
        Expression::Identifier(it) => Some(it.name.to_string()),
        Expression::StaticMemberExpression(it) => match it.object.get_inner_expression() {
            Expression::ComputedMemberExpression(_) => written(&it.object),
            object => written(object).map(|object| format!("{object}.{}", it.property.name)),
        },
        Expression::ComputedMemberExpression(it) => written(&it.object),
        Expression::PrivateFieldExpression(it) => written(&it.object),
        Expression::CallExpression(it) => match it.arguments.first() {
            Some(Argument::StringLiteral(specifier)) if it.callee.is_specific_id("require") => specifier.value.as_str().map(|specifier| format!("require('{specifier}')")),
            _ => None,
        },
        _ => None,
    }
}

impl Loading<'_, '_> {
    /// Where the code behind `expression` is written, when its root is a name this module binds; `None` for a
    /// global, a literal of data, or a name whose value the text does not tell.
    fn origin(&self, expression: &Expression, seen: &mut Vec<SymbolId>) -> Option<Origin> {
        match expression.get_inner_expression() {
            Expression::Identifier(it) => self.bound(symbol_of(self.scoping, it)?, seen),
            Expression::CallExpression(it) => match required(self.scoping, it) {
                Some(from) => Some(Origin::Imported(from)),
                None => self.origin(&it.callee, seen),
            },
            Expression::NewExpression(it) => self.origin(&it.callee, seen),
            Expression::AwaitExpression(it) => self.origin(&it.argument, seen),
            Expression::ArrowFunctionExpression(_) | Expression::FunctionExpression(_) | Expression::ClassExpression(_) | Expression::ObjectExpression(_) => Some(Origin::Here),
            inner => self.origin(inner.as_member_expression()?.object(), seen),
        }
    }

    fn bound(&self, symbol: SymbolId, seen: &mut Vec<SymbolId>) -> Option<Origin> {
        // A name initialised through itself leads nowhere.
        if seen.contains(&symbol) {
            return None;
        }
        seen.push(symbol);
        let declared = self.scoping.symbol_declaration(symbol);
        if self.scoping.symbol_flags(symbol).contains(SymbolFlags::Import) {
            return self.nodes.ancestor_kinds(declared).find_map(|kind| match kind {
                AstKind::ImportDeclaration(it) => it.source.value.as_str().map(|from| Origin::Imported(from.to_owned())),
                _ => None,
            });
        }
        match self.nodes.kind(declared) {
            AstKind::Function(_) | AstKind::Class(_) => Some(Origin::Here),
            AstKind::VariableDeclarator(it) => self.origin(it.init.as_ref()?, seen),
            _ => None,
        }
    }

    fn site(&mut self, callee: &Expression, at: u32, kind: &'static str) {
        if self.deferred || self.left.holds(at) {
            return;
        }
        let (name, origin) = match callee.get_inner_expression() {
            Expression::FunctionExpression(_) | Expression::ArrowFunctionExpression(_) => ("(function)".to_owned(), Some(Origin::Here)),
            Expression::ClassExpression(_) => ("(class)".to_owned(), Some(Origin::Here)),
            inner => match written(inner) {
                Some(name) => (name, self.origin(inner, &mut Vec::new())),
                None => return,
            },
        };
        let Some(origin) = origin else { return };
        let from = match origin {
            Origin::Here => None,
            Origin::Imported(from) => Some(from),
        };
        self.found.push(Found { at, name, kind, from });
    }

    /// What a call is handed: a function in it may be called before the module is loaded.
    fn handed<'a>(&mut self, arguments: &oxc_allocator::Vec<'a, Argument<'a>>)
    where
        Self: Visit<'a>,
    {
        let handing = std::mem::replace(&mut self.handing, true);
        self.visit_arguments(arguments);
        self.handing = handing;
    }

    /// The callee, whose body runs with the call when it is a function written there.
    fn called<'a>(&mut self, callee: &Expression<'a>)
    where
        Self: Visit<'a>,
    {
        let here = matches!(callee.get_inner_expression(), Expression::FunctionExpression(_) | Expression::ArrowFunctionExpression(_));
        let handing = std::mem::replace(&mut self.handing, here);
        self.visit_expression(callee);
        self.handing = handing;
    }

    /// A function's own code: it waits for a call unless one is at hand.
    fn body(&mut self, waits: bool, walk: impl FnOnce(&mut Self)) {
        let (deferred, handing) = (self.deferred, self.handing);
        self.deferred = deferred || waits || !handing;
        self.handing = false;
        walk(self);
        (self.deferred, self.handing) = (deferred, handing);
    }
}

impl<'a> Visit<'a> for Loading<'_, 'a> {
    fn visit_function(&mut self, it: &Function<'a>, flags: ScopeFlags) {
        self.body(it.generator, |this| walk::walk_function(this, it, flags));
    }

    fn visit_arrow_function_expression(&mut self, it: &ArrowFunctionExpression<'a>) {
        self.body(false, |this| walk::walk_arrow_function_expression(this, it));
    }

    fn visit_class(&mut self, it: &Class<'a>) {
        if it.declare {
            return;
        }
        if let Some(heritage) = &it.heritage {
            self.site(&heritage.expression, heritage.expression.span().start, "extends");
        }
        let handing = std::mem::take(&mut self.handing);
        walk::walk_class(self, it);
        self.handing = handing;
    }

    fn visit_decorator(&mut self, it: &Decorator<'a>) {
        if !matches!(it.expression.get_inner_expression(), Expression::CallExpression(_)) {
            self.site(&it.expression, it.expression.span().start, "call");
        }
        walk::walk_decorator(self, it);
    }

    fn visit_property_definition(&mut self, it: &PropertyDefinition<'a>) {
        self.visit_decorators(&it.decorators);
        self.visit_property_key(&it.key);
        self.field(it.r#static, it.value.as_ref());
    }

    fn visit_accessor_property(&mut self, it: &AccessorProperty<'a>) {
        self.visit_decorators(&it.decorators);
        self.visit_property_key(&it.key);
        self.field(it.r#static, it.value.as_ref());
    }

    fn visit_call_expression(&mut self, it: &CallExpression<'a>) {
        if required(self.scoping, it).is_none() {
            self.site(&it.callee, it.span.start, "call");
        }
        self.called(&it.callee);
        self.handed(&it.arguments);
    }

    fn visit_new_expression(&mut self, it: &NewExpression<'a>) {
        self.site(&it.callee, it.span.start, "new");
        self.called(&it.callee);
        self.handed(&it.arguments);
    }

    fn visit_tagged_template_expression(&mut self, it: &TaggedTemplateExpression<'a>) {
        self.site(&it.tag, it.span.start, "call");
        self.called(&it.tag);
        let handing = std::mem::replace(&mut self.handing, true);
        self.visit_template_literal(&it.quasi);
        self.handing = handing;
    }
}

impl<'a> Loading<'_, 'a> {
    /// A field's value: a static one is made with the class, an instance's with each instance.
    fn field(&mut self, made_with_class: bool, value: Option<&Expression<'a>>) {
        let Some(value) = value else { return };
        let deferred = self.deferred;
        self.deferred = deferred || !made_with_class;
        self.visit_expression(value);
        self.deferred = deferred;
    }
}

#[cfg(test)]
#[path = "load_sites_tests.rs"]
mod tests;
