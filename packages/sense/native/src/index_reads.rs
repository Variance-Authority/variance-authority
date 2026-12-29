//! Whether a file that moved is one the source index is read from. `variance daemon` updates the index only then.

// compass: variance-authority.reach.source-index

use std::path::{Component, Path};

/// The folder a runner's seam keeps the modules of a run in, what each module's name starts with, and the first line
/// of the rules it keeps beside them (`selection-run.ts`).
const SEAM: &str = ".variance-authority";
const SEAM_MODULE: &str = "test-selection-";
const SEAM_IGNORES: &str = "# Written by @variance-authority/sense for the run in progress.\n";

/// Whether the index at `index` is read from any of `paths`, relative to `root`. Where a name does not say, it is
/// read from what git does not ignore, and from what its lexicon was, because a package may be linked from a folder
/// git ignores. What git or the lexicon cannot say counts as read.
pub(crate) fn any(root: &str, index: &str, paths: &[String]) -> bool {
    let (at, index) = (Path::new(root), Path::new(index));
    let own = index.parent().and_then(|directory| directory.strip_prefix(at).ok()).filter(|own| !own.as_os_str().is_empty());
    let mut unsure = Vec::new();
    for path in paths {
        if of_a_run(at, path) {
            continue;
        }
        match by_name(path, own) {
            Some(true) => return true,
            Some(false) => {}
            None => unsure.push(path.clone()),
        }
    }
    !unsure.is_empty() && (!crate::git::worktree_moved::ignores_all(root, &unsure) || crate::dependency_lexicon::moved(at, index))
}

/// Whether a runner's seam wrote `path` for the run in progress, and nothing of the project's is told with it. Every
/// run writes these before it asks what changed, so an update for them is one the run waits for.
fn of_a_run(root: &Path, path: &str) -> bool {
    let (path, seam) = (Path::new(path), Some(std::ffi::OsStr::new(SEAM)));
    let module = |name: &std::ffi::OsStr| name.to_str().is_some_and(|name| name.starts_with(SEAM_MODULE));
    let rules = |file: &Path| std::fs::read(file).is_ok_and(|held| held.starts_with(SEAM_IGNORES.as_bytes()));
    if path.file_name() == seam {
        let folder = root.join(path);
        return std::fs::read_dir(&folder).is_ok_and(|mut entries| {
            entries.all(|entry| entry.is_ok_and(|entry| module(&entry.file_name()) || entry.file_name() == ".gitignore" && rules(&entry.path())))
        });
    }
    path.parent().and_then(Path::file_name) == seam
        && path.file_name().is_some_and(|name| module(name) || name == ".gitignore" && rules(&root.join(path)))
}

/// As far as the name of `path` tells; `own` is the folder the index is kept in.
fn by_name(path: &str, own: Option<&Path>) -> Option<bool> {
    let path = Path::new(path);
    let names: Vec<&str> = path.components().filter_map(|part| if let Component::Normal(name) = part { name.to_str() } else { None }).collect();
    // Git's folder is compared by its files instead.
    if own.is_some_and(|own| path.starts_with(own)) || names.contains(&".git") {
        return Some(false);
    }
    // Vite writes the configuration it bundled there and takes it off once loaded, at the start of every test run.
    if names.windows(2).any(|two| two == ["node_modules", ".vite-temp"]) {
        return Some(false);
    }
    // Tools write their caches there while they run, so it is no install; a package may still be linked from it.
    if names.windows(2).any(|two| two == ["node_modules", ".cache"]) {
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
            ("node_modules/.vite-temp/vitest.config.mjs.timestamp-1.mjs", Some(false)),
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
    fn what_a_test_run_writes_for_itself_is_not_read_and_what_the_project_keeps_beside_it_is() {
        let root = std::env::temp_dir().join(format!("variance-index-reads-seam-{}", std::process::id()));
        let seam = root.join("packages/a/.variance-authority");
        std::fs::create_dir_all(&seam).unwrap();
        let reads = |path: &str| any(root.to_str().unwrap(), root.join("cache/index.bin").to_str().unwrap(), &[format!("packages/a/.variance-authority{path}")]);
        let run = ["", "/.gitignore", "/test-selection-setup-1-a.mjs"];
        std::fs::write(seam.join(".gitignore"), format!("{SEAM_IGNORES}.gitignore\ntest-selection-*\n")).unwrap();
        std::fs::write(seam.join("test-selection-setup-1-a.mjs"), "").unwrap();
        assert_eq!(run.map(reads), [false; 3], "while the run goes on");
        std::fs::write(seam.join("kept.ts"), "").unwrap();
        assert_eq!(["", "/kept.ts"].map(reads), [true; 2], "a file the project keeps there");
        std::fs::write(seam.join(".gitignore"), "*.log\n").unwrap();
        assert!(reads("/.gitignore"), "the project's own rules");
        std::fs::remove_dir_all(&root).unwrap();
        assert_eq!(run.map(reads), [true, true, false], "a folder that is gone may have held a source");
    }

    #[test]
    fn nothing_moved_and_its_own_files_are_not_read_and_what_nothing_can_say_is() {
        let root = std::env::temp_dir().join(format!("variance-index-reads-{}", std::process::id()));
        let reads = |paths: &[&str]| any(root.to_str().unwrap(), root.join("cache/index.bin").to_str().unwrap(), &paths.iter().map(|path| (*path).to_owned()).collect::<Vec<_>>());
        assert_eq!([&[][..], &["cache/index.bin"], &["cache/index.bin", "src/a.ts"]].map(reads), [false, false, true]);
    }
}
