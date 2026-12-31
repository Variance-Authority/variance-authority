//! The paths a Rust module names an item by, anchored where the module tree
//! can follow them.
//!
//! A `use` is one such path and a type or an expression written as
//! `crate::a::Name` is another. Each is told where it starts — the crate root,
//! the file's own module, its parent, or a name from outside the file — and
//! nothing more: which segments are modules and which is the item is the
//! module tree's answer, and `resolve_rust.rs` reads it from the `mod` lines.
//! It also says whether an outside name is a crate of the repository: `tiny` in
//! `tiny::a::a(1)` and `std` in `std::mem::take(x)` read alike here.

// compass: variance-authority.reach.source-scan

use std::borrow::Cow;
use std::collections::{HashMap, HashSet};

use tree_sitter::Node;

use super::{line_of, named_children, preorder, text_of, RustKind};

/// The name a node spells. `r#` before it says that a word of the language is
/// a name here, and is no part of the name: `r#gen` and `gen` are one module,
/// and rustc reads `src/gen.rs` for both.
pub fn name_of<'s>(node: Node, source: &'s str) -> &'s str {
    unraw(text_of(node, source))
}

pub(super) fn unraw(name: &str) -> &str {
    name.strip_prefix("r#").unwrap_or(name)
}

/// A name or a module path somebody asks by, spelled as the index keeps it:
/// `r#gen::r#match` is `gen::match`.
pub fn unraw_path(path: &str) -> Cow<'_, str> {
    if !path.contains("r#") {
        return Cow::Borrowed(path);
    }
    Cow::Owned(path.split("::").map(unraw).collect::<Vec<_>>().join("::"))
}

/// A path as it is written. `outside` is true for one with a leading `::`,
/// which starts at a crate's name, or at the name an `extern crate … as` gives
/// one, and never at a module of the file or a name a `use` of it binds.
#[derive(Clone, Default)]
pub(super) struct Written {
    pub(super) outside: bool,
    pub(super) segments: Vec<String>,
}

impl Written {
    /// This path, and `node` written after it.
    fn then(&self, node: Node, source: &str) -> Written {
        let mut path = self.clone();
        path.outside |= leads(node, source);
        path.segments.extend(segments(Some(node), source));
        path
    }
}

/// Whether `node`, a path or a list of a `use`, is written with a leading `::`.
fn leads(node: Node, source: &str) -> bool {
    text_of(node, source).starts_with("::")
}

/// What a block of items can start a path with: the inline modules it sits
/// inside, the modules it declares, the path each name its `use` lines bind
/// stands for, and the crate each `extern crate … as` line renames.
pub(super) struct Scope {
    prefix: Vec<String>,
    mods: HashSet<String>,
    bound: HashMap<String, Vec<String>>,
    crates: HashMap<String, Vec<String>>,
}

/// One path an item is named by: the path from its anchor, the name it takes,
/// and the line it is written on. `item` is false for a macro called by its
/// path: a macro the crate exports is named from the crate's root, which does
/// not declare it, so it lands where a `use` of it lands. `prefix` is true for
/// what a longer path passes through, which is a module or a type.
pub(super) struct Named {
    pub(super) path: Vec<String>,
    pub(super) binding: String,
    pub(super) line: u32,
    pub(super) item: bool,
    pub(super) prefix: bool,
}

