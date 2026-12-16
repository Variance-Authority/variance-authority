//! The routes one module declares in code, read from its text: each entry of
//! the list a React Router `create…Router` call is given, and each TanStack
//! Router `createFileRoute` call.
//!
//! What is read is what is written. A path is a string, or a reference to a
//! constant, which `orient_map_route_tables.rs` follows where an import holds
//! it; a page is the component the entry renders. Anything else keeps its line
//! and why it did not read. A name is bound by the module's own scopes, and a
//! list or an object behind a `const` of this module is read as if it stood in
//! its place.

// compass: variance-authority.reach.source-scan

use oxc_allocator::Allocator;
use oxc_ast::{ast::*, AstKind};
use oxc_ast_visit::{walk, Visit};
use oxc_parser::Parser;
use oxc_semantic::{Semantic, SemanticBuilder};
use oxc_span::GetSpan;

use crate::loads::constant;
use crate::read::{dialect, Lines};

/// How many lists, or constants standing for them, are followed into one another; a constant can hold itself.
const DEEPEST: u32 = 32;

/// The routers whose declarations are read, by the package a module imports.
#[derive(Clone, Copy)]
pub(crate) struct Routers {
    pub react: bool,
    pub tanstack: bool,
}

/// The packages React Router is imported from; `react-router-dom` is its older name.
pub(crate) const REACT: [&str; 2] = ["react-router", "react-router-dom"];
pub(crate) const TANSTACK: [&str; 1] = ["@tanstack/react-router"];

/// A path as an entry writes it.
#[derive(Clone, Debug, PartialEq)]
pub(crate) enum Written {
    /// None: an index, or a layout that adds nothing to the address.
    Absent,
    Text(String),
    /// `name` as `specifier` exports it, and the members read off it.
    Imported { specifier: String, name: String, members: Vec<String> },
    Unread(String),
}

/// Where a component an entry renders comes from.
#[derive(Clone, Debug, PartialEq)]
pub(crate) enum Source {
    /// This module declares it.
    Here,
    Import { specifier: String, name: String },
}

#[derive(Clone, Debug, PartialEq)]
pub(crate) enum Page {
    Absent,
    /// Every component it renders, as the entry calls it.
    Renders(Vec<(String, Source)>),
    Unread(String),
}

/// One entry of a route table.
#[derive(Clone, Debug, PartialEq)]
pub(crate) struct Entry {
    /// The line its path is written on, or its own.
    pub line: u32,
    /// The entry whose children it is among, which stands before it.
    pub parent: Option<usize>,
    pub index: bool,
    pub children: bool,
    pub path: Written,
    pub page: Page,
}

#[derive(Default)]
pub(crate) struct Declared {
    pub entries: Vec<Entry>,
    /// Each `createFileRoute`: its line, and its route id or why there is none.
    pub files: Vec<(u32, Result<String, String>)>,
}

/// The routes `source`, the text of `file`, declares with `routers`.
pub(crate) fn declared(file: &str, source: &str, routers: Routers) -> Result<Declared, String> {
    with_semantic(file, source, |semantic| {
        let module = Module { semantic, lines: Lines::new(source) };
        let mut into = Declared::default();
        for node in semantic.nodes().iter() {
            let AstKind::CallExpression(call) = node.kind() else { continue };
            let Expression::Identifier(callee) = &call.callee else { continue };
            let Some(Bound::Import { specifier, name }) = module.bound(callee) else { continue };
            let line = module.lines.at(call.span.start);
            let first = call.arguments.first().and_then(Argument::as_expression);
            if routers.react && REACT.contains(&specifier) {
                match name {
                    "createBrowserRouter" | "createHashRouter" | "createMemoryRouter" => module.list(first, line, None, 0, &mut into.entries),
                    "useRoutes" => into.entries.push(unread(line, None, "`useRoutes` serves its table under the route that renders it".to_owned())),
                    _ => {}
                }
            } else if routers.tanstack && TANSTACK.contains(&specifier) {
                match name {
                    "createFileRoute" | "createLazyFileRoute" => {
                        into.files.push((line, first.and_then(constant).map(str::to_owned).ok_or_else(|| "its route id is not written as a string".to_owned())));
                    }
                    "createRoute" => into.files.push((line, Err("`createRoute` takes its parent from code".to_owned()))),
                    _ => {}
                }
            }
        }
        into
    })
}

