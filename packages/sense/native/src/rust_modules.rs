//! The module tree a repository's `mod` lines build, and a path followed down
//! it. [`crate::resolve_rust`] carries the argument; what a module has besides
//! its modules is [`crate::rust_reexports`]'s.

// compass: variance-authority.reach.source-scan

use std::collections::{HashMap, HashSet};
use std::sync::LazyLock;

use rayon::prelude::*;
use regex::Regex;

use crate::harvest::SourceSymbol;
use crate::tree::basename;
use crate::world::World;

/// What a crate's source sits under, by universal convention and by Cargo.
const SOURCE: &str = "src";

/// The files that are a module without naming one: a crate root, or a directory's own.
const ROOT_FILES: [&str; 3] = ["lib.rs", "main.rs", "mod.rs"];

/// The files a crate's own `src` starts at.
const ROOTS: [&str; 2] = ["lib.rs", "main.rs"];

/// The files the module tree and its crates are read from: every `.rs` file and
/// every Cargo manifest, each in path order.
pub(crate) struct Sources<'a> {
    pub files: Vec<&'a str>,
    pub manifests: Vec<&'a str>,
}

pub(crate) fn sources<'a>(world: &World<'a>) -> Sources<'a> {
    let below = |kept: fn(&str) -> bool| world.below("").par_iter().copied().filter(|path| kept(path)).collect();
    Sources { files: below(|path| path.ends_with(".rs")), manifests: below(|path| basename(path) == "Cargo.toml") }
}

/// What a path was answered from: the files it went through, the crate it
/// named, found or not, and a `#[path]` target the tree does not hold.
#[derive(Default)]
pub(crate) struct Trail {
    pub files: Vec<String>,
    pub crates: Vec<String>,
    pub missed: Option<String>,
}

/// The name a `mod` line takes its file whole under: `NAMESPACE_NAME` in `read.ts`.
const NAMESPACE_NAME: &str = "*";

/// A module: the file it is written in, and the inline modules it sits inside there.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub(crate) struct Place {
    pub(crate) file: String,
    pub(crate) inline: Vec<String>,
}

impl Place {
    fn file(file: &str) -> Self {
        Self { file: file.to_owned(), inline: Vec::new() }
    }
}

/// A file's top-level names: those it declares as an item, those it declares
/// as an inline `mod`, and each a `pub use` gives it, none for a `*`, with the path it is taken from.
#[derive(Debug)]
pub(crate) struct Items {
    pub(crate) declared: HashSet<String>,
    pub(crate) inline: HashSet<String>,
    pub(crate) passed: Vec<(Option<String>, String)>,
}

/// `ModuleTree` and `Crates` in `rust.ts`: which module declares each file,
/// the files each declares keyed by the path from it, the files a `#[path]`
/// loads, each read file's top-level items, and each crate's directory by the
/// name a `use` spells it.
#[derive(Debug, Default)]
pub(crate) struct Index {
    pub(crate) parent: HashMap<String, Place>,
    pub(crate) children: HashMap<String, HashMap<String, String>>,
    pub(crate) spelled: HashSet<String>,
    pub(crate) items: HashMap<String, Items>,
    pub(crate) crates: HashMap<String, String>,
}

impl Index {
    /// The tree `world`'s `.rs` files declare, read together, and its crates.
    /// What one file says is its own, so the files are taken on every core and
    /// folded in path order, and the crates are read beside the tree: the
    /// index is the one a single thread reading in path order builds.
    pub(crate) fn of(world: &World) -> Self {
        let sources = sources(world);
        let (mut index, crates) = rayon::join(|| Self::tree(world, &sources.files), || crates(world, &sources.manifests));
        index.crates = crates;
        index
    }

    /// The file the crate `name` starts at, where the tree holds one.
    pub(crate) fn crate_root(&self, world: &World, name: &str) -> Option<String> {
        root_under(world, self.crates.get(name)?)
    }

