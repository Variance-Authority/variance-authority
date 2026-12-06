//! What a view notes of the questions it asks, so a kept publication can ask
//! them again: the disk's answers in [`Seen`], and the listing's spelled as
//! [`Seen`] keeps them.
// compass: variance-authority.reach.source-scan

use std::ffi::OsString;
use std::path::Path;
use std::sync::Arc;

use super::{Emitted, Listing};
use crate::listing::{Entry, Known};
use crate::publication_inputs::{Look, Seen};

impl Emitted {
    /// This view, noting in `seen` each question it asks of the disk and of
    /// git's listing, before it uses the answer.
    pub(crate) fn seeing(mut self, seen: Arc<Seen>) -> Self {
        self.configs.seen = Some(seen);
        self
    }

    pub(crate) fn see(&self, path: &Path, look: Look) {
        if let Some(seen) = &self.configs.seen { seen.disk(path, look) }
    }

    /// The listing's answer to `question` about `path`, spelled as [`Seen`] keeps it; `None` for a question it is never asked.
    pub(crate) fn answer(&self, path: &Path, question: char) -> Option<String> {
        let (root, listing) = match &self.listed { Some((root, listing)) => (Some(root.as_path()), Some(listing.as_ref())), None => (None, None) };
        Some(match question {
            'k' => format!("{:?}", self.known_now(path)),
            'v' => self.vouched_now(path).to_string(),
            'd' => spelled_names(names_listed(root.zip(listing), path)),
            's' => format!("{:?}", listing.and_then(|listing| listing.spelled(&path.to_string_lossy()))),
            _ => return None,
        })
    }

    pub(super) fn saw(&self, path: &Path, question: char, answer: impl FnOnce() -> String) {
        if let Some(seen) = &self.configs.seen { seen.listed(path, question, answer) }
    }

    /// Note what the listing knows at `path`: where it lists nothing there
    /// nor any file above, the spelling joins those found unlisted and its
    /// spellings above are noted, and any other answer is noted as it is spelled.
    pub(super) fn saw_known(&self, path: &Path, known: Option<Known>) {
        let Some(seen) = &self.configs.seen else { return };
        match known.is_none().then(|| self.unlisted_at(path)).flatten() {
            Some(spelled) => seen.unlisted_beneath(&spelled),
            None => seen.listed(path, 'k', || format!("{known:?}")),
        }
    }

    /// Note whether git vouches for `path`: a path it lists nothing at joins
    /// the spellings found unlisted, since only listing it vouches for it.
    pub(super) fn saw_vouched(&self, path: &Path, vouched: bool) {
        let Some(seen) = &self.configs.seen else { return };
        match (!vouched).then(|| self.unlisted_at(path)).flatten() {
            Some(spelled) => seen.unlisted(&spelled),
            None => seen.listed(path, 'v', || vouched.to_string()),
        }
    }

    /// The listing's spelling of `path`, when it lists nothing there nor any file above it.
    fn unlisted_at(&self, path: &Path) -> Option<String> {
        let (root, listing) = self.listed.as_ref()?;
        let spelled = listing.spelling(path.strip_prefix(root).ok()?)?;
        listing.lists_nothing_at_or_above(&spelled).then_some(spelled)
    }

    /// Note what the listing answered at `spelled`: nothing listed joins the
    /// spellings found unlisted, any other answer is noted as it is spelled.
    pub(super) fn saw_spelled(&self, spelled: &str, entry: Option<Entry>) {
        let Some(seen) = &self.configs.seen else { return };
        if entry == Some(Entry::Unlisted) { seen.unlisted(spelled) } else { seen.listed(Path::new(spelled), 's', || format!("{entry:?}")) }
    }
}

/// The declaration names git lists in `directory`, when it lists it.
pub(super) fn names_listed<'a>(listed: Option<(&Path, &'a Listing)>, directory: &Path) -> Option<&'a Vec<OsString>> {
    let (root, listing) = listed?;
    listing.directories.get(directory.strip_prefix(root).ok()?)
}

/// Names as [`Seen`] keeps them: sorted, since the listing holds them in no order.
pub(super) fn spelled_names(names: Option<&Vec<OsString>>) -> String {
    let mut names: Option<Vec<&OsString>> = names.map(|names| names.iter().collect());
    if let Some(names) = &mut names { names.sort() }
    format!("{names:?}")
}
