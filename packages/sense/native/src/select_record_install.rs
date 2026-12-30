//! What a moved install puts in reach: a lockfile is compared by the packages it
//! resolves and a manifest by what its importers load, and the files that import
//! what moved are read as changed whole.

// compass: variance-authority.reach

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet, VecDeque};
use std::fs;
use std::path::Path;

use serde::Serialize;

use super::{installs, patch, prose_list, stands::Since};
use crate::import_choice::many;
use crate::lockfile::{compare_install_to, InstallComparison, Lockfile, LOCKFILES};
use crate::manifest_moved::manifest_moved;
use crate::order::code_unit;
use crate::source_query::RuntimeTree;

/// What a handed patch's install is compared from.
pub(super) const PATCH: &str = "before the patch";

/// One install against the one a change started from.
enum Compared<'a> {
    /// Why the two cannot be compared.
    Unknown(String),
    Known {
        lockfile: Option<String>,
        packages: Vec<String>,
        after: Option<&'a Lockfile>,
        moved: Vec<String>,
    },
}

/// The files one change set's install reaches.
struct Reach {
    from: String,
    lockfile: Option<String>,
    moved: Vec<String>,
    /// The moved manifests no source file is beside.
    unplaced: Vec<String>,
    files: BTreeSet<String>,
    traced: Vec<String>,
    /// The packages a file was reached through, from the moved one to the one it imports.
    chains: HashMap<String, Vec<String>>,
}

#[derive(Serialize)]
pub(super) struct Install {
    #[serde(skip_serializing_if = "Option::is_none")]
    lockfile: Option<String>,
    packages: Vec<String>,
    moved: Vec<String>,
    reached: usize,
    files: Vec<Through>,
}

#[derive(Serialize)]
struct Through {
    file: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    through: Option<Vec<String>>,
}

#[derive(Default)]
pub(super) struct Installed {
    pub(super) install: Option<Install>,
    /// The sentences that say what was read as changed whole.
    pub(super) says: Vec<String>,
    /// The change sets whose install cannot be compared, the journal's first.
    pub(super) unknown: Vec<Unknown>,
    /// The moved manifests no source file is beside.
    pub(super) unplaced: Vec<String>,
    /// The install files whose reach is known, or known to be nothing.
    pub(super) read: HashSet<String>,
    /// What the installs reach.
    files: BTreeSet<String>,
}

/// A change set whose install cannot be compared.
pub(super) struct Unknown {
    /// The stand it is since, or none for the journal's.
    stand: Option<usize>,
    /// The commit it is since; empty for a handed patch, which names none.
    commit: String,
    tests: usize,
    pub(super) why: String,
    older: bool,
}

impl Installed {
    /// Whether the install since `stand`, or since the journal, cannot be compared.
    pub(super) fn doubts(&self, stand: Option<usize>) -> bool {
        self.unknown.iter().any(|one| one.stand == stand)
    }

    /// What is said of each install that cannot be compared. `runs` says the doubt runs the tests, as a job's does.
    pub(super) fn notes(&self, runs: bool) -> Vec<String> {
        self.unknown.iter().map(|one| one.note(runs)).collect()
    }

    /// What is said of the install since `stand`, or since the journal, where it cannot be compared.
    pub(super) fn note(&self, stand: Option<usize>, runs: bool) -> Option<String> {
        self.unknown.iter().find(|one| one.stand == stand).map(|one| one.note(runs))
    }
}

impl Unknown {
    fn note(&self, runs: bool) -> String {
        let Unknown { stand, commit, tests, why, older } = self;
        let at = commit.get(..12).unwrap_or(commit);
        let says = match (runs, stand) {
            (false, _) if *older => format!("{why}, so only the tests the older index reaches were selected for it"),
            (false, _) => format!("{why}, so no test was selected for it"),
            (true, None) => format!("{why}, so every test file read from the journal's commit {at} runs"),
            (true, Some(_)) => format!("{why}, so {}", if *tests == 1 { "it runs" } else { "they run" }),
        };
        if stand.is_none() { says } else { format!("{} last ran at {at}, and {says}", many(*tests, "test file")) }
    }
}

