//! Independent code-map inputs, read before decoding requests or walking closures.
// compass: variance-authority.reach.relations

use std::collections::HashMap;
use std::path::Path;
use std::sync::Arc;
use rayon::prelude::*;
use crate::chain_lookup::fold;
use crate::compact::Layer;
use crate::emitted::{Emitted, Listing};
use crate::package_graph::Crossing;
use crate::package_owners::{owners, shown, NO_OWNER};
use crate::publication_inputs::{Look, Seen};
use serde::{Deserialize, Serialize};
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
    let (order, shown) = shown(&owners.packages);
    let by_name = by_name(&shown);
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

/// The packages in code-unit order of the name each is shown by: the order
/// the map numbers them in.
pub(crate) fn by_name(shown: &[String]) -> Vec<u32> {
    let mut by_name: Vec<u32> = (0..shown.len() as u32).collect();
    by_name.sort_by(|&a, &b| crate::order::code_unit(&shown[a as usize], &shown[b as usize]));
    by_name
}

/// `packages`, in directory order, numbered as the map numbers them: in
/// `by_name` order, each with the name it is shown by.
pub(crate) fn numbered(packages: Vec<crate::package_owners::Package>, shown: &[String], by_name: &[u32]) -> (Vec<crate::package_owners::Package>, Vec<crate::orient_map_read::Named>) {
    let mut taken: Vec<Option<crate::package_owners::Package>> = packages.into_iter().map(Some).collect();
    let manifests: Vec<crate::package_owners::Package> = by_name.iter().map(|&owner| taken[owner as usize].take().expect("each package once")).collect();
    let shown = by_name
        .iter()
        .zip(&manifests)
        .map(|(&owner, package)| crate::orient_map_read::Named { name: shown[owner as usize].clone(), directory: package.directory.clone() })
        .collect();
    (manifests, shown)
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
    pub(crate) fn attributes(&self, root: &str) -> Option<Attributes> {
        let seen = self.seen.as_ref()?;
        let inputs = crate::held_listing::attribute_inputs(root)?;
        inputs.iter().for_each(|input| seen.disk(input, Look::Whole));
        let read = inputs.iter().map(|input| crate::path::checkout_spelling(input, &[self.checkout])).collect();
        Some(Attributes { sources: crate::held_listing::attribute_sources(self.checkout, &inputs), read })
    }

    /// What was noted, as the inputs a keep checks, with the `attributes`
    /// sources the marks were read from; `None` when nothing was noted or the
    /// reading is not vouched for, which no `attributes` says.
    pub(crate) fn inputs(&self, attributes: Option<Attributes>, env: String, tsconfig: String) -> Option<Inputs> {
        let seen = self.seen.as_ref()?;
        let Attributes { sources, read } = attributes?;
        let (disk, listed) = seen.taken(self.checkout);
        Some(Inputs { env, tsconfig, disk, listed, unlisted_spellings: seen.taken_unlisted(), above_spellings: seen.taken_above(), attributes: sources, attributes_read: Some(read) })
    }
}

/// The files git read the marks from, as [`Notes::attributes`] noted them.
pub(crate) struct Attributes {
    /// As checkouts of one repository compare them (`Inputs::attributes`).
    sources: Vec<String>,
    /// As the noted inputs spell them (`Inputs::attributes_read`).
    read: Vec<String>,
}

/// What a fold read outside the source facts and the manifests git lists: the
/// variables git reads, the config the resolvers were made under, and every
/// question asked of the disk and of git's listing, each with its answer.
#[derive(Serialize, Deserialize)]
pub(crate) struct Inputs {
    pub(crate) env: String,
    pub(crate) tsconfig: String,
    pub(crate) disk: Vec<crate::publication_inputs::Input>,
    pub(crate) listed: Vec<crate::publication_inputs::Asked>,
    /// The spellings the listing listed nothing at, which `listed` leaves out.
    pub(crate) unlisted_spellings: crate::publication_inputs::Unlisted,
    /// The spellings above one of those, where git listed no file either.
    pub(crate) above_spellings: crate::publication_inputs::Unlisted,
    /// The files git read the marks from (`held_listing::attribute_sources`): `disk` vouches for their bytes,
    /// and this for which files they are, which another checkout of the repository may not read.
    #[serde(default)]
    pub(crate) attributes: Vec<String>,
    /// The same files as `disk` spells them, so a keep tells a moved one from
    /// a file the entries' resolve read; `None` in a basis that did not note them.
    #[serde(default)]
    pub(crate) attributes_read: Option<Vec<String>>,
}
