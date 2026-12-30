//! How every file git tracks looked when `variance daemon` last saw it, so an edit no watcher told of is found by
//! looking at each file once more, and git is not asked for what this process already holds.
// compass: variance-authority.reach.source-index

use std::collections::HashMap;
use std::path::{Path, PathBuf};

use rayon::prelude::*;

use crate::acquire::on_pool;
use crate::file_stamp::{look, Look};

/// `lstat` of 134,816 files took 217 ms on one thread, 78 on four, 75 on eight and 126 on twelve (Apple M4 Max).
const LOOKERS: usize = 8;

/// A file with how it looked; one that is gone is kept without, so it is told once.
type Seen = (String, Option<Look>);

pub(crate) struct FilesSeen {
    root: PathBuf,
    /// The files git tracks, in the order of its index; absent until all were looked at, or where git's index cannot be read.
    tracked: Option<Vec<Seen>>,
    others: HashMap<String, Option<Look>>,
    pool: Result<rayon::ThreadPool, rayon::ThreadPoolBuildError>,
}

impl FilesSeen {
    pub(crate) fn new(root: PathBuf) -> FilesSeen {
        FilesSeen { root, tracked: None, others: HashMap::new(), pool: rayon::ThreadPoolBuilder::new().num_threads(LOOKERS).build() }
    }

    /// Every file git tracks now is seen as it looks now.
    pub(crate) fn all(&mut self) {
        let root = &self.root;
        self.others.clear();
        self.tracked = tracked(root).map(|paths| on_pool(&self.pool, || paths.into_par_iter().map(|path| { let now = look(root, &path); (path, now) }).collect()));
    }

    /// `paths` are seen as they look now. Those that were seen before and moved since are returned.
    pub(crate) fn saw(&mut self, paths: Vec<String>) -> Vec<String> {
        paths.into_iter().filter(|path| {
            let now = look(&self.root, path);
            match held(&mut self.tracked, path) {
                Some(seen) => std::mem::replace(seen, now.clone()) != now,
                None => self.others.insert(path.clone(), now.clone()).is_some_and(|seen| seen != now),
            }
        }).collect()
    }

    /// Of the tracked files and `known`, those that moved since they were seen; all are seen as they look now.
    /// `None` until every tracked file was seen once.
    pub(crate) fn moved(&mut self, known: Vec<String>) -> Option<Vec<String>> {
        let root = &self.root;
        let tracked = self.tracked.as_mut()?;
        let mut moved: Vec<String> = on_pool(&self.pool, || {
            tracked.par_iter_mut().filter_map(|(path, seen)| {
                let now = look(root, path);
                (*seen != now).then(|| { *seen = now; path.clone() })
            }).collect()
        });
        let mut others = HashMap::new();
        for path in known {
            if held(&mut self.tracked, &path).is_some() || others.contains_key(&path) { continue; }
            let now = look(root, &path);
            if self.others.get(&path) != Some(&now) { moved.push(path.clone()); }
            others.insert(path, now);
        }
        self.others = others;
        Some(moved)
    }
}

fn held<'a>(tracked: &'a mut Option<Vec<Seen>>, path: &str) -> Option<&'a mut Option<Look>> {
    let tracked = tracked.as_mut()?;
    let at = tracked.binary_search_by(|(held, _)| held.as_str().cmp(path)).ok()?;
    Some(&mut tracked[at].1)
}

/// The paths in git's index, sorted. `None` where it cannot be read, a name is not UTF-8, or `root` is one folder of the checkout.
fn tracked(root: &Path) -> Option<Vec<String>> {
    let checkout = crate::git_store::checkout(root).filter(|checkout| checkout.prefix.is_empty())?;
    crate::git::inventory::tracked(&checkout)?.into_iter().map(|path| String::from_utf8(path).ok()).collect()
}

#[cfg(test)]
mod tests {
    use crate::git_fixture::{git, repository, write};

    #[test]
    fn a_file_written_outside_a_sparse_checkout_is_told_by_its_own_name() {
        let root = repository("seen-sparse", &[("in/a.ts", b"1\n"), ("out/b.ts", b"1\n")]);
        git(&root, &["sparse-checkout", "set", "--cone", "--sparse-index", "in"]);
        let mut seen = super::FilesSeen::new(root.clone());
        seen.all();
        assert_eq!(seen.moved(vec![]), Some(vec![]));
        write(&root, "out/b.ts", b"2\n");
        assert_eq!(seen.moved(vec![]), Some(vec!["out/b.ts".to_owned()]));
        std::fs::remove_dir_all(root).unwrap();
    }
}
