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
//! Types in the same package are visible with no import. A Java file asks for
//! each name its body uses where a type can stand, as `<package>.<Name>`, and
//! the name lands as an import of it would: on the file named after it, which
//! is where Java's filename rule puts a public type, or on a Kotlin file that
//! declares it. A name that is neither, such as `String`, is silence, as any
//! guess is. A Kotlin file asks for its whole package, `<package>.*`, since
//! what it calls may live in any file.
//!
//! ## A Kotlin file need not be named after its class
//!
//! `import a.b.parse` may be a top-level function in any file of `a/b/`, so
//! when the named file is not there, every Kotlin file in the package is the
//! answer for a Kotlin importer. A Java importer cannot name a top-level
//! function, which Java sees as a member of a class named after its file, so
//! its name lands only on the Kotlin files whose top-level types declare it,
//! or whose file class it is: `HelpersKt` for `helpers.kt`. A
//! Kotlin file whose declarations are unknown, because it could not be parsed,
//! may declare any name, so it stays in the answer.
//!
//! ## Two roots may hold one name
//!
//! A test stub of a class is the same file name under another root. The import
//! lands on the copy the importer's build would compile against: a test root
//! is on its own module's test classpath only, and the module is the directory
//! a build file makes one, read from the listing.

// compass: variance-authority.reach.source-scan

use std::collections::{HashMap, HashSet};
use std::sync::LazyLock;

use rayon::prelude::*;
use regex::Regex;

use crate::order::code_unit;
use crate::path::{is_test_below, package_owner};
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
fn roots(world: &World) -> (Vec<String>, HashMap<String, String>) {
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
    let rooted: Vec<(&str, String)> = directories
        .into_par_iter()
        .map(|directory| {
            let sample = world.under(directory).find(|path| is_jvm(path));
            let text = sample.and_then(|sample| world.text(sample));
            let declared = text.as_deref().and_then(|text| PACKAGE.captures(text)).and_then(|found| found.get(1));
            let suffix = declared.map(|name| name.as_str().replace('.', "/"));
            let root = match suffix {
                Some(suffix) if directory == suffix => String::new(),
                Some(suffix) if directory.ends_with(&format!("/{suffix}")) => directory[..directory.len() - suffix.len() - 1].to_owned(),
                _ => directory.to_owned(),
            };
            (directory, root)
        })
        .collect();
    let mut roots: Vec<String> = rooted.iter().map(|(_, root)| root.clone()).collect();
    roots.sort_by(|left, right| left.len().cmp(&right.len()).then_with(|| code_unit(left, right)));
    roots.dedup();
    (roots, rooted.into_iter().map(|(directory, root)| (directory.to_owned(), root)).collect())
}

/// What a world's JVM imports are resolved against, derived once.
pub(crate) struct Index {
    /// The source roots, with the top-level packages each holds.
    roots: SourceRoots,
    /// The root each directory of JVM files declares itself under.
    root_of: HashMap<String, String>,
    /// The directories a build file makes a module.
    modules: HashSet<String>,
    /// The top-level types each Kotlin file declares, by path; a file whose
    /// declarations are unknown has no entry.
    kotlin_types: HashMap<String, HashSet<String>>,
}

/// The declaration kinds a Java file can name from Kotlin. A top-level
/// function or property is a member of the file's class to Java, which
/// [`file_class`] names, and a `typealias` is not seen at all.
const KOTLIN_TYPES: [&str; 4] = ["class", "interface", "enum", "object"];

pub(crate) fn index(world: &World) -> Index {
    let (order, root_of) = roots(world);
    let modules = world
        .below("")
        .iter()
        .filter_map(|path| MODULE_FILES.iter().find_map(|file| path.strip_suffix(file)?.strip_suffix('/')))
        .map(str::to_owned)
        .collect();
    let kotlin: Vec<&str> = world.below("").par_iter().copied().filter(|path| path.ends_with(".kt")).collect();
    let kotlin_types = kotlin
        .iter()
        .zip(world.parsed(&kotlin))
        .filter_map(|(path, read)| {
            let read = read.filter(|read| read.harvested)?;
            let types = read.symbols.iter().filter(|symbol| KOTLIN_TYPES.contains(&symbol.kind)).map(|symbol| symbol.name.clone());
            Some(((*path).to_owned(), types.chain(file_class(path)).collect()))
        })
        .collect();
    Index { roots: SourceRoots::of(order, world.below("").iter().copied(), &JVM_FILES), root_of, modules, kotlin_types }
}

/// The class Kotlin compiles a file's top-level functions and properties into,
/// as Java names it: `helpers.kt` is `HelpersKt`. A `@file:JvmName` renames it,
/// and is not read.
fn file_class(path: &str) -> Option<String> {
    let stem = path.rsplit('/').next()?.strip_suffix(".kt")?;
    let mut letters = stem.chars();
    let first = letters.next()?;
    Some(format!("{}{}Kt", first.to_uppercase(), letters.as_str()))
}

/// Every file a JVM import could mean: a whole package, the file the longest
/// prefix names, or, for a name that is no file, the Kotlin files of its
/// package: every one for a Kotlin importer, those declaring the name for Java.
pub(crate) fn resolve(world: &World, from: &str, request: &str) -> Vec<String> {
    let index = world.jvm_index();
    let roots = &index.roots;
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
            return nearest(index, from, copies);
        }
    }
    // Kotlin's exception: the name was never a filename. Its package is.
    if segments.len() > 1 {
        let directory = segments[..segments.len() - 1].join("/");
        let name = segments[segments.len() - 1];
        let declares = |path: &&str| !from.ends_with(".java") || index.kotlin_types.get(*path).is_none_or(|types| types.contains(name));
        let kotlin: Vec<&str> = sources_in(world, roots.holding(top), &directory).filter(|path| path.ends_with(".kt")).filter(declares).collect();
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
fn nearest(index: &Index, from: &str, copies: Vec<(&str, String)>) -> Vec<String> {
    if copies.len() == 1 {
        return copies.into_iter().map(|(_, path)| path).collect();
    }
    let own = from.rfind('/').and_then(|cut| index.root_of.get(&from[..cut])).map_or("", String::as_str);
    let own_module = module(index, own);
    let importer_tests = tested(index, own);
    let rank = |root: &str| {
        let same_module = own_module.is_some() && module(index, root) == own_module;
        let main = !tested(index, root);
        (main || root == own || (importer_tests && same_module), root == own, same_module, main)
    };
    let best = copies.iter().map(|(root, _)| rank(root)).max();
    copies.into_iter().filter(|(root, _)| Some(rank(root)) == best).map(|(_, path)| path).collect()
}

/// The deepest directory at or above `directory` that a build file makes a
/// module. The repository's top is never one: its build file is the parent of
/// every module, and reading it as a module would make every root one module.
fn module<'d>(index: &Index, directory: &'d str) -> Option<&'d str> {
    // `package_owner` reads strictly above a file; a directory is its own candidate.
    if !directory.is_empty() && index.modules.contains(directory) {
        return Some(directory);
    }
    Some(package_owner(&index.modules, directory)).filter(|owner| *owner != ".")
}

/// Whether a directory holds tests, read below its module, so a module named
/// `tests` is not its own test root. A module that sits in the tests of the
/// module above it, such as a project under `src/test/resources`, holds tests too.
fn tested(index: &Index, directory: &str) -> bool {
    let owner = module(index, directory);
    is_test_below(owner.unwrap_or("."), &format!("{directory}/"))
        || owner.and_then(|owner| owner.rfind('/')).is_some_and(|slash| tested(index, &directory[..slash]))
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