/// The string `members` lead to in the top-level constant `name` of `source`;
/// `None` when it is not written as one there.
pub(crate) fn string_at(file: &str, source: &str, name: &str, members: &[String]) -> Option<String> {
    with_semantic(file, source, |semantic| {
        let scoping = semantic.scoping();
        let symbol = scoping.get_binding(scoping.root_scope_id(), name.into())?;
        let AstKind::VariableDeclarator(it) = semantic.symbol_declaration(symbol).kind() else { return None };
        let plain = scoping.symbol_flags(symbol).is_const_variable() && matches!(it.id, BindingPattern::BindingIdentifier(_));
        it.init.as_ref().filter(|_| plain).and_then(|init| string_in(init, members))
    })
    .ok()
    .flatten()
}

fn with_semantic<T>(file: &str, source: &str, read: impl FnOnce(&Semantic) -> T) -> Result<T, String> {
    let kind = dialect(file).ok_or("it is not JavaScript or TypeScript")?;
    let allocator = Allocator::default();
    let parsed = Parser::new(&allocator, source, kind).parse();
    if parsed.fatal_error {
        return Err("it does not parse".to_owned());
    }
    Ok(read(&SemanticBuilder::new().with_build_nodes(true).build(&parsed.program).semantic))
}

fn unread(line: u32, parent: Option<usize>, why: String) -> Entry {
    Entry { line, parent, index: false, children: false, path: Written::Unread(why), page: Page::Absent }
}

/// The string `members` lead to from `value`, through objects that name each once and take nothing in from elsewhere.
fn string_in(value: &Expression, members: &[String]) -> Option<String> {
    let mut value = value.get_inner_expression();
    for name in members {
        let Expression::ObjectExpression(object) = value else { return None };
        if !closed(object) {
            return None;
        }
        value = property(object, name)?.get_inner_expression();
    }
    constant(value).map(str::to_owned)
}

/// Whether every property of `object` is written in it by name.
fn closed(object: &ObjectExpression) -> bool {
    object.properties.iter().all(|each| matches!(each, ObjectPropertyKind::ObjectProperty(it) if it.key.static_name().is_some()))
}

/// The value of `name` in `object`: the last, which is the one that stands.
fn property<'e, 'a>(object: &'e ObjectExpression<'a>, name: &str) -> Option<&'e Expression<'a>> {
    object.properties.iter().rev().find_map(|each| match each {
        ObjectPropertyKind::ObjectProperty(it) if it.key.static_name().is_some_and(|key| key == name) => Some(&it.value),
        _ => None,
    })
}

/// `root.a.b` as its root and the members read off it.
fn reference<'e, 'a>(value: &'e Expression<'a>) -> Option<(&'e IdentifierReference<'a>, Vec<String>)> {
    match value.get_inner_expression() {
        Expression::Identifier(it) => Some((it, Vec::new())),
        Expression::StaticMemberExpression(it) if !it.optional => {
            let (root, mut members) = reference(&it.object)?;
            members.push(it.property.name.to_string());
            Some((root, members))
        }
        _ => None,
    }
}

/// The modules an expression imports as it runs, each once.
#[derive(Default)]
struct Imports(Vec<Option<String>>);

impl<'a> Visit<'a> for Imports {
    fn visit_import_expression(&mut self, it: &ImportExpression<'a>) {
        let specifier = constant(&it.source).map(str::to_owned);
        if !self.0.contains(&specifier) {
            self.0.push(specifier);
        }
        walk::walk_import_expression(self, it);
    }
}

/// The one module `value` imports as it runs.
fn loaded(value: &Expression) -> Option<String> {
    let mut imports = Imports::default();
    imports.visit_expression(value);
    if imports.0.len() == 1 { imports.0.pop().flatten() } else { None }
}

/// What a name stands for in the module.
enum Bound<'e, 'a> {
    Import { specifier: &'a str, name: &'e str },
    Constant(&'e Expression<'a>),
    /// Declared here any other way, with the value it is taken from.
    Other(Option<&'e Expression<'a>>),
}

