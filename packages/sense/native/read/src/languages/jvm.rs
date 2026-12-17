//! What a Java or Kotlin file asks for and what it publishes.
//!
//! One reader for both, because the two grammars answer the same two questions
//! with nodes that differ only in name ([`resolve_jvm.rs`](../../../src/resolve_jvm.rs)
//! carries the argument, and `jvm.test.ts` holds this reader to it).
//!
//! A parse error is unknown only **where an import could have been**: the top
//! level, where both grammars put the package and the imports. An `ERROR` node
//! inside a function body hides no import, so it costs nothing.
//!
//! A Java file's own package is asked for one name at a time: each name the
//! body uses where a type can stand, which Java's filename rule makes a file.
//! A package it imports on demand, `import p.*;`, is asked for the same names,
//! each as an item, so a name the package does not hold finds nothing.
//! A Kotlin file asks for its whole package, because a top-level function or
//! property it calls may live in any file there, and which one says only that
//! file's declarations, which no reader of this file sees.

use std::collections::HashSet;

use tree_sitter::{Node, Tree};

use super::shape::{Binding, Export, Kind, Read, Request};
use super::{declaration, file_private, kind_of, line_of, named_children, preorder, text_of};
use crate::grammar::Grammar;
use crate::harvest::SourceSymbol;

/// The suffix that makes a request name a package directory rather than a file.
const WHOLE_PACKAGE: &str = ".*";

struct Gathering {
    requests: Vec<Request>,
    exports: Vec<Export>,
    seen: HashSet<String>,
    broken: bool,
    /// A Java file's package, asked for by name once the body is read.
    package: Option<String>,
    /// The simple names single-type imports bind, which hide a same-package type.
    imported: HashSet<String>,
    /// What a Java file imports on demand, `p` for `import p.*;`, asked for each
    /// simple name the body uses once the body is read.
    on_demand: Vec<String>,
    /// The file's language, which says how far a declaration it does not
    /// publish reaches.
    grammar: Grammar,
}

pub fn read(source: &str, tree: &Tree, grammar: Grammar) -> Read {
    let root = tree.root_node();
    let mut held = Gathering {
        requests: Vec::new(),
        exports: Vec::new(),
        seen: HashSet::new(),
        broken: false,
        package: None,
        imported: HashSet::new(),
        on_demand: Vec::new(),
        grammar,
    };

    walk(root, source, &mut held);
    if grammar == Grammar::Java {
        let body = named_types(root, source, &held.imported);
        if let Some(package) = held.package.take() {
            for (name, line) in &body.types {
                want(&mut held, &format!("{package}.{name}"), name, *line, false, false);
            }
        }
        // An on-demand import brings in the types of its package the body names,
        // as the file's own package does. Each is an item, so it lands only on
        // the file of that name: `String` or a type of another import is silence.
        for package in std::mem::take(&mut held.on_demand) {
            for (name, line) in &body.types {
                want(&mut held, &format!("{package}.{name}"), name, *line, true, true);
            }
        }
        for (parts, line) in body.qualified {
            for depth in 2..=parts.len() {
                want(&mut held, &parts[..depth].join("."), &parts[depth - 1], line, true, false);
            }
        }
    }

    Read {
        requests: held.requests,
        exports: if held.exports.is_empty() {
            None
        } else {
            Some(held.exports)
        },
        unknown: held.broken.then(|| {
            let id = if grammar == Grammar::Java { "java" } else { "kotlin" };
            format!("did not parse cleanly as {id}, so what it imports may be incomplete.")
        }),
        ..Read::default()
    }
}