/// Read `reached` as changed whole in `files`.
pub(super) fn whole(files: &mut Vec<patch::File<'_>>, reached: &BTreeSet<String>) {
    files.retain(|file| !reached.contains(&file.change.file));
    files.extend(reached.iter().map(|file| patch::File::part(file.clone(), Vec::new())));
}

/// The files the install reaches where only `changed` moved since `at`, or none where it cannot be compared.
pub(super) fn reached(root: &Path, at: &str, changed: &[String], tree: &RuntimeTree) -> Option<BTreeSet<String>> {
    let mut files: Vec<_> = changed.iter().filter(|file| installs(file)).map(|file| patch::File::part(file.clone(), Vec::new())).collect();
    let told = installed(root, at, None, tree, None, &mut files, &mut []);
    told.unknown.is_empty().then_some(told.files)
}

/// The install of a change no record holds, which is since `base` or is a handed patch; none where git has no such base.
pub(super) fn since(root: &Path, base: Option<&str>, tree: &RuntimeTree, stale: Option<&str>, files: &mut Vec<patch::File<'_>>) -> Option<Installed> {
    if !files.iter().any(|file| installs(&file.change.file)) {
        return Some(Installed::default());
    }
    let Some(base) = base else { return Some(installed(root, "", Some(PATCH), tree, stale, files, &mut [])) };
    let at = super::mainline_fork::said(root.to_str()?, &["merge-base", base, "HEAD"])?;
    let named = format!("at {base}");
    Some(installed(root, &at, (base != at).then_some(&named), tree, stale, files, &mut []))
}

/// Compare the install of each change set, and add to it, as changed whole, the files its install reaches.
/// `named` says what the first is since, where that is not `commit` in the working tree.
pub(super) fn installed<'p>(root: &Path, commit: &str, named: Option<&str>, tree: &RuntimeTree, stale: Option<&str>, files: &mut Vec<patch::File<'p>>, since: &mut [Since<'p>]) -> Installed {
    let mut told = Installed::default();
    let handed = named == Some(PATCH);
    let mut groups = vec![(commit.to_owned(), None, 0, files, None)];
    groups.extend(since.iter_mut().enumerate().filter_map(|(stand, one)| {
        let ((at, named), lost) = match &mut one.lost {
            Some(lost) => (lost.base.clone()?, Some(&mut lost.why)),
            None => ((one.stand.commit.clone(), one.stand.commit.clone()), None),
        };
        Some((at, Some((stand, named)), one.stand.tests.len(), &mut one.files, lost))
    }));
    let mut importers = None;
    let mut checkout_installs = HashMap::new();
    let mut reaching = Vec::new();
    let mut uncompared = Vec::new();
    let mut unconfirmed = HashSet::new();
    let mut patch_install = None;
    for (at, stand, tests, files, lost) in groups {
        let (lockfile, packages, after, moved) = match compared(root, &at, handed, files, &mut checkout_installs, &mut patch_install) {
            None => continue,
            Some(Compared::Unknown(why)) => {
                uncompared.extend(files.iter().map(|file| &file.change.file).filter(|file| installs(file)).cloned());
                // The imports choose a lost stand's tests whatever its install says.
                match lost {
                    Some(lost) => *lost = Some(why),
                    None => told.unknown.push(Unknown { stand: stand.map(|(stand, _)| stand), commit: at, tests, why, older: false }),
                }
                continue;
            }
            Some(Compared::Known { lockfile, packages, after, moved }) => (lockfile, packages, after, moved),
        };
        let compared = files.iter().map(|file| &file.change.file)
            .filter(|file| installs(file) && (lockfile.as_ref() == Some(file) || file.ends_with("package.json")));
        let movement = !packages.is_empty() || !moved.is_empty();
        // An older graph can name importers it knows, but leaves the install's full reach unread.
        if let Some(why) = stale.filter(|_| movement) {
            unconfirmed.extend(compared.cloned());
            told.unknown.push(Unknown {
                stand: stand.as_ref().map(|(index, _)| *index), commit: at.clone(), tests,
                why: format!("{why}, so the changed install's reach could not be established"), older: true,
            });
        } else {
            told.read.extend(compared.cloned());
        }
        let from = match (&stand, named) {
            (None, Some(named)) => named.to_owned(),
            (None, None) => format!("at {}", &at[..12]),
            (Some((_, named)), _) => format!("at {}", named.get(..12).unwrap_or(named)),
        };
        let mut reach = Reach { from, lockfile, moved, unplaced: Vec::new(), files: BTreeSet::new(), traced: Vec::new(), chains: HashMap::new() };
        if let Some(after) = after.filter(|_| !packages.is_empty()) {
            reach.through(after, &packages, importers.get_or_insert_with(|| tree.package_importers()));
        }
        reach.beside(tree);
        for name in &reach.unplaced {
            told.read.remove(name);
        }
        told.unplaced.extend(reach.unplaced.iter().cloned());
        told.files.extend(reach.files.iter().cloned());
        whole(files, &reach.files);
        if !reach.files.is_empty() {
            reaching.push(reach);
        }
    }
    // Where the journal's install is compared, a stand's that is not has its own note.
    if !told.doubts(None) {
        told.read.extend(uncompared);
    }
    told.read.retain(|file| !unconfirmed.contains(file));
    if !reaching.is_empty() {
        let (install, says) = told_of(&reaching);
        told.install = Some(install);
        told.says = says;
    }
    told
}

