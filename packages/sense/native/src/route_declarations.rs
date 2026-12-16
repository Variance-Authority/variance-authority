//! The routes one module declares in code, read from its text: each entry of
//! the list a React Router `create…Router` call is given, and each TanStack
//! Router `createFileRoute` call.
//!
//! What is read is what is written. A path is a string, or a reference to a
//! constant, which `orient_map_route_tables.rs` follows where an import holds
//! it; a page is the component the entry renders (`route_declarations_pages.rs`). Anything else keeps its line
//! and why it did not read. A name is bound by the module's own scopes, and a
//! list or an object behind a `const` of this module is read as if it stood in
//! its place.

// compass: variance-authority.reach.source-scan

use oxc_allocator::Allocator;
use oxc_ast::{ast::*, AstKind};
use oxc_parser::Parser;
use oxc_semantic::{NodeId, Semantic, SemanticBuilder};
use oxc_span::GetSpan;

use crate::loads::constant;
use crate::read::{dialect, Lines};

#[path = "route_declarations_pages.rs"]
mod pages;
pub(crate) use pages::{Page, Rendered, Source};

/// How many lists, or constants standing for them, are followed into one another; a constant can hold itself.
const DEEPEST: u32 = 32;

/// What a name a router exports does with routes.
#[derive(Clone, Copy, PartialEq)]
enum Makes {
    /// Takes the list of entries that is a table.
    Table,
    /// Takes one whose place is where it is rendered.
    Nested,
    /// Writes routes as elements.
    Elements,
    /// Declares the route of the file it is called in.
    File,
    /// Declares a route whose parent is a value.
    Child,
    /// Gives a component to a route declared elsewhere.
    Completes,
}

/// A router whose declarations are read: the packages it is imported from, and
/// every name of theirs that has to do with routes. A module that imports none
/// of them is not parsed.
pub(crate) struct Router {
    pub packages: &'static [&'static str],
    names: &'static [(&'static str, Makes)],
}

/// `react-router-dom` is React Router's older name.
pub(crate) const REACT: Router = Router {
    packages: &["react-router", "react-router-dom"],
    names: &[
        ("createBrowserRouter", Makes::Table),
        ("createHashRouter", Makes::Table),
        ("createMemoryRouter", Makes::Table),
        ("useRoutes", Makes::Nested),
        ("Route", Makes::Elements),
        ("Routes", Makes::Elements),
        ("createRoutesFromElements", Makes::Elements),
        ("createRoutesFromChildren", Makes::Elements),
    ],
};
pub(crate) const TANSTACK: Router = Router {
    packages: &["@tanstack/react-router"],
    names: &[("createFileRoute", Makes::File), ("createLazyFileRoute", Makes::File), ("createRoute", Makes::Child), ("createLazyRoute", Makes::Completes)],
};

impl Router {
    fn makes(&self, name: &str) -> Option<Makes> {
        self.names.iter().find(|(one, _)| *one == name).map(|(_, makes)| *makes)
    }

    /// Whether an import of `names` from `specifier` may declare routes; `*` is the whole package.
    pub(crate) fn declares(&self, specifier: &str, names: &[&str]) -> bool {
        self.packages.contains(&specifier) && names.iter().any(|name| *name == "*" || self.makes(name).is_some())
    }
}

const ELEMENTS: &str = "its routes are written as `<Route>` elements, which are not read";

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

/// A `createFileRoute` call.
#[derive(Clone, Debug, PartialEq)]
pub(crate) struct FileRoute {
    pub line: u32,
    /// Its route id, or why there is none.
    pub id: Result<String, String>,
    /// Why its file is not its page, when what it is given does not say so.
    pub page: Result<(), String>,
}

#[derive(Default)]
pub(crate) struct Declared {
    pub entries: Vec<Entry>,
    pub files: Vec<FileRoute>,
}

/// The routes `source`, the text of `file`, declares with `routers`; where it
/// uses one and nothing is read, one unread entry says why.
pub(crate) fn declared(file: &str, source: &str, routers: &[&Router]) -> Result<Declared, String> {
    with_semantic(file, source, |semantic| {
        let module = Module { semantic, lines: Lines::new(source), routers };
        let mut into = Declared::default();
        let (mut called, mut silent) = (false, None);
        for node in semantic.nodes().iter() {
            let AstKind::IdentifierReference(it) = node.kind() else { continue };
            let Some((name, makes, whole)) = module.made(it, node.id()) else { continue };
            let above = semantic.nodes().parent_node(node.id());
            let (above, span) = if whole { (semantic.nodes().parent_node(above.id()), above.kind().span()) } else { (above, it.span) };
            let call = match above.kind() {
                AstKind::CallExpression(call) if call.callee.span() == span => Some(call),
                _ => None,
            };
            let line = module.lines.at(it.span.start);
            let why = match (makes, call) {
                (Makes::Elements, _) => ELEMENTS.to_owned(),
                (Makes::Completes, _) => format!("`{name}` completes a route declared elsewhere, which is not followed"),
                (_, None) => format!("`{name}` is passed on, not called"),
                (_, Some(_)) if whole => format!("`{}.{name}` is called off the whole package, which is not followed", it.name),
                (_, Some(call)) => {
                    called = true;
                    let first = call.arguments.first().and_then(Argument::as_expression);
                    match makes {
                        Makes::Table => module.list(first, line, None, 0, &mut into.entries),
                        Makes::Nested => into.entries.push(unread(line, None, "`useRoutes` serves its table under the route that renders it".to_owned())),
                        Makes::File => into.files.push(FileRoute {
                            line,
                            id: first.and_then(constant).map(str::to_owned).ok_or_else(|| "its route id is not written as a string".to_owned()),
                            page: module.file_page(semantic.nodes().parent_kind(above.id()), call),
                        }),
                        _ => into.files.push(FileRoute { line, id: Err("`createRoute` takes its parent from code".to_owned()), page: Ok(()) }),
                    }
                    continue;
                }
            };
            silent.get_or_insert((line, why));
        }
        if let Some((line, why)) = silent.filter(|_| !called) {
            into.entries.push(unread(line, None, why));
        }
        into
    })
}

