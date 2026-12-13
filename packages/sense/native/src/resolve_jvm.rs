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
//! is where Java's filename rule puts a public type. A name that is no file,
//! such as `String`, is silence, as any guess is. A Kotlin file asks for its
//! whole package, `<package>.*`, since what it calls may live in any file.
//!
//! ## A Kotlin file need not be named after its class
//!
//! `import a.b.parse` may be a top-level function in any file of `a/b/`, so
//! when the named file is not there, every Kotlin file in the package is the
//! answer. Java has the rule, so Java stops at the file. A Java file's own
//! name that is no file reaches the Kotlin files of its package the same way,
//! so a Kotlin class in a file of another name is still found from Java.
//!
//! ## Two roots may hold one name
//!
//! A test stub of a class is the same file name under another root. The import
//! lands on the copy the importer's build would compile against: a test root
//! is on its own module's test classpath only, and the module is the directory
//! a build file makes one, read from the listing. Main code never compiles
//! against a test root, so a main file's name, whole package and Kotlin
//! package are all looked up in the main roots alone.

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
    /// The source roots, with the package directories each holds a JVM file in.
    roots: SourceRoots,
    /// The root each directory of JVM files declares itself under.
    root_of: HashMap<String, String>,
    /// The directories a build file makes a module.
    modules: HashSet<String>,
    /// The roots that hold tests, read once, since every probe asks.
    tests: HashSet<String>,
}

impl Index {
    /// The roots whose directory for `package`, written below a root, holds a
    /// JVM file, in root order. Every lookup in a root asks a directory for a
    /// file, so these are the only roots worth asking.
    pub(crate) fn holding_package<'s>(&'s self, package: &str) -> impl Iterator<Item = &'s str> + 's {
        self.roots.holding_package(package)
    }

    fn tests(&self, root: &str) -> bool {
        self.tests.contains(root)
    }
}

pub(crate) fn index(world: &World) -> Index {
    let (order, root_of) = roots(world);
    let modules = world
        .below("")
        .iter()
        .filter_map(|path| MODULE_FILES.iter().find_map(|file| path.strip_suffix(file)?.strip_suffix('/')))
        .map(str::to_owned)
        .collect();
    let tests = order.iter().filter(|root| tested(&modules, root)).cloned().collect();
    let roots = SourceRoots::by_package(order, world.below("").iter().copied(), &JVM_FILES);
    Index { roots, root_of, modules, tests }
}

/// Every file a JVM import could mean: a whole package, the file of the type
/// whose members an on-demand import takes, the file the longest prefix names,
/// or, for a Kotlin name that is no file, every Kotlin file of its package.
/// An `item` is one prefix of a qualified name a body writes, asked beside the
/// others, or a type name a body uses through a package imported on demand, so
/// it lands only on the file it names exactly: a longer prefix is a member of
/// that file, and a shorter one a package.
/// Only a root whose directory for a package holds a JVM file is asked for a
/// file there, so a lookup costs the package's copies, never the world's root
/// count. A file appearing where a probe found none can change the answer, so
/// each probe that missed goes to `tried`: each prefix's file, in the roots
/// that hold that prefix's package and the importer compiles against. A
/// package directory no such root holds is not witnessed: a name asked for as
/// a type's file is witnessed as that file.
pub(crate) fn resolve(world: &World, from: &str, request: &str, item: bool, tried: &mut Vec<String>) -> Vec<String> {
    let index = world.jvm_index();
    let (_, importer_tests) = importer(index, from);
    let holding = |package: &str| compiled(index, package, importer_tests);
    if let Some(package) = request.strip_suffix(WHOLE_PACKAGE) {
        let directory = package.replace('.', "/");
        let roots: Vec<&str> = holding(&directory).collect();
        if !roots.is_empty() {
            tried.extend(roots.iter().map(|root| at(root, &directory)));
            return sources_in(world, roots.into_iter(), &directory).filter(|path| *path != from).map(str::to_owned).collect();
        }
        // `import a.B.*` and `import static a.B.*` take a package's types or a type's members, and in
        // one compilation a name is a package or a type, never both, so a
        // name no root holds as a package is asked for as the type's file.
        // Kotlin's package fallback is not taken: the name was a type's, never
        // a function's in a file of another name. A name of one segment is
        // no type's: a type in the unnamed package cannot be imported.
        let segments: Vec<&str> = package.split('.').collect();
        if segments.len() < 2 {
            return Vec::new();
        }
        return in_file(world, index, from, &segments, false, tried).unwrap_or_default();
    }
    let segments: Vec<&str> = request.split('.').collect();
    if let Some(found) = in_file(world, index, from, &segments, item, tried) {
        return found;
    }
    // Kotlin's exception: the name was never a filename. Its package is.
    if !item && segments.len() > 1 {
        let directory = segments[..segments.len() - 1].join("/");
        let kotlin: Vec<&str> = sources_in(world, holding(&directory).into_iter(), &directory).filter(|path| path.ends_with(".kt")).collect();
        if !kotlin.is_empty() {
            return kotlin.into_iter().filter(|path| *path != from).map(str::to_owned).collect();
        }
    }
    Vec::new()
}

