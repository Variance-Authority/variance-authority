//! The files that reach a changed file through an asset import or a `/// <depends>`, and the tests behind them.

// compass: variance-authority.reach

use std::cell::LazyCell;
use std::collections::{HashMap, HashSet};
use std::rc::Rc;

use super::super::regions::Selection;
use super::{reached, Held, Walk};

impl<'r> Held<'r> {
    /// Charge the files that reach each target `through` one kind of edge: `asset`, or `depends` for
    /// `file` and what loads it. Those no row answers for are asked, in one walk, of their own
    /// importers; a declaring one is returned where the suite declines that.
    pub(super) fn declarers(&self, walk: &mut Walk, state: &mut Selection<'_, 'r>, file: &str, through: &str, targets: &[&str]) -> Vec<String> {
        let seed = Some(file.to_owned());
        let mut left = Vec::new();
        for &target in targets {
            let lead = if target == file { &[][..] } else { &[file][..] };
            let (mut met, mut past, mut trails) = (HashSet::new(), Vec::new(), HashMap::new());
            self.tree.importers_until(&[target], |kind| kind == through, |other, trail| {
                if self.tree.imported_as_asset(other) {
                    return false;
                }
                met.insert(other);
                let trail = LazyCell::new(|| [lead, &trail()].concat());
                let entry = LazyCell::new(|| reached(&trail, &seed, None, None));
                if self.meet(walk, state, other, || Rc::clone(&entry)) || self.governs(other) {
                    return false;
                }
                if through == "depends" {
                    for name in self.built.known_as(other) {
                        walk.governing.entry(name.to_owned()).or_default().push(Rc::clone(&entry));
                    }
                }
                if self.declines {
                    left.push(other.to_owned());
                } else {
                    past.push(other);
                    trails.insert(other, trail.clone());
                }
                false
            });
            self.tree.importers_until(&past, |kind| kind != "type", |other, rest| {
                met.contains(other) || self.meet(walk, state, other, || {
                    let rest = rest();
                    reached(&[&trails[rest[0]][..], &rest[1..]].concat(), &seed, Some(file), None)
                })
            });
        }
        left
    }

    /// Whether the record holds `file` as a row without probes, which names the tests that loaded it.
    fn governs(&self, file: &str) -> bool {
        self.built.known_as(file).any(|name| self.unmeasured.contains(name))
    }
}
