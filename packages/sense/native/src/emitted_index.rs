//! The index as the resolver's whole disk: under a root git answered for,
//! every path is what the listing says, and a path it does not hold is not
//! there. A request for a workspace member by its name reaches the member's
//! directory through the workspace's member list, so `node_modules/<name>` in
//! the workspace's directory is a link to the member, installed or not, and
//! any other path in a `node_modules` is not there. The workspace is the
//! root's, and any other whose directory beneath it declares a member list.
//!
//! The disk still answers where the listing cannot: a path git named and could
//! not hash, a path through a link git lists, and a part outside ASCII, which a
//! disk may open through another Unicode spelling than the one git lists.

// compass: variance-authority.reach.source-scan

use std::collections::{HashMap, HashSet};
use std::ffi::OsStr;
use std::path::{Component, Path, PathBuf};
use std::sync::Arc;

use gix_hash::ObjectId;
use rayon::prelude::*;

use super::{declare, declares_layout, names_listed, spelled_names, Emitted, Entry, Known, Layout, Listing};
use crate::workspace_members::{members, members_in, named, Tracked};

const NODE_MODULES: &[u8] = b"node_modules";

/// The answer noted for a directory that declares no member list.
pub(super) const NO_MEMBERS: &str = "none";

/// Git's objects, which hold the bytes of every file the listing hashed: a
/// manifest the resolver reads is the blob its id names, as the walk reads a
/// source, rather than an open of the disk.
pub(crate) struct Blobs {
    objects: Arc<crate::git_store::Objects>,
    /// What checkout may do to a blob: a file it may rewrite is the disk's.
    rewrites: Arc<crate::git_store::Rewrites>,
    missing_staged: Option<Arc<std::sync::atomic::AtomicBool>>,
}

impl Blobs {
    pub(crate) fn missing(&self) {
        if let Some(missing) = &self.missing_staged {
            missing.store(true, std::sync::atomic::Ordering::Relaxed);
        }
    }

    pub(crate) fn of(objects: Arc<crate::git_store::Objects>, rewrites: Arc<crate::git_store::Rewrites>) -> Self {
        Blobs { objects, rewrites, missing_staged: None }
    }

    /// The bytes of `file`, relative to `root`, from the blob `oid` names, read
    /// as [`committed`](crate::git_store::committed) reads one; `None` for the
    /// disk to answer. A file an attributes source may rewrite is the disk's
    /// without asking git, which costs a process per file.
    pub(crate) fn bytes(&self, root: &Path, file: &str, oid: &crate::git::Oid) -> Option<Vec<u8>> {
        if self.missing_staged.is_none() && !self.rewrites.keeps(root, file) {
            return None;
        }
        let read = self.objects.with(|reader| crate::git_store::committed_by(reader, None, &ObjectId::from_bytes_or_panic(oid), u64::MAX));
        match read {
            crate::git_store::Committed::Blob(bytes) => Some(bytes),
            _ => {
                if let Some(missing) = &self.missing_staged { missing.store(true, std::sync::atomic::Ordering::Relaxed); }
                None
            }
        }
    }
}

/// What the index answers at one path.
pub(super) enum Indexed {
    /// The listing's answer, with the path's spelling when git lists
    /// nothing there nor any file above it.
    Known(Known, Option<String>),
    /// An install's link to a workspace member, and the member's directory.
    Link(PathBuf),
    /// A path through such a link, and where it is in the member.
    Through(PathBuf),
    /// A path only the disk answers for.
    Disk,
}

/// The workspace's members by name, as the install links them.
#[derive(Default)]
pub(crate) struct Links {
    /// Each member's directory, spelled from the root, by its name.
    names: HashMap<String, String>,
    /// The scopes the members' names are in.
    scopes: HashSet<String>,
    /// The digest of every name and its directory, which a view notes as
    /// one answer of the listing rather than every manifest it was read from.
    digest: String,
}

