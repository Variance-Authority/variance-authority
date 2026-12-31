//! What a changed module does as it loads, settled by the runtime tree: which
//! files declared to do something it starts or stops loading.

use std::collections::HashSet;

use crate::module_verdict::ModuleVerdict;
use crate::order::code_unit;
use crate::side_effects::{declared_effects, resolve_sources};
use crate::source_query::RuntimeTree;

/// The setting as the resolver's JavaScript callers spell it.
pub(super) fn spelled(tsconfig: &crate::resolve::Tsconfig) -> Option<napi::Either<String, bool>> {
    use crate::resolve::Tsconfig;
    match tsconfig {
        Tsconfig::Auto => None,
        Tsconfig::Named(path) => Some(napi::Either::A(path.to_string_lossy().into_owned())),
        Tsconfig::Off => Some(napi::Either::B(false)),
    }
}

/// The verdict on `file`'s change, settled by what `tree` says it loads.
pub(super) fn verdict(
    root: &str,
    tree: &RuntimeTree,
    tsconfig: Option<napi::Either<String, bool>>,
    file: &str,
    before: &str,
    after: &str,
) -> Option<ModuleVerdict> {
    let effects = |imported| Ok::<_, std::convert::Infallible>(effects(root, tree, tsconfig, file, imported));
    let Ok(verdict) = crate::module_verdict::settled(file, before, after, effects);
    verdict
}

/// The files whose declared side effects the change of `file` starts to run.
fn effects(root: &str, tree: &RuntimeTree, tsconfig: Option<napi::Either<String, bool>>, file: &str, imported: Vec<String>) -> Vec<String> {
    let targets = if imported.is_empty() {
        Vec::new()
    } else {
        resolve_sources(root.to_owned(), file.to_owned(), imported, None, tsconfig, None)
    };
    let targets: Vec<_> = targets.into_iter().filter(|target| !target.is_empty()).collect();
    let kept = tree.runtime_targets(file).into_iter().filter(|one| !targets.iter().any(|target| target == one));
    let already: HashSet<_> = tree.loaded_from(kept).into_iter().collect();
    let mut loaded = tree.loaded_from(targets.iter().map(String::as_str));
    loaded.retain(|one| one != file && !already.contains(one));
    loaded.sort_unstable_by(|a, b| code_unit(a, b));
    loaded.dedup();
    declared_effects(root.to_owned(), std::iter::once(file.to_owned()).chain(loaded).collect())
}
