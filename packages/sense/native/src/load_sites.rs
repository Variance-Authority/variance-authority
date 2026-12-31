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
use oxc_semantic::Semantic;
use oxc_span::GetSpan;
use oxc_syntax::scope::ScopeFlags;
use oxc_syntax::symbol::SymbolId;
use variance_sense_instrument::native::{symbol_of, Block, Kind, LeftOut};

use crate::block_owner::innermost_block;
use crate::loads::{constant, Requires};
use crate::module_shape::Lines;
use crate::passed_over::visits_of_what_may_be_passed_over;
use crate::region_effects::{addresses, parsed};
use crate::route_declarations::{declared_at, Bound};

/// One use that loading its module evaluates.
#[napi(object)]
#[derive(Debug, PartialEq, Eq)]
pub struct LoadSite {
    /// `name\0path\0n` of each region around it, the innermost first, up to its function or the module: the
    /// addresses a record carries them by. A record that cuts functions alone holds only the last.
    pub regions: Vec<String>,
    /// The name used, as it is written: `freezeClockAt`, `z.object`; `(function)` for a function called where it is written.
    pub name: String,
    /// The line it starts on, from 1.
    pub line: u32,
    /// `call`, `new` or `extends`.
    pub kind: String,
    /// The specifier the name is imported by, or that made the value it is a member of; none for this module's own.
    pub from: Option<String>,
    /// It stands where the code around it may pass over it and no region tells: an operand, a branch, a default, a
    /// later `case` test, what a loop runs between its rounds, or a `try` block.
    pub conditional: bool,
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
            semantic, requires: Requires::of(program, semantic.scoping()), left: LeftOut::read(program),
            deferred: false, handing: false, conditional: false, found: Vec::new(),
        };
        visit.visit_program(program);
        visit.found.sort_by_key(|one| one.at);
        let (addresses, lines) = (addresses(blocks), Lines::new(source));
        visit
            .found
            .into_iter()
            .filter_map(|Found { at, name, kind, from, conditional }| {
                let innermost = innermost_block(blocks, at16(at))?;
                let regions = around(blocks, innermost).filter_map(|region| addresses.get(region as usize).cloned()).collect();
                Some(LoadSite { regions, conditional, name, line: lines.at(at), kind: kind.to_owned(), from })
            })
            .collect()
    })
}

/// `region` and each region around it, up to its function or the module.
fn around(blocks: &[Block], region: u32) -> impl Iterator<Item = u32> + '_ {
    std::iter::successors(Some(region), |&at| match blocks[at as usize].kind {
        Kind::Function => None,
        _ => blocks[at as usize].owner,
    })
}

struct Found {
    at: u32,
    name: String,
    kind: &'static str,
    from: Option<String>,
    conditional: bool,
}

/// Where the code a name leads to is written.
enum Origin {
    Here,
    Imported(String),
}

struct Loading<'s, 'a> {
    semantic: &'s Semantic<'a>,
    requires: Requires,
    /// What an author's comment leaves out has no region a record could hold.
    left: LeftOut,
    /// Inside code that waits for a call of its own.
    deferred: bool,
    /// Inside what a call is handed, outside any function handed with it.
    handing: bool,
    /// Inside what the code around it may pass over.
    conditional: bool,
    found: Vec<Found>,
}

/// Whether a call or a member is passed over when what it is made on is nullish: `a?.b()`, `a?.()`.
fn passed_over(expression: &Expression) -> bool {
    match expression.get_inner_expression() {
        Expression::CallExpression(it) => it.optional || passed_over(&it.callee),
        inner => inner.as_member_expression().is_some_and(|it| it.optional() || passed_over(it.object())),
    }
}

