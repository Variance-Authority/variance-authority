//! What a name the walk in [`rust_uses`](super) meets stands for: the scopes
//! it is inside, what an item or a `use` binds in each, and the names `use`s
//! in two scopes bind to two paths the file can tell apart.

// compass: variance-authority.reach.relations

use std::collections::HashSet;

use tree_sitter::Node;

use super::{item_names, Frame, Space, Taken, Walker};
use crate::languages::rust_paths::{anchored, binding, used, Scope};
use crate::languages::RustKind;

impl<'a> Walker<'a> {
    /// How many inline modules deep the walk is.
    pub(super) fn depth(&self) -> usize {
        self.prefix.len()
    }

    /// The top-level item `name` names here, if it names one.
    pub(super) fn resolve(&self, name: &str, spaces: &[Space]) -> Option<String> {
        for frame in self.frames.iter().rev() {
            if spaces.iter().any(|space| frame.bound[*space as usize].contains(name)) {
                return None;
            }
            if let Some(item) = frame.imported.get(name) {
                return Some(item.clone());
            }
            if let Some(glob) = frame.module {
                // `use super::*` one module down imports the file's items; any
                // deeper, it imports the module above, which this does not follow.
                return (glob && self.depth() == 1 && self.declared(name, spaces)).then(|| name.to_string());
            }
        }
        self.declared(name, spaces).then(|| name.to_string())
    }

    /// Whether the file's top level binds `name` in one of `spaces`, by an item or an import.
    pub(super) fn declared(&self, name: &str, spaces: &[Space]) -> bool {
        self.imports.contains(name) || spaces.iter().any(|space| self.items[*space as usize].contains(name))
    }

    /// Whether one of the file's top-level items has `name`, in any namespace.
    pub(super) fn item(&self, name: &str) -> bool {
        self.items.iter().any(|names| names.contains(name))
    }

    /// Whether the file's listing names one of its declarations `name`: a
    /// top-level item, or a `macro_rules!` in an inline module.
    fn listed(&self, name: &str) -> bool {
        self.item(name) || self.macros.contains(name)
    }

    pub(super) fn bind(&mut self, space: Space, name: String) {
        if let Some(frame) = self.frames.last_mut() {
            frame.bound[space as usize].insert(name);
        }
    }

    pub(super) fn scoped(&mut self, module: Option<bool>, body: impl FnOnce(&mut Self)) {
        self.frames.push(Frame { module, ..Frame::default() });
        body(self);
        self.frames.pop();
    }

    /// Bind what a block or a module body declares, before its statements run:
    /// its items and its `use`s are in scope over all of it, and a `use` path
    /// may start with any of its items.
    pub(super) fn hoist(&mut self, body: Node<'a>) {
        let mut uses = Vec::new();
        self.each(body, |walker, child, _| {
            if child.rust_kind() == "use_declaration" {
                return uses.push(child);
            }
            for (space, name) in item_names(child, walker.source) {
                walker.bind(space, name);
            }
        });
        let depth = self.depth();
        for node in uses {
            self.imports(node, depth);
        }
    }

    /// `path` as the file's own module reads it, so two spellings of one path
    /// are one: `self`, `super`, an item of this module and a name an earlier
    /// `use` here binds spelled out from the file, and `crate` or another
    /// crate's name as written.
    pub(super) fn read_from_file(&self, path: &[String]) -> Vec<String> {
        let bound = path.first().and_then(|first| Some((first.clone(), self.head(first)?))).into_iter().collect();
        let scope = Scope { prefix: self.prefix.clone(), mods: HashSet::new(), bound };
        anchored(path, &scope).unwrap_or_else(|| path.to_vec())
    }

