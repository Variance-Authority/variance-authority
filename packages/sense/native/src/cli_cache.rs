//! The index and record cache layers a standalone command reads and writes.

// compass: variance-authority.reach.source-index

use std::path::Path;

pub(crate) use crate::checkout_layers::Layers;

impl Layers {
    pub(super) fn mark(&self, root: &Path) {
        let Some(checkout) = super::seen_from(root, &self.cache).to_str().map(str::to_owned) else { return };
        let Some(primary) = super::seen_from(&self.primary, &self.cache).to_str().map(str::to_owned) else { return };
        let marker = self.top.join("checkout.json");
        if let Some(marker) = marker.to_str() {
            let contents = serde_json::json!({ "checkout": checkout, "primary": primary }).to_string();
            let _ = crate::journey_output::replace(marker, contents.as_bytes());
        }
    }

    /// The index each other checkout of the repository keeps for `root`, the
    /// primary first, and beside each the parse store that checkout fills (empty where none is found).
    pub(super) fn indexes_beside(&self, root: &Path) -> (Vec<String>, Vec<String>) {
        let none = || (Vec::new(), Vec::new());
        let (Some(root_text), Some(primary)) = (root.to_str(), self.primary.to_str()) else { return none() };
        let Some(list) = crate::git::git(root_text, &["worktree", "list", "--porcelain", "-z"], None) else {
            return none();
        };
        let Ok(list) = std::str::from_utf8(&list) else { return none() };
        let paths = list.split("\0\0").filter_map(|entry| {
            let mut fields = entry.split('\0');
            let path = fields.next()?.strip_prefix("worktree ")?;
            (!fields.any(|field| field.starts_with("prunable") || field == "bare")).then_some(path)
        });
        let primary_if_other = (root_text != primary).then_some(primary);
        primary_if_other
            .into_iter()
            .chain(paths.filter(|path| *path != primary))
            .filter_map(|path| {
                let checkout = super::physical(Path::new(path));
                if checkout == root {
                    return None;
                }
                let index = super::source_index(&checkout)?;
                let index = index.is_file().then(|| index.to_str().map(str::to_owned)).flatten()?;
                let store = Layers::found(&checkout).ok().and_then(|layers| layers.parse_store_paths()?.into_iter().next());
                Some((index, store.unwrap_or_default()))
            })
            .unzip()
    }
}
