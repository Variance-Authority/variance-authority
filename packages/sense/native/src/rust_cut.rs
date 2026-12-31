//! The regions of a Rust file: the file, each function and closure in it, and each loop's body.
//!
//! A Rust test's counters are rustc's (`-C instrument-coverage`), not probes,
//! so the cut places nothing: `code` is the source as it is. What it gives is
//! the regions a counter is charged to, with the digests a carried record
//! compares, in the same shape the JavaScript walk gives them, so a recording,
//! a carry, a selection and a story read a `.rs` file as they read a module.
//! A closure is a function of its own, as rustc compiles it, named as the
//! JavaScript cut names a function: `any.arg0` where it is written in a call,
//! its binding where a `let` holds it. A loop's body is `for#0/body`, numbered
//! within the loops around it, so a story's walk sees a caller live inside it.

use tree_sitter::Node;
use variance_sense_instrument::native::{argument, body as body_of, Block, Cut, Kind, Names};

use crate::grammar::Grammar;
use crate::languages::{cut_with, name_of, preorder, text_of};

/// The cut of one Rust file, or nothing when it does not parse.
pub fn cut(source: &str) -> Option<Cut> {
    bound(source).map(|shaped| shaped.cut)
}

/// A `for`'s pattern, in bytes, and the block of its body. rustc binds the item once a round, in the block that
/// holds the body's first statement, so code placed in the pattern runs as the body does.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Binding {
    pub start: u32,
    pub end: u32,
    pub body: u32,
}

/// The cut of one Rust file, with what a story reads beside it.
pub struct Shaped {
    pub cut: Cut,
    /// Each `for`'s and `while let`'s pattern.
    pub bindings: Vec<Binding>,
    /// The blocks that are closures, in order: rustc numbers a function's closures as they are written.
    pub closures: Vec<u32>,
}

/// The cut of one Rust file and what a story reads beside it, or nothing when it does not parse.
pub fn bound(source: &str) -> Option<Shaped> {
    let (mut bindings, mut closures) = (Vec::new(), Vec::new());
    let cut = cut_with(Grammar::Rust, source, |root, source, blocks| {
        Walk { source, blocks, bindings: &mut bindings, closures: &mut closures }.items(root, 0, &mut Names::new(String::new()), "")
    })?;
    Some(Shaped { cut, bindings, closures })
}

struct Walk<'a> {
    source: &'a str,
    blocks: &'a mut Vec<Block>,
    bindings: &'a mut Vec<Binding>,
    closures: &'a mut Vec<u32>,
}

impl Walk<'_> {
    /// Every region under `node`, each owned by the innermost region around
    /// it, named by the `mod`, `impl`, `trait`, function and closure scopes it
    /// is in. A `const fn` is no block of its own: a `const` runs it as the
    /// crate compiles, where no counter sees it, so it is code of its owner,
    /// whose consumers are every test the file was compiled for.
    fn items(&mut self, node: Node, owner: u32, scope: &mut Names, path: &str) {
        let mut cursor = node.walk();
        for child in node.named_children(&mut cursor) {
            self.node(child, owner, scope, path);
        }
    }

    /// The regions `child` is or holds.
    fn node(&mut self, child: Node, owner: u32, scope: &mut Names, path: &str) {
        match child.kind() {
            "function_item" if is_const(child, self.source) => {}
            "mod_item" | "trait_item" | "impl_item" => {
                let own = if child.kind() == "impl_item" { impl_name(child, self.source) } else { self.name(child) };
                match own {
                    Some(own) => self.items(child, owner, &mut scope.opened(Some(own)), ""),
                    None => self.items(child, owner, scope, path),
                }
            }
            "function_item" => match self.name(child) {
                Some(own) => self.function(child, owner, scope.opened(Some(own))),
                None => self.items(child, owner, scope, path),
            },
            "closure_expression" => {
                self.closures.push(self.blocks.len() as u32);
                self.function(child, owner, scope.opened(closure_name(child, self.source)));
            }
            "for_expression" | "while_expression" | "loop_expression" => self.looped(child, owner, scope, path),
            _ => self.items(child, owner, scope, path),
        }
    }

    fn name(&self, node: Node) -> Option<String> {
        node.child_by_field_name("name").map(|name| name_of(name, self.source).to_owned())
    }

    fn push(&mut self, kind: Kind, owner: u32, name: String, path: String, node: Node) -> u32 {
        self.blocks.push(Block { kind, declaration_probe: false, owner: Some(owner), name, path, start: node.start_byte() as u32, end: node.end_byte() as u32, guard: None });
        self.blocks.len() as u32 - 1
    }

    fn function(&mut self, node: Node, owner: u32, mut names: Names) {
        let ordinal = self.push(Kind::Function, owner, names.name.clone(), "entry".into(), node);
        self.items(node, ordinal, &mut names, "");
    }

    /// What a loop evaluates once is its owner's; its body is a region of its own.
    fn looped(&mut self, node: Node, owner: u32, scope: &mut Names, path: &str) {
        let label = scope.step(path, node.kind().trim_end_matches("_expression"));
        let body = node.child_by_field_name("body");
        let mut cursor = node.walk();
        for child in node.named_children(&mut cursor).filter(|child| Some(*child) != body) {
            self.node(child, owner, scope, path);
        }
        let Some(body) = body else { return };
        let inside = body_of(&label);
        let ordinal = self.push(Kind::Loop, owner, scope.name.clone(), inside.clone(), body);
        let condition = node.child_by_field_name("condition").filter(|condition| condition.kind() == "let_condition");
        if let Some(pattern) = node.child_by_field_name("pattern").or_else(|| condition.and_then(|it| it.child_by_field_name("pattern"))) {
            self.bindings.push(Binding { start: pattern.start_byte() as u32, end: pattern.end_byte() as u32, body: ordinal });
        }
        self.items(body, ordinal, scope, &inside);
    }
}