    /// The path from the file of what `name` names in the module the walk is
    /// in, or a block in it the walk is inside: a module or a type declared
    /// there, or what a `use` there binds it to. One module down, `use
    /// super::*` names the file's too.
    fn head(&self, name: &str) -> Option<Vec<String>> {
        let declared = |prefix: &[String]| {
            ["self"].into_iter().map(str::to_string).chain(prefix.iter().cloned()).chain([name.to_string()]).collect()
        };
        for frame in self.frames.iter().rev() {
            if frame.bound[Space::Type as usize].contains(name) {
                return Some(declared(&self.prefix));
            }
            if let Some(path) = frame.named.get(name) {
                return Some(path.clone());
            }
            if let Some(glob) = frame.module {
                if !glob || self.depth() != 1 {
                    return None;
                }
                break;
            }
        }
        let named = self.frames.first().and_then(|file| file.named.get(name)).cloned();
        named.or_else(|| self.items[Space::Type as usize].contains(name).then(|| declared(&[])))
    }

    /// A `use` inside a block or an inline module: a name it takes from the
    /// file's own scope is an import of that name, and its line a use; any
    /// other name it takes is an import of its own, whose uses here are
    /// recorded under that name, unless one of the file's items has it.
    fn imports(&mut self, node: Node, depth: usize) {
        let Some(argument) = node.child_by_field_name("argument") else { return };
        for (path, local, glob) in used(argument, self.source, &[]) {
            // The segments that reach the file's own scope from this module:
            // `self` at the top, one `super` per inline module below it.
            let reach = if depth == 0 {
                usize::from(path.first().is_some_and(|first| first == "self"))
            } else {
                path.iter().take_while(|segment| *segment == "super").count()
            };
            let own = reach == depth.max(1);
            let rest = &path[reach.min(path.len())..];
            match (own, glob, rest) {
                (true, true, []) => {
                    if let Some(Frame { module: Some(glob), .. }) = self.frames.last_mut() {
                        *glob = true;
                    }
                }
                (true, false, [item]) if self.declared(item, &[Space::Value, Space::Type, Space::Macro]) => {
                    let item = item.clone();
                    let local = local.unwrap_or_else(|| item.clone());
                    if let Some(frame) = self.frames.last_mut() {
                        frame.imported.insert(local, item.clone());
                    }
                    self.found(item, node);
                }
                // A `*` of another module may bind any name, which this does not read.
                // FIXME: that includes `use super::*` from a module two levels in whose
                // parent globs the file in turn, so its uses of the file's items are lost.
                (_, true, _) => {}
                // A name the file declares only shadows it, as at the top.
                _ => {
                    let Some(name) = binding(&path, local, false) else { continue };
                    if self.listed(&name) {
                        for space in [Space::Value, Space::Type, Space::Macro] {
                            self.bind(space, name.clone());
                        }
                        continue;
                    }
                    let scope = node.parent().map_or(0, |scope| scope.id());
                    let path = self.read_from_file(&path);
                    self.taken.entry(name.clone()).or_default().insert((scope, path.clone()));
                    if let Some(frame) = self.frames.last_mut() {
                        frame.named.insert(name.clone(), path);
                        frame.imported.insert(name.clone(), name);
                    }
                }
            }
        }
    }
}

/// The names `use`s in two scopes bind to two paths the file can tell apart:
/// two that start at the crate root or at another crate, or two that climb as
/// far from the file. Two paths in one scope are one under each `cfg`, and
/// whether `super::a::T` is `crate::m::a::T` is the module tree's answer.
pub(super) fn clashing(taken: &Taken) -> HashSet<String> {
    let apart = |(scope, path): &(usize, Vec<String>), (other, with): &(usize, Vec<String>)| {
        scope != other && path != with && start(path) == start(with)
    };
    let clash = |uses: &HashSet<(usize, Vec<String>)>| uses.iter().any(|one| uses.iter().any(|two| apart(one, two)));
    taken.iter().filter(|(_, uses)| clash(uses)).map(|(name, _)| name.clone()).collect()
}

/// How many modules above the file a path read from it starts, or nothing
/// for one that starts at the crate root or at another crate.
fn start(path: &[String]) -> Option<usize> {
    match path.first().map(String::as_str) {
        Some("self") => Some(0),
        Some("super") => Some(path.iter().take_while(|segment| *segment == "super").count()),
        _ => None,
    }
}