/// Both grammars list the package and the imports as children of the root, and
/// the node names are those of `tree-sitter-java` and `tree-sitter-kotlin-ng` —
/// the two this crate links. A name from another Kotlin grammar matches nothing
/// and reads every file as asking for nothing, which is how Kotlin lost its
/// imports here once already.
fn walk(node: Node, source: &str, held: &mut Gathering) {
    for child in named_children(node) {
        let line = line_of(child);
        if child.kind() == "ERROR" || child.is_missing() {
            held.broken = true;
        }
        match child.kind() {
            // The file's own package: visible without an import, and the edge
            // nothing else in the file would ever produce. See the module doc.
            "package_declaration" => held.package = dotted(child, source),
            "package_header" => {
                if let Some(name) = dotted(child, source) {
                    want(held, &format!("{name}{WHOLE_PACKAGE}"), "*", line, false, false);
                }
            }

            "import_declaration" | "import" => {
                let Some(name) = dotted(child, source) else {
                    continue;
                };
                // Kotlin leaves the `*` anonymous and Java may end the statement
                // with a semicolon after it, so the text is what has to be read.
                let wide = ends_wide(text_of(child, source));
                // Kotlin spells the name as a `qualified_identifier` even when it
                // is one segment, so a bare `identifier` beside it is the `as`
                // alias. In Java a bare `identifier` is the name itself.
                let alias = (child.kind() == "import")
                    .then(|| {
                        named_children(child)
                            .into_iter()
                            .find(|part| part.kind() == "identifier")
                    })
                    .flatten()
                    .map(|part| text_of(part, source).to_string());
                let last = name[name.rfind('.').map_or(0, |at| at + 1)..].to_string();
                let value = if wide {
                    if held.grammar == Grammar::Java {
                        held.on_demand.push(name.clone());
                    }
                    format!("{name}{WHOLE_PACKAGE}")
                } else {
                    held.imported.insert(alias.clone().unwrap_or_else(|| last.clone()));
                    name.clone()
                };
                want(held, &value, alias.as_deref().unwrap_or(&last), line, false, false);
            }

            _ => {
                if let Some(name) = declared(child, source).filter(|_| reach(child, source, held.grammar).is_none()) {
                    held.exports.push(Export {
                        exported: Some(name.clone()),
                        local: Some(name),
                        type_only: false,
                        line,
                        ..Export::default()
                    });
                }
            }
        }
    }
}

/// Every top-level declaration, each with the `/** */` block above it.
pub fn declarations(tree: &Tree, source: &str, grammar: Grammar) -> Vec<SourceSymbol> {
    let children = named_children(tree.root_node());
    (0..children.len())
        .filter_map(|at| {
            let node = children[at];
            let name = declared(node, source)?;
            let mut symbol = declaration(&children, at, name, kind_of(node.kind())?, source, |_| false);
            symbol.reach = reach(node, source, grammar);
            symbol.supertypes = supertypes(node, source);
            Some(symbol)
        })
        .collect()
}

/// The types a class, an interface, an enum, a record or an object writes
/// after `extends`, `implements` or Kotlin's `:`, each as it spells the name,
/// without its type arguments; none for a declaration that cannot write any.
pub(super) fn supertypes(node: Node, source: &str) -> Vec<String> {
    let mut names = Vec::new();
    if !TYPES.contains(&node.kind()) {
        return names;
    }
    for clause in named_children(node) {
        match clause.kind() {
            // Java: `extends A`, `implements B, C`, and an interface's `extends B, C`.
            "superclass" => names.extend(named_children(clause).first().and_then(|written| type_name(*written, source))),
            "super_interfaces" | "extends_interfaces" => {
                let listed = named_children(clause).into_iter().filter(|list| list.kind() == "type_list");
                names.extend(listed.flat_map(named_children).filter_map(|written| type_name(written, source)));
            }
            // Kotlin: `: A(), B, C by c`, each a delegation specifier.
            "delegation_specifiers" => names.extend(named_children(clause).into_iter().filter_map(|specifier| delegated(specifier, source))),
            _ => {}
        }
    }
    names
}

/// The declarations [`supertypes`] reads, in both grammars.
const TYPES: [&str; 5] = ["class_declaration", "interface_declaration", "enum_declaration", "record_declaration", "object_declaration"];

/// The type a Kotlin delegation specifier names: `A()` calls its constructor,
/// `B by b` delegates to a value, and `C` is the type alone.
fn delegated(specifier: Node, source: &str) -> Option<String> {
    let inner = named_children(specifier).into_iter().find(|child| child.kind() != "annotation")?;
    match inner.kind() {
        "constructor_invocation" | "explicit_delegation" => named_children(inner).into_iter().find_map(|written| type_name(written, source)),
        _ => type_name(inner, source),
    }
}

