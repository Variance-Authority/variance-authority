//! The two sides `help_store_merge.rs` reads, and the rows it writes as it
//! goes: each side's columns, its strings read through the merged pool, and
//! every table but the names and the terms, which are counted at the end
//! (`help_store_merge_terms.rs`).

// compass: variance-authority.report.agent-surface

use std::ops::Range;

use rustc_hash::FxHashMap;

use crate::help_search::Runs;
use crate::help_store::NONE;
use crate::order::code_unit;
use crate::stored::{Stored, U32s};

/// One side of a merge: the base, or the layer over it.
pub(crate) struct Side<'s> {
    pub(crate) stored: Stored<'s>,
    pub(crate) layer: bool,
    /// The layer's string ids in the merged pool; the base keeps its own.
    to: Vec<u32>,
    /// The layer's strings the base lacks, in the order they follow the base's.
    pub(crate) added: Vec<&'s str>,
    pub(crate) pkg_name: U32s<'s>, pub(crate) pkg_entry: &'s [u8], pub(crate) pkg_open_off: U32s<'s>,
    pub(crate) open_subpath: U32s<'s>, pub(crate) open_source: U32s<'s>, pub(crate) open_entry_off: U32s<'s>, pub(crate) open_whole_off: U32s<'s>,
    pub(crate) names_name: U32s<'s>,
    pub(crate) pub_cols: [U32s<'s>; 10], pub(crate) pub_name: U32s<'s>, pub(crate) pub_sites_off: U32s<'s>, pub(crate) pub_td_off: U32s<'s>,
    pub(crate) pub_doc_lower: (U32s<'s>, &'s [u8]),
    pub(crate) exp_cols: [U32s<'s>; 8], pub(crate) exp_name: U32s<'s>, pub(crate) exp_kind: &'s [u8], pub(crate) exp_type: &'s [u8],
    pub(crate) exp_doc_lower: (U32s<'s>, &'s [u8]),
    pub(crate) use_at: U32s<'s>, use_cols: [U32s<'s>; 6], use_flags: &'s [u8],
    pub(crate) deep_cols: [U32s<'s>; 5], pub(crate) deep_names_off: U32s<'s>, pub(crate) deep_groups: U32s<'s>,
}

/// `pub.` columns copied as they are, strings read through the pool or not: `PUB_STRING` says which.
const PUB: [&str; 10] = ["pub.spec", "pub.kind", "pub.doc", "pub.at", "pub.declared", "pub.line", "pub.signature", "pub.mentionAt", "pub.mentionLine", "pub.mentionText"];
const PUB_STRING: [bool; 10] = [true, true, true, true, true, false, true, true, false, true];
pub(crate) const PUB_AT: usize = 3;
const EXP: [&str; 8] = ["exp.at", "exp.by", "exp.line", "exp.doc", "exp.bound", "exp.declaration", "exp.boundLine", "exp.signature"];
const EXP_STRING: [bool; 8] = [true, true, false, true, true, true, false, true];
const USE: [&str; 6] = ["use.by", "use.line", "use.throughLine", "use.local", "use.name", "use.at"];
const USE_STRING: [bool; 6] = [true, false, false, true, true, true];
const DEEP: [&str; 5] = ["deep.specifier", "deep.by", "deep.at", "deep.line", "deep.to"];
const DEEP_STRING: [bool; 5] = [true, true, true, false, true];

impl<'s> Side<'s> {
    /// The rows of `stored`: a layer over `base` when it is given.
    pub(crate) fn open(stored: Stored<'s>, base: Option<&Side>) -> Result<Self, String> {
        let (mut to, mut added) = (Vec::new(), Vec::new());
        if let Some(base) = base {
            let count = base.stored.string_count() as u32;
            for (id, held) in stored.u32s("layer.base")?.iter().enumerate() {
                to.push(if held != NONE { held } else {
                    added.push(stored.text(id as u32));
                    count + added.len() as u32 - 1
                });
            }
            if to.len() != stored.string_count() { return Err("a layer whose base ids do not span its strings".to_owned()) }
        }
        let u = |name: &str| stored.u32s(name);
        let runs = |off: &str, blob: &str| Ok::<_, String>((stored.u32s(off)?, stored.u8s(blob)?));
        let each = |names: &[&str]| names.iter().map(|name| stored.u32s(name)).collect::<Result<Vec<_>, _>>();
        fn array<'s, const N: usize>(held: Vec<U32s<'s>>) -> [U32s<'s>; N] {
            held.try_into().unwrap_or_else(|_| unreachable!("as many as named"))
        }
        Ok(Side {
            layer: base.is_some(), to, added,
            pkg_name: u("pkg.name")?, pkg_entry: stored.u8s("pkg.entry")?, pkg_open_off: u("pkg.openOff")?,
            open_subpath: u("open.subpath")?, open_source: u("open.source")?, open_entry_off: u("open.entryOff")?, open_whole_off: u("open.wholeOff")?,
            names_name: u("names.name")?,
            pub_cols: array(each(&PUB)?), pub_name: u("pub.name")?, pub_sites_off: u("pub.sitesOff")?, pub_td_off: u("pub.tdOff")?,
            pub_doc_lower: runs("pub.docLowerOff", "pub.docLower")?,
            exp_cols: array(each(&EXP)?), exp_name: u("exp.name")?, exp_kind: stored.u8s("exp.kind")?, exp_type: stored.u8s("exp.type")?,
            exp_doc_lower: runs("exp.docLowerOff", "exp.docLower")?,
            use_at: u("use.at")?, use_cols: array(each(&USE)?), use_flags: stored.u8s("use.flags")?,
            deep_cols: array(each(&DEEP)?), deep_names_off: u("deep.namesOff")?, deep_groups: u("deep.groups")?,
            stored,
        })
    }

    pub(crate) fn text(&self, id: u32) -> &'s str {
        self.stored.text(id)
    }

    /// The id `id` of this side's pool takes in the merged one.
    pub(crate) fn id(&self, id: u32) -> u32 {
        if id == NONE || !self.layer { id } else { self.to[id as usize] }
    }

    fn copied(&self, value: u32, string: bool) -> u32 {
        if string { self.id(value) } else { value }
    }

    /// The rows `off` gives `row`.
    pub(crate) fn run(&self, off: &U32s, row: usize) -> Range<usize> {
        off.at(row) as usize..off.at(row + 1) as usize
    }

    pub(crate) fn name_of(&self, row: usize) -> &'s str {
        self.text(self.names_name.at(self.pub_name.at(row) as usize))
    }

    /// The openings and entries of the packages `wanted` takes, by package, subpath and name.
    pub(crate) fn keys(&self, wanted: impl Fn(usize) -> bool) -> Keys<'s> {
        let mut keys = Keys::default();
        for package in (0..self.pkg_name.len()).filter(|&package| wanted(package)) {
            let name = self.text(self.pkg_name.at(package));
            for opening in self.run(&self.pkg_open_off, package) {
                let subpath = self.text(self.open_subpath.at(opening));
                keys.openings.insert((name, subpath), opening);
                for row in self.run(&self.open_entry_off, opening) { keys.entries.insert((name, subpath, self.name_of(row)), row); }
            }
        }
        keys
    }
}