impl Links {
    /// The members of the workspace at `root` that git lists a directory for;
    /// none where the list is refused, as `variance index` then publishes no
    /// package either.
    pub(crate) fn of(root: &Path, listing: &Listing) -> Self {
        let named = match listing.staged_workspace() {
            Some(staged) => members_in(root, staged).map(|listed| named(root, &listed)),
            None => {
                let checkout = Tracked::new(root);
                members(&checkout).map(|listed| named(checkout.root(), &listed))
            }
        }.unwrap_or_default();
        Links::named(listing, &named)
    }

    /// The members of the workspace in `directory`, spelled from `root`, the
    /// listing's root; none where it declares no member list or the list is refused.
    pub(crate) fn beneath(root: &Path, directory: &str, listing: &Listing, manifest: impl FnOnce() -> Option<Vec<u8>>) -> Option<Self> {
        // Git lists an edited manifest without vouching it is a regular file, so a listed path is enough.
        let listed = |file: &str| matches!(listing.spelled(&format!("{directory}/{file}")), Some(Entry::File | Entry::Linked));
        let staged = listing.staged_workspace();
        if staged.is_none() && !listed("package.json") {
            return None;
        }
        // Most manifests beneath the root declare no list: the index answers
        // that, where reading the checkout would ask git for its configuration.
        let declares = |bytes: Vec<u8>| serde_json::from_slice::<serde_json::Value>(&bytes).ok().map(|value| value.get("workspaces").is_some());
        if staged.is_none() && !listed("pnpm-workspace.yaml") && manifest().and_then(declares) == Some(false) {
            return None;
        }
        let workspace = root.join(directory);
        let listed = match staged {
            Some(staged) => members_in(&workspace, staged),
            None => members(&Tracked::new(&workspace)),
        }.ok().filter(|listed| listed.workspaces)?;
        Some(Links::named(listing, &named(root, &listed)))
    }

    /// The members `named` lists, each a name and its directory spelled from
    /// the root, that git lists a directory for. Of two members with one
    /// name, the first listed is it.
    pub(crate) fn named(listing: &Listing, named: &[(String, String)]) -> Self {
        let mut links = Links::default();
        for (name, directory) in named {
            if listing.spelled(directory) != Some(Entry::Directory) || links.names.contains_key(name) {
                continue;
            }
            if let Some((scope, _)) = name.split_once('/').filter(|(scope, _)| scope.starts_with('@')) {
                links.scopes.insert(scope.to_owned());
            }
            links.names.insert(name.clone(), directory.clone());
        }
        links.digested()
    }

    fn digested(mut self) -> Self {
        use sha2::Digest;
        let mut names: Vec<(&String, &String)> = self.names.iter().collect();
        names.sort_unstable_by(|a, b| crate::order::code_unit(a.0, b.0));
        let mut digest = sha2::Sha256::new();
        names.iter().for_each(|(name, directory)| digest.update(format!("{name}\0{directory}\n")));
        self.digest = crate::digest::of_sha256(&digest.finalize());
        self
    }

    /// The listing's answer to what the workspace's members are, as a view notes it.
    pub(crate) fn answer(&self) -> String {
        self.digest.clone()
    }
}

impl Emitted {
    /// Whether this view answers from the index alone.
    pub(crate) fn indexes(&self) -> bool {
        self.indexes
    }

    /// What the index answers at `path`; [`Indexed::Disk`] where this view
    /// does not answer from it.
    pub(super) fn indexed(&self, path: &Path) -> Indexed {
        let Some((root, listing)) = self.listed.as_ref().filter(|_| self.indexes) else { return Indexed::Disk };
        let Ok(rest) = path.strip_prefix(root) else {
            // Outside the root only the way down to it is there.
            let known = if root.starts_with(path) { Known::Directory } else { Known::Absent };
            return Indexed::Known(known, None);
        };
        let mut parts = Vec::new();
        for part in rest.components() {
            let Component::Normal(part) = part else { return Indexed::Disk };
            parts.push(part);
        }
        if parts.iter().any(|part| *part == ".git") {
            return Indexed::Known(Known::Absent, None);
        }
        let Some(at) = parts.iter().position(|part| *part == "node_modules") else {
            return match listing.known_or_unlisted(rest) {
                (Some(known), _) => Indexed::Known(known, None),
                (None, Some(spelled)) if !listing.unhashed(&spelled) => Indexed::Known(Known::Absent, Some(spelled)),
                (None, _) => {
                    if let Some(missing) = self.blobs.as_ref().and_then(|blobs| blobs.missing_staged.as_ref()) {
                        missing.store(true, std::sync::atomic::Ordering::Relaxed);
                    }
                    Indexed::Disk
                }
            };
        };
        // Only a workspace's install links its members: every importer's walk
        // up its ancestors reaches it, and shares its answers.
        let Some(directory) = parts[..at].iter().map(|part| part.to_str()).collect::<Option<Vec<_>>>() else {
            return Indexed::Known(Known::Absent, None);
        };
        let directory = directory.join("/");
        let links = listing.links_at(root, &directory, || self.manifest(&root.join(&directory)));
        // Whether a name is a member, and where, is the member list's answer.
        self.saw_links(root, listing, &directory, links.as_deref());
        match links {
            Some(links) => self.through(&links, root, &parts[at + 1..]),
            None => Indexed::Known(Known::Absent, None),
        }
    }

