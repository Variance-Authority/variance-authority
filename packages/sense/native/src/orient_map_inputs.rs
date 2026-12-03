//! Independent code-map inputs, read before decoding requests or walking closures.
// compass: variance-authority.reach.relations

use std::collections::HashMap;
use rayon::prelude::*;
use crate::chain_lookup::fold;
use crate::compact::Layer;
use crate::package_graph::Crossing;
use crate::package_owners::{owners, shown, NO_OWNER};
use crate::resolve::Resolvers;

pub(crate) struct Start<'a> {
    pub(crate) owners: crate::package_owners::Owners<'a>,
    pub(crate) crossings: Vec<Crossing<'a>>,
    pub(crate) entries: Vec<Vec<usize>>,
    pub(crate) records: u32,
    pub(crate) order: Vec<u32>,
    pub(crate) shown: Vec<String>,
    pub(crate) by_name: Vec<u32>,
    pub(crate) index: Vec<u32>,
}

impl Start<'_> {
    /// Effective inputs outside the immutable source facts: manifest contents,
    /// tracked ownership, and actual resolver answers, including missing entries.
    pub(crate) fn identity(&self, marks: &[u8]) -> String {
        let packages: Vec<_> = self.owners.packages.iter().map(|p| (&p.directory, &p.name, &p.depends, &p.develops, &p.offers)).collect();
        let files: Vec<_> = self.crossings.iter().map(|c| (c.file, c.owner)).collect();
        crate::help_store::graph_digest(&serde_json::to_vec(&(packages, files, &self.entries, marks)).expect("map input tuples serialize"))
    }
}

pub(crate) fn start<'a>(root: &str, layers: &'a [Layer<'a>], paths: &'a [String], resolvers: &Resolvers) -> Start<'a> {
    let folded = fold(layers);
    let records = folded.len() as u32;
    let owners = owners(root, paths);
    let (order, shown) = shown(&owners);
    let mut by_name: Vec<u32> = (0..owners.packages.len() as u32).collect();
    by_name.sort_by(|&a, &b| crate::order::code_unit(&shown[a as usize], &shown[b as usize]));
    let mut index = vec![0u32; owners.packages.len()];
    for (at, &owner) in by_name.iter().enumerate() { index[owner as usize] = at as u32; }
    // A counted file is tracked, owned, and not output.
    let mut crossings: Vec<Crossing> = folded
        .into_par_iter()
        .filter_map(|(path, at)| {
            let &(owner, _) = owners.files.get(path)?;
            (owner != NO_OWNER).then(|| Crossing { file: path, owner: index[owner as usize], others: Vec::new(), at, parse: None })
        })
        .collect();
    crossings.par_sort_unstable_by(|a, b| crate::order::code_unit(a.file, b.file));
    let counted: HashMap<&str, usize> = crossings.iter().enumerate().map(|(at, file)| (file.file, at)).collect();
    let offering: Vec<_> = by_name.iter().map(|&owner| &owners.packages[owner as usize]).collect();
    let owner_of_file: Vec<u32> = crossings.iter().map(|file| file.owner).collect();
    let entries = crate::orient_map_entries::declared(root, &offering, &counted, &owner_of_file, resolvers);
    Start { owners, crossings, entries, records, order, shown, by_name, index }
}

