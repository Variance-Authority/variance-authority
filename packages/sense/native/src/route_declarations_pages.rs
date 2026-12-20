//! The page of a declared route: the components its entry renders, each with
//! where this module takes it from and what it stands inside.
//!
//! A component is a name: an import, a member of a package imported whole, one
//! written in this module (`route_declarations_targets.rs`), or a constant that
//! is `lazy(() => import(…))`, whose argument says which export of which module
//! it is. An element counts only when it holds nothing but such names: what is
//! written in it beside them, or given to them, may be the page itself.

// compass: variance-authority.reach.source-scan

use oxc_ast::ast::*;
use oxc_ast::AstKind;
use oxc_span::GetSpan;

use super::{closed, property, reference, Bound, Module};
use crate::loads::constant;

/// Where a component an entry renders comes from.
#[derive(Clone, Debug, PartialEq)]
pub(crate) enum Source {
    /// This module declares it.
    Here,
    Import { specifier: String, name: String },
    /// A module loaded and handed to a function, which says no name of it.
    Module { specifier: String },
}

/// One component of an entry's `element`.
#[derive(Clone, Debug, PartialEq)]
pub(crate) struct Rendered {
    /// As the entry calls it.
    pub called: String,
    pub source: Source,
    /// The components it stands inside, by their place in the list.
    pub within: Vec<usize>,
}

#[derive(Clone, Debug, PartialEq)]
pub(crate) enum Page {
    Absent,
    /// Every component it renders, outermost first.
    Renders(Vec<Rendered>),
    Unread(String),
}

/// What an expression in a function that loads a module stands for.
#[derive(Clone)]
enum Loaded {
    Whole(String),
    Member(String, String),
    /// An object that gives the component under the name its reader takes.
    Given(String, String),
    Handed(String),
}

/// What each name in such a function holds.
type Held = Vec<(String, Loaded)>;

/// What an `element` renders.
#[derive(Default)]
struct Drawn {
    components: Vec<Rendered>,
    /// Whether some of it is text, or an element with no component in it.
    inline: bool,
}

impl<'e, 'a> Module<'e, 'a> {
    /// Whether what `call` is given, an object written in the call around it, says its file holds the component.
    pub(super) fn file_page(&self, around: AstKind<'a>, call: &CallExpression<'a>) -> Result<(), String> {
        let options = match around {
            AstKind::CallExpression(outer) if outer.callee.span() == call.span => outer.arguments.first().and_then(Argument::as_expression),
            _ => None,
        };
        match options.map(Expression::get_inner_expression) {
            Some(Expression::ObjectExpression(it)) if property(it, "component").is_some() => Ok(()),
            Some(Expression::ObjectExpression(it)) if closed(it) => Err("it has no `component`, so this file is not its page".to_owned()),
            _ => Err("what it is given is not written as an object there, and its `component` may be in it".to_owned()),
        }
    }

    pub(super) fn page(&self, entry: &'e ObjectExpression<'a>) -> Page {
        let alone = |called: &str, source| Page::Renders(vec![Rendered { called: called.to_owned(), source, within: Vec::new() }]);
        if let Some(lazy) = property(entry, "lazy") {
            // `lazy` is a function, or an object of one function per property.
            let source = match lazy.get_inner_expression() {
                Expression::ObjectExpression(parts) => property(parts, "Component").and_then(|part| match run(part, None, &[], "")? {
                    Loaded::Member(specifier, name) => Some(Source::Import { specifier, name }),
                    Loaded::Handed(specifier) => Some(Source::Module { specifier }),
                    _ => None,
                }),
                whole => loaded_module(whole, "Component"),
            };
            return source.map_or_else(|| Page::Unread("its `lazy` is not followed to one component".to_owned()), |source| alone("lazy", source));
        }
        if let Some(component) = property(entry, "Component") {
            let Some((root, members)) = reference(component) else {
                return Page::Unread("its `Component` is not a name".to_owned());
            };
            let called = said(root, &members);
            return self.component(root, &members).map_or_else(Page::Unread, |source| alone(&called, source));
        }
        let Some(element) = property(entry, "element") else { return Page::Absent };
        let mut into = Drawn::default();
        let read = match self.literal(element) {
            Expression::JSXElement(it) => self.renders(it, &[], &mut into),
            Expression::JSXFragment(it) => self.inside(&it.children, &[], &mut into),
            _ => Err("its `element` is not followed to JSX".to_owned()),
        };
        match (read, into.components.first()) {
            (Err(why), _) => Page::Unread(why),
            (Ok(()), Some(one)) if into.inline => {
                Page::Unread(format!("part of it is written in its `element`, beside or inside `{}`, and which of them is the page is not written", one.called))
            }
            _ => Page::Renders(into.components),
        }
    }

