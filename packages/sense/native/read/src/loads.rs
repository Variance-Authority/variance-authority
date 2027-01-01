//! The modules a module loads by calling for them — `import()`, `require()`,
//! `module.require()` and TypeScript's `import x = require()` — and the ones it
//! names in an `import()` type, read off the tree `read_module` already holds.
//! The module record lists no `require`, gives an `import()` only as a span of
//! text, and holds no type at all.
//!
//! A load is read where the tree has one, so a comment, a string or a template's
//! text that spells one is not. A `require` is the identifier `require`, or the
//! member `module.require`, or a function Node's `createRequire` made: called
//! where it is made, or through a `const` the call is bound to, whatever its
//! name. Another object's `require` is that object's method, and
//! `require.resolve` names a file without loading it. A specifier is a
//! constant, a string or a template with no expressions, and any other is a load
//! this counts and cannot read. `import x = require('y')` is TypeScript's
//! spelling of a `require`, and its specifier is always a string.
//!
//! `import('./x').T` and `typeof import('./x')` are TypeScript's other spelling
//! of `import type`: the compiler resolves the specifier as it resolves an
//! import's, and erases it, so each is a `type` request, an edge every walk but a
//! runtime one follows. Its specifier is always a string.
//!
//! Vite's `import.meta.glob('./parts/*.ts')` imports every file its patterns
//! match, eagerly or behind an `import()` each. Which files those could be is the
//! tree's to say, so each pattern is a request of its own, marked `glob`.
//!
//! An Angular component names its template and its stylesheets in its decorator,
//! and [`component_files`](crate::component_files) says which those are.
//!
//! This holds what one walk finds and walks nothing itself: the walk in
//! [`members`](crate::members) drives it, because a name read through an
//! `import()` or a `require` needs that call's request, and one walk answers
//! both.

use std::collections::{HashMap, HashSet};

use oxc_ast::ast::*;
use oxc_ast_visit::{walk, Visit};
use oxc_semantic::Scoping;
use oxc_syntax::reference::ReferenceId;

use crate::component_files::{component_files, decorators};
use crate::depends::beside;
use crate::read::{Kind, Lines, Request};
use crate::style::is_external;

pub struct Loads<'l> {
    lines: &'l Lines,
    /// The `import()` requests, in the order the walk first met each call.
    pub dynamic: Vec<Request>,
    /// The `import()` calls whose specifier is not a constant.
    pub unread_dynamic: usize,
    pub required: Vec<Request>,
    /// The `require` calls whose specifier is not a constant.
    pub unread_required: usize,
    /// The `import()` types, in the order the walk met them.
    pub typed: Vec<Request>,
    /// The `import()` types whose specifier no text holds.
    pub unread_typed: usize,
    /// The patterns of the `import.meta.glob` calls, in the order the walk met them.
    pub globs: Vec<Request>,
    /// The `import.meta.glob` calls with a pattern or an option that is not read.
    pub unread_globs: usize,
    /// The files the module's Angular components name, in the order the walk met them.
    pub files: Vec<Request>,
    /// What those components write that this cannot read a file from, or rule one out.
    pub unread_files: usize,
    /// The references to Angular's `Component`.
    decorators: HashSet<ReferenceId>,
    /// Each `import()` met so far, by its start offset, and its index in `dynamic`.
    met: HashMap<u32, Option<u32>>,
    /// Each `require` call met so far, by its start offset, and its index in `required`.
    called: HashMap<u32, Option<u32>>,
    requires: Requires,
}

impl<'l> Loads<'l> {
    pub fn of(lines: &'l Lines, program: &Program, scoping: &Scoping) -> Self {
        Self { lines, dynamic: Vec::new(), unread_dynamic: 0, required: Vec::new(), unread_required: 0, typed: Vec::new(), unread_typed: 0, globs: Vec::new(), unread_globs: 0, files: Vec::new(), unread_files: 0, decorators: decorators(program, scoping), met: HashMap::new(), called: HashMap::new(), requires: Requires::of(program, scoping) }
    }