/// A type's name as written, its type arguments, nullability and annotations
/// left out: `a.b.C` of `a.b.C<D>`.
pub(super) fn type_name(written: Node, source: &str) -> Option<String> {
    match written.kind() {
        "type_identifier" | "scoped_type_identifier" => Some(text_of(written, source).to_string()),
        "generic_type" | "type" | "nullable_type" => named_children(written).into_iter().find_map(|inner| type_name(inner, source)),
        "user_type" => {
            let parts: Vec<&str> = named_children(written).into_iter().filter(|part| part.kind() == "identifier").map(|part| text_of(part, source)).collect();
            (!parts.is_empty()).then(|| parts.join("."))
        }
        _ => None,
    }
}

/// A top-level Kotlin `private` keeps a declaration to its file. Java has no
/// such thing: a top-level `private` does not compile, and its grammar writes
/// the keyword as an anonymous node that is no `visibility_modifier`.
const FILE_PRIVATE: [&str; 1] = ["private"];

/// The Java declarations a top-level `public` publishes; without it, JLS
/// §6.6.1 leaves the type to the files of its package.
const JAVA_TYPES: [&str; 5] = ["class_declaration", "interface_declaration", "enum_declaration", "record_declaration", "annotation_type_declaration"];

/// How far a top-level declaration reaches when it is not published: `file`
/// for a Kotlin `private`, `package` for a Java type without `public`, and
/// none for one any importer can name.
fn reach(node: Node, source: &str, grammar: Grammar) -> Option<&'static str> {
    match grammar {
        Grammar::Java => (JAVA_TYPES.contains(&node.kind()) && !modified(node, &["public"])).then_some("package"),
        _ => file_private(node, source, &FILE_PRIVATE).then_some("file"),
    }
}

/// Whether a Java `declaration` carries any of `words` among its modifiers,
/// which Java's grammar writes as anonymous tokens of `modifiers`.
pub(super) fn modified(declaration: Node, words: &[&str]) -> bool {
    named_children(declaration).into_iter().filter(|child| child.kind() == "modifiers").any(|modifiers| {
        let mut cursor = modifiers.walk();
        let found = modifiers.children(&mut cursor).any(|modifier| words.contains(&modifier.kind()));
        found
    })
}

fn want(held: &mut Gathering, value: &str, local: &str, line: u32, item: bool, binds: bool) {
    if value.is_empty() || !held.seen.insert(value.to_string()) {
        return;
    }
    held.requests.push(Request {
        value: value.to_string(),
        kind: Kind::Imports,
        bindings: vec![Binding {
            imported: local.to_string(),
            local: local.to_string(),
            type_only: false,
            line,
        }],
        line,
        // Always. See the module doc: nothing in the statement separates this
        // repository's packages from the platform's.
        guessed: true,
        item,
        binds,
    });
}

/// What a Java body names, as [`named_types`] reads it.
struct Body {
    /// Each simple name used where a type can stand, once, with its first line.
    types: Vec<(String, u32)>,
    /// Each qualified name a package may head, as its parts, with its line.
    qualified: Vec<(Vec<String>, u32)>,
}