    /// The directories a member `name` is linked as in a `node_modules` of
    /// `directory` or any directory above it, nearest first, as the walk up
    /// them would find each: the member lists answer, so no path in a
    /// `node_modules` is asked. `None`, for the walk, where this view does not
    /// answer from the index or `directory` is not a listed one under the root.
    pub(super) fn package_directories(&self, directory: &Path, name: &str) -> Option<Vec<PathBuf>> {
        let (root, listing) = self.listed.as_ref().filter(|_| self.indexes)?;
        let mut parts = Vec::new();
        for part in directory.strip_prefix(root).ok()?.components() {
            let Component::Normal(part) = part else { return None };
            let part = part.to_str().filter(|part| *part != ".git" && *part != "node_modules")?;
            parts.push(part);
        }
        let mut found = Vec::new();
        for depth in (0..=parts.len()).rev() {
            let at = parts[..depth].join("/");
            let links = listing.links_at(root, &at, || self.manifest(&root.join(&at)));
            self.saw_links(root, listing, &at, links.as_deref());
            if let Some(member) = links.as_deref().and_then(|links| links.names.get(name)) {
                found.push(root.join(member));
            }
        }
        Some(found)
    }

    /// What `parts`, beneath a `node_modules` in a workspace's directory, are.
    fn through(&self, links: &Links, root: &Path, parts: &[&OsStr]) -> Indexed {
        let there = |held: bool| Indexed::Known(if held { Known::Directory } else { Known::Absent }, None);
        let Some(first) = parts.first() else { return there(!links.names.is_empty()) };
        let Some(first) = first.to_str() else { return there(false) };
        let (name, rest) = match first.starts_with('@') {
            true => match parts.get(1).and_then(|part| part.to_str()) {
                Some(second) => (format!("{first}/{second}"), &parts[2..]),
                None => return there(parts.len() == 1 && links.scopes.contains(first)),
            },
            false => (first.to_owned(), &parts[1..]),
        };
        let Some(directory) = links.names.get(&name) else { return there(false) };
        let member = root.join(directory);
        match rest.is_empty() {
            true => Indexed::Link(member),
            false => Indexed::Through(rest.iter().fold(member, |at, part| at.join(part))),
        }
    }

    /// Note, once a view first asks a directory's `node_modules`, what
    /// answered which members it links: the root's member list, the directory's
    /// own list, or that git lists no manifest in the directory.
    fn saw_links(&self, root: &Path, listing: &Listing, directory: &str, links: Option<&Links>) {
        let Some(seen) = self.configs.seen.as_deref() else { return };
        let rooted = || { self.links_seen.get_or_init(|| seen.listed(root, 'm', || listing.links(root).answer())); };
        if directory.is_empty() { return rooted() }
        let manifest = format!("{directory}/package.json");
        match listing.spelled(&manifest) {
            Some(Entry::Unlisted) => seen.unlisted(&manifest),
            _ => seen.listed(&root.join(directory), 'm', || links.map_or_else(|| NO_MEMBERS.to_owned(), Links::answer)),
        }
    }