    /// The index in `dynamic` of the request this call makes, read once however
    /// often the walk asks, and none when its specifier is not a constant.
    pub fn import(&mut self, it: &ImportExpression) -> Option<u32> {
        if let Some(index) = self.met.get(&it.span.start) {
            return *index;
        }
        let index = match constant(&it.source) {
            Some(value) => {
                self.dynamic.push(self.request(value, Kind::Dynamic, it.span.start));
                Some(self.dynamic.len() as u32 - 1)
            }
            None => {
                self.unread_dynamic += 1;
                None
            }
        };
        self.met.insert(it.span.start, index);
        index
    }

    /// The index in `required` of the request this call makes, read once however
    /// often the walk asks, and none when it loads nothing, its specifier is not
    /// a constant, or it forwards a factory's own target: that cancels the
    /// factory's replacement and requests no module.
    pub fn call(&mut self, it: &CallExpression, factory: Option<&str>) -> Option<u32> {
        // A call of what a load returns starts where the load does, so only loads are kept.
        self.requires.load(&it.callee)?;
        if let Some(index) = self.called.get(&it.span.start) {
            return *index;
        }
        let index = match self.requires.specifier(it) {
            Some(value) if factory != Some(value) => {
                self.required.push(self.request(value, Kind::Imports, it.span.start));
                Some(self.required.len() as u32 - 1)
            }
            Some(_) => None,
            None => {
                self.unread_required += 1;
                None
            }
        };
        self.called.insert(it.span.start, index);
        index
    }

    /// The index in `required` of the request this declaration makes, and none
    /// when it aliases a namespace rather than requiring a module, or requires
    /// one no text holds.
    pub fn import_equals(&mut self, it: &TSImportEqualsDeclaration) -> Option<u32> {
        let TSModuleReference::ExternalModuleReference(reference) = &it.module_reference else { return None };
        let Some(value) = reference.expression.value.as_str() else {
            self.unread_required += 1;
            return None;
        };
        let kind = if it.import_kind.is_type() { Kind::Type } else { Kind::Imports };
        self.required.push(self.request(value, kind, reference.span.start));
        Some(self.required.len() as u32 - 1)
    }

    /// The index in `typed` of the request an `import()` type makes. A factory's
    /// own target named in a type is still a request, unlike a `require` of it:
    /// the type loads nothing, so it cancels no replacement, and one no text
    /// holds is no request and is counted unread.
    pub fn import_type(&mut self, it: &TSImportType) -> Option<u32> {
        let Some(value) = it.source.value.as_str() else {
            self.unread_typed += 1;
            return None;
        };
        self.typed.push(self.request(value, Kind::Type, it.span.start));
        Some(self.typed.len() as u32 - 1)
    }

    /// The requests an `import.meta.glob` call makes, one a pattern. A pattern is read when it is
    /// a constant relative to this module: a project root, an alias or an option
    /// that moves what a pattern matches is the bundler's configuration, and the
    /// call is counted unread. An exclusion only takes files out, so it is not
    /// carried.
    pub fn glob(&mut self, it: &CallExpression) {
        if !globs(&it.callee) {
            return;
        }
        let written: Vec<Option<&str>> = match it.arguments.first().and_then(Argument::as_expression).map(Expression::get_inner_expression) {
            Some(Expression::ArrayExpression(array)) => array.elements.iter().map(|element| element.as_expression().and_then(constant)).collect(),
            other => vec![other.and_then(constant)],
        };
        let written: Vec<Option<&str>> = written.into_iter().filter(|pattern| !pattern.is_some_and(|pattern| pattern.starts_with('!'))).collect();
        let patterns: Vec<&str> = written.iter().flatten().copied().filter(|pattern| relative_glob(pattern)).collect();
        let eager = it.arguments.get(1).map_or(Some(false), eager);
        if eager.is_none() || patterns.len() < written.len() {
            self.unread_globs += 1;
        }
        let Some(eager) = eager else { return };
        let kind = if eager { Kind::Imports } else { Kind::Dynamic };
        for pattern in patterns {
            let request = self.request(pattern, kind, it.span.start);
            self.globs.push(Request { glob: true, ..request });
        }
    }