/// Each name a Java file uses where a type can stand, once, with the line it
/// is first used on, as [`typed_names`] reads them, and each qualified name it
/// writes, as [`qualified_at`] finds them. A name the file declares, as a type
/// or a type parameter, or binds by a single-type import is left out of the
/// first: either hides a same-package type of that name. Those, and a value
/// the file declares, are left out of the second where they head a name:
/// a name in scope is no package. Nothing in the text says which part of a
/// qualified name is the type, so `read` asks for each prefix as an item.
fn named_types(root: Node, source: &str, imported: &HashSet<String>) -> Body {
    let mut used: Vec<Node> = Vec::new();
    let mut chains: Vec<Node> = Vec::new();
    let mut own: HashSet<String> = HashSet::new();
    let mut values: HashSet<String> = HashSet::new();
    preorder(root, |node| {
        own.extend(declared(node, source));
        if node.kind() == "type_parameter" {
            own.extend(named_children(node).into_iter().filter(|child| child.kind() == "type_identifier").map(|name| text_of(name, source).to_owned()));
        }
        values.extend(valued(node).into_iter().map(|name| text_of(name, source).to_owned()));
        let entered = typed_names(node, &mut used);
        if entered {
            chains.extend(named_children(node).into_iter().filter(|child| qualified_at(node, *child)));
        }
        entered
    });
    let mut seen = HashSet::new();
    let types = used
        .into_iter()
        .map(|node| (text_of(node, source), node))
        .filter(|(name, _)| !own.contains(*name) && !imported.contains(*name) && seen.insert(*name))
        .map(|(name, node)| (name.to_owned(), line_of(node)))
        .collect();
    let qualified = chains
        .into_iter()
        .filter_map(|chain| {
            let mut parts = Vec::new();
            parted(chain, source, &mut parts).then_some((parts, line_of(chain)))
        })
        .filter(|(parts, _)| {
            let head = parts[0].as_str();
            !own.contains(head) && !imported.contains(head) && !values.contains(head)
        })
        .collect();
    Body { types, qualified }
}

/// Whether `child` of `parent` is a whole qualified name: a type, a field
/// access, which a call's receiver also is, or an annotation's name, and not
/// the left part of a longer one.
fn qualified_at(parent: Node, child: Node) -> bool {
    match child.kind() {
        "scoped_type_identifier" => parent.kind() != "scoped_type_identifier",
        "field_access" => parent.kind() != "field_access" || parent.child_by_field_name("object").map(|object| object.id()) != Some(child.id()),
        "scoped_identifier" => matches!(parent.kind(), "marker_annotation" | "annotation"),
        _ => false,
    }
}

/// The parts of a qualified name, pushed onto `parts`, when each is a plain
/// name: `this`, a call or a type argument inside one makes it no package's.
fn parted(node: Node, source: &str, parts: &mut Vec<String>) -> bool {
    let (left, right) = match node.kind() {
        "identifier" | "type_identifier" => {
            parts.push(text_of(node, source).to_owned());
            return true;
        }
        "field_access" => (node.child_by_field_name("object"), node.child_by_field_name("field")),
        "scoped_identifier" => (node.child_by_field_name("scope"), node.child_by_field_name("name")),
        "scoped_type_identifier" => {
            let plain: Vec<Node> = named_children(node).into_iter().filter(|part| !matches!(part.kind(), "marker_annotation" | "annotation")).collect();
            (plain.first().copied(), plain.get(1).copied().filter(|_| plain.len() == 2))
        }
        _ => return false,
    };
    match (left, right) {
        (Some(left), Some(right)) => parted(left, source, parts) && parted(right, source, parts),
        _ => false,
    }
}

/// The names `node` declares as values: a field, a local, a parameter, an
/// enum constant, a resource or a pattern variable.
fn valued(node: Node) -> Vec<Node> {
    match node.kind() {
        "variable_declarator" | "formal_parameter" | "catch_formal_parameter" | "enum_constant" | "resource" | "enhanced_for_statement" | "instanceof_expression" => {
            node.child_by_field_name("name").into_iter().collect()
        }
        "inferred_parameters" | "type_pattern" | "record_pattern_component" => named_children(node).into_iter().filter(|child| child.kind() == "identifier").collect(),
        "lambda_expression" => identifier(node.child_by_field_name("parameters")).into_iter().collect(),
        _ => Vec::new(),
    }
}

