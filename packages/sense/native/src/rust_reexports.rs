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

use std::cell::RefCell;
use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};

use rayon::prelude::*;

use crate::resolve_export::{resolve_export, Bound, Exports, Modules, Passes, Reached};
use crate::rust_modules::{parent_of, walk, Index, Place, Walk};
use crate::world::World;

/// One file's `pub use` lines, each path walked.
#[derive(Debug, Default)]
struct Passed {
    /// The name each line gives, and where it names a module, that module's
    /// holder and its name there.
    named: Vec<(String, Option<(Place, String)>)>,
    /// The module of each `pub use a::*` the tree holds.
    stars: Vec<Place>,
    /// Whether a star goes on past the tree's modules, through a module another
    /// `pub use` brings: what it takes is in the checkout and not followed.
    beyond: bool,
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
                let walked = walk(world, &modules, file, from, &mut Vec::new());
                match exported {
                    None => match walked {
                        Some(Walk { place, left: 0, .. }) => passed.stars.push(place),
                        // An enum's variants are no module's items.
                        Some(Walk { place, left, .. }) => passed.beyond |= !from.rsplit("::").nth(left - 1).is_some_and(|name| declared(&modules, &place, name)),
                        None => {}
                    },
                    Some(name) => passed.named.push((name.clone(), walked.and_then(module_of))),
                }
            }
            (file.clone(), passed)
        }).collect();
        Self { modules, passed }
    }

    /// Whether the module at `at`, which has a module `name`, is shown to have an
    /// item of that name beside it. Every file asked goes in `trail`.
    pub(crate) fn gives_item(&self, at: &Place, name: &str, trail: &mut Vec<String>) -> bool {
        resolve_export(&Asked { reexports: self, trail: RefCell::new(trail) }, at, name) == Reached::Declaration(())
    }

    /// Everything a path that goes through `file` is answered from there, as a text two readings of the same lines share.
    pub(crate) fn declares(&self, world: &World, file: &str) -> String {
        let modules = &self.modules;
        let children = modules.children.get(file).map(|children| children.iter().collect::<BTreeMap<_, _>>());
        let sorted = |names: &HashSet<String>| names.iter().cloned().collect::<BTreeSet<_>>();
        let items = modules.items.get(file).map(|items| (sorted(&items.declared), sorted(&items.inline)));
        format!("{:?}", (children, items, parent_of(file, world, modules), modules.spelled.contains(file), self.passed.get(file)))
    }

    /// Whether the module at `at` declares an item `name` itself.
    pub(crate) fn declares_item(&self, at: &Place, name: &str) -> bool {
        declared(&self.modules, at, name)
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

fn declared(modules: &Index, at: &Place, name: &str) -> bool {
    at.inline.is_empty() && modules.items.get(&at.file).is_some_and(|items| items.declared.contains(name))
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
impl Reexports {
    fn exports(&self, at: &Place, name: &str) -> Exports<Place, ()> {
        if self.declares_item(at, name) {
            return Exports::Own(Bound::Declared(()));
        }
        let none = Passes { named: None, stars: Vec::new() };
        let Some(passed) = self.passed.get(&at.file).filter(|_| at.inline.is_empty()) else { return Exports::Passes(none) };
        let mut named = passed.named.iter().filter(|(exported, _)| exported == name).map(|(_, to)| to);
        let stars: Vec<_> = passed.stars.iter().cloned().map(Some).collect();
        // Beside a module `name` a line that gives the name brings an item,
        // wherever it leads: it cannot bring a second module of that name.
        // Elsewhere one that names a module is followed to what stands beside it.
        // One that names no module brings an item, read or not. Two lines, or
        // one and a star, may bring a module and an item both, and Rust passes
        // `default` on as any other name: more than the walk weighs. So is a
        // star that goes beyond the tree's modules.
        match (named.next(), named.next()) {
            _ if passed.beyond => Exports::Own(Bound::Declared(())),
            (None, _) if stars.is_empty() || name != "default" => Exports::Passes(Passes { named: None, stars }),
            (Some(Some(to)), None) if stars.is_empty() && !self.modules.declares_module(&at.file, name) => Exports::Passes(Passes { named: Some(Some(to.clone())), stars }),
            _ => Exports::Own(Bound::Declared(())),
        }
    }
}

/// The re-exports, and the files a walk over them asked.
struct Asked<'a> {
    reexports: &'a Reexports,
    trail: RefCell<&'a mut Vec<String>>,
}

impl Modules for Asked<'_> {
    type File = Place;
    type Declaration = ();

    fn exports(&self, at: &Place, name: &str) -> Exports<Place, ()> {
        self.trail.borrow_mut().push(at.file.clone());
        self.reexports.exports(at, name)
    }
}