    /// The requests a class's `@Component` makes, one a file it names.
    pub fn component(&mut self, it: &Class) {
        if self.decorators.is_empty() {
            return;
        }
        for file in component_files(it, &self.decorators) {
            match file {
                Some((value, _)) if value.is_empty() || is_external(value) => {}
                Some((value, at)) => self.files.push(self.request(&beside(value), Kind::Imports, at)),
                None => self.unread_files += 1,
            }
        }
    }

    fn request(&self, value: &str, kind: Kind, at: u32) -> Request {
        Request { value: value.to_owned(), kind, bindings: Vec::new(), line: self.lines.at(at), republishes: false, guessed: false, item: false, binds: false, prefix: false, glob: false }
    }
}

/// Whether a call's callee is `import.meta.glob`.
pub fn globs(callee: &Expression) -> bool {
    matches!(callee.get_inner_expression(), Expression::StaticMemberExpression(member)
        if member.property.name == "glob" && matches!(member.object, Expression::ImportMeta(_)))
}

fn relative_glob(pattern: &str) -> bool {
    pattern.starts_with("./") || pattern.starts_with("../")
}

/// Whether a glob's options load what it matches at once, and none when they
/// are not a literal object or hold one that changes what it matches.
fn eager(options: &Argument) -> Option<bool> {
    let Expression::ObjectExpression(options) = options.as_expression()?.get_inner_expression() else { return None };
    let mut eager = false;
    for property in &options.properties {
        let ObjectPropertyKind::ObjectProperty(property) = property else { return None };
        match property.key.static_name()?.as_str()? {
            "eager" => match property.value.get_inner_expression() {
                Expression::BooleanLiteral(it) => eager = it.value,
                _ => return None,
            },
            "base" | "exhaustive" | "caseSensitive" => return None,
            _ => {}
        }
    }
    Some(eager)
}

/// Whether a call's callee is spelled as a load: `require` itself, or
/// `module.require`. A reader with no scope asks this; one with scope asks
/// [`Requires::load`], which also knows what `createRequire` made.
pub fn requires(callee: &Expression) -> bool {
    match callee {
        Expression::Identifier(it) => it.name == "require",
        Expression::StaticMemberExpression(member) => {
            member.property.name == "require"
                && matches!(&member.object, Expression::Identifier(object) if object.name == "module")
        }
        _ => false,
    }
}

/// The functions a module's own `createRequire` made, by every reference that
/// reaches one: a call to `createRequire` imported by name from `node:module`
/// or `module`, called where it is made or through the `const` it is bound to.
/// The binding is resolved by scope, so a parameter or a local of the same name
/// is not one, and a `let` or a `var` is not followed: either can be assigned
/// again. A binding handed to another module is not followed either.
///
/// Such a function resolves a specifier from the file it was made for. Made for
/// this module's own file, `import.meta.url`, its specifier is read as a
/// `require`'s is; made for any other, it loads a module this cannot place, and
/// the load is counted unread, whatever the function is named.
#[derive(Default)]
pub struct Requires {
    /// The references to an imported `createRequire`.
    made_by: HashSet<ReferenceId>,
    /// The references to a `const` bound to what one of those calls returned, and where it resolves from.
    made: HashMap<ReferenceId, Base>,
}

/// Where a function `createRequire` made resolves a specifier from.
#[derive(Clone, Copy)]
pub enum Base {
    /// This module's own file, as `require` does.
    Here,
    /// A file this cannot place.
    Elsewhere,
}

impl Requires {
    pub fn of(program: &Program, scoping: &Scoping) -> Self {
        let mut requires = Self { made_by: references(factories(program), scoping), made: HashMap::new() };
        if !requires.made_by.is_empty() {
            let mut bound = Bound { requires: &mut requires, scoping };
            bound.visit_program(program);
        }
        requires
    }

    /// Whether a call's callee loads a module, and where its specifier resolves
    /// from: a function this module's `createRequire` made, whatever its name,
    /// or else one [`requires`] answers for. Parentheses and TypeScript's
    /// assertions around either are looked through.
    pub fn load(&self, callee: &Expression) -> Option<Base> {
        let made = match callee.get_inner_expression() {
            Expression::Identifier(it) => it.reference_id.get().and_then(|id| self.made.get(&id).copied()),
            Expression::CallExpression(call) => self.makes(call),
            _ => None,
        };
        made.or_else(|| requires(callee).then_some(Base::Here))
    }