/// The file the longest prefix of `segments` names: `a.b.C.Inner` is the file
/// `a/b/C`, or for an `item` the file the whole name names alone. A dotted name
/// never means a file in a root's own directory: a type in the unnamed package
/// cannot be imported. Each probe that missed goes to `tried`.
fn in_file(world: &World, index: &Index, from: &str, segments: &[&str], item: bool, tried: &mut Vec<String>) -> Option<Vec<String>> {
    let (own, importer_tests) = importer(index, from);
    let shallowest = if item { segments.len() } else if segments.len() > 1 { 2 } else { 1 };
    for depth in (shallowest..=segments.len()).rev() {
        let relative = segments[..depth].join("/");
        let mut copies: Vec<(&str, String)> = Vec::new();
        for root in compiled(index, &segments[..depth - 1].join("/"), importer_tests) {
            // One file per root: Java's filename rule makes the `.java` the class.
            // A miss is witnessed by its `.java` name: a witness is the directory, which a `.kt` shares.
            match JVM_FILES.iter().map(|extension| at(root, &format!("{relative}{extension}"))).find(|path| world.has(path)) {
                Some(path) if path != from => copies.push((root, path)),
                Some(_) => {}
                None => tried.push(at(root, &format!("{relative}{}", JVM_FILES[0]))),
            }
        }
        if !copies.is_empty() {
            return Some(nearest(index, own, importer_tests, copies));
        }
    }
    None
}

/// The root the importer's own directory declares itself under, and whether
/// that root holds tests.
fn importer<'s>(index: &'s Index, from: &str) -> (&'s str, bool) {
    let own = from.rfind('/').and_then(|cut| index.root_of.get(&from[..cut])).map_or("", String::as_str);
    (own, index.tests(own))
}

/// The roots holding `package` that the importer compiles against. Main code
/// never compiles against a test root, so a name only a test root holds comes
/// to it from a jar, and the answer is none, as for any name outside the
/// workspace. A test file may see another module's test root through a
/// dependency no layout shows, so it asks every root.
fn compiled<'s>(index: &'s Index, package: &str, importer_tests: bool) -> impl Iterator<Item = &'s str> + 's {
    index.holding_package(package).filter(move |root| importer_tests || !index.tests(root))
}

/// The copies of one name the importer would compile against. A build puts a
/// test root on its own module's test classpath, so a test copy is visible
/// from its own root, and from a test file of its own module; a main copy is
/// visible from everywhere. Among the visible, the copy in the importer's own
/// root comes first, then one in its own module, then a main copy before a test
/// copy. Copies nothing tells apart are all the answer, in root order. A test
/// file keeps its best copy, visible or not.
fn nearest(index: &Index, own: &str, importer_tests: bool, copies: Vec<(&str, String)>) -> Vec<String> {
    let own_module = module(&index.modules, own);
    let rank = |root: &str| {
        let same_module = own_module.is_some() && module(&index.modules, root) == own_module;
        let main = !index.tests(root);
        (main || root == own || (importer_tests && same_module), root == own, same_module, main)
    };
    let ranked: Vec<_> = copies.into_iter().map(|(root, path)| (rank(root), path)).collect();
    let best = ranked.iter().map(|(rank, _)| *rank).max();
    ranked.into_iter().filter(|(rank, _)| Some(*rank) == best).map(|(_, path)| path).collect()
}

/// The deepest directory at or above `directory` that a build file makes a
/// module. The repository's top is never one: its build file is the parent of
/// every module, and reading it as a module would make every root one module.
fn module<'d>(modules: &HashSet<String>, directory: &'d str) -> Option<&'d str> {
    // `package_owner` reads strictly above a file; a directory is its own candidate.
    if !directory.is_empty() && modules.contains(directory) {
        return Some(directory);
    }
    Some(package_owner(modules, directory)).filter(|owner| *owner != ".")
}

/// Whether a directory holds tests, read below its module, so a module named
/// `tests` is not its own test root. A module that sits in the tests of the
/// module above it, such as a project under `src/test/resources`, holds tests too.
fn tested(modules: &HashSet<String>, directory: &str) -> bool {
    let owner = module(modules, directory);
    is_test_below(owner.unwrap_or("."), &format!("{directory}/"))
        || owner.and_then(|owner| owner.rfind('/')).is_some_and(|slash| tested(modules, &directory[..slash]))
}

fn sources_in<'w, 'r>(world: &World<'w>, roots: impl Iterator<Item = &'r str>, directory: &str) -> std::vec::IntoIter<&'w str> {
    let mut sources = Vec::new();
    for root in roots {
        sources.extend(world.under(&at(root, directory)).filter(|path| is_jvm(path)));
    }
    sources.into_iter()
}

/// The types a JVM import reaches a member of: the file the `written` name
/// `landed` on is the one a proper prefix of it names, as the resolver's own
/// longest-prefix rule chose it, and each segment after that prefix but the
/// last is a type nested in the one before. So `p.Limits.Paged.MAX` on
/// `…/p/Limits.java` reaches `Limits` and `Paged`. A name that landed on the
/// file its whole name names, or on a file of its package by Kotlin's
/// fallback, reaches none.
pub(crate) fn enclosing_types<'a>(written: &'a str, landed: &str) -> Vec<&'a str> {
    let Some(stem) = JVM_FILES.iter().find_map(|extension| landed.strip_suffix(extension)) else { return Vec::new() };
    let segments: Vec<&str> = written.split('.').collect();
    let named = |count: &usize| {
        let prefix = segments[..*count].join("/");
        stem.strip_suffix(prefix.as_str()).is_some_and(|root| root.is_empty() || root.ends_with('/'))
    };
    (2..segments.len()).rev().find(named).map_or_else(Vec::new, |count| segments[count - 1..segments.len() - 1].to_vec())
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
