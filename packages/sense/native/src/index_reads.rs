//! Whether a file that moved is one the source index is read from. `variance daemon` updates the index only then.

// compass: variance-authority.reach.source-index

use std::path::{Component, Path};

/// Whether the index at `index` is read from any of `paths`, relative to `root`. Where a name does not say, it is
/// read from what git does not ignore, and from what its lexicon was, because a package may be linked from a folder
/// git ignores. What git or the lexicon cannot say counts as read.
pub(crate) fn any(root: &str, index: &str, paths: &[String]) -> bool {
    let (at, index) = (Path::new(root), Path::new(index));
    let own = own(at, index);
    let mut unsure = Vec::new();
    for path in paths {
        match by_name(path, own) {
            Some(true) => return true,
            Some(false) => {}
            None => unsure.push(path.clone()),
        }
    }
    !unsure.is_empty() && (!crate::git::worktree_moved::ignores_all(root, &unsure) || crate::dependency_lexicon::moved(at, index))
}

/// The folder of the index, where it is below `root`: what an update writes there is no edit.
pub(crate) fn own<'a>(root: &Path, index: &'a Path) -> Option<&'a Path> {
    index.parent()?.strip_prefix(root).ok().filter(|own| !own.as_os_str().is_empty())
}

/// As far as the name of `path` tells; `own` is the folder the index is kept in.
fn by_name(path: &str, own: Option<&Path>) -> Option<bool> {
    let ruled = crate::git::worktree_moved::ruled(path.as_bytes()).is_some();
    let path = Path::new(path);
    let names: Vec<&str> = path.components().filter_map(|part| if let Component::Normal(name) = part { name.to_str() } else { None }).collect();
    // Git's folder is compared by its files instead.
    if own.is_some_and(|own| path.starts_with(own)) || names.contains(&".git") {
        return Some(false);
    }
    // Git ignores installed packages, and the index holds their declarations and the configuration a `tsconfig.json`
    // extends. An install may rename the folder itself into place. A list of rules may ignore itself, and git
    // follows it all the same. A test runner writes into a dot folder there, such as `.vite`, on every run, so that
    // is no install by its name; a package manager may keep packages in one, and links them from a name without a dot.
    let installed = names.iter().enumerate().any(|(at, name)| *name == "node_modules" && names.get(at + 1).is_none_or(|next| !next.starts_with('.')));
    (installed || ruled).then_some(true)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_name_says_whether_the_index_reads_the_file_or_leaves_it_to_git() {
        let table = [
            ("node_modules/a/index.d.ts", Some(true)),
            ("packages/a/node_modules", Some(true)),
            ("packages/a/.gitignore", Some(true)),
            (".gitattributes", Some(true)),
            (".git/index", Some(false)),
            ("vendor/a/.git/HEAD", Some(false)),
            ("node_modules/.cache/x", None),
            ("node_modules/.vite/vitest/results.json", None),
            ("node_modules/.pnpm/a@1.0.0/node_modules/a/index.d.ts", Some(true)),
            ("cache/source-index.bin", Some(false)),
            ("cached/a.ts", None),
            (".cache/a.ts", None),
            ("src/a.gitignore", None),
            ("src/a.ts", None),
        ];
        for (path, read) in table {
            assert_eq!(by_name(path, Some(Path::new("cache"))), read, "{path}");
        }
    }

    #[test]
    fn nothing_moved_and_its_own_files_are_not_read_and_what_nothing_can_say_is() {
        let root = std::env::temp_dir().join(format!("variance-index-reads-{}", std::process::id()));
        let reads = |paths: &[&str]| any(root.to_str().unwrap(), root.join("cache/index.bin").to_str().unwrap(), &paths.iter().map(|path| (*path).to_owned()).collect::<Vec<_>>());
        assert_eq!([&[][..], &["cache/index.bin"], &["cache/index.bin", "src/a.ts"]].map(reads), [false, false, true]);
    }
}
