//! The tree itself, as the languages that resolve against it see it. Python
//! looks for a file under its source roots, Rust walks a module tree, Java and
//! Kotlin read a package's directory, and Swift takes a target's whole
//! directory. Each is a question about the paths the walk already holds, so
//! each is a lookup and never a syscall: a Python namespace package spread over
//! nineteen roots asks whether a path exists seventy-six times per specifier.
//!
//! A language's index over the tree is built at most once per world, before
//! the resolve pool asks it anything ([`World::prewarm`]): built inside the
//! pool, one thread would wait on a `OnceLock` another thread's work-stealing
//! may be running the initialiser of.

// compass: variance-authority.reach.source-scan

use std::collections::HashMap;
use std::sync::OnceLock;

use crate::order::code_unit;
use crate::read::{Read, Request};
use crate::read_any::Language;

/// What files of the tree say, read together:
/// nothing for a file that was not parsed.
pub(crate) type Parsing<'a> = &'a (dyn Fn(&[&str]) -> Vec<Option<Read>> + Sync);

/// A file's text: nothing for one that cannot be read.
pub(crate) type Texting<'a> = &'a (dyn Fn(&str) -> Option<String> + Sync);

/// What every resolver over the tree may ask about it.
pub(crate) struct World<'a> {
    known: Option<&'a HashMap<String, u32>>,
    listed: Option<&'a [String]>,
    parsing: Option<Parsing<'a>>,
    texting: Option<Texting<'a>>,
    sorted: OnceLock<Vec<&'a str>>,
    python: OnceLock<crate::source_roots::SourceRoots>,
    rust: OnceLock<crate::rust_reexports::Reexports>,
    swift: OnceLock<crate::resolve_swift::Index>,
    jvm: OnceLock<crate::resolve_jvm::Index>,
}

impl crate::repo_path::Listing for World<'_> {
    fn holds(&self, path: &str) -> bool {
        self.has(path)
    }
}

impl<'a> World<'a> {
    /// A world over Git's listing: `known` answers whether a path is held,
    /// and `listed`, when the caller has them, are the same paths in the
    /// order a sorted walk of the tree needs.
    pub(crate) fn new(known: Option<&'a HashMap<String, u32>>, listed: Option<&'a [String]>) -> Self {
        Self { known, listed, parsing: None, texting: None, sorted: OnceLock::new(), python: OnceLock::new(), rust: OnceLock::new(), swift: OnceLock::new(), jvm: OnceLock::new() }
    }

    /// The same world, able to say what its files hold. A world over a bare
    /// list of paths cannot, and a language that reads its neighbours falls
    /// back to the layout their paths alone give.
    pub(crate) fn reading(self, parsing: Parsing<'a>, texting: Texting<'a>) -> Self {
        Self { parsing: Some(parsing), texting: Some(texting), ..self }
    }

    /// What each of `paths` says, in their order.
    pub(crate) fn parsed(&self, paths: &[&str]) -> Vec<Option<Read>> {
        match self.parsing {
            Some(parsing) => parsing(paths),
            None => paths.iter().map(|_| None).collect(),
        }
    }

    /// The text of one file.
    pub(crate) fn text(&self, path: &str) -> Option<String> {
        self.texting.and_then(|texting| texting(path))
    }

    /// The module tree the crates' `mod` lines declare, and the crates by name.
    /// Built on rayon, so `prewarm` builds it before any pool resolves through it.
    pub(crate) fn rust_index(&self) -> &crate::rust_reexports::Reexports {
        self.rust.get_or_init(|| crate::rust_reexports::Reexports::of(self))
    }

    /// The targets every `Package.swift` declares, by module name.
    pub(crate) fn swift_index(&self) -> &crate::resolve_swift::Index {
        self.swift.get_or_init(|| crate::resolve_swift::Index::of(self))
    }

    /// The JVM source roots, with the package directories each holds a JVM file in.
    /// Built on rayon, so `prewarm` builds it before any pool resolves through it.
    pub(crate) fn jvm_index(&self) -> &crate::resolve_jvm::Index {
        self.jvm.get_or_init(|| crate::resolve_jvm::index(self))
    }

    /// Whether the tree holds this repository path.
    pub(crate) fn has(&self, path: &str) -> bool {
        self.known.is_some_and(|known| known.contains_key(path))
    }