/// Where a side holds an opening and an entry.
#[derive(Default)]
pub(crate) struct Keys<'s> {
    pub(crate) openings: FxHashMap<(&'s str, &'s str), usize>,
    pub(crate) entries: FxHashMap<(&'s str, &'s str, &'s str), usize>,
}

/// A run's text in a `\0`-joined column.
fn lowered<'s>(runs: &(U32s<'s>, &'s [u8]), row: usize) -> &'s str {
    let (off, blob) = runs;
    std::str::from_utf8(&blob[off.at(row) as usize..off.at(row + 1) as usize - 1]).unwrap_or("")
}

/// The use table's columns, in the merged pool.
#[derive(Default)]
pub(crate) struct Uses {
    pub(crate) cols: [Vec<u32>; 6],
    flags: Vec<u8>,
}

impl Uses {
    pub(crate) fn len(&self) -> u32 {
        self.flags.len() as u32
    }

    pub(crate) fn at(&self) -> &[u32] {
        &self.cols[5]
    }

    pub(crate) fn push(&mut self, side: &Side, row: usize) {
        for (at, column) in self.cols.iter_mut().enumerate() { column.push(side.copied(side.use_cols[at].at(row), USE_STRING[at])) }
        self.flags.push(side.use_flags[row]);
    }

