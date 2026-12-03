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

    pub(super) fn indexes_beside(&self, root: &Path) -> Vec<String> {
        let (Some(root_text), Some(primary)) = (root.to_str(), self.primary.to_str()) else { return Vec::new() };
        let Some(list) = crate::git::git(root_text, &["worktree", "list", "--porcelain", "-z"], None) else {
            return Vec::new();
        };
        let Ok(list) = std::str::from_utf8(&list) else { return Vec::new() };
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
                index.is_file().then(|| index.to_str().map(str::to_owned)).flatten()
            })
            .collect()
    }

    pub(super) fn parse_stores(&self) -> Option<Vec<String>> {
        let store = |cache: &Path| cache.join("test-selection/.parses/parses.bin").into_os_string().into_string().ok();
        let mut stores = vec![store(&self.cache)?];
        if self.primary_cache != self.cache {
            stores.push(store(&self.primary_cache)?);
        }
        Some(stores)
    }
}
