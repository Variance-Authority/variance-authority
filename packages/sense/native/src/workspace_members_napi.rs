//! The member list of [`crate::workspace_members`], as
//! `@variance-authority/package` asks for it.

// compass: variance-authority.reach.source-index

use std::path::Path;

use napi_derive::napi;

use crate::publication_inputs::Observed;
use crate::read_napi::CheckoutText;
use crate::workspace_members::{declares, members, Tracked};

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

/// One workspace's checkout, as the disk holds it and as a sparse checkout
/// leaves files out of it: git's index is read once, for every question asked
/// of the same handle.
#[napi]
pub struct WorkspaceCheckout {
    checkout: Tracked,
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

    /// Whether a file is at `path`, absolute under the root: on the disk, or
    /// left out of it by a sparse checkout.
    #[napi(catch_unwind)]
    pub fn holds(&self, path: String) -> bool {
        self.checkout.is_file(Path::new(&path))
    }

    /// The text of the file at `path`, absolute under the root, read as
    /// `holds` finds it, or why a file it holds is not read: the disk refuses
    /// it, git's blob is not the file checkout writes, or its bytes are not
    /// UTF-8. None where the checkout holds no file there.
    #[napi(catch_unwind)]
    pub fn text(&self, path: String) -> Option<CheckoutText> {
        let at = Path::new(&path);
        if !self.checkout.is_file(at) {
            return None;
        }
        let read = self.checkout.read(at).and_then(|bytes| String::from_utf8(bytes).map_err(|_| format!("{path} is not UTF-8")));
        Some(match read {
            Ok(text) => CheckoutText { text: Some(text), unread: None },
            Err(why) => CheckoutText { text: None, unread: Some(why) },
        })
    }

    /// The files under `dir`, absolute under the root, that the glob
    /// `pattern` matches, relative to `dir`, as the checkout holds them; the
    /// reason where a directory on the way cannot be listed.
    ///
    /// bound: the files one published wildcard subpath matches.
    #[napi(catch_unwind)]
    pub fn files(&self, dir: String, pattern: String) -> napi::Result<Vec<String>> {
        self.checkout.files(Path::new(&dir), &pattern).map_err(napi::Error::from_reason)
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
    WorkspaceCheckout { checkout: if observing == Some(true) { Tracked::observed(root) } else { Tracked::new(root) } }
}