    /// The module tree alone.
    fn tree(world: &World, rust: &[&str]) -> Self {
        let mut index = Self::default();
        let own: Vec<Option<Own>> = world.parsed(rust).into_par_iter().map(|read| read.map(own)).collect();
        let mut declared: Vec<(&str, String, String)> = Vec::new();
        for (file, own) in rust.iter().zip(own) {
            let Some(own) = own else { continue };
            index.children.insert((*file).to_owned(), HashMap::new());
            declared.extend(own.declared.into_iter().map(|(value, local)| (*file, value, local)));
            if let Some(items) = own.items {
                index.items.insert((*file).to_owned(), items);
            }
        }

        // Spelled first: they say which files keep their children beside them.
        // A top-level one is placed before one inside an inline module, whose
        // directory depends on whether its own file is one of them.
        let spelled = declared.iter().filter(|(_, value, _)| spelled_path(value));
        let (top, nested): (Vec<_>, Vec<_>) = spelled.partition(|(_, value, _)| !inline_spelled(value));
        for (file, value, name) in top.into_iter().chain(nested) {
            let Some(child) = spelled_file(file, value, &index.spelled).filter(|child| world.has(child)) else { continue };
            index.spelled.insert(child.clone());
            let inline = inline_of(value);
            let key = inline.iter().map(String::as_str).chain([name.as_str()]).collect::<Vec<_>>().join("::");
            index.place(file, key, child, inline);
        }
        for (file, value, _) in &declared {
            if spelled_path(value) {
                continue;
            }
            let path: Vec<String> = value.split("::").skip(1).map(str::to_owned).collect();
            let Some((name, inline)) = path.split_last() else { continue };
            if let Some(child) = declared_file(world, file, inline, name, &index.spelled) {
                index.place(file, path.join("::"), child, inline.to_vec());
            }
        }
        index
    }

    /// Whether `file` has a module `name` at its top level, in a file of its own or inline.
    pub(crate) fn declares_module(&self, file: &str, name: &str) -> bool {
        self.children.get(file).is_some_and(|children| children.contains_key(name))
            || self.items.get(file).is_some_and(|items| items.inline.contains(name))
    }

    fn place(&mut self, file: &str, key: String, child: String, inline: Vec<String>) {
        if child == file {
            return;
        }
        self.parent.insert(child.clone(), Place { file: file.to_owned(), inline });
        if let Some(children) = self.children.get_mut(file) {
            children.insert(key, child);
        }
    }
}

/// What one `.rs` file says about the tree: each `mod` line, as written and
/// by the name it binds, and its top-level items when its symbols were read.
struct Own {
    declared: Vec<(String, String)>,
    items: Option<Items>,
}

fn own(read: crate::read::Read) -> Own {
    let passed = read.exports.into_iter().filter_map(|export| Some((export.exported, export.from?))).collect();
    let mut files = HashSet::new();
    let mut declared = Vec::new();
    for request in read.requests {
        // A `mod` line: written, and the file taken whole under its name.
        let Some(binding) = request.bindings.first() else { continue };
        if request.guessed || binding.imported != NAMESPACE_NAME {
            continue;
        }
        let local = binding.local.clone();
        if request.value == format!("self::{local}") || (spelled_path(&request.value) && !inline_spelled(&request.value)) {
            files.insert(local.clone());
        }
        declared.push((request.value, local));
    }
    let items = read.harvested.then(|| top_level_items(&read.symbols, &files, passed));
    Own { declared, items }
}

/// Where the modules of a path end: the module the walk stands in, the one it
/// stepped out of to get there, the segments left past it, and the path's last.
pub(crate) struct Walk<'a> {
    pub(crate) place: Place,
    pub(crate) holder: Option<Place>,
    pub(crate) left: usize,
    pub(crate) last: &'a str,
}

/// `request`, a module path written in `from`, followed down the tree while a
/// segment is a module; nothing for a path that starts outside the tree. Every
/// file the walk stood in and the crate it named go in `trail`, whatever it ends in.
pub(crate) fn walk<'a>(world: &World, modules: &Index, from: &str, request: &'a str, trail: &mut Trail) -> Option<Walk<'a>> {
    trail.files.push(from.to_owned());
    let written: Vec<&str> = request.split("::").filter(|segment| !segment.is_empty()).collect();
    let first = written.first()?;

    let (at, rest) = match *first {
        "crate" => (Some(Place::file(&root_of(from, world, modules, trail))), &written[1..]),
        "self" => (Some(Place::file(from)), &written[1..]),
        "super" => {
            let mut at = Some(Place::file(from));
            let mut climbed = 0;
            while written.get(climbed) == Some(&"super") {
                let Some(place) = at else { break };
                at = if place.inline.is_empty() {
                    parent_of(&place.file, world, modules)
                } else {
                    Some(Place { inline: place.inline[..place.inline.len() - 1].to_vec(), file: place.file })
                };
                trail.files.extend(at.iter().map(|place| place.file.clone()));
                climbed += 1;
            }
            (at, &written[climbed..])
        }
        // A crate name. The crate's own name reaches its own files too: Rust
        // allows `use my_crate::x` from inside `my_crate`.
        name => {
            trail.crates.push(name.to_owned());
            (modules.crate_root(world, name).map(|root| Place::file(&root)), &written[1..])
        }
    };
    let mut place = at?;
    trail.files.push(place.file.clone());
    let mut holder = None;

    // Down the tree while a segment is a module: a file one declares, or an
    // inline module a file is declared in. The first that is neither is the
    // item, and the file the walk stands in declares it.
    let mut walked = 0;
    for segment in rest {
        let next = if let Some(child) = child_of(&place, segment, world, modules) {
            trail.files.push(child.clone());
            Place::file(&child)
        } else if holds_inline(&place, segment, world, modules) {
            let mut inside = place.clone();
            inside.inline.push((*segment).to_owned());
            inside
        } else {
            break;
        };
        holder = Some(std::mem::replace(&mut place, next));
        walked += 1;
    }
    Some(Walk { place, holder, left: rest.len() - walked, last: written.last()? })
}

