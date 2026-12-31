//! Where a Rust path lands. A `mod` line declares a file, a `use` or a path in
//! code walks the module tree those lines build, segment by segment, and the
//! file the walk stands in is the answer. The tree is read once per world, off
//! every `.rs` file's parse, so asking is a lookup. The reader
//! ([`rust.rs`](../read/src/languages/rust.rs)) is held to the argument here.
//!
//! There is no specifier that names a path. There is a *module tree*, declared
//! statement by statement, and a set of paths that follow from it.
//!
//! ## Two statements, two certainties
//!
//! `mod order;` is a declaration: a module named `order` exists as a file, and
//! if the file is missing the crate does not compile. So it is written fact, and
//! a `mod` that lands nowhere is a **hole**, as a broken relative import is in
//! every other language here.
//!
//! `use crate::read::harvest::Harvest;` is not. It names an *item*, and which
//! prefix is the module is a fact about the disk: `Harvest` may be a type in
//! `read/harvest.rs`, or `harvest` the type and `read.rs` the module. So every
//! `use` is guessed, and the walk follows the module tree until a segment is no
//! module: the file it stands in declares the item. A `use` that finds nothing
//! is an external crate — the common case — and silence is the honest answer.
//!
//! A path in a type or an expression, `crate::graph::Limits` or
//! `super::reach()`, is read the same way with one more doubt:
//! `crate::map::JourneyMap::new()` may be a function of the type as well as of
//! a module. So every prefix is asked as an item, and one leaving a single
//! segment past the modules lands where the file the walk stands in has that
//! item (`rust_reexports.rs`), or re-exports any. A whole path that is modules
//! to its end, `crate::shapes::inner`, lands on the file holding the last one:
//! the item is there, and its own imports lead on. A `use` of it may take the
//! module alone, and lands there too only where that file has the item.
//! `tiny::twice!(2)` is asked as a `use`, since `#[macro_export]` names a macro
//! its root does not declare. A single name is not asked: which item it means
//! is scope, and the `use` that brought it in is counted.
//!
//! `tiny::a::a(1)` starts at the crate `tiny`, and lands when a manifest of the
//! tree names it. `std::mem::take(x)` and `Vec::new()` are asked the same way,
//! and land nowhere: no crate here has their first name.
//!
//! The split keeps the two from poisoning each other: an inline `mod tests { … }`
//! declares no file, and a written-certain `use super::*` in one would be
//! reported as a missing file.
//!
//! ## `#[path]` names a file directly
//!
//! At the top of a file it is relative to the file's directory, and is emitted
//! as written. Inside an inline module it starts at that module's directory, so
//! the reader emits the module first, `self::inline/other.rs`, and the
//! directory is decided here, where `lib.rs`, `main.rs`, `mod.rs` and a file a
//! `#[path]` loads are known to own theirs. A module path is `::`-joined
//! identifiers, so anything carrying `.` or `/` is a filename. A file a
//! `#[path]` loads keeps its children beside it, as a `mod.rs` does, which is
//! why `super` is read from the `mod` lines and never from where a file sits.
//!
//! ## What is unknown
//!
//! A parse error **where an import could have been** — the top level and the
//! body of an inline `mod` — and a missing grammar. An `ERROR` node inside a
//! function body hides no import, so it costs nothing. `include!`, and a path
//! a macro puts together from its variables or from `$crate`, are invisible,
//! which is why the answer is a floor.

// compass: variance-authority.reach.source-scan

use crate::rust_modules::{spelled_file, spelled_path, walk, Trail, Walk};
use crate::world::World;

/// Where `request`, asked from `from`, lands: never `from`, and one file unless
/// its last segment names both a module and an item beside it. With `item`, the
/// whole path is the item and never a module, so where it ends in a module's
/// name it lands on the module above, whose item it is. A `prefix` is what a
/// longer path passes through: a module or a type, never that item. Every file
/// whose lines the answer stands on goes in `trail`, and the crate it names.
pub(crate) fn resolve(world: &World, from: &str, request: &str, item: bool, prefix: bool, trail: &mut Trail) -> Vec<String> {
    let reexports = world.rust_index();
    let modules = &reexports.modules;
    if spelled_path(request) {
        trail.files.push(from.to_owned());
        let Some(at) = spelled_file(from, request, &modules.spelled).filter(|at| at != from) else { return Vec::new() };
        if world.has(&at) {
            return vec![at];
        }
        trail.missed = Some(at);
        return Vec::new();
    }
    let Some(Walk { place, holder, left, last }) = walk(world, modules, from, request, trail) else { return Vec::new() };
    let (mut beside, mut first) = (None, false);
    if left == 0 && !prefix {
        // `tiny::add(1)` calls no module, so the function is there, read or not.
        // `use tiny::add` may take the module alone, so it asks.
        beside = holder.filter(|holder| item || reexports.gives_item(holder, last, trail));
        first = beside.as_ref().is_some_and(|holder| reexports.declares_item(holder, last));
    }
    let mut landed = Vec::new();
    // One segment past the modules is an item of the last of them, but one a
    // private `use` or a macro brings is not read.
    if !item || (left == 1 && reexports.has_item(&place, last)) {
        landed.push(place.file);
    }
    // A question about the name is answered from the first file, so the holder
    // comes first only where the item is written in it.
    if let Some(holder) = beside {
        landed.insert(if first { 0 } else { landed.len() }, holder.file);
    }
    landed.retain(|file| file != from);
    landed.dedup();
    landed
}

#[cfg(test)]
#[path = "resolve_rust_tests.rs"]
mod tests;
