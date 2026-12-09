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
}
