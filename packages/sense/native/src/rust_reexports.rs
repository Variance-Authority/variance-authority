//! Whether a Rust module has an item of a name: one it declares, or one a
//! `pub use` of it brings.
//!
//! Rust keeps modules and functions apart, so `mod add; pub use add::add;`
//! gives one module two things named `add`, and a path that ends in the module
//! may mean the function. The export walk ([`crate::resolve_export`]) answers
//! over the lines read here, for a path that is a module already
//! ([`Reexports::gives_item`]). One that is not needs an item to mean anything, so there
//! what is not read counts as one ([`Reexports::has_item`]).

// compass: variance-authority.reach.source-scan

use std::collections::HashMap;

use rayon::prelude::*;

use crate::resolve_export::{resolve_export, Bound, Exports, Modules, Passes, Reached};
use crate::rust_modules::{walk, Index, Place, Walk};
use crate::world::World;

/// One file's `pub use` lines, each path walked.
#[derive(Debug, Default)]
struct Passed {
    /// The name each line gives, and where it names a module, that module's
    /// holder and its name there.
    named: Vec<(String, Option<(Place, String)>)>,
    /// The module of each `pub use a::*`; `None` for one not read here.
    stars: Vec<Option<Place>>,
}

/// The module tree, and what each file of it re-exports.
#[derive(Debug)]
pub(crate) struct Reexports {
    pub(crate) modules: Index,
    passed: HashMap<String, Passed>,
}

impl Reexports {
    /// The tree `world`'s `.rs` files declare, and the re-exports of every file of it.
    pub(crate) fn of(world: &World) -> Self {
        let modules = Index::of(world);
        let passing = modules.items.par_iter().filter(|(_, items)| !items.passed.is_empty());
        let passed = passing.map(|(file, items)| {
            let mut passed = Passed::default();
            for (exported, from) in &items.passed {
                let walked = walk(world, &modules, file, from);
                match exported {
                    None => passed.stars.push(walked.filter(|walk| walk.left == 0).map(|walk| walk.place)),
                    Some(name) => passed.named.push((name.clone(), walked.and_then(module_of))),
                }
            }
            (file.clone(), passed)
        }).collect();
        Self { modules, passed }
    }

    /// Whether the module at `at`, which has a module `name`, is shown to have an
    /// item of that name beside it. A line of its own that gives the name shows
    /// it, wherever it leads: it cannot bring a second module `name`.
    pub(crate) fn gives_item(&self, at: &Place, name: &str) -> bool {
        let named = |passed: &Passed| passed.named.iter().any(|(exported, _)| exported == name);
        (at.inline.is_empty() && self.passed.get(&at.file).is_some_and(named))
            || resolve_export(self, at, name) == Reached::Declaration(())
    }

    /// Whether the module at `at` declares an item `name` itself.
    pub(crate) fn declares_item(&self, at: &Place, name: &str) -> bool {
        at.inline.is_empty() && self.modules.items.get(&at.file).is_some_and(|items| items.declared.contains(name))
    }

    /// Whether the module at `at` has an item `name`, or may have one: what an
    /// inline module holds is not all read, and a file with a `pub use` gathers
    /// names from elsewhere.
    pub(crate) fn has_item(&self, at: &Place, name: &str) -> bool {
        !at.inline.is_empty()
            || self.passed.contains_key(&at.file)
            || self.modules.items.get(&at.file).is_none_or(|items| items.declared.contains(name))
    }
}

/// The module holding the last name of a path that ends in a module, and that
/// name; none for a path that ends past the modules, in an item.
fn module_of(walk: Walk) -> Option<(Place, String)> {
    (walk.left == 0).then_some(())?;
    Some((walk.holder?, walk.last.to_owned()))
}

/// What a module is shown to have. An inline module shows nothing: the index
/// names no `pub` item of a `pub` one. A star into a crate outside the checkout or
/// into an inline module shows nothing, or every `pub use a::*` would add its
/// file to each module path that ends there.
impl Modules for Reexports {
    type File = Place;
    type Declaration = ();

    fn exports(&self, at: &Place, name: &str) -> Exports<Place, ()> {
        if self.declares_item(at, name) {
            return Exports::Own(Bound::Declared(()));
        }
        let none = Passes { named: None, stars: Vec::new() };
        let Some(passed) = self.passed.get(&at.file).filter(|_| at.inline.is_empty()) else { return Exports::Passes(none) };
        let mut named = passed.named.iter().filter(|(exported, _)| exported == name).map(|(_, to)| to);
        let stars: Vec<_> = passed.stars.iter().flatten().cloned().map(Some).collect();
        // One line that names a module is followed to what stands beside it.
        // One that names no module brings an item, read or not. Two lines, or
        // one and a star, may bring a module and an item both, and Rust passes
        // `default` on as any other name: more than the walk weighs.
        match (named.next(), named.next()) {
            (None, _) if stars.is_empty() || name != "default" => Exports::Passes(Passes { named: None, stars }),
            (Some(Some(to)), None) if stars.is_empty() => Exports::Passes(Passes { named: Some(Some(to.clone())), stars }),
            _ => Exports::Own(Bound::Declared(())),
        }
    }
}
