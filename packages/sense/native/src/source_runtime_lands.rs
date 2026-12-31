use super::RuntimeTree;
use crate::side_effects::landings;

impl RuntimeTree {
    /// Where each source `file` imports from lands, by the files the graph holds.
    pub(crate) fn lands(&self, root: &str, file: &str, sources: Vec<String>, tsconfig: Option<napi::Either<String, bool>>) -> Vec<String> {
        let known = self.known.get_or_init(|| self.files().map(str::to_owned).zip(0..).collect());
        landings(root, file, &sources, Some(known), tsconfig, None)
    }
}
