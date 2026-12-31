//! What a Rust file asks for and what it publishes.
//!
//! `resolve_rust.rs` carries the argument, and
//! `rust.test.ts` holds this reader to it, and `rust_tests.rs` to the items a
//! macro call writes: a `mod` declaration names a file and
//! can be a hole, a `use` path names an item whose module prefix is a fact about
//! the disk, so every `use` is guessed and a written `mod` beats it.

use std::collections::{BTreeMap, HashMap};

use tree_sitter::{Node, Range, Tree};

use super::rust_js_export::{js_export, napi_module};
use super::rust_paths::{anchored, called, name_of, qualified, scope_of, unraw, used, Named, Scope, Written};
use super::shape::{Binding, Export, Kind, Read, Request, NAMESPACE_NAME};
use super::{declaration, kind_of, line_of, named_children, text_of, visibility, RustKind};
use crate::grammar::{self, Grammar};
use crate::harvest::SourceSymbol;

struct Gathering {
    requests: Vec<Request>,
    exports: Vec<Export>,
    at: HashMap<String, usize>,
    /// The paths called whole that a `use` also names, by path.
    called: BTreeMap<String, Request>,
    broken: bool,
}

pub fn read(source: &str, tree: &Tree) -> Read {
    let root = tree.root_node();
    let mut held = Gathering {
        requests: Vec::new(),
        exports: Vec::new(),
        at: HashMap::new(),
        called: BTreeMap::new(),
        broken: false,
    };

    block(root, source, &[], None, &mut held);
    held.requests.extend(std::mem::take(&mut held.called).into_values());

    Read {
        requests: held.requests,
        exports: if held.exports.is_empty() {
            None
        } else {
            Some(held.exports)
        },
        unknown: held.broken.then(|| {
            "did not parse cleanly as Rust, so what it imports may be incomplete.".to_owned()
        }),
        ..Read::default()
    }
}

/// Every item the file declares, `pub` or not, each with the doc lines above
/// it and past its attributes. One inside an inline module is named on the
/// path from the file's own module, `tests::fixture`, the way rustdoc names it.
/// The file's export list names only the outermost module, so one that is
/// `pub` or `pub(crate)`, as every inline module around it is, says itself that
/// another file can name it. The outermost module may be `pub(super)` too: the
/// module that names is another file's.
pub fn declarations(tree: &Tree, source: &str) -> Vec<SourceSymbol> {
    let mut held = Vec::new();
    declared_in(tree.root_node(), source, &[], true, None, &mut held);
    held
}

/// `open` is whether every inline module of `prefix` can be named from another file, and `namespace`
/// what the one `node` is the body of gives its items in JavaScript.
fn declared_in(node: Node, source: &str, prefix: &[String], open: bool, namespace: Option<&str>, held: &mut Vec<SourceSymbol>) {
    let children = named_children(node);
    let written = written_among(&children, source);
    let children = spliced(&children, &written);
    for at in 0..children.len() {
        let node = children[at];
        let Some(name) = (match node.rust_kind() {
            "mod_item" | "macro_definition" => node.child_by_field_name("name"),
            _ => named(node),
        }) else {
            continue;
        };
        let Some(kind) = kind_of(node.rust_kind()) else { continue };
        // The binding macros read the name as it is spelled.
        let spelled = text_of(name, source);
        let path: Vec<String> = prefix.iter().cloned().chain([unraw(spelled).to_string()]).collect();
        let from = visible_from(node, source);
        let leaves = if prefix.is_empty() { published(node, source) } else { from == Visible::Crate };
        // A `macro_rules!` has no module path: it is named as written.
        let is_macro = node.rust_kind() == "macro_definition";
        let named = if is_macro { path[path.len() - 1].clone() } else { path.join("::") };
        let mut symbol = declaration(&children, at, named, kind, source, between_doc_and_item);
        symbol.reach = match (prefix.is_empty(), from != Visible::Inside) {
            // It is in scope by where it is written, and `#[macro_export]` or
            // `#[macro_use]` carry it further: never by the module rule an
            // item's visibility follows.
            _ if is_macro => None,
            (true, _) | (false, false) => Some("module"),
            (false, true) if open && leaves => Some("exported"),
            // It reaches as far as the private modules around it let it,
            // which the item alone does not say.
            (false, true) => None,
        };
        symbol.js_export = js_export(&attributes(&children[..at]), spelled, kind, namespace, source);
        held.push(symbol);
        if let Some(body) = (node.rust_kind() == "mod_item").then(|| node.child_by_field_name("body")).flatten() {
            let namespace = napi_module(&attributes(&children[..at]), spelled, source);
            declared_in(body, source, &path, open && leaves, namespace.as_deref(), held);
        }
    }
}

