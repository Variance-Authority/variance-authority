use super::RuntimeTree;
use crate::path::{excluded, excluded_when_listed};
use crate::side_effects::resolve_sources;

impl RuntimeTree {
    /// Where each source `file` imports from lands, a tracked `build/` included.
    pub(crate) fn lands(&self, root: &str, file: &str, sources: Vec<String>, tsconfig: Option<napi::Either<String, bool>>) -> Vec<String> {
        let listed = self.listed.get_or_init(|| self.files().filter(|file| only_listed(file)).map(str::to_owned).collect());
        resolve_sources(root.to_owned(), file.to_owned(), sources, Some(listed.clone()), tsconfig, None)
    }
}

/// Whether a scan records `file` only on Git's word: it sits under a `build/`.
fn only_listed(file: &str) -> bool {
    file.split('/').any(excluded) && !file.split('/').any(excluded_when_listed)
}
