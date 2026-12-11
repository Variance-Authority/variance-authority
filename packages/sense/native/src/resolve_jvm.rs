//! Where a Java or Kotlin import lands. A package is a directory under a source
//! root, and the roots are derived once per world from the package each
//! directory's first JVM file declares, so asking is a lookup. Java and Kotlin
//! are two syntaxes over this one algorithm, and differ in one filename rule.
//!
//! ## Every import is a guess
//!
//! `import java.util.List` and `import com.ours.List` are the same statement,
//! and most imports in a real JVM file are the standard library or a
//! dependency. So every request is guessed: one that lands is an edge, one that
//! does not is silence, and a JVM file never reports an unresolved specifier.
//!
//! ## The source root is derived, not configured
//!
//! `src/main/java` is a convention, wrong for every project that does not hold
//! to it. The file says it instead: `a/b/c/Thing.java` declaring `package b.c`
//! sits under the root `a`, exact wherever the compiler's answer is.
//!
//! ## A package is implicit
//!
//! Types in the same package are visible with no import, so every file asks for
//! its own package too: over a JVM codebase the majority of the real edges.
//!
//! ## A Kotlin file need not be named after its class
//!
//! `import a.b.parse` may be a top-level function in any file of `a/b/`, so
//! when the named file is not there, every Kotlin file in the package is the
//! answer. Java has the rule, so Java stops at the file.
//!
//! ## Two roots may hold one name
//!
//! A test stub of a class is the same file name under another root. The import
//! lands on the copy the importer's build would compile against: a test root
//! is on its own module's test classpath only, and the module is the directory
//! a build file makes one, read from the listing.

// compass: variance-authority.reach.source-scan

use std::collections::HashSet;
use std::sync::LazyLock;

use rayon::prelude::*;
use regex::Regex;

use crate::order::code_unit;
use crate::path::is_test_path;
use crate::source_roots::SourceRoots;
use crate::world::World;

/// Extensions a JVM import can land on. A Kotlin file may import a Java class and back.
const JVM_FILES: [&str; 2] = [".java", ".kt"];

/// The files that make a directory a module: what Maven and Gradle build from.
const MODULE_FILES: [&str; 3] = ["pom.xml", "build.gradle", "build.gradle.kts"];

/// The suffix that makes a request name a package directory rather than a file.
const WHOLE_PACKAGE: &str = ".*";

/// A file's package line: `\w` is ASCII, and `^` follows `\r` as well as `\n`.
static PACKAGE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?mR)^[^\S\n]*package[^\S\n]+([A-Za-z0-9_.]+)").expect("a valid pattern"));

/// Every source root in the tree, shortest first, so the outermost root is
/// tried before a directory that is only a root because nothing in it said otherwise.
fn roots(world: &World) -> Vec<String> {
    let mut directories: Vec<&str> = Vec::new();
    let mut seen = HashSet::new();
    for path in world.below("") {
        if is_jvm(path) {
            let directory = path.rfind('/').map_or("", |cut| &path[..cut]);
            if seen.insert(directory) {
                directories.push(directory);
            }
        }
    }
    // Each directory's root is its own sample's to say, so they are read on
    // every core; the roots are sorted after, so no thread's order shows.
    let mut roots: Vec<String> = directories
        .into_par_iter()
        .map(|directory| {
            let sample = world.under(directory).find(|path| is_jvm(path));
            let text = sample.and_then(|sample| world.text(sample));
            let declared = text.as_deref().and_then(|text| PACKAGE.captures(text)).and_then(|found| found.get(1));
            let suffix = declared.map(|name| name.as_str().replace('.', "/"));
            match suffix {
                Some(suffix) if directory == suffix => String::new(),
                Some(suffix) if directory.ends_with(&format!("/{suffix}")) => directory[..directory.len() - suffix.len() - 1].to_owned(),
                _ => directory.to_owned(),
            }
        })
        .collect();
    roots.sort_by(|left, right| left.len().cmp(&right.len()).then_with(|| code_unit(left, right)));
    roots.dedup();
    roots
}

/// The source roots, with the top-level packages each holds.
pub(crate) fn index(world: &World) -> SourceRoots {
    SourceRoots::of(roots(world), world.below("").iter().copied(), &JVM_FILES)
}