/// The macro calls among `children` that write items, each with what it writes.
pub(super) fn written_among<'t>(children: &[Node<'t>], source: &str) -> Vec<(Node<'t>, Tree)> {
    children.iter().filter_map(|child| Some((*child, written_in(*child, source)?))).collect()
}

/// `children` with the items each macro call among them writes right after
/// the call, read as if written in its place.
pub(super) fn spliced<'a>(children: &[Node<'a>], written: &'a [(Node<'a>, Tree)]) -> Vec<Node<'a>> {
    let mut all = Vec::with_capacity(children.len());
    for child in children {
        all.push(*child);
        if let Some((_, tree)) = written.iter().find(|(call, _)| call == child) {
            all.extend(named_children(tree.root_node()));
        }
    }
    all
}

/// The macro call a node in an item's place is: the node itself, or the call
/// a statement `call!( … );` holds.
pub(super) fn call_of(node: Node) -> Option<Node> {
    match node.rust_kind() {
        "macro_invocation" => Some(node),
        "expression_statement" => node.named_child(0).filter(|call| call.rust_kind() == "macro_invocation"),
        _ => None,
    }
}

/// The items a macro call written in an item's place writes, parsed from its
/// arguments as if nothing else were written, each keeping its line in the
/// file: `self_cell!( … struct Opened … )`, `thread_local! { static … }`. A
/// macro may take any tokens and expand them to anything, so only arguments
/// that parse cleanly as Rust count, and a call such as `paste!` that reshapes
/// its tokens writes nothing here.
fn written_in(node: Node, source: &str) -> Option<Tree> {
    let call = call_of(node)?;
    let tokens = named_children(call).into_iter().find(|child| child.rust_kind() == "token_tree")?;
    let (open, close) = (tokens.child(0)?, tokens.child(tokens.child_count().checked_sub(1)?)?);
    if open.end_byte() >= close.start_byte() {
        return None;
    }
    let range = Range {
        start_byte: open.end_byte(),
        end_byte: close.start_byte(),
        start_point: open.end_position(),
        end_point: close.start_position(),
    };
    let written = grammar::parse_within(Grammar::Rust, source, range)?;
    let root = written.root_node();
    let item = |item: &Node| item.rust_kind() == "use_declaration" || kind_of(item.rust_kind()).is_some();
    (!root.has_error() && named_children(root).iter().any(item)).then_some(written)
}

/// What rustdoc attaches a doc across: an attribute, and a plain comment, which
/// the lexer drops before rustdoc sees a token. The grammar marks a doc comment
/// `outer` or `inner`, so a comment with neither is plain.
fn between_doc_and_item(node: Node) -> bool {
    match node.rust_kind() {
        "attribute_item" => true,
        "line_comment" | "block_comment" => node.child_by_field_name("outer").is_none() && node.child_by_field_name("inner").is_none(),
        _ => false,
    }
}

