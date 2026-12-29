//! Whether a file that moved is one the source index is read from. `variance daemon` updates the index only then.

// compass: variance-authority.reach.source-index

use std::path::{Component, Path};

/// Whether the index at `index` is read from any of `paths`, relative to `root`. Where a name does not say, it is
/// read from what git does not ignore. Its `lexicon`, when that is kept current too, is also read from packages
/// linked from a folder git ignores. What git or the lexicon cannot say counts as read, and an index that is gone
/// is read from everything.
pub(crate) fn any(root: &str, index: &str, paths: &[String], lexicon: bool) -> bool {
    let (at, index) = (Path::new(root), Path::new(index));
    let own = index.parent().and_then(|directory| directory.strip_prefix(at).ok()).filter(|own| !own.as_os_str().is_empty());
    let mut unsure = Vec::new();
    for path in paths {
        match by_name(path, own) {
            Some(true) => return true,
            Some(false) => {}
            None => unsure.push(path.clone()),
        }
    }
    if unsure.is_empty() {
        return false;
    }
    let of_ignored = || if lexicon { crate::dependency_lexicon::moved(at, index) } else { !index.exists() };
    !crate::git::worktree_moved::ignores_all(root, &unsure) || of_ignored()
}

/// As far as the name of `path` tells; `own` is the folder the index is kept in.
fn by_name(path: &str, own: Option<&Path>) -> Option<bool> {
    let path = Path::new(path);
    let names: Vec<&str> = path.components().filter_map(|part| if let Component::Normal(name) = part { name.to_str() } else { None }).collect();
    // Git's folder is compared by its files instead.
    if own.is_some_and(|own| path.starts_with(own)) || names.contains(&".git") {
        return Some(false);
    }
    // Tools write their caches there while they run, Vite and Vitest at every test run, so it is no install; a
    // package may still be linked from it.
    if names.windows(2).any(|two| two[0] == "node_modules" && matches!(two[1], ".cache" | ".vite" | ".vite-temp" | ".vitest-cache")) {
        return None;
    }
    // Git ignores installed packages, and the index holds their declarations and the configuration a `tsconfig.json`
    // extends. An install may rename the folder itself into place. A list of rules may ignore itself, and git
    // follows it all the same.
    (names.contains(&"node_modules") || matches!(names.last(), Some(&(".gitignore" | ".gitattributes")))).then_some(true)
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
            ("node_modules/.vite/deps/a.js", None),
            ("node_modules/.vite-temp/vitest.config.mjs.timestamp-1.mjs", None),
            ("node_modules/.vitest-cache/.tmp-1-a", None),
            ("node_modules/.pnpm/a@1/node_modules/a/index.d.ts", Some(true)),
            ("node_modules/.store/a-npm-1/package/index.d.ts", Some(true)),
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
        let reads = |paths: &[&str]| any(root.to_str().unwrap(), root.join("cache/index.bin").to_str().unwrap(), &paths.iter().map(|path| (*path).to_owned()).collect::<Vec<_>>(), true);
        assert_eq!([&[][..], &["cache/index.bin"], &["cache/index.bin", "src/a.ts"]].map(reads), [false, false, true]);
    }

    #[test]
    fn a_file_git_ignores_is_read_for_the_lexicon_alone_while_the_index_is_there() {
        let root = std::env::temp_dir().join(format!("variance-index-ignored-{}", std::process::id()));
        std::fs::create_dir_all(root.join("cache")).unwrap();
        assert!(std::process::Command::new("git").args(["init", "-q"]).current_dir(&root).status().unwrap().success());
        std::fs::write(root.join(".gitignore"), "out\n").unwrap();
        let index = root.join("cache/index.bin");
        let reads = |path: &str, lexicon| any(root.to_str().unwrap(), index.to_str().unwrap(), &[path.to_owned()], lexicon);
        let gone = reads("out/a.js", false);
        std::fs::write(&index, "").unwrap();
        // This index has no lexicon, and one that cannot say counts as read.
        let there = [reads("out/a.js", false), reads("out/a.js", true), reads("src/a.ts", false)];
        std::fs::remove_dir_all(&root).unwrap();
        assert_eq!((gone, there), (true, [false, true, true]));
    }
}