/// Every file a JVM import could mean: a whole package, the file the longest
/// prefix names, or, for a Kotlin name that is no file, every Kotlin file of its package.
pub(crate) fn resolve(world: &World, from: &str, request: &str) -> Vec<String> {
    let roots = world.jvm_index();
    let top = request.split('.').next().unwrap_or("");
    if let Some(package) = request.strip_suffix(WHOLE_PACKAGE) {
        let directory = package.replace('.', "/");
        return sources_in(world, roots.holding(top), &directory).filter(|path| *path != from).map(str::to_owned).collect();
    }
    let segments: Vec<&str> = request.split('.').collect();
    // The longest prefix that is a file: `a.b.C.Inner` is the file `a/b/C`.
    for depth in (1..=segments.len()).rev() {
        let relative = segments[..depth].join("/");
        let mut copies: Vec<(&str, String)> = Vec::new();
        for root in roots.holding(top) {
            // One file per root: Java's filename rule makes the `.java` the class.
            let found = JVM_FILES.iter().map(|extension| at(root, &format!("{relative}{extension}"))).find(|path| world.has(path));
            if let Some(path) = found.filter(|path| path != from) {
                copies.push((root, path));
            }
        }
        if !copies.is_empty() {
            return nearest(world, &roots.order, from, copies);
        }
    }
    // Kotlin's exception: the name was never a filename. Its package is.
    if segments.len() > 1 {
        let directory = segments[..segments.len() - 1].join("/");
        let kotlin: Vec<&str> = sources_in(world, roots.holding(top), &directory).filter(|path| path.ends_with(".kt")).collect();
        if !kotlin.is_empty() {
            return kotlin.into_iter().filter(|path| *path != from).map(str::to_owned).collect();
        }
    }
    Vec::new()
}

/// The copies of one name the importer would compile against. A build puts a
/// test root on its own module's test classpath only, so a test copy is
/// visible from its own root, and from a test file of its own module; a main
/// copy is visible from everywhere. Among the visible, the copy in the
/// importer's own root comes first, then one in its own module, then a main
/// copy before a test copy. Copies nothing tells apart are all the answer, in
/// root order.
fn nearest(world: &World, order: &[String], from: &str, copies: Vec<(&str, String)>) -> Vec<String> {
    if copies.len() == 1 {
        return copies.into_iter().map(|(_, path)| path).collect();
    }
    let own = own_root(order, from);
    let own_module = module(world, own);
    let importer_tests = tested(world, own);
    let rank = |root: &str| {
        let same_module = own_module.is_some() && module(world, root) == own_module;
        let main = !tested(world, root);
        (main || root == own || (importer_tests && same_module), root == own, same_module, main)
    };
    let best = copies.iter().map(|(root, _)| rank(root)).max();
    copies.into_iter().filter(|(root, _)| Some(rank(root)) == best).map(|(_, path)| path).collect()
}

/// The deepest directory at or above `root` that a build file makes a module.
/// The repository root is never one: its build file is the parent of every
/// module, and reading it as a module would make every root one module.
fn module<'r>(world: &World, root: &'r str) -> Option<&'r str> {
    std::iter::once(root)
        .filter(|root| !root.is_empty())
        .chain(root.match_indices('/').rev().map(|(slash, _)| &root[..slash]))
        .find(|directory| MODULE_FILES.iter().any(|file| world.has(&at(directory, file))))
}

/// Whether a directory holds tests, read below its module, so a module named
/// `tests` is not its own test root. A module that sits in the tests of the
/// module above it, such as a project under `src/test/resources`, holds tests too.
fn tested(world: &World, directory: &str) -> bool {
    let owner = module(world, directory);
    let inside = match owner {
        None => directory,
        Some(owner) => directory.strip_prefix(owner).map_or(directory, |rest| rest.trim_start_matches('/')),
    };
    is_test_path(&format!("{inside}/"))
        || owner.and_then(|owner| owner.rfind('/')).is_some_and(|slash| tested(world, &directory[..slash]))
}

/// The longest root above `from`, found by the order [`roots`] sorts in.
fn own_root<'o>(order: &'o [String], from: &str) -> &'o str {
    from.match_indices('/')
        .rev()
        .map(|(slash, _)| &from[..slash])
        .chain(std::iter::once(""))
        .find_map(|directory| {
            order.binary_search_by(|root| root.len().cmp(&directory.len()).then_with(|| code_unit(root, directory))).ok()
        })
        .map_or("", |found| order[found].as_str())
}

fn sources_in<'w, 'r>(world: &World<'w>, roots: impl Iterator<Item = &'r str>, directory: &str) -> std::vec::IntoIter<&'w str> {
    let mut sources = Vec::new();
    for root in roots {
        sources.extend(world.under(&at(root, directory)).filter(|path| is_jvm(path)));
    }
    sources.into_iter()
}

fn is_jvm(path: &str) -> bool {
    JVM_FILES.iter().any(|end| path.ends_with(end))
}

fn at(root: &str, rest: &str) -> String {
    if root.is_empty() { rest.to_owned() } else { format!("{root}/{rest}") }
}

#[cfg(test)]
#[path = "resolve_jvm_tests.rs"]
mod tests;
