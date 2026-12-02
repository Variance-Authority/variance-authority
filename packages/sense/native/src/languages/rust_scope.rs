//! What a name the walk in [`rust_uses`](super) meets stands for: the scopes
//! it is inside, what an item or a `use` binds in each, and the names `use`s
//! in two scopes bind to two paths.

// compass: variance-authority.reach.relations

use std::collections::HashSet;

use tree_sitter::Node;

use super::{item_names, Frame, Space, Taken, Walker};
use crate::languages::rust_paths::{binding, used};
use crate::languages::RustKind;

impl<'a> Walker<'a> {
    /// How many inline modules deep the walk is.
    pub(super) fn depth(&self) -> usize {
        self.frames.iter().rev().find_map(|frame| frame.module.map(|(depth, _)| depth)).unwrap_or(0)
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
            if let Some((depth, glob)) = frame.module {
                // `use super::*` one module down imports the file's items; any
                // deeper, it imports the module above, which this does not follow.
                return (glob && depth == 1 && self.declared(name, spaces)).then(|| name.to_string());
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

    pub(super) fn bind(&mut self, space: Space, name: String) {
        if let Some(frame) = self.frames.last_mut() {
            frame.bound[space as usize].insert(name);
        }
    }

    pub(super) fn scoped(&mut self, module: Option<(usize, bool)>, body: impl FnOnce(&mut Self)) {
        self.frames.push(Frame { module, ..Frame::default() });
        body(self);
        self.frames.pop();
    }

    /// Bind what a block or a module body declares, before its statements run:
    /// its items and its `use`s are in scope over all of it.
    pub(super) fn hoist(&mut self, body: Node<'a>) {
        let depth = self.depth();
        self.each(body, |walker, child, _| {
            if child.rust_kind() == "use_declaration" {
                return walker.imports(child, depth);
            }
            for (space, name) in item_names(child, walker.source) {
                walker.bind(space, name);
            }
        });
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
                    if let Some(Frame { module: Some((_, glob)), .. }) = self.frames.last_mut() {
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
                // A name one of the file's items has only shadows it, as at the top.
                _ => {
                    let Some(name) = binding(&path, local, false) else { continue };
                    if self.item(&name) {
                        for space in [Space::Value, Space::Type, Space::Macro] {
                            self.bind(space, name.clone());
                        }
                        continue;
                    }
                    let scope = node.parent().map_or(0, |scope| scope.id());
                    self.taken.entry(name.clone()).or_default().insert((scope, path));
                    if let Some(frame) = self.frames.last_mut() {
                        frame.imported.insert(name.clone(), name);
                    }
                }
            }
        }
    }
}

/// The names `use`s bind to two paths in two scopes. Two paths in one scope
/// are one under each `cfg`, and one path in two scopes is the same import.
pub(super) fn clashing(taken: &Taken) -> HashSet<String> {
    let spread = |uses: &HashSet<(usize, Vec<String>)>| {
        let scopes: HashSet<_> = uses.iter().map(|(scope, _)| scope).collect();
        let paths: HashSet<_> = uses.iter().map(|(_, path)| path).collect();
        scopes.len() > 1 && paths.len() > 1
    };
    taken.iter().filter(|(_, uses)| spread(uses)).map(|(name, _)| name.clone()).collect()
}
