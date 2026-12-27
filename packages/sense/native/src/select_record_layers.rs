//! Changes laid over the uncommitted texts a run was recorded from, so an edit made after a run is read against that run.

// compass: variance-authority.reach

use std::cell::RefCell;
use std::collections::{HashMap, HashSet};
use std::io::ErrorKind;
use std::path::Path;

use super::super::patch;
use super::standing::Dirty;
use crate::recorded_text::{cut_from, hunks, recorded, Cut, Recorded};

/// What moved in one file since the run its rows were recorded from.
pub(super) struct Layer<'t> {
    /// The text the run held.
    pub(super) text: &'t str,
    /// The change from that text to the file as it is, none where the run held it as it is.
    pub(super) moved: Option<patch::File<'t>>,
}

/// One file's recorded text and the hunks from it, owned for the layers that borrow them.
pub(super) struct Kept {
    file: String,
    deleted: bool,
    text: String,
    hunks: String,
}

/// The digests of the files as they are on disk, each file read once.
pub(super) struct Checkout<'r> {
    root: &'r Path,
    read: RefCell<HashMap<String, Result<Option<String>, ErrorKind>>>,
}

impl<'r> Checkout<'r> {
    pub(super) fn new(root: &'r Path) -> Self {
        Self { root, read: RefCell::default() }
    }

    /// The digest of `file`, none where there is no such file, an error where it does not read.
    /// Bytes that are not UTF-8 all read as U+FFFD, so a text holding one can equal another it is not, and does not read.
    pub(super) fn digest(&self, file: &str) -> Result<Option<String>, ErrorKind> {
        let read = || match std::fs::read(self.root.join(file)) {
            Ok(bytes) => match String::from_utf8_lossy(&bytes) {
                text if text.contains('\u{FFFD}') => Err(ErrorKind::InvalidData),
                text => Ok(Some(crate::digest::of_string(&text))),
            },
            Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
            Err(error) => Err(error.kind()),
        };
        self.read.borrow_mut().entry(file.to_owned()).or_insert_with(read).clone()
    }
}

/// The files edited again since a run held them, or none where an edit a run held is gone from
/// the change: the change then says nothing of a file whose recorded text the checkout lacks.
pub(super) fn moved<'d>(checkout: &Checkout<'_>, dirty: &'d Dirty, changed: &HashSet<&str>) -> Option<HashSet<&'d str>> {
    let mut moved = HashSet::new();
    for (file, digests) in dirty {
        if !changed.contains(file.as_str()) {
            return None;
        }
        let now = checkout.digest(file).ok()?;
        if digests.iter().any(|digest| digest.is_none() || *digest != now) {
            moved.insert(file.as_str());
        }
    }
    Some(moved)
}

/// The kept text of each changed file whose rows all name one, with the hunks from it to the text the change arrives at.
pub(super) fn kept<'d>(
    layers: &[String],
    digests: &HashSet<String>,
    files: &[patch::File<'_>],
    texts: &HashMap<String, String>,
    named: &dyn Fn(&str) -> Vec<&'d str>,
) -> Option<Vec<Kept>> {
    let mut held = Vec::new();
    for file in files {
        let name = file.change.file.as_str();
        let committed = texts.get(name);
        let rows = || named(name).into_iter();
        // Rows the commit answers for need no layer, and neither do rows no landing kept a text for.
        let digest = committed.map(|text| crate::digest::of_string(text));
        if !matches!(cut_from(rows(), digest.as_deref()), Cut::Kept(digest) if digests.contains(digest)) {
            continue;
        }
        if committed.is_none() && !file.created {
            continue;
        }
        let Some(now) = file.applied(committed.map_or("", String::as_str)) else { continue };
        match recorded(rows, &now, || Ok(committed.cloned()), layers).ok()? {
            Recorded::Lost => {}
            found => held.push((file, found, now)),
        }
    }
    let hunks = hunks(held.iter().map(|(_, found, now)| (Some(found), now.as_str()))).ok()?;
    let kept = held.into_iter().zip(hunks).map(|((file, found, now), hunks)| {
        let text = if let Recorded::Found(text) = found { text } else { now };
        Kept { file: file.change.file.clone(), deleted: file.deleted, text, hunks }
    });
    Some(kept.collect())
}

/// Each kept text as a layer, its hunks read.
pub(super) fn layered(kept: &[Kept]) -> Option<HashMap<&str, Layer<'_>>> {
    kept.iter().map(read).collect()
}

fn read(one: &Kept) -> Option<(&str, Layer<'_>)> {
    let moved = match one.hunks.as_str() {
        "" => None,
        hunks => Some(patch::File::between(one.file.clone(), one.deleted, hunks)?),
    };
    Some((one.file.as_str(), Layer { text: &one.text, moved }))
}
