//! A publish that reads what moved since the source index was last written whole, and nothing that did not.
//!
//! The rows of a whole publish say which files its entries were read through (`help_basis.rs`). A layer is always
//! taken against those rows, and what moved is what the source index holds over its own base, so every update reads
//! each of those files and not only the last edit's. A file that moved is read again for its uses; the packages
//! whose entries reach it, or that it uses, are walked again; and both are written as a layer
//! (`help_store_layer.rs`) over rows that stay as they are. The answers are those of a cold store of the same tree.
//! Where that cannot be told from what is kept, or what moved outgrows the rows, the update refuses with its reason
//! and the caller reads whole.

// compass: variance-authority.report.agent-surface

use std::collections::{BTreeSet, HashMap, HashSet};
use std::path::Path;

use rayon::prelude::*;

use crate::help_basis::{question, Basis};
use crate::help_names::{names_of, HelpEntry, PublishedName};
use crate::help_publish::{handed, meta_of, HelpEncoded, HelpPublish, PublishPackage};
use crate::help_store::{carried, graph_digest, head_of, outgrown, rows_of, FORMAT, VERSION};
use crate::help_store_layer::{written, Scope};
use crate::help_store_owners::{package_digest, packages_in};
use crate::help_usage::{told, usage_of, Fault, IndexedUsage};
use crate::index_chain::OpenedChain;
use crate::package_owners::Ownership;
use crate::publication_inputs::{holds, Input, COLUMN};
use crate::source_tree::{tree, Mocking};
use crate::stored::Stored;

/// What of the tree an update read again.
struct Read {
    edited: BTreeSet<String>,
    usage: IndexedUsage,
    faults: Vec<Fault>,
    packages: Vec<PublishPackage>,
    names: Vec<Vec<PublishedName>>,
}

/// The layer over `base`, the cold rows `digest` names, that answers for the tree `chain` holds now. `observed` is
/// what this run's reading of the manifests saw, which stands in place of what the last one's did.
#[allow(clippy::too_many_arguments)]
pub(crate) fn update(chain: &OpenedChain, owners: &Ownership, options: &HelpPublish, entries: &[HelpEntry], targets: [&[String]; 3], mocking: &Mocking, observed: &[Input], digest: String, base: &[u8]) -> Result<HelpEncoded, String> {
    let stored = Stored::open_as(base, FORMAT, VERSION)?;
    let basis = Basis::of(&stored).ok_or("the rows there do not say what they were read from")?;
    let layers = chain.layers();
    let (segments, below) = chain.chain().base().ok_or("the source index lost a segment")?;
    if basis.said.source != segments {
        return Err("the source index was written whole since".to_owned());
    }
    if basis.said.question != question(options, entries, targets, owners) {
        return Err("a package's manifest changed, or a package was added, removed or moved".to_owned());
    }
    // A layer replaces and orders packages by name.
    let mut names = HashSet::new();
    if !options.packages.iter().all(|package| names.insert(package.name.as_str())) {
        return Err("two packages share a name".to_owned());
    }
    let root = Path::new(&options.readme_root);
    let mut readmes: Vec<Input> = serde_json::from_slice(stored.u8s(COLUMN)?).map_err(|error| error.to_string())?;
    // What the manifests were read off was asked again by this run; the READMEs, there or absent, are asked here.
    readmes.truncate(basis.readmes);
    let stands: Vec<bool> = crate::acquire::on_pool(&crate::acquire::opening_pool(None, readmes.len()), || readmes.par_iter().map(|input| holds(root, input)).collect());

    let mut edited: BTreeSet<String> = crate::chain_lookup::working_files(layers, below).into_iter().collect();
    edited.extend(basis.said.above.iter().cloned());
    let mut seeds: HashSet<&str> = edited.iter().map(String::as_str).collect();
    for (readme, _) in readmes.iter().zip(&stands).filter(|(_, stands)| !**stands) {
        let directory = readme.path.rsplit_once('/').map_or("", |(directory, _)| directory);
        seeds.extend(basis.beneath(directory));
        seeds.extend(entries.iter().map(|entry| entry.file.as_str()).filter(|file| directory.is_empty() || file.strip_prefix(directory).is_some_and(|rest| rest.starts_with('/'))));
    }
    let mut reached = basis.reached(seeds.iter().copied());
    reached.extend(seeds.iter().copied());
    let due: HashSet<usize> = entries.iter().enumerate().filter(|(_, entry)| reached.contains(entry.file.as_str())).map(|(at, _)| at).collect();
    drop((seeds, reached));

    let (read, tree) = rayon::join(|| read(&basis, layers, options, entries, targets, owners, edited, due), || tree(layers, mocking));
    let Read { edited, usage, faults, packages, names } = read?;
    let mut faults: Vec<Fault> = basis.said.faults.iter().filter(|fault| !edited.contains(&fault.file)).cloned().chain(faults).collect();
    faults.sort_by(|a, b| crate::order::code_unit(&a.file, &b.file));
    let unreadable: Vec<String> = options.unreadable.iter().cloned().chain(told(&faults)).collect();
    let rows = handed(&options.readme_root, &packages, &names, &usage, &unreadable, |input, looked| {
        let again: HashSet<&str> = looked.iter().map(|input| input.path.as_str()).collect();
        let mut inputs: Vec<Input> = readmes.iter().zip(&stands).filter(|(input, stands)| **stands && !again.contains(input.path.as_str())).map(|(input, _)| input.clone()).collect();
        drop(again);
        inputs.extend(looked);
        inputs.sort_by(|a, b| crate::order::code_unit(&a.path, &b.path));
        inputs.extend(observed.iter().cloned());

        let under = packages_in(&stored)?;
        let held: HashMap<&str, _> = under.iter().map(|(name, digest)| (*name, digest)).collect();
        let mut replaced = HashSet::new();
        input.packages.each(&mut |run| replaced.extend(run.iter().filter(|owner| held.get(owner.name) != Some(&&package_digest(owner))).map(|owner| owner.name.to_owned())));
        let scope = Scope {
            masked_packages: replaced.iter().map(String::as_str).collect(),
            masked_files: edited.iter().map(String::as_str).collect(),
            replaced: replaced.iter().map(String::as_str).collect(),
            edited: edited.iter().map(String::as_str).collect(),
            order: under.iter().map(|(name, _)| *name).collect(),
        };
        Ok(rows_of(written(input, &usage.exported, scope, &stored), Some(&inputs), options.source_identity.as_deref()))
    })?;
    if outgrown(&rows, base.len() - carried(&stored)) {
        return Err("what moved outgrew the rows under it".to_owned());
    }
    let drawn = graph_digest(&tree);
    // Nothing reads the export list to state its digest: the layer and the rows under it decide the list.
    let exported = { use sha2::Digest as _; crate::digest::of_sha256(&sha2::Sha256::new().chain_update(&digest).chain_update(&rows).finalize()) };
    let head = head_of(Some(&meta_of(options, &drawn)), &exported);
    Ok(HelpEncoded { store: rows.into(), head: head.into(), tree: Some(tree.into()), graph_digest: drawn, base: Some(digest), whole: None })
}