impl Reach {
    /// The files that import a moved package, or one that depends on it.
    fn through(&mut self, after: &Lockfile, packages: &[String], importers: &HashMap<&str, HashSet<&str>>) {
        let mut dependents = HashMap::<&str, BTreeSet<&str>>::new();
        for (package, needs) in after.relations() {
            dependents.entry(needs).or_default().insert(package);
        }
        for moved in packages {
            let mut via = BTreeMap::from([(moved.as_str(), None)]);
            let mut next = VecDeque::from([moved.as_str()]);
            while let Some(package) = next.pop_front() {
                for &one in dependents.get(package).into_iter().flatten() {
                    if !via.contains_key(one) {
                        via.insert(one, Some(package));
                        next.push_back(one);
                    }
                }
            }
            let mut traced = false;
            for &package in via.keys() {
                let Some(files) = importers.get(package) else { continue };
                traced = true;
                let mut trail = vec![package.to_owned()];
                let mut at = package;
                while let Some(before) = via[at] {
                    trail.push(before.to_owned());
                    at = before;
                }
                trail.reverse();
                for &file in files {
                    self.files.insert(file.to_owned());
                    self.chains.entry(file.to_owned()).or_insert_with(|| trail.clone());
                }
            }
            if traced {
                self.traced.push(moved.clone());
            }
        }
    }

    /// The files beside each moved manifest, whose `exports` or `main` they load through.
    fn beside(&mut self, tree: &RuntimeTree) {
        for manifest in &self.moved {
            let directory = manifest.strip_suffix("package.json").unwrap_or_default();
            let beside: Vec<_> = tree.files().filter(|file| file.starts_with(directory)).map(str::to_owned).collect();
            if beside.is_empty() {
                self.unplaced.push(manifest.clone());
            }
            self.files.extend(beside);
        }
    }
}