/// What the block's paths can start with besides `crate`, `self`, `super` and
/// a crate's name: the modules it declares, and the names its `use` and
/// `extern crate` lines bind. A glob binds no name a path could start with, so
/// what `use super::*` brings into an inline module is not known here. `use
/// log::log;` leaves `log::` the crate's, since what it binds is most often a
/// macro or a function, which starts no path. `around` is the scope of the
/// block this one sits in: the crates renamed there keep their names here.
pub(super) fn scope_of(children: &[Node], source: &str, prefix: &[String], around: Option<&Scope>) -> Scope {
    let written = |node: &Node, field| node.child_by_field_name(field).map(|name| name_of(name, source).to_string());
    let of_kind = |kind| children.iter().filter(move |child| child.rust_kind() == kind);
    let mut scope = Scope {
        prefix: prefix.to_vec(),
        mods: of_kind("mod_item").filter_map(|child| written(child, "name")).collect(),
        bound: HashMap::new(),
        crates: around.map(|scope| scope.crates.clone()).unwrap_or_default(),
    };
    for child in of_kind("extern_crate_declaration") {
        if let (Some(name), Some(alias)) = (written(child, "name"), written(child, "alias")) {
            scope.crates.insert(alias, vec![if name == "self" { "crate".to_string() } else { name }]);
        }
    }
    let mut bound = Vec::new();
    let uses = of_kind("use_declaration").filter_map(|child| child.child_by_field_name("argument"));
    for (path, local, glob) in uses.flat_map(|argument| used(argument, source, &Written::default())) {
        if let Some(local) = binding(&path.segments, local, glob) {
            let full = anchored(path, &scope);
            if full[0] != local {
                bound.push((local, full));
            }
        }
    }
    scope.bound.extend(bound);
    scope
}

impl Scope {
    /// `path`, which starts at a module this block declares, from the file.
    fn own(&self, path: &[String]) -> Vec<String> {
        let mut full = vec!["self".to_string()];
        full.extend_from_slice(&self.prefix);
        full.extend_from_slice(path);
        full
    }
}

/// `path` as the file's own module reads it: `crate` as written, `self` and
/// `super` from the file rather than from the inline module the path sits in,
/// and a module or a name this block declares or binds spelled out from the
/// file. A path that starts with any other name, as a crate's does, stays as
/// written. After a leading `::` only a crate's new name is spelled out.
pub(super) fn anchored(path: Written, scope: &Scope) -> Vec<String> {
    let Written { outside, segments } = path;
    match segments.first().map(String::as_str) {
        None | Some("crate") => segments,
        Some("self" | "super") => folded(&segments, &scope.prefix),
        Some(name) if !outside && scope.mods.contains(name) => scope.own(&segments),
        Some(name) => match scope.bound.get(name).filter(|_| !outside).or_else(|| scope.crates.get(name)) {
            Some(bound) => bound.iter().chain(&segments[1..]).cloned().collect(),
            None => segments,
        },
    }
}

/// `self` and `super` inside `mod a { mod b { … } }` read from the file:
/// `super` in `b` is `self::a`, and a `super` past the file's own inline
/// modules is the file's parent.
fn folded(path: &[String], prefix: &[String]) -> Vec<String> {
    let climbs = path.iter().take_while(|segment| *segment == "super").count();
    let (kept, rest) = if climbs == 0 {
        (prefix.len(), &path[1..])
    } else if climbs <= prefix.len() {
        (prefix.len() - climbs, &path[climbs..])
    } else {
        let mut full = vec!["super".to_string(); climbs - prefix.len()];
        full.extend_from_slice(&path[climbs..]);
        return full;
    };
    let mut full = vec!["self".to_string()];
    full.extend_from_slice(&prefix[..kept]);
    full.extend_from_slice(rest);
    full
}

/// Every path under `node` that names an item from an anchor, outermost
/// first. A `use`, a `mod`, an attribute and a visibility are read elsewhere
/// or name no item.
pub(super) fn qualified(node: Node, source: &str, scope: &Scope, found: &mut Vec<Named>) {
    preorder(node, |current| current.is_named() && entered(current, source, scope, found));
}

/// The path a macro call names its macro by, and nothing of its arguments.
pub(super) fn called(call: Node, source: &str, scope: &Scope, found: &mut Vec<Named>) {
    if let Some(path) = call.child_by_field_name("macro").and_then(|name| written(name, source)).filter(|path| path.segments.len() > 1) {
        named(path, line_of(call), true, scope, found);
    }
}

