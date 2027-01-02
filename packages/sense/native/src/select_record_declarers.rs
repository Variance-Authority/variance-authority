//! The modules that carry a changed asset, the files that declare a changed file with a
//! `/// <depends>`, and the tests behind both.

// compass: variance-authority.reach

use std::cell::LazyCell;
use std::collections::HashMap;
use std::rc::Rc;

use super::super::regions::Selection;
use super::{reached, Held, Walk};

impl<'r> Held<'r> {
    /// Charge the modules that carry an asset, then go on, in one walk, from those the record does not hold.
    pub(super) fn carriers(&self, walk: &mut Walk, state: &mut Selection<'_, 'r>, file: &str, seed: &Option<String>) {
        let (mut met, mut past) = (HashMap::new(), Vec::new());
        self.tree.importers_until(&[file], |kind| kind == "asset", |other, trail| {
            if !self.tree.imported_as_asset(other) {
                let trail = trail();
                if !self.meet(walk, state, other, || reached(&trail, seed, None, None)) && !self.governs(other) {
                    past.push(other);
                }
                met.insert(other, trail);
            }
            false
        });
        self.tree.importers_until(&past, |kind| kind != "type", |other, rest| {
            met.contains_key(other) || self.meet(walk, state, other, || {
                let rest = rest();
                reached(&[&met[rest[0]][..], &rest[1..]].concat(), seed, Some(file), None)
            })
        });
    }

    /// Whether the record holds `file` as a row without probes, which names the tests that loaded it.
    fn governs(&self, file: &str) -> bool {
        self.built.known_as(file).any(|name| self.unmeasured.contains(name))
    }

    /// Charge the files that declare `file`, or a file that loads it. A declaring file no row
    /// answers for is asked of its own importers, and returned where the suite declines those.
    pub(super) fn declarers(&self, walk: &mut Walk, state: &mut Selection<'_, 'r>, file: &str, targets: &[&str]) -> Vec<String> {
        let seed = Some(file.to_owned());
        let mut left = Vec::new();
        for &target in targets {
            let lead = if target == file { &[][..] } else { &[file][..] };
            self.tree.importers_until(&[target], |kind| kind == "depends", |other, trail| {
                if self.tree.imported_as_asset(other) {
                    return false;
                }
                let trail = LazyCell::new(|| [lead, &trail()].concat());
                let entry = LazyCell::new(|| reached(&trail, &seed, None, None));
                if self.meet(walk, state, other, || Rc::clone(&entry)) || self.governs(other) {
                    return false;
                }
                for name in self.built.known_as(other) {
                    walk.governing.entry(name.to_owned()).or_default().push(Rc::clone(&entry));
                }
                if self.declines {
                    left.push(other.to_owned());
                    return false;
                }
                self.tree.importers_until(&[other], |kind| kind != "type", |next, rest| {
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
