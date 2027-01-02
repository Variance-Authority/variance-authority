//! The files that reach a changed file through an asset import or a `/// <depends>`, and the tests behind them.

// compass: variance-authority.reach

use std::cell::LazyCell;
use std::rc::Rc;

use super::super::regions::Selection;
use super::{reached, Held, Walk};

impl<'r> Held<'r> {
    /// Charge the files that reach each target `through` one kind of edge: `asset`, or `depends` for
    /// `file` and what loads it. One no row answers for is asked of its own importers, and returned
    /// where the suite declines those.
    pub(super) fn declarers(&self, walk: &mut Walk, state: &mut Selection<'_, 'r>, file: &str, through: &str, targets: &[&str]) -> Vec<String> {
        let seed = Some(file.to_owned());
        let mut left = Vec::new();
        for &target in targets {
            let lead = if target == file { &[][..] } else { &[file][..] };
            self.tree.importers_until(target, |kind| kind == through, |other, trail| {
                if self.tree.imported_as_asset(other) {
                    return false;
                }
                let trail = LazyCell::new(|| [lead, &trail()].concat());
                let entry = LazyCell::new(|| reached(&trail, &seed, None, None));
                if self.meet(walk, state, other, || Rc::clone(&entry)) || self.built.known_as(other).any(|name| self.unmeasured.contains(name)) {
                    return false;
                }
                for name in self.built.known_as(other) {
                    walk.governing.entry(name.to_owned()).or_default().push(Rc::clone(&entry));
                }
                if self.declines {
                    left.push(other.to_owned());
                    return false;
                }
                self.tree.importers_until(other, |kind| kind != "type", |next, rest| {
                    self.meet(walk, state, next, || {
                        let trail = [&trail[..], &rest()[1..]].concat();
                        reached(&trail, &seed, Some(other), None)
                    })
                });
                false
            });
        }
        left
    }
}
