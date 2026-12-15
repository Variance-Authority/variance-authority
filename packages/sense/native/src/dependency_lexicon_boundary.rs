//! Keep declaration traversal within the selected installed package.

// compass: variance-authority.reach.relations

use std::path::Path;

use crate::resolve::Resolvers;

pub(super) fn permits(resolver: &Resolvers, manifest: Option<&Path>, resolved_manifest: Option<&Path>, target: &Path, specifier: &str) -> bool {
    let Some(manifest) = manifest else { return false };
    let Some(package) = resolver.canonical_if_present(manifest) else { return false };
    if let Some(other) = resolved_manifest {
        if resolver.canonical_if_present(other).as_deref() != Some(package.as_path()) { return false; }
    } else if !specifier.starts_with('.') { return false; }
    let Some(directory) = package.parent() else { return false };
    let Some(target) = resolver.canonical_if_present(target) else { return false };
    let Ok(relative) = target.strip_prefix(directory) else { return false };
    !relative.components().any(|component| component.as_os_str() == "node_modules")
}
