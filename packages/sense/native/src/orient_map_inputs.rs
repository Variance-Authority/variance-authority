//! Independent code-map inputs, read before decoding requests or walking closures.
// compass: variance-authority.reach.relations

use std::collections::HashMap;
use std::path::Path;
use std::sync::Arc;
use rayon::prelude::*;
use crate::chain_lookup::fold;
use crate::compact::Layer;
use crate::emitted::{Emitted, Listing};
use crate::orient_map::Inputs;
use crate::package_graph::Crossing;
use crate::package_owners::{owners, shown, NO_OWNER};
use crate::publication_inputs::{Look, Seen};
use crate::resolve::{Resolvers, Tsconfig};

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

pub(crate) fn start<'a>(root: &str, layers: &'a [Layer<'a>], paths: &'a [String], resolvers: &Resolvers) -> Start<'a> {
    let folded = fold(layers);
    let records = folded.len() as u32;
    let owners = owners(root, paths);
    let (order, shown) = shown(&owners);
    let mut by_name: Vec<u32> = (0..owners.packages.len() as u32).collect();
    by_name.sort_by(|&a, &b| crate::order::code_unit(&shown[a as usize], &shown[b as usize]));
    let mut index = vec![0u32; owners.packages.len()];
    for (at, &owner) in by_name.iter().enumerate() { index[owner as usize] = at as u32; }
    // Each file folded holds a record; whether it is output is asked later (`finish`).
    let mut crossings: Vec<Crossing> = folded
        .into_par_iter()
        .filter_map(|(path, at)| {
            let owner = counted_in(owners.files.get(path).map(|&(owner, _)| owner), true)?;
            Some(Crossing { file: path, owner: index[owner as usize], others: Vec::new(), at, parse: None })
        })
        .collect();
    crossings.par_sort_unstable_by(|a, b| crate::order::code_unit(a.file, b.file));
    let counted: HashMap<&str, usize> = crossings.iter().enumerate().map(|(at, file)| (file.file, at)).collect();
    let offering: Vec<_> = by_name.iter().map(|&owner| &owners.packages[owner as usize]).collect();
    let owner_of_file: Vec<u32> = crossings.iter().map(|file| file.owner).collect();
    let entries = crate::orient_map_entries::declared(root, &offering, &counted, &owner_of_file, resolvers);
    Start { owners, crossings, entries, records, order, shown, by_name, index }
}


/// The package a file is counted in before output is set apart: git lists
/// it, the chain holds its record, and a package owns it. `listed` is the
/// listing's answer for its path: `None` when git does not list it,
/// [`NO_OWNER`] when no package owns it. The fold asks it of every record, an
/// update of the files that moved.
pub(crate) fn counted_in(listed: Option<u32>, held: bool) -> Option<u32> {
    let owner = listed?;
    (held && owner != NO_OWNER).then_some(owner)
}

/// What resolving the entries read, noted for the next keep when `seen` is
/// held: the fold's and an update's alike.
pub(crate) struct Notes<'a> {
    checkout: &'a Path,
    seen: Option<Arc<Seen>>,
}

impl<'a> Notes<'a> {
    /// Notes taken in the checkout at `checkout`; none when not `noting`.
    pub(crate) fn new(checkout: &'a Path, noting: bool) -> Self {
        Notes { checkout, seen: noting.then(|| Arc::new(Seen::default())) }
    }

    /// The resolvers the entries are resolved with: over git's listing
    /// `files` when there is one, each question asked of it noted.
    pub(crate) fn resolvers(&self, files: Option<Arc<Listing>>, tsconfig: Tsconfig) -> Resolvers {
        let mut emitted = Emitted::listed(self.checkout, files);
        if let Some(seen) = &self.seen { emitted = emitted.seeing(Arc::clone(seen)); }
        Resolvers::over(tsconfig, None, emitted)
    }

    /// Note the files git reads its attributes from, which decide what it
    /// marks output, and name them as checkouts of one repository compare
    /// them (`held_listing::attribute_sources`); `None` when nothing is noted
    /// or they could not be named.
    pub(crate) fn attributes(&self, root: &str) -> Option<Vec<String>> {
        let seen = self.seen.as_ref()?;
        let inputs = crate::held_listing::attribute_inputs(root)?;
        inputs.iter().for_each(|input| seen.disk(input, Look::Whole));
        Some(crate::held_listing::attribute_sources(self.checkout, &inputs))
    }

    /// What was noted, as the inputs a keep checks, with the `attributes`
    /// sources the marks were read from; `None` when nothing was noted or the
    /// reading is not vouched for, which no `attributes` says.
    pub(crate) fn inputs(&self, attributes: Option<Vec<String>>, env: String, tsconfig: String) -> Option<Inputs> {
        let seen = self.seen.as_ref()?;
        let attributes = attributes?;
        let (disk, listed) = seen.taken(self.checkout);
        Some(Inputs { env, tsconfig, disk, listed, attributes })
    }
}
