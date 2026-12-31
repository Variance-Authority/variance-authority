use super::RuntimeTree;
use crate::{chain_lookup, index_chain::OpenedChain};
use std::collections::{HashMap, HashSet};

impl RuntimeTree {
    /// The files that import each package at runtime.
    pub(crate) fn package_importers(&self) -> HashMap<&str, HashSet<&str>> {
        let layers = self.chain.as_ref().map_or(&[][..], OpenedChain::layers);
        let mut importers = HashMap::<_, HashSet<_>>::new();
        for (file, (layer, row)) in chain_lookup::live_records(layers) {
            let layer = &layers[layer];
            for (package, kind) in layer.records.packages_of(&layer.stored, row).into_iter().flatten() {
                if kind != "type" && kind != "depends-on" {
                    importers.entry(package).or_default().insert(file);
                }
            }
        }
        importers
    }
}
