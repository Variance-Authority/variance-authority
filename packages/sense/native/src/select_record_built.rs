//! The names a build gave a source, where a record holds what ran under them.
//!
//! A map with no mappings, as a types-only module's, leaves the rows of a source
//! under the name of its built copy. No text of that copy is at hand, so what a
//! change does to it is read from no line: its rows are charged whole.

use std::collections::{HashMap, HashSet};
use std::path::Path;

use crate::emitted::{Emitted, Origin};

/// The recorded names built from each source, by the source's path.
#[derive(Default)]
pub(super) struct Built<'r>(HashMap<String, Vec<&'r str>>);

impl<'r> Built<'r> {
    /// `changed` are sources too, so one the change takes away still has its built copy.
    pub(super) fn of(root: &Path, recorded: impl Iterator<Item = &'r str>, changed: &HashSet<&str>) -> Self {
        let mut built = HashMap::<String, Vec<&'r str>>::new();
        if changed.is_empty() {
            return Self(built);
        }
        let within = |path: &Path| path.strip_prefix(root).ok().and_then(Path::to_str).map(str::to_owned);
        let present = |path: &Path| within(path).is_some_and(|file| changed.contains(file.as_str()));
        let (emitted, mut seen) = (Emitted::default(), HashSet::new());
        for name in recorded.filter(|name| seen.insert(*name)) {
            let Origin::Source(source) = emitted.origin_with(&root.join(name), &present) else { continue };
            if let Some(source) = within(&source).filter(|source| source != name) {
                built.entry(source).or_default().push(name);
            }
        }
        Self(built)
    }

    pub(super) fn names(&self, file: &str) -> &[&'r str] {
        self.0.get(file).map_or(&[], Vec::as_slice)
    }

    /// `file` under every name the record may hold it by, its own first.
    pub(super) fn known_as<'a>(&'a self, file: &'a str) -> impl Iterator<Item = &'a str> + 'a {
        std::iter::once(file).chain(self.names(file).iter().copied())
    }
}