/// The nodes of `node`'s own children that name a type where a Java body can
/// write one, pushed onto `used`: a type, the left end of a qualified name or
/// a method reference or a record pattern, and an annotation. A qualified
/// name's later parts are a member or a nested type of the first, so only the
/// first is named. A type parameter declares its name rather than using it.
/// Says whether the nodes under `node` can name one: an import's cannot, and
/// a package's only through its annotations, pushed here.
///
/// Read from the parent, which says what each child is: a node's own parent
/// costs a walk down from the root to find.
pub(super) fn typed_names<'tree>(node: Node<'tree>, used: &mut Vec<Node<'tree>>) -> bool {
    match node.kind() {
        // A package name is no type, but an annotation on it names one.
        "package_declaration" => {
            used.extend(named_children(node).into_iter().filter(|child| matches!(child.kind(), "marker_annotation" | "annotation")).filter_map(|annotation| leftmost(annotation.child_by_field_name("name"))));
            return false;
        }
        "import_declaration" => return false,
        "method_invocation" | "field_access" => used.extend(identifier(node.child_by_field_name("object"))),
        "marker_annotation" | "annotation" => used.extend(leftmost(node.child_by_field_name("name"))),
        // The grammar spells a record pattern's type as a name, not a type.
        "record_pattern" => used.extend(leftmost(named_children(node).into_iter().next())),
        "method_reference" => used.extend(identifier(node.named_child(0))),
        _ => {}
    }
    match node.kind() {
        "type_parameter" => {}
        "scoped_type_identifier" => used.extend(node.named_child(0).filter(|child| child.kind() == "type_identifier")),
        _ => used.extend(named_children(node).into_iter().filter(|child| child.kind() == "type_identifier")),
    }
    true
}

fn identifier(child: Option<Node>) -> Option<Node> {
    child.filter(|child| child.kind() == "identifier")
}

/// The first part of a qualified name, `Config` of `Config.Property`.
fn leftmost(mut child: Option<Node>) -> Option<Node> {
    while let Some(scoped) = child.filter(|child| child.kind() == "scoped_identifier") {
        child = scoped.child_by_field_name("scope");
    }
    identifier(child)
}

/// `/\*\s*;?\s*$/` — a statement whose last written character is a wildcard.
fn ends_wide(text: &str) -> bool {
    let mut rest = text.trim_end();
    if let Some(cut) = rest.strip_suffix(';') {
        rest = cut.trim_end();
    }
    rest.ends_with('*')
}

/// Declarations a file publishes to its package and to anything importing it,
/// unless [`FILE_PRIVATE`] keeps one to its file, or a missing Java `public`
/// to its package.
pub(super) const DECLARATIONS: [&str; 9] = [
    "class_declaration",
    "interface_declaration",
    "enum_declaration",
    "record_declaration",
    "annotation_type_declaration",
    "object_declaration",
    "function_declaration",
    "property_declaration",
    "type_alias",
];

pub(super) fn declared(node: Node, source: &str) -> Option<String> {
    if !DECLARATIONS.contains(&node.kind()) {
        return None;
    }
    // Both grammars name the field on a class, an interface, an object and a
    // function. Kotlin's `typealias` puts its name in `type`, and a top-level
    // `val` or `var` holds it one level down, in its `variable_declaration` —
    // a destructuring one declares several names and publishes none here.
    let name = match node.kind() {
        "type_alias" => node.child_by_field_name("type"),
        "property_declaration" => named_children(node)
            .into_iter()
            .find(|child| child.kind() == "variable_declaration")
            .and_then(|variable| {
                named_children(variable)
                    .into_iter()
                    .find(|part| part.kind() == "identifier")
            }),
        _ => node.child_by_field_name("name"),
    }?;
    Some(text_of(name, source).to_string())
}

/// The dotted name inside a package or import statement, however it is spelled.
fn dotted(node: Node, source: &str) -> Option<String> {
    let name = named_children(node).into_iter().find(|child| {
        matches!(
            child.kind(),
            "scoped_identifier" | "qualified_identifier" | "identifier"
        )
    })?;
    // Kotlin's `qualified_identifier` holds `identifier` children with the dots
    // between them as anonymous nodes, so its own text is already the dotted
    // name. Java's `scoped_identifier` is the same shape. Whitespace is possible
    // in neither, but a line break inside one would be, so it is taken out.
    let text: String = text_of(name, source)
        .chars()
        .filter(|character| !character.is_whitespace())
        .collect();
    (!text.is_empty()).then_some(text)
}
