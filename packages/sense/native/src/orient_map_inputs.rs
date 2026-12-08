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
use crate::publication_inputs::{Input, Look, Seen};
use serde::{Deserialize, Serialize};
use crate::resolve::{Resolvers, Tsconfig};

pub(crate) struct Start<'a> {
    pub(crate) owners: crate::package_owners::Owners<'a>,
    pub(crate) crossings: Vec<Crossing<'a>>,
    pub(crate) entries: Vec<Vec<usize>>,
    /// What each package's entries read, in the order of `by_name`; empty when nothing is noted.
    pub(crate) reads: Vec<Reads>,
    pub(crate) records: u32,
    pub(crate) order: Vec<u32>,
    pub(crate) shown: Vec<String>,
    pub(crate) by_name: Vec<u32>,
    pub(crate) index: Vec<u32>,
}

pub(crate) fn start<'a>(root: &str, layers: &'a [Layer<'a>], paths: &'a [String], notes: &Notes) -> Start<'a> {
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
    let declared = crate::orient_map_entries::declared(root, &offering, &counted, &owner_of_file, notes, |_| true);
    let (entries, reads): (Vec<_>, Vec<_>) = declared.into_iter().map(|declared| declared.expect("every package asked")).map(|declared| (declared.entries, declared.reads)).unzip();
    let reads = reads.into_iter().flatten().collect();
    Start { owners, crossings, entries, reads, records, order, shown, by_name, index }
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
/// held: the fold's and an update's alike. Each package's entries are
/// resolved by resolvers of their own, over git's listing `files` when there
/// is one: a resolver notes a read the first time it is asked, so shared
/// resolvers would note it for whichever package asked first, and a keep
/// could not say which packages' entries a read that moved stands under.
pub(crate) struct Notes<'a> {
    checkout: &'a Path,
    files: Option<Arc<Listing>>,
    tsconfig: Tsconfig,
    /// What git's attributes were read from, when noting.
    seen: Option<Arc<Seen>>,
}

impl<'a> Notes<'a> {
    /// Notes taken in the checkout at `checkout`; none when not `noting`.
    pub(crate) fn new(checkout: &'a Path, noting: bool, files: Option<Arc<Listing>>, tsconfig: Tsconfig) -> Self {
        Notes { checkout, files, tsconfig, seen: noting.then(|| Arc::new(Seen::default())) }
    }

    /// The resolvers one package's entries are resolved with, and what
    /// they read when noting.
    pub(crate) fn package(&self) -> (Resolvers, Option<Arc<Seen>>) {
        let seen = self.seen.is_some().then(|| Arc::new(Seen::default()));
        let mut emitted = Emitted::listed(self.checkout, self.files.clone());
        if let Some(seen) = &seen { emitted = emitted.seeing(Arc::clone(seen)); }
        (Resolvers::over(self.tsconfig.clone(), None, emitted), seen)
    }

    /// What the package at `directory` read, from what its resolvers noted
    /// (`None` when it resolved nothing); `None` when nothing is noted.
    pub(crate) fn reads(&self, directory: &str, seen: Option<&Seen>) -> Option<Reads> {
        self.seen.as_ref()?;
        let Some(seen) = seen else { return Some(Reads { directory: directory.to_owned(), ..Reads::default() }) };
        let (disk, listed) = seen.taken(self.checkout);
        Some(Reads { directory: directory.to_owned(), disk, listed, unlisted: seen.taken_unlisted(), above: seen.taken_above() })
    }

    /// Note the files git reads its attributes from, which decide what it
    /// marks output, and say what git reads them under ([`Attributes::of`]);
    /// `None` when nothing is noted or git did not answer.
    pub(crate) fn attributes(&self, root: &str) -> Option<Attributes> {
        let seen = self.seen.as_ref()?;
        let (asked, files) = Attributes::of(self.checkout, root)?;
        // Stamped before git is asked again, so a configuration rewritten between the two is a miss, never a keep.
        let mut stamps: Vec<Input> = asked.configs.iter().map(|config| Input { path: config.to_string_lossy().into_owned(), state: crate::publication_inputs::observed(config) }).collect();
        let (attributes, _) = Attributes::of(self.checkout, root)?;
        if attributes.settings != asked.settings || attributes.configs != asked.configs {
            stamps.iter_mut().for_each(|stamp| stamp.state = crate::publication_inputs::State::Unknown);
        }
        files.iter().for_each(|file| seen.disk(file, Look::Whole));
        Some(Attributes { stamps, ..attributes })
    }