    pub(crate) fn append(&mut self, other: Uses) {
        for (into, from) in self.cols.iter_mut().zip(other.cols) { into.extend(from) }
        self.flags.extend(other.flags);
    }

    pub(crate) fn columns(self) -> Vec<crate::segment::Column> {
        use crate::segment::{u32s, u8s};
        let [by, line, through_line, local, name, at] = self.cols;
        vec![u32s("use.by", by), u32s("use.at", at), u32s("use.line", line), u8s("use.flags", self.flags), u32s("use.throughLine", through_line), u32s("use.local", local), u32s("use.name", name)]
    }
}

/// The merged rows but the uses, written as the merge comes to them.
pub(crate) struct Merged<'m, 's> {
    pub(crate) base: &'m Side<'s>,
    pub(crate) layer: &'m Side<'s>,
    pub(crate) pkg_name: Vec<u32>, pub(crate) pkg_entry: Vec<u8>, pub(crate) pkg_open_off: Vec<u32>,
    pub(crate) open_subpath: Vec<u32>, pub(crate) open_source: Vec<u32>, pub(crate) open_entry_off: Vec<u32>, pub(crate) open_whole_off: Vec<u32>,
    /// Each entry's side and row there, in merged order; its columns but the name.
    pub(crate) entries: Vec<(bool, u32)>,
    pub(crate) pub_cols: [Vec<u32>; 10],
    pub(crate) exports: Vec<(bool, u32)>,
    pub(crate) exp_cols: [Vec<u32>; 8], pub(crate) exp_kind: Vec<u8>, pub(crate) exp_type: Vec<u8>,
    pub(crate) exp_doc_lower: Runs<'static>,
    /// Each deep import's side and row there, and where each group ends.
    pub(crate) deep: Vec<(bool, u32)>, pub(crate) deep_groups: Vec<u32>,
}

impl<'m, 's> Merged<'m, 's> {
    pub(crate) fn new(base: &'m Side<'s>, layer: &'m Side<'s>) -> Self {
        Merged {
            base, layer, pkg_name: Vec::new(), pkg_entry: Vec::new(), pkg_open_off: vec![0],
            open_subpath: Vec::new(), open_source: Vec::new(), open_entry_off: vec![0], open_whole_off: vec![0],
            entries: Vec::new(), pub_cols: Default::default(), exports: Vec::new(), exp_cols: Default::default(), exp_kind: Vec::new(), exp_type: Vec::new(),
            exp_doc_lower: Runs::new("\0", 0), deep: Vec::new(), deep_groups: Vec::new(),
        }
    }

    pub(crate) fn side(&self, layer: bool) -> &'m Side<'s> {
        if layer { self.layer } else { self.base }
    }

    /// The entry at `row` of `side`, its lowered doc to `doc_lower`.
    pub(crate) fn entry(&mut self, side: &Side, row: usize, doc_lower: &mut Runs) {
        self.entries.push((side.layer, row as u32));
        for (at, column) in self.pub_cols.iter_mut().enumerate() { column.push(side.copied(side.pub_cols[at].at(row), PUB_STRING[at])) }
        doc_lower.push(lowered(&side.pub_doc_lower, row));
    }

