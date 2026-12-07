//! The index as the resolver's whole disk: under a root git answered for,
//! every path is what the listing says, and a path it does not hold is not
//! there. A request for a workspace member by its name reaches the member's
//! directory through the workspace's member list, so `<dir>/node_modules/<name>`
//! is a link to the member wherever `<dir>` is a directory git lists, installed
//! or not, and any other path in a `node_modules` is not there.
//!
//! The disk still answers where the listing cannot: a path git named and could
//! not hash, a path through a link git lists, and a part outside ASCII, which a
//! disk may open through another Unicode spelling than the one git lists.

// compass: variance-authority.reach.source-scan

use std::collections::{HashMap, HashSet};
use std::ffi::OsStr;
use std::path::{Component, Path, PathBuf};
use std::sync::{Arc, Mutex, PoisonError};

use gix_hash::ObjectId;

use super::{declare, names_listed, spelled_names, Emitted, Entry, Known, Layout, Listing};
use crate::workspace_members::{members, named, Tracked};

const NODE_MODULES: &[u8] = b"node_modules";

/// Git's objects, which hold the bytes of every file the listing hashed: a
/// manifest the resolver reads is the blob its id names, as the walk reads a
/// source, rather than an open of the disk.
pub(crate) struct Blobs {
    objects: Arc<crate::git_store::Objects>,
    /// What checkout may do to a blob: a file it may rewrite is the disk's.
    rewrites: Arc<crate::git_store::Rewrites>,
    /// The readers no thread holds, each with the buffer it inflates into.
    readers: Mutex<Vec<crate::git_store::Reader>>,
}

impl Blobs {
    pub(crate) fn of(objects: Arc<crate::git_store::Objects>, rewrites: Arc<crate::git_store::Rewrites>) -> Self {
        Blobs { objects, rewrites, readers: Mutex::default() }
    }

    /// The bytes of `file`, relative to `root`, from the blob `oid` names, read
    /// as [`committed`](crate::git_store::committed) reads one; `None` for the
    /// disk to answer. A file an attributes source may rewrite is the disk's
    /// without asking git, which costs a process per file.
    fn bytes(&self, root: &Path, file: &str, oid: &crate::git::Oid) -> Option<Vec<u8>> {
        if !self.rewrites.keeps(root, file) {
            return None;
        }
        let held = self.readers.lock().unwrap_or_else(PoisonError::into_inner).pop();
        let mut reader = held.unwrap_or_else(|| self.objects.reader());
        let read = crate::git_store::committed_by(&mut reader, None, &ObjectId::from_bytes_or_panic(oid), u64::MAX);
        self.readers.lock().unwrap_or_else(PoisonError::into_inner).push(reader);
        match read { crate::git_store::Committed::Blob(bytes) => Some(bytes), _ => None }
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
        let checkout = Tracked::new(root);
        let named = members(&checkout).map(|listed| named(&checkout, &listed)).unwrap_or_default();
        Links::named(listing, &named)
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

    /// The workspace's members by name, where this view answers from the index.
    pub(super) fn links(&self) -> Option<Arc<Links>> {
        let (root, listing) = self.listed.as_ref().filter(|_| self.indexes)?;
        Some(listing.links(root))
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
                (None, _) => Indexed::Disk,
            };
        };
        let directory = spell(&parts[..at]);
        if directory.as_deref().and_then(|directory| listing.spelled(directory)) != Some(Entry::Directory) {
            return Indexed::Known(Known::Absent, None);
        }
        let Some(links) = self.links() else { return Indexed::Disk };
        self.through(&links, root, &parts[at + 1..])
    }

    /// What `parts`, beneath a `node_modules` in a listed directory, are.
    fn through(&self, links: &Links, root: &Path, parts: &[&OsStr]) -> Indexed {
        // Whether a name is a member, and where, is the member list's answer.
        self.saw_links(root, links);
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

    /// Note, once a view first asks a `node_modules`, the member list it answers from.
    fn saw_links(&self, root: &Path, links: &Links) {
        if let Some(seen) = self.configs.seen.as_deref() {
            self.links_seen.get_or_init(|| seen.listed(root, 'm', || links.answer()));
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

    /// The real path a member's link, or a path through one, stands for.
    /// The view, reading each file the listing hashed from `blobs`.
    pub(crate) fn with_blobs(self, blobs: Option<Arc<Blobs>>) -> Self {
        Self { blobs: blobs.filter(|_| self.indexes), ..self }
    }

    /// The bytes of the file at `path`, where the listing hashed it, checkout
    /// writes it as its blob, and the store holds that blob.
    pub(super) fn blob(&self, path: &Path) -> Option<Vec<u8>> {
        let blobs = self.blobs.as_ref()?;
        let (root, listing) = self.listed.as_ref()?;
        let relative = path.strip_prefix(root).ok()?;
        blobs.bytes(root, relative.to_str()?, &listing.blob(relative)?)
    }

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
        let (listed, left_out) = (self.listed.clone(), self.left_out.clone());
        let mut configs = self.configs.clone();
        configs.view = None;
        let view: Arc<dyn oxc_resolver::FileSystem> = Arc::new(Emitted { listed, left_out, configs, indexes: true, sources: true, ..Emitted::default() });
        self.configs.view = Some(Arc::clone(&view));
        self.project_files = Some(view);
        self
    }
}

/// Parts spelled from the root as git lists them; `None` for one outside UTF-8.
fn spell(parts: &[&OsStr]) -> Option<String> {
    let parts: Option<Vec<&str>> = parts.iter().map(|part| part.to_str()).collect();
    Some(parts?.join("/"))
}