struct Module<'e, 'a> {
    semantic: &'e Semantic<'a>,
    lines: Lines,
}

impl<'e, 'a> Module<'e, 'a> {
    fn bound(&self, it: &IdentifierReference<'a>) -> Option<Bound<'e, 'a>> {
        let scoping = self.semantic.scoping();
        let symbol = scoping.get_reference(it.reference_id.get()?).symbol_id()?;
        let declaration = self.semantic.symbol_declaration(symbol);
        let name = match declaration.kind() {
            AstKind::ImportSpecifier(it) => match &it.imported {
                ModuleExportName::IdentifierName(name) => name.name.as_str(),
                ModuleExportName::IdentifierReference(name) => name.name.as_str(),
                ModuleExportName::StringLiteral(name) => name.value.as_str()?,
            },
            AstKind::ImportDefaultSpecifier(_) => "default",
            AstKind::ImportNamespaceSpecifier(_) => "*",
            AstKind::VariableDeclarator(it) => {
                let plain = scoping.symbol_flags(symbol).is_const_variable() && matches!(it.id, BindingPattern::BindingIdentifier(_));
                return Some(match &it.init {
                    Some(init) if plain => Bound::Constant(init),
                    init => Bound::Other(init.as_ref()),
                });
            }
            AstKind::Function(_) | AstKind::Class(_) => return Some(Bound::Other(None)),
            _ => return None,
        };
        let AstKind::ImportDeclaration(import) = self.semantic.nodes().parent_kind(declaration.id()) else { return None };
        Some(Bound::Import { specifier: import.source.value.as_str()?, name })
    }

    /// `value`, or what the constant it names is written as.
    fn literal(&self, value: &'e Expression<'a>) -> &'e Expression<'a> {
        let value = value.get_inner_expression();
        match value {
            Expression::Identifier(it) => match self.bound(it) {
                Some(Bound::Constant(init)) => init.get_inner_expression(),
                _ => value,
            },
            _ => value,
        }
    }

    /// Each entry of the list `value`, which `line` declares.
    fn list(&self, value: Option<&'e Expression<'a>>, line: u32, parent: Option<usize>, depth: u32, into: &mut Vec<Entry>) {
        let Some(Expression::ArrayExpression(list)) = value.map(|value| self.literal(value)).filter(|_| depth < DEEPEST) else {
            return into.push(unread(line, parent, "its routes are not written as a list in this file".to_owned()));
        };
        for element in &list.elements {
            let at = self.lines.at(element.span().start);
            match element.as_expression().map(|one| self.literal(one)) {
                Some(Expression::ObjectExpression(entry)) => self.entry(entry, parent, depth, into),
                None if element.is_elision() => {}
                None => into.push(unread(at, parent, "it is a spread, whose routes are not written here".to_owned())),
                Some(_) => into.push(unread(at, parent, "it is not written as an object in this file".to_owned())),
            }
        }
    }

    fn entry(&self, entry: &'e ObjectExpression<'a>, parent: Option<usize>, depth: u32, into: &mut Vec<Entry>) {
        let path = property(entry, "path");
        let children = property(entry, "children");
        let at = into.len();
        into.push(Entry {
            line: self.lines.at(path.map_or(entry.span.start, |path| path.span().start)),
            parent,
            index: matches!(property(entry, "index"), Some(Expression::BooleanLiteral(it)) if it.value),
            children: children.is_some(),
            path: match path {
                _ if !closed(entry) => Written::Unread("it takes in properties from elsewhere, and its path may be one".to_owned()),
                Some(path) => self.path(path),
                None => Written::Absent,
            },
            page: self.page(entry),
        });
        if let Some(children) = children {
            self.list(Some(children), self.lines.at(children.span().start), Some(at), depth + 1, into);
        }
    }