/// What a file declares at its top level; `files` are the names its `mod name;`
/// lines take, and `passed` the names its `pub use` lines give it.
pub(crate) fn top_level_items(symbols: &[SourceSymbol], files: &HashSet<String>, passed: Vec<(Option<String>, String)>) -> Items {
    // An item inside an inline module is named on its path, `tests::fixture`,
    // and is the module's, not the file's.
    let top = || symbols.iter().filter(|symbol| !symbol.name.contains("::"));
    Items {
        declared: top().filter(|symbol| symbol.kind != "module").map(|symbol| symbol.name.clone()).collect(),
        // A `mod` that is no `mod name;` line is written inline.
        inline: top().filter(|symbol| symbol.kind == "module" && !files.contains(&symbol.name)).map(|symbol| symbol.name.clone()).collect(),
        passed,
    }
}

/// Whether a request names a file: a module path is `::`-joined identifiers.
pub(crate) fn spelled_path(request: &str) -> bool {
    request.contains('/') || request.contains('.')
}

/// Whether the reader wrote a `#[path]` after the inline modules it sits inside, `self::a::b/other.rs`.
fn inline_spelled(request: &str) -> bool {
    request.starts_with("self::") && request.contains('/')
}

/// The inline modules a `#[path]` sits inside, `a::b` of `self::a::b/other.rs`; none at the top of a file.
fn inline_of(request: &str) -> Vec<String> {
    if !inline_spelled(request) {
        return Vec::new();
    }
    let slash = request.find('/').unwrap_or(request.len());
    request["self::".len()..slash].split("::").map(str::to_owned).collect()
}

/// The file a `#[path]` in `file` names: beside the file at its top level, and
/// under the directory it keeps its children in, one more per inline module, inside one.
pub(crate) fn spelled_file(file: &str, request: &str, spelled: &HashSet<String>) -> Option<String> {
    if !inline_spelled(request) {
        return normalize(&format!("{}/{request}", directory_of(file)));
    }
    let slash = request.find('/').unwrap_or(request.len());
    let mut parts = vec![child_directories(file, spelled).swap_remove(0)];
    parts.extend(inline_of(request));
    parts.push(request[slash + 1..].to_owned());
    normalize(&parts.join("/"))
}

/// The file `mod name;` inside `inline` of `file` declares, as Cargo lays one out.
fn declared_file(world: &World, file: &str, inline: &[String], name: &str, spelled: &HashSet<String>) -> Option<String> {
    child_directories(file, spelled).into_iter().find_map(|directory| {
        let at = std::iter::once(directory).chain(inline.iter().cloned()).collect::<Vec<_>>().join("/");
        [format!("{at}/{name}.rs"), format!("{at}/{name}/mod.rs")]
            .iter()
            .filter_map(|path| normalize(path))
            .find(|path| world.has(path))
    })
}

/// Where a file's child modules can live: beside a crate or directory root
/// and a file a `#[path]` loads; in its own directory, or beside it, for any other.
fn child_directories(file: &str, spelled: &HashSet<String>) -> Vec<String> {
    let beside = directory_of(file).to_owned();
    if ROOT_FILES.contains(&basename(file)) || spelled.contains(file) {
        return vec![beside];
    }
    vec![module_directory(file), beside]
}

fn child_of(at: &Place, segment: &str, world: &World, modules: &Index) -> Option<String> {
    if let Some(declared) = modules.children.get(&at.file) {
        return declared.get(&joined(&at.inline, &[segment], "::")).cloned();
    }
    declared_file(world, &at.file, &at.inline, segment, &modules.spelled).filter(|child| *child != at.file)
}

/// Whether `segment` is an inline module in `at`'s file: one it declares at its top level, or one a file is declared inside.
fn holds_inline(at: &Place, segment: &str, world: &World, modules: &Index) -> bool {
    if at.inline.is_empty() && modules.items.get(&at.file).is_some_and(|items| items.inline.contains(segment)) {
        return true;
    }
    if let Some(declared) = modules.children.get(&at.file) {
        let key = joined(&at.inline, &[segment, ""], "::");
        return declared.keys().any(|name| name.starts_with(&key));
    }
    child_directories(&at.file, &modules.spelled)
        .iter()
        .any(|directory| !world.below(&joined(&[directory.clone()], &[&joined(&at.inline, &[segment], "/")], "/")).is_empty())
}

