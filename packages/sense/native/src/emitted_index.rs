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
use std::sync::Arc;

use super::{declare, names_listed, spelled_names, Emitted, Entry, Known, Layout, Listing};
use crate::workspace_members::{members, Tracked};

const NODE_MODULES: &[u8] = b"node_modules";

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
    /// package either. Of two members with one name, the first listed is it.
    pub(crate) fn of(root: &Path, listing: &Listing) -> Self {
        let mut links = Links::default();
        let Ok(listed) = members(&Tracked::new(root)) else { return links.digested() };
        for (manifest, value) in listed.manifests.iter().skip(1) {
            let Some(name) = value.get("name").and_then(|name| name.as_str()) else { continue };
            let Some(directory) = manifest.parent().and_then(|directory| directory.strip_prefix(root).ok()) else { continue };
            let Some(directory) = directory.to_str().map(|directory| directory.replace('\\', "/")) else { continue };
            if listing.spelled(&directory) != Some(Entry::Directory) || links.names.contains_key(name) {
                continue;
            }
            if let Some((scope, _)) = name.split_once('/').filter(|(scope, _)| scope.starts_with('@')) {
                links.scopes.insert(scope.to_owned());
            }
            links.names.insert(name.to_owned(), directory);
        }
        links.digested()
    }

    fn digested(mut self) -> Self {
        use sha2::Digest;
        let mut names: Vec<(&String, &String)> = self.names.iter().collect();
        names.sort_unstable_by(|a, b| crate::order::code_unit(a.0, b.0));
        let mut digest = sha2::Sha256::new();
        names.iter().for_each(|(name, directory)| digest.update(format!("{name}\0{directory}\n")));
        self.digest = digest.finalize().iter().map(|byte| format!("{byte:02x}")).collect();
        self
    }

    /// The listing's answer to what the workspace's members are, as a view notes it.
    pub(super) fn answer(&self) -> String {
        self.digest.clone()
    }
}

impl Emitted {
    /// Whether this view answers from the index alone.
    pub(crate) fn indexes(&self) -> bool {
        self.links.is_some()
    }

    /// What the index answers at `path`; [`Indexed::Disk`] where this view
    /// does not answer from it.
    pub(super) fn indexed(&self, path: &Path) -> Indexed {
        let (Some(links), Some((root, listing))) = (&self.links, &self.listed) else { return Indexed::Disk };
        if listing.spelled("").is_none() {
            return Indexed::Disk;
        }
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
        self.through(links, root, &parts[at + 1..])
    }

    /// What `parts`, beneath a `node_modules` in a listed directory, are.
    fn through(&self, links: &Links, root: &Path, parts: &[&OsStr]) -> Indexed {
        // Whether a name is a member, and where, is the member list's answer.
        self.saw_links(root, links);
        let there = |held: bool| Indexed::Known(if held { Known::Directory } else { Known::Absent }, None);
        let Some(first) = parts.first().and_then(|part| part.to_str()) else { return there(!links.names.is_empty()) };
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

    /// The same listing read as the disk's complement, for a `tsconfig` an
    /// `extends` reaches in an install: a config is the project's setting,
    /// not a file an import lands on.
    pub(super) fn configs_view(&self) -> Option<Arc<dyn oxc_resolver::FileSystem>> {
        self.links.as_ref()?;
        let view = Emitted { listed: self.listed.clone(), left_out: self.left_out.clone(), configs: self.configs.clone(), ..Emitted::default() };
        Some(Arc::new(view))
    }
}

/// Parts spelled from the root as git lists them; `None` for one outside UTF-8.
fn spell(parts: &[&OsStr]) -> Option<String> {
    let parts: Option<Vec<&str>> = parts.iter().map(|part| part.to_str()).collect();
    Some(parts?.join("/"))
}