/// `prefix` is the inline-module path this block sits inside. `mod b;` inside
/// `mod a { … }` is the file `a/b.rs`, so the nesting has to be carried down,
/// and `self` and `super` in a `use` name that module, not the file. `around` is
/// the scope of the block it sits in.
fn block(node: Node, source: &str, prefix: &[String], around: Option<&Scope>, held: &mut Gathering) {
    let top = prefix.is_empty();
    let children = named_children(node);
    let written = written_among(&children, source);
    let children = spliced(&children, &written);
    let scope = scope_of(&children, source, prefix, around);
    for (at, child) in children.iter().enumerate() {
        if child.rust_kind() == "ERROR" || child.is_missing() {
            held.broken = true;
        }
        match child.rust_kind() {
            "mod_item" => {
                let Some(name) = child
                    .child_by_field_name("name")
                    .map(|name| name_of(name, source).to_string())
                else {
                    continue;
                };
                let body = child.child_by_field_name("body");
                let line = line_of(*child);

                match body {
                    None => {
                        // A declaration. `#[path = "…"]` on the statement above
                        // replaces the name with a filename; it is a preceding
                        // sibling, not a child.
                        // Inside an inline module the spelled path starts at
                        // that module's directory, so it is emitted after the
                        // module: `mod inline { #[path = "other.rs"] mod
                        // inner; }` is `self::inline/other.rs`. Which directory
                        // that is depends on the file, and the resolver owns it.
                        let spelled = attributes(&children[..at])
                            .iter()
                            .find_map(|attribute| path_attribute(*attribute, source))
                            .map(|spelled| if top { spelled } else { format!("self::{}/{spelled}", prefix.join("::")) });
                        let value = spelled.unwrap_or_else(|| {
                            let mut path = vec!["self".to_string()];
                            path.extend_from_slice(prefix);
                            path.push(name.clone());
                            path.join("::")
                        });
                        want(
                            held,
                            Request {
                                value,
                                kind: Kind::Imports,
                                // The file is taken whole, as a module bound
                                // under its name: no item of it is imported.
                                bindings: vec![Binding {
                                    imported: NAMESPACE_NAME.to_string(),
                                    local: name.clone(),
                                    type_only: false,
                                    line,
                                }],
                                line,
                                guessed: false,
                                item: false,
                                binds: false,
                                prefix: false,
                            },
                        );
                    }
                    Some(body) => {
                        // FIXME: a `#[path = "foo"]` on this inline module
                        // makes `foo` the directory of the modules inside it;
                        // the name is carried instead (`rust.test.ts` todo).
                        let mut inner = prefix.to_vec();
                        inner.push(name.clone());
                        block(body, source, &inner, Some(&scope), held);
                    }
                }

                if top && published(*child, source) {
                    held.exports.push(Export {
                        exported: Some(name.clone()),
                        local: Some(name),
                        type_only: false,
                        line,
                        ..Export::default()
                    });
                }
            }

            "use_declaration" => {
                let Some(argument) = child.child_by_field_name("argument") else {
                    continue;
                };
                let line = line_of(*child);
                let shared = published(*child, source);
                for (path, local, glob) in used(argument, source, &Written::default()) {
                    // A path that names the file itself, as `use super::*`
                    // in a `mod tests` does, asks for nothing.
                    let path = anchored(path, &scope);
                    if path == ["self"] {
                        continue;
                    }
                    let value = path.join("::");
                    let last = path.last().cloned().unwrap_or_else(|| value.clone());
                    let local = local.unwrap_or_else(|| last.clone());
                    want(
                        held,
                        Request {
                            value: value.clone(),
                            kind: Kind::Imports,
                            bindings: vec![Binding {
                                imported: last.clone(),
                                local: local.clone(),
                                type_only: false,
                                line,
                            }],
                            line,
                            // Always. See the module doc: which prefix of a
                            // `use` is a module is a fact about the disk, not
                            // about the statement.
                            guessed: true,
                            // A `use` may name a module, and is counted as it always was.
                            item: false,
                            binds: false,
                            // `a::*` takes what is inside `a`, never an item `a`
                            // beside the module.
                            prefix: glob,
                        },
                    );
                    // `pub use` is a re-export, and is the only thing in Rust
                    // that republishes a name this file did not declare.
                    // At the top only: one inside `mod inner` publishes
                    // `inner::B`, which is no name of the file.
                    if shared && top {
                        held.exports.push(Export {
                            // `pub use a::*` binds no name: every one `a` has.
                            exported: (!glob).then_some(local),
                            from: Some(value),
                            imported: Some(if glob { NAMESPACE_NAME.to_string() } else { last }),
                            type_only: false,
                            line,
                            ..Export::default()
                        });
                    }
                }
            }

            _ => {
                let mut found = Vec::new();
                // Items a macro call writes are spliced in after it, and read
                // in the inline module they sit in: here only its name is.
                let call = written.iter().any(|(call, _)| call == child).then(|| call_of(*child)).flatten();
                match call {
                    Some(call) => called(call, source, &scope, &mut found),
                    None => qualified(*child, source, &scope, &mut found),
                }
                for Named { path, binding, line, item, prefix } in found {
                    want(
                        held,
                        Request {
                            value: path.join("::"),
                            kind: Kind::Imports,
                            bindings: vec![Binding {
                                imported: binding.clone(),
                                local: binding,
                                type_only: false,
                                line,
                            }],
                            line,
                            // As a `use`: the module tree says which segment is the item.
                            guessed: true,
                            item,
                            binds: false,
                            prefix,
                        },
                    );
                }
                if !top {
                    continue;
                }
                if let Some(name) = named(*child).map(|name| name_of(name, source).to_string()) {
                    if published(*child, source) {
                        held.exports.push(Export {
                            exported: Some(name.clone()),
                            local: Some(name),
                            type_only: false,
                            line: line_of(*child),
                            ..Export::default()
                        });
                    }
                }
            }
        }
    }
}