/// The module that declares a file: the one its `mod` line is in, or the parent Cargo's layout puts it under.
pub(crate) fn parent_of(file: &str, world: &World, modules: &Index) -> Option<Place> {
    if let Some(declared) = modules.parent.get(file) {
        return Some(declared.clone());
    }
    let name = basename(file);
    if name == "lib.rs" || name == "main.rs" {
        return None;
    }
    // `a/b/mod.rs` is the module `a/b`, and `a/b.rs` is too: its parent is `a`'s own file.
    let module = if name == "mod.rs" { directory_of(file).to_owned() } else { module_directory(file) };
    let up = directory_of(&module);
    let roots = ROOT_FILES.iter().map(|root| if up.is_empty() { (*root).to_owned() } else { format!("{up}/{root}") });
    let beside = (!up.is_empty()).then(|| format!("{up}.rs"));
    let found = roots.chain(beside).find(|path| path != file && world.has(path))?;
    // A parent whose `mod` lines were read and do not name this file is not its parent.
    (!modules.children.contains_key(&found)).then(|| Place::file(&found))
}

/// The crate root a file's `crate` names: the top of the chain of modules that declare it, each put in `trail`.
fn root_of(file: &str, world: &World, modules: &Index, trail: &mut Trail) -> String {
    let mut seen = HashSet::from([file.to_owned()]);
    let mut at = file.to_owned();
    while let Some(up) = parent_of(&at, world, modules).filter(|up| !seen.contains(&up.file)) {
        at = up.file;
        seen.insert(at.clone());
        trail.files.push(at.clone());
    }
    at
}

fn directory_of(file: &str) -> &str {
    file.rfind('/').map_or("", |cut| &file[..cut])
}

/// The directory a file's child modules live in: a root file's own, any other's named after it.
fn module_directory(file: &str) -> String {
    let (directory, name) = (directory_of(file), basename(file));
    if ROOT_FILES.contains(&name) {
        return directory.to_owned();
    }
    let stem = name.strip_suffix(".rs").unwrap_or(name);
    if directory.is_empty() { stem.to_owned() } else { format!("{directory}/{stem}") }
}

fn joined(head: &[String], tail: &[&str], by: &str) -> String {
    head.iter().map(String::as_str).chain(tail.iter().copied()).collect::<Vec<_>>().join(by)
}

/// A path with `..` and `.` taken out, or nothing when it climbs above the root.
fn normalize(path: &str) -> Option<String> {
    let mut parts: Vec<&str> = Vec::new();
    for part in path.split('/') {
        match part {
            "" | "." => {}
            ".." => {
                parts.pop()?;
            }
            _ => parts.push(part),
        }
    }
    Some(parts.join("/"))
}

/// The file a crate in `directory` starts at, where the tree holds one.
pub(crate) fn root_under(world: &World, directory: &str) -> Option<String> {
    let source = if directory.is_empty() { SOURCE.to_owned() } else { format!("{directory}/{SOURCE}") };
    ROOTS.iter().map(|root| format!("{source}/{root}")).find(|path| world.has(path))
}

/// Every Cargo manifest's directory, by the crate name a `use` spells: the
/// `[package]` name when the manifest can be read, its directory's otherwise,
/// a hyphen an underscore either way.
pub(crate) fn crates(world: &World, manifests: &[&str]) -> HashMap<String, String> {
    let named: Vec<(String, &str)> = manifests
        .par_iter()
        .map(|path| {
            let directory = &path[..path.len().saturating_sub("/Cargo.toml".len())];
            let text = world.text(path);
            (text.as_deref().and_then(manifest_name).unwrap_or_else(|| basename(directory)).replace('-', "_"), directory)
        })
        .collect();
    // In path order, so a name two manifests give goes to the later one.
    let mut by_name = HashMap::new();
    for (name, directory) in named {
        if !name.is_empty() {
            by_name.insert(name, directory.to_owned());
        }
    }
    by_name
}

static PACKAGE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?m)^\s*\[package\]\s*$").expect("a valid pattern"));
static TABLE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?m)^\s*\[").expect("a valid pattern"));
static NAME: LazyLock<Regex> = LazyLock::new(|| Regex::new(r#"(?m)^\s*name\s*=\s*["']([^"']+)["']"#).expect("a valid pattern"));

/// The `name` of a manifest's `[package]` table; a `[workspace]` has none, and
/// one under `[dependencies]` or `[[bin]]` is not this crate's.
pub(crate) fn manifest_name(text: &str) -> Option<&str> {
    let table = PACKAGE.find(text)?;
    let after = &text[table.end()..];
    let body = TABLE.find(after).map_or(after, |next| &after[..next.start()]);
    NAME.captures(body).and_then(|found| found.get(1)).map(|name| name.as_str())
}