/// `callee.arg<i>` for a closure written as a call's argument, the binding a `let` gives it, or nothing.
fn closure_name(closure: Node, source: &str) -> Option<String> {
    let parent = closure.parent()?;
    match parent.kind() {
        "arguments" => {
            let call = parent.parent().filter(|call| call.kind() == "call_expression")?;
            let mut cursor = parent.walk();
            let index = parent.named_children(&mut cursor).filter(|it| !it.kind().ends_with("comment")).position(|it| it == closure)?;
            let callee = call.child_by_field_name("function").and_then(|callee| callee_name(callee, source)).unwrap_or_else(|| "call".into());
            Some(argument(&callee, index))
        }
        "let_declaration" => parent
            .child_by_field_name("pattern")
            .filter(|pattern| pattern.kind() == "identifier")
            .map(|pattern| name_of(pattern, source).to_owned()),
        _ => None,
    }
}

/// The last name a callee spells: `any` of `seen.iter().any`, `push` of `Vec::push`.
fn callee_name(callee: Node, source: &str) -> Option<String> {
    match callee.kind() {
        "identifier" => Some(name_of(callee, source).to_owned()),
        "field_expression" => callee.child_by_field_name("field").map(|field| name_of(field, source).to_owned()),
        "scoped_identifier" => callee.child_by_field_name("name").map(|name| name_of(name, source).to_owned()),
        "generic_function" => callee_name(callee.child_by_field_name("function")?, source),
        _ => None,
    }
}

fn is_const(function: Node, source: &str) -> bool {
    let mut cursor = function.walk();
    let constant = function
        .children(&mut cursor)
        .any(|child| child.kind() == "function_modifiers" && text_of(child, source).split_whitespace().any(|word| word == "const"));
    constant
}

/// The type `node` as its source writes it, each name in it as [`name_of`] reads it.
fn type_text(node: Node, source: &str) -> String {
    let (mut text, mut from) = (String::new(), node.start_byte());
    preorder(node, |it| {
        if it.child_count() == 0 && it.kind().ends_with("identifier") {
            text.push_str(&source[from..it.start_byte()]);
            text.push_str(name_of(it, source));
            from = it.end_byte();
        }
        true
    });
    text + &source[from..node.end_byte()]
}

/// `Type` for an inherent `impl`, `<Type as Trait>` for a trait's, as Rust
/// writes the path of a function in it.
fn impl_name(node: Node, source: &str) -> Option<String> {
    let spelled = |field| {
        node.child_by_field_name(field)
            .map(|it| type_text(it, source).split_whitespace().collect::<Vec<_>>().join(" "))
    };
    let ty = spelled("type")?;
    Some(match spelled("trait") {
        Some(by) => format!("<{ty} as {by}>"),
        None => ty,
    })
}

#[cfg(test)]
#[path = "rust_cut_tests.rs"]
mod tests;