    /// Every export that stands, by its file in code units: the base's of a file the layer replaces are dropped.
    pub(crate) fn exports(&mut self, live: &dyn Fn(&Side, u32) -> bool) {
        let (base, layer) = (self.base, self.layer);
        let rows = |side: &'m Side<'s>| (0..side.exp_name.len()).filter(move |&row| live(side, side.exp_cols[0].at(row))).map(move |row| (side, row));
        for (side, row) in in_file_order(rows(base), rows(layer), |side, row| side.text(side.exp_cols[0].at(row))) {
            self.exports.push((side.layer, row as u32));
            for (at, column) in self.exp_cols.iter_mut().enumerate() { column.push(side.copied(side.exp_cols[at].at(row), EXP_STRING[at])) }
            self.exp_kind.push(side.exp_kind[row]);
            self.exp_type.push(side.exp_type[row]);
            self.exp_doc_lower.push(lowered(&side.exp_doc_lower, row));
        }
    }

    /// Every deep import that stands, group by group, each by its file in code units.
    pub(crate) fn deep(&mut self, live: &dyn Fn(&Side, u32) -> bool) {
        let (base, layer) = (self.base, self.layer);
        for group in 0..3 {
            let rows = |side: &'m Side<'s>| {
                let groups = |at: usize| if at == 0 { 0 } else { side.deep_groups.at(at - 1) as usize };
                (groups(group)..groups(group + 1)).filter(move |&row| live(side, side.deep_cols[2].at(row))).map(move |row| (side, row))
            };
            let held: Vec<(&Side, usize)> = in_file_order(rows(base), rows(layer), |side, row| side.text(side.deep_cols[2].at(row))).collect();
            self.deep.extend(held.into_iter().map(|(side, row)| (side.layer, row as u32)));
            self.deep_groups.push(self.deep.len() as u32);
        }
    }

    /// The deep imports' columns, their names appended to `uses`.
    pub(crate) fn deep_columns(&self, uses: &mut Uses) -> Vec<crate::segment::Column> {
        use crate::segment::u32s;
        let mut cols: [Vec<u32>; 5] = Default::default();
        let mut names_off = vec![uses.len()];
        for &(layer, row) in &self.deep {
            let (side, row) = (self.side(layer), row as usize);
            for (at, column) in cols.iter_mut().enumerate() { column.push(side.copied(side.deep_cols[at].at(row), DEEP_STRING[at])) }
            for name in side.run(&side.deep_names_off, row) { uses.push(side, name) }
            names_off.push(uses.len());
        }
        let [specifier, by, at, line, to] = cols;
        vec![
            u32s("deep.specifier", specifier), u32s("deep.by", by), u32s("deep.at", at), u32s("deep.line", line), u32s("deep.to", to),
            u32s("deep.namesOff", names_off), u32s("deep.groups", self.deep_groups.clone()),
        ]
    }
}

/// `ours` and `theirs`, each in file order, as one run in file order; the files of the two never meet.
pub(crate) fn in_file_order<'m, 's: 'm>(
    ours: impl Iterator<Item = (&'m Side<'s>, usize)>,
    theirs: impl Iterator<Item = (&'m Side<'s>, usize)>,
    file: impl Fn(&Side<'s>, usize) -> &'s str,
) -> impl Iterator<Item = (&'m Side<'s>, usize)> {
    let (mut ours, mut theirs) = (ours.peekable(), theirs.peekable());
    std::iter::from_fn(move || match (ours.peek(), theirs.peek()) {
        (Some(&(a, row)), Some(&(b, other))) => if code_unit(file(a, row), file(b, other)).is_le() { ours.next() } else { theirs.next() },
        _ => ours.next().or_else(|| theirs.next()),
    })
}
