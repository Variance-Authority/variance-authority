//! Changes laid over the uncommitted texts a run was recorded from, so an edit made after a run is read against that run.

// compass: variance-authority.reach

use std::collections::{HashMap, HashSet};

use super::super::patch;
use super::source::Worktree;
use super::standing::Dirty;
use crate::last_run::held;
use crate::recorded_text::{source_text, Source};
use crate::text_diff::{rebased, Rebase};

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

/// The digest of each of `files` as `now`, the tree the change arrives at, holds it: none where it
/// holds no such file. No answer at all where one does not read as text.
pub(super) fn digests<'f>(now: &Worktree, files: Vec<&'f str>) -> Option<HashMap<&'f str, Option<String>>> {
    let texts = now.texts(&files)?;
    files
        .into_iter()
        .zip(texts)
        .map(|(file, bytes)| {
            let digest = match bytes {
                Some(bytes) => Some(crate::digest::of_decoded(&String::from_utf8_lossy(&bytes))?),
                None => None,
            };
            Some((file, digest))
        })
        .collect()
}

/// The files edited again since a run held them, or none where an edit a run held is gone from
/// the change: the change then says nothing of a file whose recorded text the checkout lacks.
pub(super) fn moved<'d>(now: &Worktree, dirty: &'d Dirty, changed: &HashSet<&str>) -> Option<HashSet<&'d str>> {
    if dirty.keys().any(|file| !changed.contains(file.as_str())) {
        return None;
    }
    let now = digests(now, dirty.keys().map(String::as_str).collect())?;
    let still = |file: &str| [now[file].as_deref()];
    let moved = dirty.iter().filter(|(file, ran)| ran.iter().any(|ran| !held(ran.as_deref(), &still(file))));
    Some(moved.map(|(file, _)| file.as_str()).collect())
}

/// The kept text of each changed file whose rows all name one, with the hunks from it to the text
/// the change arrives at. A file left out has no layer: the commit answers for its rows, or
/// nothing does and they are charged whole.
pub(super) fn kept<'d>(
    layers: &[String],
    files: &[patch::File<'_>],
    texts: &HashMap<String, String>,
    named: &dyn Fn(&str) -> Vec<&'d str>,
) -> Vec<Kept> {
    let held: Vec<_> = files
        .iter()
        .filter_map(|file| {
            let name = file.change.file.as_str();
            let committed = texts.get(name);
            if committed.is_none() && !file.created {
                return None;
            }
            let Some(Source::Kept(text)) = source_text(named(name).into_iter(), committed.map(String::as_str), layers) else {
                return None;
            };
            Some((file, text, committed.map_or("", String::as_str)))
        })
        .collect();
    let changes: Vec<_> = held.iter().map(|(file, text, base)| Rebase { recorded: text, arrived: file.applied(base) }).collect();
    let hunks = rebased(&changes);
    held.into_iter()
        .zip(hunks)
        .filter_map(|((file, text, _), hunks)| {
            Some(Kept { file: file.change.file.clone(), deleted: file.deleted, text, hunks: hunks? })
        })
        .collect()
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