/// The attributes written directly above the item that follows `before`, nearest first.
fn attributes<'tree>(before: &[Node<'tree>]) -> Vec<Node<'tree>> {
    before
        .iter()
        .rev()
        .take_while(|node| matches!(node.rust_kind(), "attribute_item" | "line_comment" | "block_comment"))
        .filter(|node| node.rust_kind() == "attribute_item")
        .copied()
        .collect()
}

fn want(held: &mut Gathering, request: Request) {
    let Some(index) = held.at.get(&request.value).copied() else {
        held.at.insert(request.value.clone(), held.requests.len());
        held.requests.push(request);
        return;
    };
    // Written beats guessed. One `mod order;` and one `use self::order::X` name
    // the same file, and the first is the one that can be a hole. A `use` beats
    // an item asked for by the same path: `use crate::graph;` imports the module
    // a `crate::graph::reach()` also passes through, and that path whole beats
    // what a longer one passes through.
    let least = |request: &Request| (request.guessed, request.item, request.prefix);
    let kept = &mut held.requests[index];
    let other = if least(kept) > least(&request) { std::mem::replace(kept, request) } else { request };
    // `use tiny::add` may take the module and `tiny::add(1)` takes the function
    // beside it, so the call is asked for too.
    if other.item && !other.prefix && !kept.item {
        held.called.entry(other.value.clone()).or_insert(other);
    }
}

/// Item kinds whose `name` field is a name this crate can publish.
pub(super) const ITEMS: [&str; 8] = [
    "function_item",
    "struct_item",
    "enum_item",
    "union_item",
    "trait_item",
    "type_item",
    "const_item",
    "static_item",
];

fn named(node: Node) -> Option<Node> {
    if !ITEMS.contains(&node.rust_kind()) {
        return None;
    }
    node.child_by_field_name("name")
}

/// How far the visibility an item is written with lets it be named, before the
/// modules around it are asked.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Visible {
    /// In its own module alone: no `pub`, or `pub(self)` and `pub(in self)`, which are none.
    Inside,
    /// Up to a module above it, by `pub(super)` or `pub(in a::b)`. Inside an
    /// inline module that one may be this file's; at a file's top it is another's.
    Above,
    /// In the whole crate at least.
    Crate,
}

fn visible_from(node: Node, source: &str) -> Visible {
    let mut cursor = node.walk();
    let written = node
        .named_children(&mut cursor)
        .find(|child| child.rust_kind() == "visibility_modifier")
        .map(|modifier| visibility(modifier, source));
    match written.as_deref() {
        None | Some("pub(self)" | "pub(inself)") => Visible::Inside,
        Some("pub" | "pub(crate)" | "pub(incrate)") => Visible::Crate,
        Some(_) => Visible::Above,
    }
}

/// Whether another file can name an item written at a file's top.
fn published(node: Node, source: &str) -> bool {
    visible_from(node, source) != Visible::Inside
}

/// The filename in `#[path = "other.rs"]`, when `node` is that attribute.
fn path_attribute(node: Node, source: &str) -> Option<String> {
    if node.rust_kind() != "attribute_item" {
        return None;
    }
    let attribute = named_children(node)
        .into_iter()
        .find(|child| child.rust_kind() == "attribute")?;
    let parts = named_children(attribute);
    let key = parts.first()?;
    if text_of(*key, source) != "path" {
        return None;
    }
    let value = attribute
        .child_by_field_name("value")
        .or_else(|| parts.get(1).copied())?;
    if !value.rust_kind().ends_with("string_literal") {
        return None;
    }
    Some(unquoted(text_of(value, source)))
}

/// `/^[a-z]*"|"$/g` — the opening quote with whatever prefixes it, and the closing one.
fn unquoted(text: &str) -> String {
    let lead = text
        .find(|character: char| !character.is_ascii_lowercase())
        .unwrap_or(text.len());
    let rest = if text[lead..].starts_with('"') {
        &text[lead + 1..]
    } else {
        text
    };
    rest.strip_suffix('"').unwrap_or(rest).to_string()
}

#[cfg(test)]
#[path = "rust_tests.rs"]
mod tests;