    /// The constant specifier of the module `call` loads, as this module's own file resolves it: none for a load
    /// made for another file, whose specifier says nothing here.
    pub fn specifier<'e>(&self, call: &'e CallExpression) -> Option<&'e str> {
        matches!(self.load(&call.callee)?, Base::Here).then_some(())?;
        constant(call.arguments.first()?.as_expression()?)
    }

    fn makes(&self, call: &CallExpression) -> Option<Base> {
        let Expression::Identifier(callee) = &call.callee else { return None };
        callee.reference_id.get().filter(|id| self.made_by.contains(id))?;
        let own = matches!(
            call.arguments.first().and_then(Argument::as_expression),
            Some(Expression::StaticMemberExpression(it)) if matches!(&it.object, Expression::ImportMeta(_)) && it.property.name == "url"
        );
        Some(if own { Base::Here } else { Base::Elsewhere })
    }
}

/// The local names a module imports Node's `createRequire` under, read off its
/// text alone, so a reader that has built no scope yet can ask whether it needs one.
pub fn factories<'p>(program: &'p Program) -> impl Iterator<Item = &'p BindingIdentifier<'p>> {
    imported(program, &["node:module", "module"], "createRequire")
}

/// Every reference to one of `locals`.
pub(crate) fn references<'p>(locals: impl Iterator<Item = &'p BindingIdentifier<'p>>, scoping: &Scoping) -> HashSet<ReferenceId> {
    locals.filter_map(|local| local.symbol_id.get()).flat_map(|symbol| scoping.get_resolved_reference_ids(symbol).iter().copied()).collect()
}

/// The local names a module imports the value `name` of one of the modules `from` under.
pub(crate) fn imported<'p>(program: &'p Program, from: &'static [&'static str], name: &'static str) -> impl Iterator<Item = &'p BindingIdentifier<'p>> {
    program.body.iter().filter_map(move |statement| match statement {
        Statement::ImportDeclaration(it) if it.import_kind.is_value() && it.source.value.as_str().is_some_and(|source| from.contains(&source)) => it.specifiers.as_ref(),
        _ => None,
    }).flatten().filter_map(move |specifier| match specifier {
        ImportDeclarationSpecifier::ImportSpecifier(it) if it.import_kind.is_value() && it.imported.name() == name => Some(&it.local),
        _ => None,
    })
}

/// Each `const` a `createRequire` call is bound to, with its references.
struct Bound<'r, 's> {
    requires: &'r mut Requires,
    scoping: &'s Scoping,
}

impl<'a> Visit<'a> for Bound<'_, '_> {
    fn visit_variable_declaration(&mut self, it: &VariableDeclaration<'a>) {
        if it.kind == VariableDeclarationKind::Const {
            for declarator in &it.declarations {
                let Some(Expression::CallExpression(call)) = declarator.init.as_ref().map(Expression::get_inner_expression) else { continue };
                let (Some(base), BindingPattern::BindingIdentifier(id)) = (self.requires.makes(call), &declarator.id) else { continue };
                if let Some(symbol) = id.symbol_id.get() {
                    self.requires.made.extend(self.scoping.get_resolved_reference_ids(symbol).iter().map(|&reference| (reference, base)));
                }
            }
        }
        walk::walk_variable_declaration(self, it);
    }
}

/// A specifier written as a constant: a string, or a template with no
/// expressions, as its cooked text.
pub fn constant<'s>(expression: &'s Expression) -> Option<&'s str> {
    match expression {
        Expression::StringLiteral(it) => it.value.as_str(),
        Expression::TemplateLiteral(it) if it.expressions.is_empty() => {
            it.quasis.first()?.value.cooked.and_then(|cooked| cooked.as_str())
        }
        _ => None,
    }
}

#[cfg(test)]
#[path = "loads_tests.rs"]
mod tests;