    /// The listing's answer at `path` where the index answers for it.
    pub(super) fn known_indexed(&self, path: &Path) -> Option<(Option<Known>, Option<String>)> {
        match self.indexed(path) {
            Indexed::Known(known, unlisted) => Some((Some(known), unlisted)),
            Indexed::Link(real) | Indexed::Through(real) => Some(self.known_now(&real)),
            Indexed::Disk => None,
        }
    }

    /// Whether git vouches for a file through a member's link: never for
    /// the link itself.
    pub(super) fn vouched_indexed(&self, path: &Path) -> Option<(bool, Option<String>)> {
        match self.indexed(path) {
            Indexed::Link(_) => Some((false, None)),
            Indexed::Through(real) => Some(self.vouched_now(&real)),
            _ => None,
        }
    }

    /// The layouts `directory` declares, read from the index; `None` where
    /// the disk answers for it.
    pub(super) fn indexed_layouts(&self, directory: &Path) -> Option<Vec<Layout>> {
        let real = match self.indexed(directory) {
            Indexed::Disk => return None,
            Indexed::Link(real) | Indexed::Through(real) => real,
            Indexed::Known(Known::Directory, _) => directory.to_owned(),
            Indexed::Known(..) => return Some(Vec::new()),
        };
        let (root, listing) = self.listed.as_ref()?;
        let names = names_listed(Some((root, listing)), &real);
        if let Some(seen) = self.configs.seen.as_deref() {
            seen.listed(&real, 'd', || spelled_names(names));
        }
        if let Some(names) = names {
            return Some(declare(&self.configs, directory, &real, names));
        }
        // Git lists every directory it holds a file in, but one where it could
        // not hash a config, which the disk answers for; any other is made up,
        // between an install and its members, and declares nothing.
        let spelled = real.strip_prefix(root).ok().and_then(Path::to_str);
        let unhashed = spelled.is_some_and(|spelled| listing.spelled(spelled) == Some(Entry::Directory));
        (!unhashed).then(Vec::new)
    }

    /// Reads the layouts the listing declares in each directory above `files`,
    /// across the cores, on the resolve's clock. A walk asks a package's layouts
    /// of every file beneath it, and the first thread to ask read its configs
    /// while each other thread that met the package waited on that read.
    pub(crate) fn prewarm(&self, files: &[String]) {
        let Some((root, listing)) = self.listed.as_ref().filter(|_| !self.sources) else { return };
        let mut seen: HashSet<&Path> = HashSet::new();
        let mut declaring = Vec::new();
        for file in files {
            let mut above = Path::new(file).parent();
            while let Some(directory) = above.filter(|directory| seen.insert(directory)) {
                if listing.directories.get(directory).is_some_and(|names| declares_layout(names)) {
                    declaring.push(if directory.as_os_str().is_empty() { root.clone() } else { root.join(directory) });
                }
                above = directory.parent();
            }
        }
        declaring.par_iter().for_each(|directory| {
            crate::stages::summed(crate::stages::Sum::Resolve, || self.declared(directory));
        });
    }

    /// The view a walk over `listing` resolves through: git's listing of
    /// `root`, each file it hashed read from `store`'s blob where checkout
    /// writes it as committed.
    pub(crate) fn walked(root: &Path, listing: Arc<Listing>, store: &crate::acquire::TreeObjects) -> Self {
        let blobs = store.held(root).zip(store.rewrites(root)).map(|(objects, rewrites)| {
            Arc::new(Blobs { objects, rewrites: Arc::clone(rewrites), missing_staged: store.staging().cloned() })
        });
        if let Some(blobs) = blobs.as_ref().filter(|_| store.staging().is_some()) {
            listing.stage_workspace(root, Arc::clone(blobs));
        }
        Self::listed(root, Some(listing)).with_blobs(blobs)
    }

    /// The view, reading each file the listing hashed from `blobs`.
    pub(crate) fn with_blobs(self, blobs: Option<Arc<Blobs>>) -> Self {
        Self { blobs: blobs.filter(|_| self.indexes), ..self }.with_configs_view()
    }

    /// The bytes of the file at `path`, where the listing hashed it, checkout
    /// writes it as its blob, and the store holds that blob.
    pub(super) fn blob(&self, path: &Path) -> Option<Vec<u8>> {
        let blobs = self.blobs.as_ref()?;
        let (root, listing) = self.listed.as_ref()?;
        let relative = path.strip_prefix(root).ok()?;
        blobs.bytes(root, relative.to_str()?, &listing.blob(relative)?)
    }