/// Reads `edited` and the packages of the `due` entries, then whatever those readings show is due as well, until
/// they show nothing more.
fn read(basis: &Basis, layers: &[crate::compact::Layer], options: &HelpPublish, entries: &[HelpEntry], targets: [&[String]; 3], owners: &Ownership, mut edited: BTreeSet<String>, due: HashSet<usize>) -> Result<Read, String> {
    // An entry stands for the opening at its place, the packages' openings laid end to end.
    let owner: Vec<usize> = options.packages.iter().enumerate().flat_map(|(at, package)| package.openings.iter().map(move |_| at)).collect();
    if owner.len() != entries.len() {
        return Err("the entries are not the packages' openings".to_owned());
    }
    let by_key: HashMap<&str, Vec<usize>> = entries.iter().zip(&owner).fold(HashMap::new(), |mut held, (entry, &owner)| { held.entry(entry.key.as_str()).or_insert_with(Vec::new).push(owner); held });
    let opened: Vec<String> = by_key.keys().map(|key| (*key).to_owned()).collect();
    let mut wanted: BTreeSet<usize> = due.into_iter().map(|at| owner[at]).collect();
    loop {
        let (usage, faults) = usage_of(layers, edited.iter().map(String::as_str), owners, &opened, targets);
        wanted.extend(usage.names.iter().filter_map(|used| by_key.get(used.key.as_str())).flatten());
        let asked: Vec<&HelpEntry> = entries.iter().zip(&owner).filter(|(_, owner)| wanted.contains(owner)).map(|(entry, _)| entry).collect();
        let (names, consulted) = names_of(layers, entries, &asked)?;
        let before = (edited.len(), wanted.len());
        // What a cycle says depends on which of its files was read first, so all that met one are read together.
        let cyclic = &basis.said.cyclic;
        if !cyclic.is_empty() && (asked.iter().any(|entry| cyclic.contains(&entry.file)) || consulted.by.iter().any(|(path, readers)| cyclic.contains(path) || readers.iter().any(|reader| cyclic.contains(reader)))) {
            wanted.extend(entries.iter().zip(&owner).filter(|(entry, _)| cyclic.contains(&entry.file)).map(|(_, &owner)| owner));
        }
        // A name that is handed out now gains the uses that asked for it before it was.
        for (entry, names) in asked.iter().zip(&names) {
            let Some(unlanded) = basis.said.unlanded.get(&entry.key) else { continue };
            edited.extend(names.iter().filter_map(|name| unlanded.get(&name.name)).flatten().cloned());
        }
        if before == (edited.len(), wanted.len()) {
            #[cfg(test)]
            counted::set(&options.graph_root, edited.len(), asked.len());
            let packages = wanted.into_iter().map(|at| options.packages[at].clone()).collect();
            return Ok(Read { edited, usage, faults, packages, names });
        }
    }
}

/// How many files the last publish of a root read for their uses, and how many entries it walked.
#[cfg(test)]
pub(crate) mod counted {
    static COUNTED: std::sync::Mutex<Vec<(String, (usize, usize))>> = std::sync::Mutex::new(Vec::new());
    pub(crate) fn set(root: &str, files: usize, entries: usize) {
        let mut counted = COUNTED.lock().unwrap();
        counted.retain(|(at, _)| at != root);
        counted.push((root.to_owned(), (files, entries)));
    }
    pub(crate) fn at(root: &str) -> Option<(usize, usize)> { COUNTED.lock().unwrap().iter().find(|(at, _)| at == root).map(|(_, counted)| *counted) }
}