    fn path(&self, value: &'e Expression<'a>) -> Written {
        if let Some(text) = constant(value.get_inner_expression()) {
            return Written::Text(text.to_owned());
        }
        let Some((root, members)) = reference(value) else {
            return Written::Unread(match value.get_inner_expression() {
                Expression::CallExpression(_) => "its path is built by a call".to_owned(),
                Expression::TemplateLiteral(_) => "its path is a template with an expression in it".to_owned(),
                _ => "its path is neither a string nor a constant".to_owned(),
            });
        };
        let said = std::iter::once(root.name.as_str()).chain(members.iter().map(String::as_str)).collect::<Vec<_>>().join(".");
        match self.bound(root) {
            Some(Bound::Import { specifier, name }) => Written::Imported { specifier: specifier.to_owned(), name: name.to_owned(), members },
            Some(Bound::Constant(init)) => match string_in(init, &members) {
                Some(text) => Written::Text(text),
                None => Written::Unread(format!("`{said}` is not written as a string in this file")),
            },
            _ => Written::Unread(format!("`{said}` is no constant")),
        }
    }

    fn page(&self, entry: &'e ObjectExpression<'a>) -> Page {
        if let Some(lazy) = property(entry, "lazy") {
            // `lazy` is a function, or an object of one function per property.
            let function = match lazy.get_inner_expression() {
                Expression::ObjectExpression(parts) => property(parts, "Component").or_else(|| property(parts, "element")),
                whole => Some(whole),
            };
            return match function.and_then(loaded) {
                Some(specifier) => Page::Renders(vec![("lazy".to_owned(), Source::Import { specifier, name: "*".to_owned() })]),
                None => Page::Unread("its `lazy` does not import one module by name".to_owned()),
            };
        }
        if let Some(component) = property(entry, "Component") {
            let Expression::Identifier(it) = component.get_inner_expression() else {
                return Page::Unread("its `Component` is not a name".to_owned());
            };
            return self.source(it).map_or_else(Page::Unread, |source| Page::Renders(vec![(it.name.to_string(), source)]));
        }
        let Some(element) = property(entry, "element") else { return Page::Absent };
        let mut renders = Vec::new();
        let read = match self.literal(element) {
            Expression::JSXElement(it) => self.renders(it, &mut renders),
            Expression::JSXFragment(it) => self.inside(&it.children, &mut renders),
            _ => Err("its `element` is not written as JSX".to_owned()),
        };
        read.map_or_else(Page::Unread, |()| Page::Renders(renders))
    }

    /// The components `element` and what it wraps render, into `into`.
    fn renders(&self, element: &'e JSXElement<'a>, into: &mut Vec<(String, Source)>) -> Result<(), String> {
        let component = match &element.opening_element.name {
            JSXElementName::IdentifierReference(it) => Some(&**it),
            JSXElementName::MemberExpression(it) => it.get_identifier(),
            _ => None,
        };
        if let Some(it) = component {
            let one = (it.name.to_string(), self.source(it)?);
            if !into.contains(&one) {
                into.push(one);
            }
        }
        self.inside(&element.children, into)
    }

    fn inside(&self, children: &'e [JSXChild<'a>], into: &mut Vec<(String, Source)>) -> Result<(), String> {
        for child in children {
            match child {
                JSXChild::Element(it) => self.renders(it, into)?,
                JSXChild::Fragment(it) => self.inside(&it.children, into)?,
                JSXChild::ExpressionContainer(it) if !matches!(it.expression, JSXExpression::EmptyExpression(_)) => {
                    return Err("what its `element` renders is computed".to_owned());
                }
                _ => {}
            }
        }
        Ok(())
    }

    fn source(&self, it: &IdentifierReference<'a>) -> Result<Source, String> {
        match self.bound(it) {
            Some(Bound::Import { specifier, name }) => Ok(Source::Import { specifier: specifier.to_owned(), name: name.to_owned() }),
            // `const Page = lazy(() => import('./page'))` is that module.
            Some(Bound::Constant(init) | Bound::Other(Some(init))) => {
                Ok(loaded(init).map_or(Source::Here, |specifier| Source::Import { specifier, name: "*".to_owned() }))
            }
            Some(Bound::Other(None)) => Ok(Source::Here),
            None => Err(format!("`{}`, which it renders, is declared nowhere here", it.name)),
        }
    }
}

#[cfg(test)]
#[path = "route_declarations_tests.rs"]
mod tests;