    /// Every path, sorted by code unit.
    fn sorted(&self) -> &[&'a str] {
        self.sorted.get_or_init(|| {
            let mut paths: Vec<&'a str> = match self.listed {
                Some(listed) => listed.iter().map(String::as_str).collect(),
                None => self.known.map(|known| known.keys().map(String::as_str).collect()).unwrap_or_default(),
            };
            if self.listed.is_none() {
                paths.sort_unstable_by(|left, right| code_unit(left, right));
            }
            paths
        })
    }

    /// Every path at any depth below a directory, sorted: the run between the
    /// first path not less than `dir/` and the first not less than `dir0`.
    pub(crate) fn below(&self, directory: &str) -> &[&'a str] {
        let sorted = self.sorted();
        if directory.is_empty() {
            return sorted;
        }
        let (prefix, next) = (format!("{directory}/"), format!("{directory}0"));
        let from = sorted.partition_point(|path| code_unit(path, &prefix).is_lt());
        let to = sorted.partition_point(|path| code_unit(path, &next).is_lt());
        &sorted[from..to.max(from)]
    }

    /// Every path directly inside a directory, sorted.
    pub(crate) fn under(&self, directory: &str) -> impl Iterator<Item = &'a str> + '_ {
        let depth = if directory.is_empty() { 0 } else { directory.split('/').count() };
        self.below(directory).iter().copied().filter(move |path| path.split('/').count() == depth + 1)
    }

    /// The importing file as the tree spells it, where the tree admits it.
    pub(crate) fn importer<'f>(&self, file: &'f str) -> Option<&'f str> {
        crate::repo_path::admitted(file, Some(self)).then_some(file)
    }

    /// The source roots, with the top-level modules each holds.
    pub(crate) fn python_index(&self) -> &crate::source_roots::SourceRoots {
        self.python.get_or_init(|| crate::resolve_python::index(self))
    }

    /// Builds the indexes `languages` resolve through, here rather than in
    /// the resolve pool. They are independent, so they are built at once,
    /// each once: a thread waiting inside one index may take the work of
    /// another, never its own. The sorted tree they all walk is settled
    /// first, so none waits on another's initialiser.
    pub(crate) fn prewarm(&self, languages: impl IntoIterator<Item = Language>) {
        let mut wanted = [false; 4];
        for language in languages {
            match language {
                Language::Python => wanted[0] = true,
                Language::Rust => wanted[1] = true,
                Language::Swift => wanted[2] = true,
                Language::Java | Language::Kotlin => wanted[3] = true,
                _ => {}
            }
        }
        if !wanted.contains(&true) {
            return;
        }
        self.sorted();
        rayon::scope(|scope| {
            if wanted[0] {
                scope.spawn(|_| {
                    self.python_index();
                });
            }
            if wanted[1] {
                scope.spawn(|_| {
                    self.rust_index();
                });
            }
            if wanted[2] {
                scope.spawn(|_| {
                    self.swift_index();
                });
            }
            if wanted[3] {
                scope.spawn(|_| {
                    self.jvm_index();
                });
            }
        });
    }

    /// Where `request`, written in a `language` file at `file`, lands.
    /// Every file it reaches, the first of them the request's target. A resolver
    /// that knows where it looked puts those paths in `tried`, and a witness it
    /// names itself in `listed`.
    pub(crate) fn resolve(&self, language: Language, file: &str, request: &Request, tried: &mut Vec<String>, listed: &mut Vec<String>) -> Vec<String> {
        let (written, item, prefix) = (&request.value, request.item, request.prefix);
        let (Some(request), Some(from)) = (crate::specifier::request_of(written), self.importer(file)) else {
            return Vec::new();
        };
        match language {
            Language::Python => crate::resolve_python::resolve(self, from, request),
            Language::Rust => {
                let mut trail = crate::rust_modules::Trail::default();
                let landed = crate::resolve_rust::resolve(self, from, request, item, prefix, &mut trail);
                listed.extend(crate::rust_witness::keys(&trail));
                tried.extend(trail.missed);
                landed
            }
            Language::Swift => crate::resolve_swift::resolve(self, from, request),
            Language::Java | Language::Kotlin => crate::resolve_jvm::resolve(self, from, request, item, tried),
            _ => Vec::new(),
        }
    }
}

/// `world.test.ts`'s questions every language but JavaScript asks the tree.
#[cfg(test)]
mod tests {
    use std::collections::HashMap;

    use super::World;

    const PATHS: [&str; 5] = ["a/b.java", "a/b/c.java", "a/b/deep/d.java", "ab/e.java", "z.java"];

    fn asked<R>(ask: impl FnOnce(&World) -> R) -> R {
        let known: HashMap<String, u32> = PATHS.iter().map(|path| (*path).to_owned()).zip(0..).collect();
        ask(&World::new(Some(&known), None))
    }

    #[test]
    fn tells_what_is_directly_inside_a_directory_from_what_is_anywhere_below_it() {
        // A Java package is a directory, not a subtree; a Swift target is a subtree.
        asked(|world| {
            assert_eq!(world.under("a/b").collect::<Vec<_>>(), ["a/b/c.java"]);
            assert_eq!(world.below("a/b"), ["a/b/c.java", "a/b/deep/d.java"]);
        });
    }

    #[test]
    fn does_not_let_a_directory_reach_a_sibling_whose_name_it_prefixes() {
        // `ab` sorts between `a/…` entries and would fall inside a plain prefix scan of `a`.
        asked(|world| assert_eq!(world.below("a"), ["a/b.java", "a/b/c.java", "a/b/deep/d.java"]));
    }

    #[test]
    fn answers_for_the_root_as_the_whole_tree() {
        asked(|world| {
            assert_eq!(world.below(""), PATHS);
            assert_eq!(world.under("").collect::<Vec<_>>(), ["z.java"]);
        });
    }

    #[test]
    fn has_no_text_for_a_world_built_from_paths_alone() {
        asked(|world| assert_eq!(world.text("a/b.java"), None));
    }
}