/// The install at `root` against the one `at`, or before a handed patch; none where no install file moved
/// or no lockfile says what is installed.
fn compared<'a>(
    root: &Path,
    at: &str,
    handed: bool,
    files: &[patch::File<'_>],
    checkout_installs: &'a mut HashMap<String, Result<InstallComparison, String>>,
    patch_install: &'a mut Option<InstallComparison>,
) -> Option<Compared<'a>> {
    if !files.iter().any(|file| installs(&file.change.file)) {
        return None;
    }
    let lockfile = if handed {
        files.iter().map(|file| file.change.file.as_str()).find(|path| {
            path.rsplit('/').next().is_some_and(|name| LOCKFILES.contains(&name))
        })
    } else {
        LOCKFILES.into_iter().find(|name| root.join(name).is_file())
    };
    let moved_lockfile = lockfile.and_then(|name| files.iter().find(|file| file.change.file == name));
    let (packages, after) = match moved_lockfile {
        None => (Vec::new(), None),
        Some(file) => {
            let name = &file.change.file;
            let compared = if handed {
                patched(root, file).and_then(|(before, after)| {
                    patch_install.insert(compare_install_to(name.clone(), after)).compare(&before)
                })
            } else {
                checkout_installs.entry(name.clone()).or_insert_with(|| {
                    working_text(root, name).map(|text| compare_install_to(name.clone(), text))
                }).as_ref().map_err(Clone::clone)
                    .and_then(|install| commit_text(root, at, name).and_then(|before| install.compare(&before)))
            };
            match compared {
                Ok(answer) => answer,
                Err(why) => return Some(Compared::Unknown(why)),
            }
        }
    };
    let mut moved: Vec<_> = files
        .iter()
        .filter(|file| file.change.file.rsplit('/').next() == Some("package.json"))
        .filter(|file| {
            if handed {
                let (before, after) = patch_texts(root, file).unwrap_or_default();
                manifest_moved(before.as_deref(), after.as_deref())
            } else {
                let name = &file.change.file;
                let before = commit_text(root, at, name).ok();
                let after = working_text(root, name).ok();
                manifest_moved(before.as_deref(), after.as_deref())
            }
        })
        .map(|file| file.change.file.clone())
        .collect();
    moved.sort_unstable_by(|left, right| code_unit(left, right));
    if lockfile.is_none() && (!handed || moved.is_empty()) {
        return None;
    }
    Some(Compared::Known { lockfile: lockfile.map(str::to_owned), packages, after, moved })
}

fn working_text(root: &Path, name: &str) -> Result<String, String> {
    fs::read_to_string(root.join(name)).map_err(|why| why.to_string())
}

fn commit_text(root: &Path, at: &str, name: &str) -> Result<String, String> {
    let asked = format!("{at}:{name}");
    let received = crate::commit_text::named(root.to_str().unwrap_or_default(), &[&asked], &[])
        .and_then(|mut read| read.remove(0))?;
    received.map(|bytes| String::from_utf8_lossy(&bytes).into_owned()).ok_or_else(|| format!(
        "{name} is not in the tree at {}, where this install is compared from, so there is no install to compare it against and any package in it may have moved",
        at.get(..12).unwrap_or(at),
    ))
}

fn patched(root: &Path, file: &patch::File<'_>) -> Result<(String, String), String> {
    let name = &file.change.file;
    let Some((before, after)) = file.preimage.zip(file.postimage) else {
        return Err(format!("{name} changed in this patch and the patch carries no `index` line naming its blobs, so there is no install to compare. Hand in the output of `git diff` itself"));
    };
    let (preimage, postimage) = patch_texts(root, file)?;
    let missing = |id| format!(
        "{name} changed in this patch and blob {id} is not in this repository, so there is no install to compare it against and any package in it may have moved"
    );
    Ok((preimage.ok_or_else(|| missing(before))?, postimage.ok_or_else(|| missing(after))?))
}

/// The two texts a patch names, including a manifest absent at one end.
fn patch_texts(root: &Path, file: &patch::File<'_>) -> Result<(Option<String>, Option<String>), String> {
    let asked: Vec<_> = file.preimage.into_iter().chain(file.postimage).collect();
    if asked.is_empty() {
        return Ok((None, None));
    }
    let root_text = root.to_str().unwrap_or_default();
    let mut blobs = crate::commit_text::named(root_text, &asked, &[])?.into_iter();
    let text = |bytes: Vec<u8>| String::from_utf8_lossy(&bytes).into_owned();
    let before = file.preimage.and_then(|_| blobs.next()).transpose()?.flatten().map(text);
    let after = file.postimage.and_then(|_| blobs.next()).transpose()?.flatten().or_else(|| {
        let oid = file.postimage?;
        let name = &file.change.file;
        let bytes = fs::read(root.join(name)).ok()?;
        let hash = crate::git::git(root_text, &["hash-object", "--path", name, "--stdin"], Some(bytes.clone()))?;
        hash.starts_with(oid.as_bytes()).then_some(bytes)
    }).map(text);
    Ok((before, after))
}