impl Loading<'_, '_> {
    /// The specifier of the module `call` loads.
    fn required<'e>(&self, call: &'e CallExpression) -> Option<&'e str> {
        self.requires.load(&call.callee)?;
        constant(call.arguments.first()?.as_expression()?)
    }

    /// The name `expression` writes, as far as it is one: `a.b.c`, and `a` of `a[key]`.
    fn written(&self, expression: &Expression) -> Option<String> {
        match expression.get_inner_expression() {
            Expression::Identifier(it) => Some(it.name.to_string()),
            Expression::StaticMemberExpression(it) => match it.object.get_inner_expression() {
                Expression::ComputedMemberExpression(_) => self.written(&it.object),
                object => self.written(object).map(|object| format!("{object}.{}", it.property.name)),
            },
            Expression::ComputedMemberExpression(it) => self.written(&it.object),
            Expression::PrivateFieldExpression(it) => self.written(&it.object),
            Expression::CallExpression(it) => self.required(it).map(|specifier| format!("require('{specifier}')")),
            Expression::AwaitExpression(it) => self.written(&it.argument),
            Expression::ImportExpression(it) => constant(&it.source).map(|specifier| format!("import('{specifier}')")),
            _ => None,
        }
    }

    /// Visits what the expression around it may pass over.
    fn guarded(&mut self, walk: impl FnOnce(&mut Self)) {
        let conditional = std::mem::replace(&mut self.conditional, true);
        walk(self);
        self.conditional = conditional;
    }

    /// Where the code behind `expression` is written, when its root is a name this module binds; `None` for a
    /// global, a literal of data, or a name whose value the text does not tell.
    fn origin(&self, expression: &Expression, seen: &mut Vec<SymbolId>) -> Option<Origin> {
        match expression.get_inner_expression() {
            Expression::Identifier(it) => self.bound(symbol_of(self.semantic.scoping(), it)?, seen),
            Expression::CallExpression(it) => match self.required(it) {
                Some(from) => Some(Origin::Imported(from.to_owned())),
                None => self.origin(&it.callee, seen),
            },
            Expression::ImportExpression(it) => constant(&it.source).map(|from| Origin::Imported(from.to_owned())),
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
        match declared_at(self.semantic, symbol) {
            Some(Bound::Import { specifier, .. }) => Some(Origin::Imported(specifier.to_owned())),
            Some(Bound::Declared(_)) => Some(Origin::Here),
            Some(Bound::Constant(init)) => self.origin(init, seen),
            // A part of a value, or a `let` nothing assigns again, holds what it was made with.
            Some(Bound::Variable) => match self.semantic.symbol_declaration(symbol).kind() {
                AstKind::VariableDeclarator(it) if !self.semantic.scoping().symbol_is_mutated(symbol) => self.origin(it.init.as_ref()?, seen),
                _ => None,
            },
            None => match self.semantic.symbol_declaration(symbol).kind() {
                AstKind::TSImportEqualsDeclaration(it) => match &it.module_reference {
                    TSModuleReference::ExternalModuleReference(it) => it.expression.value.as_str().map(|from| Origin::Imported(from.to_owned())),
                    _ => None,
                },
                _ => None,
            },
        }
    }

    fn site(&mut self, callee: &Expression, at: u32, kind: &'static str) {
        if self.deferred || self.left.holds(at) {
            return;
        }
        let (name, origin) = match callee.get_inner_expression() {
            Expression::FunctionExpression(_) | Expression::ArrowFunctionExpression(_) => ("(function)".to_owned(), Some(Origin::Here)),
            Expression::ClassExpression(_) => ("(class)".to_owned(), Some(Origin::Here)),
            inner => match self.written(inner) {
                Some(name) => (name, self.origin(inner, &mut Vec::new())),
                None => return,
            },
        };
        let Some(origin) = origin else { return };
        let from = match origin {
            Origin::Here => None,
            Origin::Imported(from) => Some(from),
        };
        self.found.push(Found { at, name, kind, from, conditional: self.conditional });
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
    fn body(&mut self, walk: impl FnOnce(&mut Self)) {
        let (deferred, handing, conditional) = (self.deferred, self.handing, self.conditional);
        self.deferred = deferred || !handing;
        // Its own region says whether it was called.
        (self.handing, self.conditional) = (false, false);
        walk(self);
        (self.deferred, self.handing, self.conditional) = (deferred, handing, conditional);
    }
}

impl<'a> Visit<'a> for Loading<'_, 'a> {
    fn visit_function(&mut self, it: &Function<'a>, flags: ScopeFlags) {
        self.body(|this| walk::walk_function(this, it, flags));
    }

    fn visit_arrow_function_expression(&mut self, it: &ArrowFunctionExpression<'a>) {
        self.body(|this| walk::walk_arrow_function_expression(this, it));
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
        let conditional = self.conditional;
        self.conditional = conditional || it.optional || passed_over(&it.callee);
        if self.requires.load(&it.callee).is_none() {
            self.site(&it.callee, it.span.start, "call");
        }
        self.handed(&it.arguments);
        self.conditional = conditional;
        self.called(&it.callee);
    }

    visits_of_what_may_be_passed_over!();

    fn visit_assignment_expression(&mut self, it: &AssignmentExpression<'a>) {
        self.visit_assignment_target(&it.left);
        if it.operator.is_logical() {
            self.guarded(|this| this.visit_expression(&it.right));
        } else {
            self.visit_expression(&it.right);
        }
    }

    fn visit_computed_member_expression(&mut self, it: &ComputedMemberExpression<'a>) {
        self.visit_expression(&it.object);
        if it.optional || passed_over(&it.object) {
            self.guarded(|this| this.visit_expression(&it.expression));
        } else {
            self.visit_expression(&it.expression);
        }
    }

    fn visit_switch_statement(&mut self, it: &SwitchStatement<'a>) {
        self.visit_expression(&it.discriminant);
        // The first test is always made, and a later one only when none before it matched.
        let first = it.cases.iter().position(|case| case.test.is_some());
        for (at, case) in it.cases.iter().enumerate() {
            match &case.test {
                Some(test) if first == Some(at) => self.visit_expression(test),
                Some(test) => self.guarded(|this| this.visit_expression(test)),
                None => {}
            }
            self.visit_statements(&case.consequent);
        }
    }

    fn visit_for_statement(&mut self, it: &ForStatement<'a>) {
        if let Some(init) = &it.init {
            self.visit_for_statement_init(init);
        }
        if let Some(test) = &it.test {
            self.visit_expression(test);
        }
        // The loop may end before its first round does.
        if let Some(update) = &it.update {
            self.guarded(|this| this.visit_expression(update));
        }
        self.visit_statement(&it.body);
    }

    fn visit_do_while_statement(&mut self, it: &DoWhileStatement<'a>) {
        self.visit_statement(&it.body);
        self.guarded(|this| this.visit_expression(&it.test));
    }

    fn visit_for_of_statement(&mut self, it: &ForOfStatement<'a>) {
        self.visit_expression(&it.right);
        self.guarded(|this| this.visit_for_statement_left(&it.left));
        self.visit_statement(&it.body);
    }

    fn visit_for_in_statement(&mut self, it: &ForInStatement<'a>) {
        self.visit_expression(&it.right);
        self.guarded(|this| this.visit_for_statement_left(&it.left));
        self.visit_statement(&it.body);
    }

    fn visit_try_statement(&mut self, it: &TryStatement<'a>) {
        // What throws in it ends the block, and the module still loads.
        self.guarded(|this| this.visit_block_statement(&it.block));
        if let Some(handler) = &it.handler {
            self.visit_catch_clause(handler);
        }
        if let Some(finalizer) = &it.finalizer {
            self.visit_block_statement(finalizer);
        }
    }

    fn visit_method_definition(&mut self, it: &MethodDefinition<'a>) {
        // The class is made with its parameters' decorators; the rest of the function waits for a call.
        for parameter in &it.value.params.items {
            self.visit_decorators(&parameter.decorators);
        }
        walk::walk_method_definition(self, it);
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
