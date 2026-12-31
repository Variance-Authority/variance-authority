//! The files that declare a changed file with a `/// <depends>`, and the tests behind them.

// compass: variance-authority.reach

use std::cell::LazyCell;
use std::rc::Rc;

use super::super::regions::Selection;
use super::{reached, Held, Walk};

impl<'r> Held<'r> {
    /// Charge the files that declare `file`, or a file that loads it. A declaring file no row
    /// answers for is asked of its own importers, and returned where the suite declines those.
    pub(super) fn declarers(&self, walk: &mut Walk, state: &mut Selection<'_, 'r>, file: &str, targets: &[&str]) -> Vec<String> {
        let seed = Some(file.to_owned());
        let mut left = Vec::new();
        for &target in targets {
            let lead = if target == file { &[][..] } else { &[file][..] };
            self.tree.importers_until(target, |kind| kind == "depends", |other, trail| {
                if self.tree.imported_as_asset(other) {
                    return false;
                }
                let trail = LazyCell::new(|| [lead, &trail()].concat());
                let entry = LazyCell::new(|| reached(&trail, &seed, None, None));
                let governs = self.built.known_as(other).any(|name| self.unmeasured.contains(name));
                if self.meet(walk, state, other, || Rc::clone(&entry)) || governs {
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