    /// The components `element` and what it wraps render, into `into`.
    fn renders(&self, element: &'e JSXElement<'a>, within: &[usize], into: &mut Drawn) -> Result<(), String> {
        let mut within = within.to_vec();
        let named = match &element.opening_element.name {
            JSXElementName::IdentifierReference(it) => Some((&**it, Vec::new())),
            JSXElementName::MemberExpression(it) => Some(member(it).ok_or("its `element` renders a part of `this`")?),
            _ => None,
        };
        let called = named.as_ref().map(|(root, members)| said(root, members));
        let to = || called.as_deref().map_or_else(|| "an element".to_owned(), |called| format!("`{called}`"));
        for attribute in &element.opening_element.attributes {
            let JSXAttributeItem::Attribute(it) = attribute else {
                return Err(format!("it gives {} properties from elsewhere, and a component may be one", to()));
            };
            // A `fallback` stands in for the children until they are there.
            let name = it.name.get_identifier().name.as_str();
            if name != "fallback" && !it.value.as_ref().is_none_or(plain) {
                return Err(format!("it gives {} a `{name}` that may be a component, and which of them is the page is not written", to()));
            }
        }
        if let Some((root, members)) = named {
            let one = Rendered { called: said(root, &members), source: self.component(root, &members)?, within: within.clone() };
            within.push(into.components.len());
            into.components.push(one);
            return self.inside(&element.children, &within, into);
        }
        let before = into.components.len();
        self.inside(&element.children, &within, into)?;
        into.inline |= into.components.len() == before;
        Ok(())
    }

    fn inside(&self, children: &'e [JSXChild<'a>], within: &[usize], into: &mut Drawn) -> Result<(), String> {
        for child in children {
            match child {
                JSXChild::Element(it) => self.renders(it, within, into)?,
                JSXChild::Fragment(it) => self.inside(&it.children, within, into)?,
                JSXChild::ExpressionContainer(it) if matches!(it.expression, JSXExpression::EmptyExpression(_)) => {}
                JSXChild::ExpressionContainer(_) | JSXChild::Spread(_) => return Err("what its `element` renders is computed".to_owned()),
                JSXChild::Text(it) => into.inline |= !it.value.trim().is_empty(),
            }
        }
        Ok(())
    }

    /// Where the component `root.members` comes from.
    fn component(&self, root: &IdentifierReference<'a>, members: &[String]) -> Result<Source, String> {
        let from = |specifier: &str, name: &str| Source::Import { specifier: specifier.to_owned(), name: name.to_owned() };
        let source = match (self.bound(root), members) {
            (Some(Bound::Import { specifier, name: "*" }), [name]) => Some(from(specifier, name)),
            (Some(Bound::Import { specifier, name }), []) if name != "*" => Some(from(specifier, name)),
            (Some(Bound::Constant(init)), []) if self.written(init, false, 0) => Some(Source::Here),
            (Some(Bound::Constant(init)), []) => self.lazy(init).flatten(),
            (Some(Bound::Declared(_)), []) => Some(Source::Here),
            _ => None,
        };
        source.ok_or_else(|| format!("`{}`, which it renders, is not followed to a component", said(root, members)))
    }

    /// The component `value` loads, when `value` is a call of React's `lazy`; inside, `None` when it does not say which.
    pub(super) fn lazy(&self, value: &Expression<'a>) -> Option<Option<Source>> {
        let Expression::CallExpression(call) = value.get_inner_expression() else { return None };
        let (root, members) = reference(&call.callee)?;
        let Some(Bound::Import { specifier: "react", name }) = self.bound(root) else { return None };
        if !matches!((name, &members[..]), ("lazy", [])) && !(matches!(name, "default" | "*") && members == ["lazy"]) {
            return None;
        }
        Some(call.arguments.first().and_then(Argument::as_expression).and_then(|load| loaded_module(load, "default")))
    }
}

fn said(root: &IdentifierReference, members: &[String]) -> String {
    std::iter::once(root.name.as_str()).chain(members.iter().map(String::as_str)).collect::<Vec<_>>().join(".")
}

/// `<root.a.b>` as its root and the members read off it.
fn member<'e, 'a>(it: &'e JSXMemberExpression<'a>) -> Option<(&'e IdentifierReference<'a>, Vec<String>)> {
    let (root, mut members) = match &it.object {
        JSXMemberExpressionObject::IdentifierReference(root) => (&**root, Vec::new()),
        JSXMemberExpressionObject::MemberExpression(inner) => member(inner)?,
        JSXMemberExpressionObject::ThisExpression(_) => return None,
    };
    members.push(it.property.name.to_string());
    Some((root, members))
}

/// Whether a prop's value is written out, and is no component.
fn plain(value: &JSXAttributeValue) -> bool {
    match value {
        JSXAttributeValue::StringLiteral(_) => true,
        JSXAttributeValue::ExpressionContainer(it) => it.expression.as_expression().is_none_or(plain_value),
        JSXAttributeValue::Element(_) | JSXAttributeValue::Fragment(_) => false,
    }
}

