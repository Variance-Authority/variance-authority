//! Where a path sits in the repository, and on whose word. The rule every
//! resolver, scan and caller in JavaScript asks.

// compass: variance-authority.reach.source-scan

use std::cell::RefCell;
use std::collections::HashMap;
use std::path::{Component, Path};

use napi::bindgen_prelude::Function;
use napi_derive::napi;

/// The files somebody's listing names: Git's, or a graph built from it.
pub(crate) trait Listing {
    fn holds(&self, file: &str) -> bool;
}

impl Listing for HashMap<String, u32> {
    fn holds(&self, file: &str) -> bool {
        self.contains_key(file)
    }
}

/// A listing JavaScript holds, asked one file at a time. A throw inside it is
/// kept for [`Self::answered`], since a landing has no error to return.
pub(crate) struct Asked<'a> {
    holds: Function<'a, String, bool>,
    failed: RefCell<Option<napi::Error>>,
}

impl<'a> Asked<'a> {
    pub(crate) fn new(holds: Function<'a, String, bool>) -> Self {
        Self { holds, failed: RefCell::new(None) }
    }

    /// `answer`, or what the listing threw while it was worked out.
    pub(crate) fn answered<T>(asked: Option<Self>, answer: T) -> napi::Result<T> {
        asked.and_then(|asked| asked.failed.into_inner()).map_or(Ok(answer), Err)
    }
}

impl Listing for Asked<'_> {
    fn holds(&self, file: &str) -> bool {
        if self.failed.borrow().is_some() {
            return false;
        }
        self.holds.call(file.to_owned()).unwrap_or_else(|error| {
            *self.failed.borrow_mut() = Some(error);
            false
        })
    }
}

/// Where `absolute` sits in the repository, or nothing when it is outside the
/// checkout or [`admitted`] declines it.
pub(crate) fn to_repo_path(root: &Path, absolute: &Path, known: Option<&dyn Listing>) -> Option<String> {
    let file = from_root(root, absolute)?;
    admitted(&file, known).then_some(file)
}

/// `absolute` as spelled from the root, empty for the root itself, or nothing
/// when it is outside the checkout. Whether a scan would read it is
/// [`admitted`]'s to say.
pub(crate) fn from_root(root: &Path, absolute: &Path) -> Option<String> {
    let mut parts = Vec::new();
    for component in absolute.strip_prefix(root).ok()?.components() {
        let Component::Normal(part) = component else {
            return None;
        };
        parts.push(part.to_str()?);
    }
    Some(parts.join("/"))
}

/// Whether `file`, spelled from the root, is a repository path. One under a
/// directory the scan declines is not. A `build/` is declined unless `known`
/// holds the file: the evidence the seeder reads, so an import lands on every
/// file a scan would read and on nothing the disk alone put there.
pub(crate) fn admitted(file: &str, known: Option<&dyn Listing>) -> bool {
    only_listed(file).is_some_and(|only_listed| !only_listed || known.is_some_and(|listing| listing.holds(file)))
}

/// Whether only a listing can admit `path`, or nothing when none can.
pub(crate) fn only_listed(path: &str) -> Option<bool> {
    let mut only_listed = false;
    for part in path.split('/') {
        if matches!(part, "" | "." | "..") || crate::path::excluded_when_listed(part) {
            return None;
        }
        only_listed |= crate::path::excluded(part);
    }
    Some(only_listed)
}

/// Whether the file Git lists at `path` is below a directory a scan declines
/// even then.
pub(crate) fn in_declined(path: &str) -> bool {
    path.rsplit_once('/').is_some_and(|(directories, _)| directories.split('/').any(crate::path::excluded_when_listed))
}

/// [`to_repo_path`] for a landing JavaScript found itself. `listed` says
/// whether the caller's listing holds a file, and is asked only where the
/// answer needs it.
#[napi(catch_unwind)]
pub fn repository_path(root: String, absolute: String, listed: Option<Function<'_, String, bool>>) -> napi::Result<Option<String>> {
    let listed = listed.map(Asked::new);
    let file = to_repo_path(Path::new(&root), Path::new(&absolute), listed.as_ref().map(|asked| asked as &dyn Listing));
    Asked::answered(listed, file)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_tracked_build_needs_the_listing_and_other_output_is_declined_either_way() {
        let listed = HashMap::from([("src/build/a.ts".to_owned(), 0), ("dist/b.ts".to_owned(), 1)]);
        let at = |file: &str, known: Option<&dyn Listing>| to_repo_path(Path::new("/repo"), &Path::new("/repo").join(file), known);
        assert_eq!(at("src/a.ts", None).as_deref(), Some("src/a.ts"));
        assert_eq!(at("src/build/a.ts", None), None);
        assert_eq!(at("src/build/other.ts", Some(&listed)), None);
        assert_eq!(at("src/build/a.ts", Some(&listed)).as_deref(), Some("src/build/a.ts"));
        assert_eq!(at("dist/b.ts", Some(&listed)), None);
        assert_eq!(to_repo_path(Path::new("/repo"), Path::new("/else/a.ts"), Some(&listed)), None);
    }
}
