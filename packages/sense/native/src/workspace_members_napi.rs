//! The member list of [`crate::workspace_members`], as
//! `@variance-authority/package` asks for it.

// compass: variance-authority.reach.source-index

use std::path::{Path, PathBuf};
use std::sync::Arc;

use napi_derive::napi;
use serde_json::{Map, Value};

use crate::publication_inputs::Observed;
use crate::workspace_checkout_view::configs;
use crate::workspace_members::{declares, members, Tracked};
use crate::workspace_offerings::{offerings, targets, Offering};

/// One member: its manifest's path and the text it holds.
///
/// The text crosses rather than the parsed manifest, so the caller reads its
/// keys in the order they are written: `exports` subpaths are opened in that
/// order.
#[napi(object)]
pub struct WorkspaceMember {
    pub path: String,
    pub text: String,
}

/// A workspace's members, or why its list is refused.
#[napi(object)]
pub struct WorkspaceMembers {
    /// Each member, the root first; none where the list is refused.
    pub members: Vec<WorkspaceMember>,
    /// Why the list is refused, naming the file.
    pub refused: Option<String>,
}

/// A published subpath and the source behind it, absolute.
#[napi(object)]
pub struct WorkspaceEntrypoint {
    pub subpath: String,
    pub source: String,
}

/// What of a package was not read, as its name or its name and a subpath, and
/// why.
#[napi(object)]
pub struct WorkspaceUnread {
    pub what: String,
    pub why: String,
}

/// What one member publishes.
#[napi(object)]
pub struct WorkspacePackage {
    pub name: String,
    pub dir: String,
    /// The offered manifest fields it writes, as JSON text: their values are the
    /// manifest's own, of any shape.
    pub declared: String,
    pub entry: bool,
    pub entrypoints: Vec<WorkspaceEntrypoint>,
    pub unreadable: Vec<WorkspaceUnread>,
}

impl WorkspacePackage {
    fn of(package: Offering, offered: &[String]) -> WorkspacePackage {
        let written = offered.iter().filter_map(|key| Some((key.clone(), package.manifest.get(key)?.clone())));
        let entrypoint =
            |(subpath, source): (String, PathBuf)| WorkspaceEntrypoint { subpath, source: source.to_string_lossy().into_owned() };
        WorkspacePackage {
            declared: Value::Object(written.collect::<Map<_, _>>()).to_string(),
            dir: package.dir.to_string_lossy().into_owned(),
            entry: package.entry,
            entrypoints: package.openings.into_iter().map(entrypoint).collect(),
            unreadable: package.unreadable.into_iter().map(|(what, why)| WorkspaceUnread { what, why }).collect(),
            name: package.name,
        }
    }
}

/// The members an import between packages is followed into, by what each
/// declares, in code-unit order.
#[napi(object)]
pub struct WorkspaceTargets {
    /// Every name published.
    pub published: Vec<String>,
    /// Every name with nothing written to enter it through.
    pub unentered: Vec<String>,
    /// Every specifier `exports` declares.
    pub declared: Vec<String>,
}

impl WorkspaceTargets {
    fn of(manifests: &[(PathBuf, Value)]) -> WorkspaceTargets {
        let [published, unentered, declared] = targets(manifests);
        WorkspaceTargets { published, unentered, declared }
    }
}

/// What a workspace publishes.
#[napi(object)]
pub struct WorkspaceOfferings {
    pub packages: Vec<WorkspacePackage>,
    pub targets: WorkspaceTargets,
}

/// One workspace's checkout, as the disk holds it and as a sparse checkout
/// leaves files out of it: git's index is read once, for every question asked
/// of the same handle.
#[napi]
pub struct WorkspaceCheckout {
    checkout: Arc<Tracked>,
}

#[napi]
impl WorkspaceCheckout {
    /// The members of the workspace, listed and read as the checkout holds
    /// them: off the disk, or for what a sparse checkout leaves out, from git's
    /// index and objects.
    ///
    /// bound: one row per workspace member the root lists, never per file.
    #[napi(catch_unwind)]
    pub fn members(&self) -> WorkspaceMembers {
        let read = members(&self.checkout).and_then(|listed| {
            let read = listed.manifests.into_iter().map(|(path, _)| {
                let bytes = self.checkout.read(&path)?;
                let text = String::from_utf8(bytes).map_err(|_| format!("{} is not UTF-8", path.display()))?;
                Ok(WorkspaceMember { path: path.to_string_lossy().into_owned(), text })
            });
            read.collect::<Result<Vec<_>, String>>()
        });
        match read {
            Ok(members) => WorkspaceMembers { members, refused: None },
            Err(why) => WorkspaceMembers { members: Vec::new(), refused: Some(why) },
        }
    }

    /// Whether the root lists any entry `members` would read; yes where it
    /// refuses the list, since a refused list is still a declaration.
    #[napi(catch_unwind)]
    pub fn declares(&self) -> bool {
        declares(&self.checkout)
    }

    /// What the workspace's members publish, with the `offered` fields each
    /// manifest writes, read as the checkout holds them.
    /// Throws where the member list is refused.
    ///
    /// bound: one row per workspace member and published subpath, never per file of the checkout.
    #[napi(catch_unwind)]
    pub fn offerings(&self, offered: Vec<String>) -> napi::Result<WorkspaceOfferings> {
        let listed = members(&self.checkout).map_err(napi::Error::from_reason)?;
        let targets = WorkspaceTargets::of(&listed.manifests);
        let glob = |dir: &Path, pattern: &str| self.checkout.files(dir, pattern);
        let read = offerings(listed.manifests, &configs(&self.checkout), Some(&glob)).unwrap_or_default();
        Ok(WorkspaceOfferings { packages: read.into_iter().map(|package| WorkspacePackage::of(package, &offered)).collect(), targets })
    }

    /// What an import between members is followed into, from the manifests
    /// alone: no config is read and no source is looked for.
    ///
    /// bound: one row per workspace member and specifier it declares, never per file of the checkout.
    #[napi(catch_unwind)]
    pub fn targets(&self) -> napi::Result<WorkspaceTargets> {
        let listed = members(&self.checkout).map_err(napi::Error::from_reason)?;
        Ok(WorkspaceTargets::of(&listed.manifests))
    }

    /// Every look this handle took at the disk since it was opened observing, or since the last call, with what it
    /// answered: what a publication keeps to ask the disk again. None where it was not opened observing.
    ///
    /// bound: one row per path the manifests and the member globs named, never per file of the checkout.
    #[napi(catch_unwind)]
    pub fn observed(&self) -> Vec<Observed> {
        self.checkout.take_observed()
    }
}

/// The checkout of the workspace at `root`. Nothing is read until it is asked; `observing` notes every look it takes.
#[napi(catch_unwind)]
pub fn open_workspace(root: String, observing: Option<bool>) -> WorkspaceCheckout {
    let root = Path::new(&root);
    let checkout = if observing == Some(true) { Tracked::observed(root) } else { Tracked::new(root) };
    WorkspaceCheckout { checkout: Arc::new(checkout) }
}