    /// What was noted, as the inputs a keep checks: the `attributes` sources
    /// the marks were read from, and what each package's entries read,
    /// `packages`; `None` when nothing was noted or the reading is not
    /// vouched for, which no `attributes` says.
    pub(crate) fn inputs(&self, attributes: Option<Attributes>, env: String, tsconfig: String, mut packages: Vec<Reads>) -> Option<Inputs> {
        let seen = self.seen.as_ref()?;
        let Attributes { sources, settings, stamps, .. } = attributes?;
        let (disk, _) = seen.taken(self.checkout);
        packages.par_sort_unstable_by(|a, b| crate::order::code_unit(&a.directory, &b.directory));
        Some(Inputs { env, tsconfig, disk, attributes: sources, settings: Some(settings), configs: Some(stamps), packages: Some(packages) })
    }
}

/// What git in a checkout reads the marks under, outside its own `.gitattributes`.
pub(crate) struct Attributes {
    /// The files it reads them from, as checkouts of one repository compare them (`Inputs::attributes`).
    pub(crate) sources: Vec<String>,
    /// The settings it reads them under (`Inputs::settings`).
    pub(crate) settings: Vec<(String, Option<String>)>,
    /// The files it reads `settings` from (`held_listing::AttributeInputs`).
    pub(crate) configs: Vec<std::path::PathBuf>,
    /// Those files as they lay before git was asked what they set, when noted (`Inputs::configs`).
    pub(crate) stamps: Vec<Input>,
}

impl Attributes {
    /// What git in the checkout at `root`, whose top is `checkout`, reads the marks under, and the files it reads
    /// them from as they lie (`held_listing::attribute_inputs`); `None` when git did not answer.
    pub(crate) fn of(checkout: &Path, root: &str) -> Option<(Self, Vec<std::path::PathBuf>)> {
        let crate::held_listing::AttributeInputs { files, settings, configs } = crate::held_listing::attribute_inputs(root)?;
        Some((Attributes { sources: crate::held_listing::attribute_sources(checkout, &files), settings, configs, stamps: Vec::new() }, files))
    }
}

/// What a fold read outside the source facts and the manifests git lists: the
/// variables git reads, the config the resolvers were made under, the files
/// git read its marks from, and what each package's entries read.
#[derive(Serialize, Deserialize)]
pub(crate) struct Inputs {
    pub(crate) env: String,
    pub(crate) tsconfig: String,
    /// The files git read the marks from, as read off the disk.
    pub(crate) disk: Vec<crate::publication_inputs::Input>,
    /// The files git read the marks from (`held_listing::attribute_sources`): `disk` vouches for their bytes,
    /// and this for which files they are, which another checkout of the repository may not read.
    #[serde(default)]
    pub(crate) attributes: Vec<String>,
    /// The settings git read the marks under, each with its value (`held_listing::AttributeInputs`);
    /// `None` in a basis that noted the configuration files' bytes instead.
    #[serde(default)]
    pub(crate) settings: Option<Vec<(String, Option<String>)>>,
    /// The files git read `settings` from, stamped before it was asked: while every one holds, so do the
    /// settings, and a keep asks git nothing of them. `None` in a basis that did not stamp them.
    #[serde(default)]
    pub(crate) configs: Option<Vec<crate::publication_inputs::Input>>,
    /// What each package's entries read, in code-unit order of directory;
    /// `None` in a basis that noted the reads of every package as one.
    #[serde(default)]
    pub(crate) packages: Option<Vec<Reads>>,
}

impl Inputs {
    /// Why git, reading the marks under `now`, may mark files the fold that noted these did not, as a clause:
    /// the first setting whose value differs, or the files it reads them from; `None` when it reads them alike.
    pub(crate) fn marked_otherwise(&self, now: &Attributes) -> Option<String> {
        let Some(settings) = self.settings.as_ref() else { return Some("the last fold did not note the settings git reads attributes under".to_owned()) };
        let value = |settings: &[(String, Option<String>)], key: &str| settings.iter().find(|(set, _)| set == key).map(|(_, value)| value.clone());
        let moved = settings.iter().chain(&now.settings).map(|(key, _)| key).find(|key| value(settings, key) != value(&now.settings, key));
        if let Some(key) = moved {
            return Some(format!("{key} is not the one the last fold read"));
        }
        (self.attributes != now.sources).then(|| "the files git reads attributes from are not the ones the last fold read".to_owned())
    }
}

/// Every question resolving one package's entries asked of the disk and of
/// git's listing, each with its answer: what moves those entries.
#[derive(Clone, Default, Serialize, Deserialize)]
pub(crate) struct Reads {
    /// The package's directory, `''` at the root.
    pub(crate) directory: String,
    pub(crate) disk: Vec<crate::publication_inputs::Input>,
    pub(crate) listed: Vec<crate::publication_inputs::Asked>,
    /// The spellings the listing listed nothing at, which `listed` leaves out.
    pub(crate) unlisted: crate::publication_inputs::Unlisted,
    /// The spellings above one of those, where git listed no file either.
    pub(crate) above: crate::publication_inputs::Unlisted,
}