/// Whether the paths under `node` are still to read, after reading its own.
fn entered(node: Node, source: &str, scope: &Scope, found: &mut Vec<Named>) -> bool {
    match node.rust_kind() {
        "use_declaration" | "mod_item" | "attribute_item" | "inner_attribute_item" | "visibility_modifier"
        | "extern_crate_declaration" => false,
        "scoped_identifier" | "scoped_type_identifier" => match written(node, source) {
            Some(path) => {
                named(path, line_of(node), false, scope, found);
                false
            }
            None => true,
        },
        // Its path is read again below as an item, which the call wins over.
        "macro_invocation" => {
            called(node, source, scope, found);
            true
        }
        // A macro's arguments and the body of a `macro_rules!` are tokens, and
        // a path among them is one too.
        // Most hold no `::`, and nothing under one that holds none is a path.
        "token_tree" | "token_repetition" => {
            let paths = text_of(node, source).contains("::");
            if paths {
                tokens(node, source, scope, found);
            }
            paths
        }
        _ => true,
    }
}

/// The paths among a macro's arguments, or in its body.
fn tokens(node: Node, source: &str, scope: &Scope, found: &mut Vec<Named>) {
    let mut cursor = node.walk();
    token_paths(node.children(&mut cursor), source, |outside, names, call| {
        // One name alone is no path.
        if names.len() > 1 {
            let segments = names.iter().map(|name| name_of(*name, source).to_string()).collect();
            named(Written { outside, segments }, line_of(names[0]), call, scope, found);
        }
    });
}