/// What the installs reached, and the sentences for it.
fn told_of(reaching: &[Reach]) -> (Install, Vec<String>) {
    let chains: HashMap<&str, &[String]> = reaching.iter().flat_map(|one| &one.chains).map(|(file, chain)| (file.as_str(), chain.as_slice())).collect();
    let bumped = sorted(chains.keys().copied());
    let traced = sorted(reaching.iter().flat_map(|one| &one.traced).map(String::as_str));
    let mut packages: Vec<_> = traced
        .into_iter()
        .map(|name| (name, bumped.iter().map(|file| chains[file]).filter(|chain| chain[0] == name).collect::<Vec<_>>()))
        .collect();
    packages.sort_by_key(|(_, chains)| std::cmp::Reverse(chains.len()));
    let files = sorted(reaching.iter().flat_map(|one| &one.files).map(String::as_str));
    let besides: Vec<_> = files.iter().copied().filter(|file| !chains.contains_key(file)).collect();
    let unplaced: HashSet<_> = reaching.iter().flat_map(|one| &one.unplaced).collect();
    let moved = sorted(reaching.iter().flat_map(|one| &one.moved).filter(|name| !unplaced.contains(name)).map(String::as_str));
    let lockfile = reaching.iter().find_map(|one| one.lockfile.clone());

    let mut says = Vec::new();
    let was = |count: usize| if count == 1 { "was" } else { "were" };
    if !packages.is_empty() {
        let mut from: Vec<&str> = Vec::new();
        for one in reaching.iter().filter(|one| !one.traced.is_empty()) {
            if !from.contains(&one.from.as_str()) {
                from.push(&one.from);
            }
        }
        says.push(format!(
            "{} resolves {} differently than {} ({}), so {} importing {} ({}) {} read as changed whole",
            lockfile.as_deref().unwrap_or("the install"),
            many(packages.len(), "package"),
            prose_list(&from),
            entries(&packages),
            many(bumped.len(), "file"),
            if packages.len() == 1 { "it" } else { "them" },
            prose_list(&bumped),
            was(bumped.len()),
        ));
    }
    if !besides.is_empty() && !moved.is_empty() {
        let (moves, its, it) = if moved.len() == 1 { ("moves", "its", "it") } else { ("move", "their", "them") };
        says.push(format!(
            "{} {moves} what {its} importers load, so {} beside {it} ({}) {} read as changed whole",
            prose_list(&moved),
            many(besides.len(), "file"),
            prose_list(&besides),
            was(besides.len()),
        ));
    }
    let owned = |names: &[&str]| names.iter().map(|name| (*name).to_owned()).collect::<Vec<_>>();
    let install = Install {
        lockfile: lockfile.filter(|_| !packages.is_empty()),
        packages: packages.iter().map(|(name, _)| (*name).to_owned()).collect(),
        moved: owned(&moved),
        reached: files.len(),
        files: files.iter().map(|file| Through { file: (*file).to_owned(), through: chains.get(file).map(|chain| chain.to_vec()) }).collect(),
    };
    (install, says)
}

/// Each package with the ones it was mostly reached through, the first three.
fn entries(packages: &[(&str, Vec<&[String]>)]) -> String {
    let named: Vec<_> = packages
        .iter()
        .take(3)
        .map(|(name, chains)| {
            let mut counts = BTreeMap::<&str, usize>::new();
            for last in chains.iter().filter_map(|chain| chain.last()).filter(|last| last != name) {
                *counts.entry(last).or_default() += 1;
            }
            let mut counts: Vec<_> = counts.into_iter().collect();
            counts.sort_by_key(|(_, count)| std::cmp::Reverse(*count));
            match counts.as_slice() {
                [] => (*name).to_owned(),
                [(one, _)] => format!("{name} through {one}"),
                [(one, _), rest @ ..] => format!("{name} through {one} and {}", many(rest.len(), "other")),
            }
        })
        .collect();
    let more = packages.len().saturating_sub(3);
    named.join("; ") + &if more == 0 { String::new() } else { format!("; and {more} more") }
}

fn sorted<'a>(names: impl Iterator<Item = &'a str>) -> Vec<&'a str> {
    let mut names: Vec<_> = names.collect();
    names.sort_unstable_by(|left, right| code_unit(left, right));
    names.dedup();
    names
}
