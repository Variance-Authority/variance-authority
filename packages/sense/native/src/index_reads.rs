//! Whether a file that moved is one the source index is read from. `variance daemon` updates the index only then.

// compass: variance-authority.reach.source-index

use std::path::{Component, Path};

/// Whether the index at `index` is read from any of `paths`, relative to `root`: from what git does not ignore, and
/// from which packages are installed. What git cannot say counts as read, and an index that is gone is read from
/// everything but its own files.
pub(crate) fn any(root: &str, index: &str, paths: &[String]) -> bool {
    let index = Path::new(index);
    let own = index.parent().and_then(|directory| directory.strip_prefix(root).ok()).filter(|own| !own.as_os_str().is_empty());
    let mut unsure = Vec::new();
    for path in paths {
        match by_name(path, own) {
            Some(true) => return true,
            Some(false) => {}
            None => unsure.push(path.clone()),
        }
    }
    !unsure.is_empty() && (!index.exists() || !crate::git::worktree_moved::ignores_all(root, &unsure))
}

/// As far as the name of `path` tells; `own` is the folder the index is kept in.
fn by_name(path: &str, own: Option<&Path>) -> Option<bool> {
    let path = Path::new(path);
    let names: Vec<&str> = path.components().filter_map(|part| if let Component::Normal(name) = part { name.to_str() } else { None }).collect();
    // Git's folder is compared by its files instead.
    if own.is_some_and(|own| path.starts_with(own)) || names.contains(&".git") {
        return Some(false);
    }
    if let Some(at) = names.iter().position(|name| *name == "node_modules") {
        return Some(installs(&names[at + 1..]));
    }
    // A list of rules may ignore itself, and git follows it all the same.
    matches!(names.last(), Some(&(".gitignore" | ".gitattributes"))).then_some(true)
}

/// Whether a move at `names`, below a `node_modules`, is of an installed package: the folder itself, a package or a
/// scope in it, or a package's manifest. The files inside a package move with those. No package has a name that
/// begins with `.`, so such a folder is a tool's cache or a package manager's store.
fn installs(names: &[&str]) -> bool {
    let package = if names.first().is_some_and(|name| name.starts_with('@')) { 2 } else { 1 };
    names.first().is_none_or(|name| !name.starts_with('.'))
        && (names.len() <= package || (names.len() == package + 1 && names[package] == "package.json"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_name_says_whether_the_index_reads_the_file_or_leaves_it_to_git() {
        let table = [
            ("node_modules", Some(true)),
            ("packages/a/node_modules/b", Some(true)),
            ("node_modules/a/package.json", Some(true)),
            ("node_modules/a/index.d.ts", Some(false)),
            ("node_modules/a/node_modules/b", Some(false)),
            ("node_modules/@a", Some(true)),
            ("node_modules/@a/b", Some(true)),
            ("node_modules/@a/b/package.json", Some(true)),
            ("node_modules/@a/b/index.d.ts", Some(false)),
            ("node_modules/.cache/x", Some(false)),
            ("node_modules/.pnpm/a@1/node_modules/a", Some(false)),
            ("packages/a/.gitignore", Some(true)),
            (".gitattributes", Some(true)),
            (".git/index", Some(false)),
            ("vendor/a/.git/HEAD", Some(false)),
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