/// Whether the export `name` of `source` is written there as `lazy(…)`, whose
/// component another module holds.
pub(crate) fn lazy_at(file: &str, source: &str, name: &str) -> Result<bool, String> {
    with_semantic(file, source, |semantic| {
        let module = Module { semantic, lines: Lines::new(source), routers: &[] };
        let scoping = semantic.scoping();
        let init = match scoping.get_binding(scoping.root_scope_id(), name.into()).map(|symbol| semantic.symbol_declaration(symbol).kind()) {
            Some(AstKind::VariableDeclarator(it)) => it.init.as_ref(),
            _ => semantic.nodes().program().body.iter().find_map(|statement| match statement {
                Statement::ExportDefaultDeclaration(it) if name == "default" => it.declaration.as_expression(),
                _ => None,
            }),
        };
        init.is_some_and(|init| module.lazy(init).is_some())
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

/// What a name stands for in the module.
enum Bound<'e, 'a> {
    Import { specifier: &'a str, name: &'e str },
    Constant(&'e Expression<'a>),
    /// A function or a class.
    Declared,
    /// A `let`, or a part of a value.
    Variable,
}

struct Module<'e, 'a> {
    semantic: &'e Semantic<'a>,
    lines: Lines,
    routers: &'e [&'e Router],
}

impl<'e, 'a> Module<'e, 'a> {
    /// The name of a router `it` stands for, and whether it is read off the whole package.
    fn made(&self, it: &IdentifierReference<'a>, at: NodeId) -> Option<(&'e str, Makes, bool)> {
        let above = self.semantic.nodes().parent_kind(at);
        // `typeof createBrowserRouter` in a type makes nothing.
        if !self.semantic.scoping().get_reference(it.reference_id.get()?).is_value() || matches!(above, AstKind::TSTypeQuery(_)) {
            return None;
        }
        let Some(Bound::Import { specifier, name }) = self.bound(it) else { return None };
        let router = self.routers.iter().find(|router| router.packages.contains(&specifier))?;
        let (name, whole) = match above {
            AstKind::StaticMemberExpression(member) if name == "*" => (member.property.name.as_str(), true),
            AstKind::JSXMemberExpression(member) if name == "*" => (member.property.name.as_str(), true),
            _ => (name, false),
        };
        Some((name, router.makes(name)?, whole))
    }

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
                    _ => Bound::Variable,
                });
            }
            AstKind::Function(_) | AstKind::Class(_) => return Some(Bound::Declared),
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
        let value = value.map(|value| self.literal(value)).filter(|_| depth < DEEPEST);
        let Some(Expression::ArrayExpression(list)) = value else {
            let elements = matches!(value, Some(Expression::CallExpression(call)) if matches!(&call.callee, Expression::Identifier(it)
                if matches!(self.bound(it), Some(Bound::Import { name, .. }) if REACT.makes(name) == Some(Makes::Elements))));
            return into.push(unread(line, parent, if elements { ELEMENTS } else { "its routes are not followed to a list" }.to_owned()));
        };
        for element in &list.elements {
            let at = self.lines.at(element.span().start);
            match element.as_expression().map(|one| self.literal(one)) {
                Some(Expression::ObjectExpression(entry)) => self.entry(entry, parent, depth, into),
                None if element.is_elision() => {}
                None => into.push(unread(at, parent, "it is a spread, which is not followed".to_owned())),
                Some(_) => into.push(unread(at, parent, "it is not followed to an object".to_owned())),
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
                None => Written::Unread(format!("`{said}` is not followed to a string in this file")),
            },
            Some(Bound::Variable) => Written::Unread(format!("`{said}` is not followed to a string in this file")),
            _ => Written::Unread(format!("`{said}` is neither imported nor a `const` of this file")),
        }
    }
}

#[cfg(test)]
#[path = "route_declarations_tests.rs"]
mod tests;