/// The one reading of a macro's arguments and body, which are tokens and not a
/// tree: whether a leading `::` starts the run, each run of names joined by
/// `::`, a single name included, and whether a `!` after it calls it as a
/// macro. A tree nested among them is given alone, for the caller to
/// enter. A name after `.` is a field, and what follows a macro variable's `::`
/// is a path nobody can tell. After `>`, a `::` may go on from a type or start
/// a path: it is given as a start, since the tail of a type names no crate.
/// `str`, `default`, `union` and `gen` are words of Rust's own that a module
/// may take as its name. `in`, `dyn`, a lifetime and a label come as names and
/// are none.
pub(super) fn token_paths<'a>(tokens: impl Iterator<Item = Node<'a>>, source: &str, mut read: impl FnMut(bool, &[Node<'a>], bool)) {
    let mut held: Vec<Node> = Vec::new();
    let mut outside = false;
    let mut before = "";
    for token in tokens {
        let kind = match token.rust_kind() {
            "identifier" if before == "'" || matches!(text_of(token, source), "in" | "dyn") => "keyword",
            kind => kind,
        };
        if matches!(kind, "line_comment" | "block_comment") {
            continue;
        }
        let joined = before == "::";
        let name = matches!(kind, "identifier" | "crate" | "self" | "super" | "default" | "union" | "gen") || (joined && kind == "primitive_type");
        if kind != "::" && !(name && joined) && !held.is_empty() {
            read(outside, &held, kind == "!");
            held.clear();
        }
        if held.is_empty() && !(name && joined) {
            outside = kind == "::" && !matches!(before, "identifier" | "primitive_type" | "metavariable" | "::");
        }
        if name && if joined { outside || !held.is_empty() } else { before != "." } {
            held.push(token);
        }
        if matches!(kind, "token_tree" | "token_repetition") {
            read(false, &[token], false);
        }
        before = kind;
    }
    if !held.is_empty() {
        read(outside, &held, false);
    }
}

/// Every prefix of a path past its anchor, each as the item it would name:
/// nothing in `crate::map::JourneyMap::new()` says whether `map` is a module,
/// or whether `new` is a function of the module or of the type. The module
/// tree answers, by landing only the prefix that leaves one segment past the
/// modules (`resolve_rust.rs`). A path from no anchor starts with a crate's
/// name, or with a type's, which the module tree lands nowhere. The whole path
/// of a macro that is called names the macro.
fn named(path: Written, line: u32, call: bool, scope: &Scope, found: &mut Vec<Named>) {
    if path.segments.first().is_some_and(|first| first == "Self") {
        return;
    }
    let full = anchored(path, scope);
    let anchor = full.iter().take_while(|segment| matches!(segment.as_str(), "crate" | "self" | "super")).count();
    for end in anchor.max(1) + 1..=full.len() {
        let path = full[..end].to_vec();
        let binding = path.last().cloned().unwrap_or_default();
        let prefix = end < full.len();
        found.push(Named { path, binding, line, item: prefix || !call, prefix });
    }
}

/// The path `node` writes, as [`simple`] reads it.
fn written(node: Node, source: &str) -> Option<Written> {
    simple(node, source).map(|segments| Written { outside: leads(node, source), segments })
}

/// The segments of a path made only of names, `crate`, `self` and `super`.
/// Nothing for one that carries generic arguments, a qualified `<T as Trait>`
/// or a macro variable, which name no module.
fn simple(node: Node, source: &str) -> Option<Vec<String>> {
    match node.rust_kind() {
        "scoped_identifier" | "scoped_type_identifier" => {
            let mut held = match node.child_by_field_name("path") {
                Some(path) => simple(path, source)?,
                None => Vec::new(),
            };
            let name = node.child_by_field_name("name")?;
            if !matches!(name.rust_kind(), "identifier" | "type_identifier" | "super" | "self") {
                return None;
            }
            held.push(name_of(name, source).to_string());
            Some(held)
        }
        "identifier" | "type_identifier" | "crate" | "self" | "super" => Some(vec![name_of(node, source).to_string()]),
        _ => None,
    }
}

/// One `use` argument flattened into the item paths it names, each with the
/// name it binds when it renames one, and whether it is a `*`, whose path is
/// the module it takes every item of.
pub(super) fn used(node: Node, source: &str, prefix: &Written) -> Vec<(Written, Option<String>, bool)> {
    match node.rust_kind() {
        "scoped_use_list" => {
            let mut base = node.child_by_field_name("path").map_or_else(|| prefix.clone(), |path| prefix.then(path, source));
            base.outside |= leads(node, source);
            match node.child_by_field_name("list") {
                None => Vec::new(),
                Some(list) => named_children(list)
                    .into_iter()
                    .flat_map(|child| used(child, source, &base))
                    .collect(),
            }
        }
        "use_list" => named_children(node)
            .into_iter()
            .flat_map(|child| used(child, source, prefix))
            .collect(),
        "use_as_clause" => {
            let Some(path) = node.child_by_field_name("path") else {
                return Vec::new();
            };
            let alias = node
                .child_by_field_name("alias")
                .map(|alias| name_of(alias, source).to_string());
            vec![(without_self(prefix.then(path, source)), alias, false)]
        }
        "use_wildcard" => {
            // `use a::b::*` — the module is the whole path, and the `*` names no item.
            match named_children(node).first() {
                None => Vec::new(),
                Some(inner) => vec![(without_self(prefix.then(*inner, source)), None, true)],
            }
        }
        _ => {
            if segments(Some(node), source).is_empty() {
                return Vec::new();
            }
            vec![(without_self(prefix.then(node, source)), None, false)]
        }
    }
}

/// The name one path of a `use` binds where it is written: its alias, or the
/// path's last segment. A glob binds no name a path could start with, `as _`
/// binds none at all, and a bare `self`, `super` or `crate` is no name.
pub(super) fn binding(path: &[String], local: Option<String>, glob: bool) -> Option<String> {
    let local = local.or_else(|| path.last().cloned())?;
    (!glob && !matches!(local.as_str(), "_" | "self" | "super" | "crate")).then_some(local)
}

/// `self` inside a list names the module the list hangs off, not a thing in it.
///
/// `use crate::git::{self, Oid}` asks for `crate::git` twice over — once as the
/// module and once as a name in it — and only the first spelling is a module
/// path. Left in, the same file is asked for under two keys and the request the
/// dedupe keeps is the one nobody wrote.
fn without_self(mut path: Written) -> Written {
    if path.segments.len() > 1 && path.segments.last().is_some_and(|last| last == "self") {
        path.segments.pop();
    }
    path
}

fn segments(node: Option<Node>, source: &str) -> Vec<String> {
    let Some(node) = node else {
        return Vec::new();
    };
    if node.rust_kind() == "scoped_identifier" {
        let mut held = segments(node.child_by_field_name("path"), source);
        if let Some(name) = node.child_by_field_name("name") {
            held.push(name_of(name, source).to_string());
        }
        return held;
    }
    // `crate`, `super`, `self` are their own node types, and their text is the word.
    let text = name_of(node, source);
    if text.is_empty() || text.contains('\n') {
        return Vec::new();
    }
    vec![text.to_string()]
}