    /// The bytes of the listed file at `path`: its blob, else the disk, else
    /// the blob a checkout that leaves it out did not write.
    pub(super) fn bytes(&self, path: &Path) -> std::io::Result<Vec<u8>> {
        if let Some(bytes) = self.blob(path) {
            return Ok(bytes);
        }
        if let Some((root, listing)) = &self.listed {
            if path.strip_prefix(root).ok().is_some_and(|relative| listing.blob(relative).is_some())
                && self.blobs.as_ref().is_some_and(|blobs| blobs.missing_staged.is_some()) {
                return Err(std::io::ErrorKind::NotFound.into());
            }
        }
        match &self.left_out {
            Some(left_out) => left_out.bytes(path),
            None => std::fs::read(path),
        }
    }

    /// The bytes of the listed `package.json` in `directory`, read as every
    /// listed file is. Whether it declares `workspaces` is the same whichever
    /// source answers, and one read is cheaper than the rewrite check's `git
    /// config` per directory.
    pub(super) fn manifest(&self, directory: &Path) -> Option<Vec<u8>> {
        self.bytes(&directory.join("package.json")).ok()
    }

    /// The workspace member lists this index can consult, with their answers.
    pub(crate) fn workspace_answers(&self) -> Vec<(String, String)> {
        let Some((root, listing)) = &self.listed else { return Vec::new() };
        let mut answers: Vec<_> = listing.directories.par_iter().filter_map(|(directory, names)| {
            if !names.iter().any(|name| name == "package.json") { return None }
            let directory = directory.to_str()?;
            let links = listing.links_at(root, directory, || self.manifest(&root.join(directory)))?;
            Some((crate::witness::workspace_key(directory), links.answer()))
        }).collect();
        if !listing.directories.contains_key(Path::new("")) {
            answers.push((crate::witness::workspace_key(""), listing.links(root).answer()));
        }
        answers
    }

    /// The real path a member's link, or a path through one, stands for.
    pub(super) fn linked(&self, path: &Path) -> Option<PathBuf> {
        match self.linked_now(path)? {
            Indexed::Link(real) | Indexed::Through(real) => Some(real),
            _ => None,
        }
    }

    /// What the index answers at a path that may pass through a member's
    /// link; `None` for one that cannot, asked by its spelling alone.
    pub(super) fn linked_now(&self, path: &Path) -> Option<Indexed> {
        let spelled = path.as_os_str().as_encoded_bytes();
        let through = self.indexes() && spelled.windows(NODE_MODULES.len()).any(|window| window == NODE_MODULES);
        through.then(|| self.indexed(path))
    }

    /// Where a path a resolution landed on is on disk: from the index where
    /// this view answers from it, else the disk's answer, noted.
    pub(crate) fn canonical_if_present(&self, path: &Path) -> Option<PathBuf> {
        if self.indexes { return oxc_resolver::FileSystem::canonicalize(self, path).ok() }
        self.see(path, crate::publication_inputs::Look::Canonical);
        std::fs::canonicalize(path).ok()
    }

    /// This view with the configs read through the index as an import is
    /// resolved through it: oxc's own reading of a `tsconfig`, and the
    /// [`Configs`](crate::conditions::Configs) an `extends` is followed in.
    /// A config git does not list is not there, with or without an install.
    pub(super) fn with_configs_view(mut self) -> Self {
        if !self.indexes { return self }
        let (listed, left_out, blobs) = (self.listed.clone(), self.left_out.clone(), self.blobs.clone());
        let mut configs = self.configs.clone();
        configs.view = None;
        let view: Arc<dyn oxc_resolver::FileSystem> = Arc::new(Emitted { listed, left_out, blobs, configs, indexes: true, sources: true, ..Emitted::default() });
        self.configs.view = Some(Arc::clone(&view));
        self.project_files = Some(view);
        self
    }
}

#[cfg(all(test, unix))]
#[path = "emitted_packages_tests.rs"]
mod tests;
