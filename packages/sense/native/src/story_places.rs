//! A story row's regions as a reader names them: each region's kind, name, structure and lines, its coordinate
//! (`src/price.js#lineTotal/if#0/else`), and the declaration it is drawn by. A module's path is shown from the checkout's
//! root where it is inside one. Every reading that walks a story's visits names them here.

// compass: variance-authority.reach.story

use std::rc::Rc;

use rustc_hash::FxHashMap;

use crate::record_layout::LAYOUT;
use crate::story_regions::{Module, Regions};

/// A region as the record holds it, by ordinal.
#[derive(Clone, Debug)]
pub(crate) struct Region {
    pub kind: Rc<str>,
    pub name: Rc<str>,
    /// The structure inside the declaration: `entry` or `module` on the declaration's own region.
    pub path: Rc<str>,
    /// The lines it spans, where the record holds them.
    pub lines: Option<(u32, u32)>,
}

impl Region {
    /// Whether it is its declaration's own region.
    pub fn own(&self) -> bool {
        &*self.path == "entry" || &*self.path == "module"
    }
}

/// A declaration a route goes through: a function, a handler, or a module's top level (`name` empty).
#[derive(Debug, PartialEq)]
pub(crate) struct Place {
    pub file: Rc<str>,
    pub name: Rc<str>,
    pub kind: Rc<str>,
    /// The coordinate of the region it is drawn by; the file alone where the record does not hold its regions.
    pub at: Rc<str>,
    pub lines: Option<(u32, u32)>,
}

/// A module's regions placed, by ordinal: the declaration each belongs to, and its coordinate.
pub(crate) struct Placed {
    pub places: Vec<Rc<Place>>,
    pub at: Vec<Rc<str>>,
}

/// A module's regions by ordinal, as the record beside a story holds them.
pub(crate) fn regions_of(regions: &Regions, module: &Module) -> Vec<Region> {
    let (coverage, text) = (regions.coverage.unwrap(), regions.text.unwrap());
    let mut interned: FxHashMap<&'_ str, Rc<str>> = FxHashMap::default();
    let mut intern = |value| -> Rc<str> { interned.entry(value).or_insert_with(|| Rc::from(value)).clone() };
    let kinds: Vec<Rc<str>> = LAYOUT.coverage.block_kinds.iter().map(|kind| Rc::from(kind.as_str())).collect();
    module
        .block
        .iter()
        .map(|block| {
            let block = *block as usize;
            let start = coverage.block_start[block];
            Region {
                kind: kinds[coverage.block_kind[block] as usize].clone(),
                name: intern(text.at(coverage.block_name[block])),
                path: intern(text.at(coverage.block_path[block])),
                lines: (start != LAYOUT.coverage.no_line).then(|| (start, coverage.block_end[block])),
            }
        })
        .collect()
}

/// Each region's coordinate, in order. A region belongs to the last `entry` of its name at or before it, and each
/// segment of a name is numbered among its namesakes under the same numbered parent: `handle~2/inner`.
pub(crate) fn coordinates_of(file: &str, regions: &[Region]) -> Vec<Rc<str>> {
    let mut declared: FxHashMap<String, u32> = FxHashMap::default();
    let mut current: FxHashMap<Rc<str>, String> = FxHashMap::default();
    fn numbered(current: &FxHashMap<Rc<str>, String>, name: &str) -> String {
        if let Some(known) = current.get(name) {
            return known.clone();
        }
        match name.rfind('/') {
            None => name.to_owned(),
            Some(slash) => format!("{}{}", numbered(current, &name[..slash]), &name[slash..]),
        }
    }
    regions
        .iter()
        .map(|Region { name, path, .. }| {
            if name.is_empty() {
                return Rc::from(format!("{file}#{path}"));
            }
            if &**path == "entry" {
                let unnumbered = match name.rfind('/') {
                    None => name.to_string(),
                    Some(slash) => format!("{}{}", numbered(&current, &name[..slash]), &name[slash..]),
                };
                let nth = declared.get(&unnumbered).copied().unwrap_or(0) + 1;
                declared.insert(unnumbered.clone(), nth);
                current.insert(name.clone(), if nth == 1 { unnumbered } else { format!("{unnumbered}~{nth}") });
            }
            Rc::from(format!("{file}#{}/{path}", numbered(&current, name)))
        })
        .collect()
}

/// The ordinal of the region that draws each region of one module: a function's `entry`, or the `module` region for the
/// top level, the last of its name at or before it. A region of a name whose own region comes after it, or that the
/// module does not hold, is drawn by the first region it has. A drawer never comes after what it draws.
pub(crate) fn drawers_of(regions: &[Region]) -> Vec<usize> {
    let mut owned: FxHashMap<&str, usize> = FxHashMap::default();
    let mut first: FxHashMap<&str, usize> = FxHashMap::default();
    regions
        .iter()
        .enumerate()
        .map(|(ordinal, region)| {
            if region.own() {
                owned.insert(&region.name, ordinal);
                return ordinal;
            }
            let drawer = owned.get(&*region.name).or_else(|| first.get(&*region.name)).copied().unwrap_or(ordinal);
            first.entry(&region.name).or_insert(drawer);
            drawer
        })
        .collect()
}

/// Each region's declaration, as [`drawers_of`] draws it, and its coordinate.
pub(crate) fn places_of(file: &Rc<str>, regions: &[Region]) -> Placed {
    let at = coordinates_of(file, regions);
    let mut places: Vec<Rc<Place>> = Vec::with_capacity(regions.len());
    for (ordinal, drawer) in drawers_of(regions).into_iter().enumerate() {
        let region = &regions[ordinal];
        places.push(if drawer == ordinal {
            Rc::new(Place { file: file.clone(), name: region.name.clone(), kind: region.kind.clone(), at: at[ordinal].clone(), lines: region.lines })
        } else {
            places[drawer].clone()
        });
    }
    Placed { places, at }
}

/// A module's path as it is shown: from the checkout's root where it is absolute, as Node's `path.relative` gives it.
pub(crate) fn in_checkout(root: &str, file: &str) -> String {
    if !file.starts_with('/') {
        return file.to_owned();
    }
    let base = if root.starts_with('/') {
        root.to_owned()
    } else {
        let cwd = std::env::current_dir().map(|dir| dir.to_string_lossy().into_owned()).unwrap_or_default();
        if root.is_empty() { cwd } else { format!("{cwd}/{root}") }
    };
    let segments = |path: &str| -> Vec<String> {
        let mut out: Vec<String> = Vec::new();
        for part in path.split('/') {
            match part {
                "" | "." => {}
                ".." => {
                    out.pop();
                }
                part => out.push(part.to_owned()),
            }
        }
        out
    };
    let (from, to) = (segments(&base), segments(file));
    let common = from.iter().zip(&to).take_while(|(one, two)| one == two).count();
    let mut parts: Vec<&str> = vec![".."; from.len() - common];
    parts.extend(to[common..].iter().map(String::as_str));
    parts.join("/")
}

/// Sorts strings by UTF-16 code unit, as `codeUnitOrder` and JavaScript's default sort do.
pub(crate) fn code_unit_order(one: &str, two: &str) -> std::cmp::Ordering {
    one.encode_utf16().cmp(two.encode_utf16())
}

#[cfg(test)]
#[path = "story_places_tests.rs"]
mod tests;