fn plain_value(value: &Expression) -> bool {
    match value.get_inner_expression() {
        Expression::StringLiteral(_) | Expression::NumericLiteral(_) | Expression::BooleanLiteral(_) | Expression::NullLiteral(_) | Expression::TemplateLiteral(_) => true,
        Expression::ArrayExpression(it) => it.elements.iter().all(|one| one.is_elision() || one.as_expression().is_some_and(plain_value)),
        Expression::ObjectExpression(it) => it.properties.iter().all(|one| matches!(one, ObjectPropertyKind::ObjectProperty(it) if plain_value(&it.value))),
        _ => false,
    }
}

/// The component the function `load` loads a module for, whose reader takes the export `takes`.
fn loaded_module(load: &Expression, takes: &str) -> Option<Source> {
    Some(match run(load, None, &[], takes)? {
        Loaded::Whole(specifier) => Source::Import { specifier, name: takes.to_owned() },
        Loaded::Given(specifier, name) => Source::Import { specifier, name },
        Loaded::Handed(specifier) => Source::Module { specifier },
        Loaded::Member(..) => return None,
    })
}

/// What the function `value` returns, called with `given`; `None` when it can return two things, or one not followed.
fn run(value: &Expression, given: Option<Loaded>, held: &[(String, Loaded)], takes: &str) -> Option<Loaded> {
    let (parameters, body, returned) = match value.get_inner_expression() {
        Expression::ArrowFunctionExpression(it) => (&it.params, it.body.as_function_body(), it.get_expression()),
        Expression::FunctionExpression(it) => (&it.params, it.body.as_deref(), None),
        _ => return None,
    };
    let mut held = held.to_vec();
    if let Some(given) = given {
        hold(&parameters.items.first()?.pattern, given, &mut held);
    }
    if let Some(returned) = returned {
        return loaded(returned, &held, takes);
    }
    for statement in &body?.statements {
        match statement {
            Statement::VariableDeclaration(it) if it.kind.is_const() => {
                for one in &it.declarations {
                    if let Some(value) = one.init.as_ref().and_then(|init| loaded(init, &held, takes)) {
                        hold(&one.id, value, &mut held);
                    }
                }
            }
            Statement::ReturnStatement(it) => return loaded(it.argument.as_ref()?, &held, takes),
            Statement::ExpressionStatement(_) | Statement::VariableDeclaration(_) => {}
            _ => return None,
        }
    }
    None
}

/// The names `pattern` gives to `value`, or to the members it takes off it.
fn hold(pattern: &BindingPattern, value: Loaded, held: &mut Held) {
    match (pattern, value) {
        (BindingPattern::BindingIdentifier(it), value) => held.push((it.name.to_string(), value)),
        (BindingPattern::ObjectPattern(it), Loaded::Whole(specifier)) => {
            for one in &it.properties {
                if let (Some(key), BindingPattern::BindingIdentifier(to)) = (one.key.static_name().and_then(|key| key.as_str().map(str::to_owned)), &one.value) {
                    held.push((to.name.to_string(), Loaded::Member(specifier.clone(), key)));
                }
            }
        }
        _ => {}
    }
}

fn loaded(value: &Expression, held: &[(String, Loaded)], takes: &str) -> Option<Loaded> {
    match value.get_inner_expression() {
        Expression::AwaitExpression(it) => loaded(&it.argument, held, takes),
        Expression::ImportExpression(it) => constant(&it.source).map(|specifier| Loaded::Whole(specifier.to_owned())),
        Expression::Identifier(it) => held.iter().rev().find(|(name, _)| *name == it.name.as_str()).map(|(_, value)| value.clone()),
        Expression::StaticMemberExpression(it) => match loaded(&it.object, held, takes)? {
            Loaded::Whole(specifier) => Some(Loaded::Member(specifier, it.property.name.to_string())),
            _ => None,
        },
        Expression::ObjectExpression(it) if closed(it) => match loaded(property(it, takes)?, held, takes)? {
            Loaded::Member(specifier, name) => Some(Loaded::Given(specifier, name)),
            _ => None,
        },
        Expression::CallExpression(it) => {
            let Expression::StaticMemberExpression(then) = &it.callee else { return None };
            if then.property.name != "then" {
                return None;
            }
            let given = loaded(&then.object, held, takes)?;
            let next = it.arguments.first()?.as_expression()?;
            match (next.get_inner_expression(), given) {
                (Expression::ArrowFunctionExpression(_) | Expression::FunctionExpression(_), given) => run(next, Some(given), held, takes),
                (_, Loaded::Whole(specifier)) => Some(Loaded::Handed(specifier)),
                _ => None,
            }
        }
        _ => None,
    }
}
