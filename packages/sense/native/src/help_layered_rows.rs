//! Rows with a layer over them (`help_store_layer.rs`), answered by key as a cold store of the same tree answers:
//! the layer first, its tombstones included, then the rows. Each id a reader holds is a place in the order the
//! cold store writes (`help_layered_segments.rs`) and stands for one side's row; a row the layer replaced has no
//! id. A question reads the rows' columns it asks for, as a cold one does, and the whole layer, which is small;
//! nothing is merged. The same holds of segments with deleted rows in a search engine: each segment is looked up
//! by key, and the rows a newer one replaced are hidden, not rewritten.

// compass: variance-authority.report.agent-surface

use std::cell::OnceCell;
use std::ops::Range;

use rustc_hash::{FxHashMap, FxHashSet};

use crate::help_store::NONE;
use crate::order::code_unit;
use crate::stored::{partition, Stored, U32s};

use super::segments::{in_file_order, placed, Dict, Segments};
use super::Rows;

/// The columns of the rows every keyed read needs to place the layer's rows among them.
pub(super) const KEYS: [(&str, u8); 18] = [
    ("strings.blob", 1), ("strings.off", 4), ("names.name", 4), ("names.pubOff", 4), ("names.pub", 4), ("names.expOff", 4), ("names.exp", 4),
    ("pub.name", 4), ("exp.name", 4), ("exp.at", 4), ("pkg.name", 4), ("pkg.openOff", 4), ("open.entryOff", 4), ("deep.at", 4), ("deep.namesOff", 4),
    ("deep.groups", 4), ("open.subpath", 4), ("use.at", 4),
];

/// The text column `key` of `side` holds on row `row`.
fn text_of<'a>(side: &'a Rows, key: &str, row: usize) -> Option<&'a str> {
    side.raw(key, row).and_then(|id| side.raw_text(id))
}

/// The name entry `row` of `side` publishes.
fn entry_name(side: &Rows, row: usize) -> Option<&str> {
    side.raw("pub.name", row).and_then(|name| text_of(side, "names.name", name as usize))
}

fn term_of(side: &Rows, row: usize) -> Option<&str> {
    side.raw_run("terms.blob", "terms.off", row).and_then(|bytes| std::str::from_utf8(bytes).ok())
}

/// Every row of a column in id order, run by run: a run of the rows whose values no other table moves reads as a
/// cold store's column reads, and only the rest are converted.
struct Values<'a> {
    over: &'a Over,
    base: &'a Rows,
    key: &'a str,
    kind: Kind,
    runs: std::vec::IntoIter<(usize, bool, Range<usize>)>,
    /// The id of the next word, the side of the run being read, and whether its values are converted.
    id: usize,
    layer: bool,
    converts: bool,
    words: std::slice::Iter<'a, [u8; 4]>,
}

impl Iterator for Values<'_> {
    type Item = (usize, u32);

    fn next(&mut self) -> Option<(usize, u32)> {
        loop {
            while let Some(&word) = self.words.next() {
                let (id, value) = (self.id, u32::from_le_bytes(word));
                self.id += 1;
                if !self.converts { return Some((id, value)) }
                if let Some(value) = self.over.convert(self.kind, self.layer, value) { return Some((id, value)) }
            }
            let (start, layer, rows) = self.runs.next()?;
            (self.id, self.layer) = (start, layer);
            self.converts = matches!(self.kind, Kind::Name | Kind::Entry | Kind::Export) || layer && matches!(self.kind, Kind::Text);
            self.words = self.over.side(self.base, layer).raw_bytes(self.key).get(rows.start * 4..rows.end * 4)?.as_chunks::<4>().0.iter();
        }
    }
}

/// The layer over the rows, and where each of its rows and theirs stands.
pub(super) struct Over {
    pub(super) layer: Rows,
    /// How many strings the rows hold; the layer's they lack follow them.
    strings: u32,
    to: Vec<u32>,
    added: Vec<u32>,
    names: Dict,
    terms: OnceCell<Option<Dict>>,
    packages: Segments,
    openings: Segments,
    entries: Segments,
    exports: Segments,
    deep: Segments,
    groups: [u32; 3],
    /// How many uses the rows hold; the layer's follow them.
    uses: u32,
    /// The files whose rows the layer replaced, ascending: an edit masks a few, so a search beats a hash.
    masked: Vec<u32>,
    replaced: FxHashSet<u32>,
    base_packages: FxHashMap<u32, u32>,
    layer_packages: FxHashMap<u32, u32>,
    /// The rows' openings, then their entries, whose package the layer holds too: only they can have a twin there.
    twinned: [Vec<Range<usize>>; 2],
}

#[derive(Clone, Copy)]
enum Table { Entry, Export, Use, Package, Opening, Deep, Name, Term, Layer }

#[derive(Clone, Copy)]
enum Kind { Plain, Text, Name, Entry, Export }

/// The table a column's key names, and where its column begins. A read asks this once per row, so it compares a
/// few bytes, never the whole key.
#[inline]
fn split(key: &str) -> Option<(Table, &str)> {
    let bytes = key.as_bytes();
    let (table, head) = match (bytes.first()?, bytes.get(1)) {
        (b'p', Some(b'u')) if bytes.starts_with(b"pub") => (Table::Entry, 3),
        (b'p', Some(b'k')) if bytes.starts_with(b"pkg") => (Table::Package, 3),
        (b'e', _) if bytes.starts_with(b"exp") => (Table::Export, 3),
        (b'u', Some(b's')) if bytes.starts_with(b"use") => (Table::Use, 3),
        (b'u', Some(b'n')) if bytes.starts_with(b"unreadable") => (Table::Layer, 10),
        (b'o', _) if bytes.starts_with(b"open") => (Table::Opening, 4),
        (b'd', _) if bytes.starts_with(b"deep") => (Table::Deep, 4),
        (b'n', _) if bytes.starts_with(b"names") => (Table::Name, 5),
        (b't', _) if bytes.starts_with(b"terms") => (Table::Term, 5),
        _ => return None,
    };
    match bytes.get(head) {
        None => Some((table, "")),
        Some(b'.') => Some((table, &key[head + 1..])),
        Some(_) => None,
    }
}

fn table(key: &str) -> Option<Table> {
    Some(split(key)?.0)
}

/// How a side's value of column `key` becomes an id: a row of another table moves, a string of the layer's pool
/// is renumbered, a count or a line is kept.
fn kind(key: &str) -> Kind {
    split(key).map_or(Kind::Text, |(table, column)| kind_of(table, column))
}

#[inline]
fn kind_of(table: Table, column: &str) -> Kind {
    if column.ends_with("Off") { return Kind::Plain }
    match (table, column) {
        (Table::Entry | Table::Export | Table::Term, "name") => Kind::Name,
        (Table::Name | Table::Term, "pub") | (Table::Term, "pubSig") => Kind::Entry,
        (Table::Name | Table::Term, "exp") | (Table::Term, "expSig") => Kind::Export,
        (Table::Entry, "line" | "mentionLine") | (Table::Export, "line" | "boundLine") | (Table::Use, "line" | "throughLine") | (Table::Deep, "line") => Kind::Plain,
        _ => Kind::Text,
    }
}

impl Over {
    /// The layer `bytes` over `base`, whose columns hold [`KEYS`].
    pub(super) fn new(base: &Rows, bytes: &[u8]) -> Option<Self> {
        let stored = Stored::open_as(bytes, crate::help_store::FORMAT, crate::help_store::VERSION).ok()?;
        let layer = Rows { columns: stored.columns().into_iter().map(|(name, _, bytes)| (name.to_owned(), bytes.to_vec())).collect(), ..Rows::default() };
        let strings = base.raw_column("strings.off").len().checked_sub(1)? as u32;
        let (mut to, mut added) = (Vec::new(), Vec::new());
        for (id, held) in layer.raw_column("layer.base").iter().enumerate() {
            to.push(if held != NONE { held } else {
                added.push(id as u32);
                strings + added.len() as u32 - 1
            });
        }
        let mut masked: Vec<u32> = layer.raw_column("layer.files").iter().collect();
        masked.sort_unstable();
        masked.dedup();
        let replaced: FxHashSet<u32> = layer.raw_column("layer.packages").iter().collect();
        let base_packages: FxHashMap<u32, u32> = (0..base.raw_column("pkg.name").len()).map(|at| Some((base.raw("pkg.name", at)?, at as u32))).collect::<Option<_>>()?;
        let layer_packages: FxHashMap<u32, u32> = (0..layer.raw_column("pkg.name").len()).map(|at| Some((*to.get(layer.raw("pkg.name", at)? as usize)?, at as u32))).collect::<Option<_>>()?;

        // Each package where the layer's order puts it, the layer's when it replaces the rows'; its openings and
        // entries with it.
        let mut own: FxHashMap<&str, (bool, usize)> = FxHashMap::default();
        for (&name, &at) in &base_packages {
            if !replaced.contains(&name) { own.insert(base.raw_text(name)?, (false, at as usize)); }
        }
        for at in 0..layer.raw_column("pkg.name").len() {
            if layer.raw_byte("layer.stub", at)? == 0 { own.insert(layer.raw_text(layer.raw("pkg.name", at)?)?, (true, at)); }
        }
        let (mut packages, mut openings, mut entries) = (Segments::default(), Segments::default(), Segments::default());
        let order = layer.raw_column("layer.orderOff");
        for at in 0..order.len().checked_sub(1)? {
            let name = std::str::from_utf8(layer.raw_bytes("layer.order").get(order.range(at))?).ok()?;
            let &(on, package) = own.get(name)?;
            let side = if on { &layer } else { base };
            let opened = side.raw_range("pkg.openOff", package)?;
            let first = |row: usize| side.raw("open.entryOff", row).map(|row| row as usize);
            packages.push(on, package, 1);
            entries.push(on, first(opened.start)?, first(opened.end)? - first(opened.start)?);
            openings.push(on, opened.start, opened.len());
        }

        let masked_files: Vec<&str> = masked.iter().map(|&file| base.raw_text(file)).collect::<Option<_>>()?;
        let mut exports = Segments::default();
        in_file_order(&mut exports, 0..base.raw_column("exp.at").len(), 0..layer.raw_column("exp.at").len(), |row| text_of(base, "exp.at", row), |row| text_of(&layer, "exp.at", row), &masked_files)?;
        let (mut deep, mut groups) = (Segments::default(), [0u32; 3]);
        let grouped = |side: &Rows| -> Option<Vec<usize>> { side.raw_column("deep.groups").iter().map(|end| Some(end as usize)).collect() };
        let (base_groups, layer_groups) = (grouped(base)?, grouped(&layer)?);
        for group in 0..3 {
            let range = |ends: &[usize]| (if group == 0 { 0 } else { ends[group - 1] })..ends[group];
            in_file_order(&mut deep, range(&base_groups), range(&layer_groups), |row| text_of(base, "deep.at", row), |row| text_of(&layer, "deep.at", row), &masked_files)?;
            groups[group] = deep.total() as u32;
        }
        let mut twinned = [Vec::new(), Vec::new()];
        for (name, &at) in &base_packages {
            if !layer_packages.contains_key(name) { continue }
            let opened = base.raw_range("pkg.openOff", at as usize)?;
            let first = |row: usize| base.raw("open.entryOff", row).map(|row| row as usize);
            twinned[1].push(first(opened.start)?..first(opened.end)?);
            twinned[0].push(opened);
        }
        let uses = base.raw_column("deep.namesOff").iter().last()?;
        let (packages, openings, entries, exports, deep) = (packages.done(), openings.done(), entries.done(), exports.done(), deep.done());

        // A name the rows hold whose every row the layer replaced is no name.
        let base_names = base.raw_column("names.name").len();
        let placed_names = placed(base_names, |row| text_of(base, "names.name", row), (0..layer.raw_column("names.name").len()).map(|row| text_of(&layer, "names.name", row)), code_unit)?;
        let mut dead = Vec::new();
        let mut candidates: Vec<usize> = Vec::new();
        for gap in entries.gaps(base.raw_column("pub.name").len()) { for row in gap { candidates.push(base.raw("pub.name", row)? as usize) } }
        for gap in exports.gaps(base.raw_column("exp.name").len()) { for row in gap { candidates.push(base.raw("exp.name", row)? as usize) } }
        candidates.sort_unstable();
        candidates.dedup();
        for name in candidates {
            let lives = |off: &str, values: &str, ids: &Segments| -> Option<bool> {
                Some(base.raw_range(off, name)?.any(|at| base.raw(values, at).is_some_and(|row| ids.global(false, row as usize).is_some())))
            };
            if !lives("names.pubOff", "names.pub", &entries)? && !lives("names.expOff", "names.exp", &exports)? { dead.push(name) }
        }
        let names = Dict::merged(base_names, placed_names, &dead);

        Some(Over {
            layer, strings, to, added, names, terms: OnceCell::new(), packages, openings, entries, exports, deep, groups, uses,
            masked, replaced, base_packages, layer_packages, twinned,
        })
    }

    fn terms(&self, base: &Rows) -> Option<&Dict> {
        self.terms.get_or_init(|| {
            let rows = base.raw_column("terms.off").len().checked_sub(1)?;
            let keys = (0..self.layer.raw_column("terms.off").len().checked_sub(1)?).map(|row| term_of(&self.layer, row));
            Some(Dict::merged(rows, placed(rows, |row| term_of(base, row), keys, |a, b| a.as_bytes().cmp(b.as_bytes()))?, &[]))
        }).as_ref()
    }

    fn ids(&self, base: &Rows, table: Table) -> Option<&Segments> {
        Some(match table {
            Table::Entry => &self.entries, Table::Export => &self.exports, Table::Package => &self.packages, Table::Opening => &self.openings,
            Table::Deep => &self.deep, Table::Name => &self.names.ids, Table::Term => &self.terms(base)?.ids,
            Table::Use | Table::Layer => return None,
        })
    }

    /// The side and the row there that id `row` of `table` stands for.
    fn locate(&self, base: &Rows, table: Table, row: usize) -> Option<(bool, usize)> {
        match table {
            Table::Use => Some(if row < self.uses as usize { (false, row) } else { (true, row - self.uses as usize) }),
            Table::Layer => Some((true, row)),
            _ => self.ids(base, table)?.local(row),
        }
    }

    fn side<'a>(&'a self, base: &'a Rows, layer: bool) -> &'a Rows {
        if layer { &self.layer } else { base }
    }

    /// The id a side's value `value` of a column of `kind` stands for; `None` when the layer replaced its row.
    fn convert(&self, kind: Kind, layer: bool, value: u32) -> Option<u32> {
        let id = match kind {
            Kind::Plain => return Some(value),
            Kind::Text => return if value == NONE || !layer { Some(value) } else { self.to.get(value as usize).copied() },
            Kind::Name => self.names.global(layer, value as usize),
            Kind::Entry => self.entries.global(layer, value as usize),
            Kind::Export => self.exports.global(layer, value as usize),
        };
        id.map(|id| id as u32)
    }

    pub(super) fn text<'a>(&'a self, base: &'a Rows, id: u32) -> Option<&'a str> {
        if id < self.strings { base.raw_text(id) } else { self.layer.raw_text(*self.added.get((id - self.strings) as usize)?) }
    }

    pub(super) fn number(&self, base: &Rows, key: &str, row: usize) -> Option<u32> {
        if key == "deep.groups" { return self.groups.get(row).copied() }
        let (table, column) = split(key)?;
        // A use of the rows reads as a cold store reads it: no column of uses names a row another table moved.
        if matches!(table, Table::Use) && row < self.uses as usize { return base.raw(key, row) }
        let (layer, local) = self.locate(base, table, row)?;
        let value = self.side(base, layer).raw(key, local)?;
        let kind = kind_of(table, column);
        // The rows' own strings and counts keep their ids; only a row of another table can move.
        if !layer && matches!(kind, Kind::Plain | Kind::Text) { return Some(value) }
        self.convert(kind, layer, value)
    }

    pub(super) fn byte(&self, base: &Rows, key: &str, row: usize) -> Option<u8> {
        let (layer, local) = self.locate(base, table(key)?, row)?;
        self.side(base, layer).raw_byte(key, local)
    }

    pub(super) fn run<'a>(&'a self, base: &'a Rows, blob: &str, offsets: &str, row: usize) -> Option<&'a [u8]> {
        let (layer, local) = self.locate(base, table(offsets)?, row)?;
        self.side(base, layer).raw_run(blob, offsets, local)
    }

    pub(super) fn span(&self, base: &Rows, offsets: &str, row: usize) -> Option<usize> {
        let (layer, local) = self.locate(base, table(offsets)?, row)?;
        Some(self.side(base, layer).raw_range(offsets, local)?.len())
    }

    pub(super) fn count(&self, base: &Rows, key: &str) -> Option<usize> {
        if key == "strings.off" { return Some(self.strings as usize + self.added.len()) }
        match table(key)? {
            _ if key == "deep.groups" => Some(self.groups.len()),
            Table::Use => Some(self.uses as usize + self.layer.raw_column("deep.namesOff").iter().last()? as usize),
            Table::Layer => Some(self.layer.raw_column(key).len()),
            table => Some(self.ids(base, table)?.total()),
        }
    }

    /// The rows `offsets` gives an opening or a package: the layer's ids for its own.
    pub(super) fn range(&self, base: &Rows, key: &str, row: usize) -> Option<Range<usize>> {
        let (from, to) = match key { "pkg.openOff" => (&self.packages, &self.openings), "open.entryOff" => (&self.openings, &self.entries), _ => return None };
        let (layer, local) = from.local(row)?;
        let rows = self.side(base, layer).raw_range(key, local)?;
        if rows.is_empty() { return Some(0..0) }
        let start = to.global(layer, rows.start)?;
        Some(start..start + rows.len())
    }

    /// The rows a name or a term `id` lists in `values`, ascending: both sides', but those the layer replaced.
    pub(super) fn postings(&self, base: &Rows, offsets: &str, values: &str, id: usize) -> Option<Vec<usize>> {
        let dict = match table(offsets)? { Table::Name => &self.names, Table::Term => self.terms(base)?, _ => return None };
        let mut found = Vec::new();
        for (layer, local) in dict.sides(id) {
            let side = self.side(base, layer);
            let (rows, column, kind) = (side.raw_range(offsets, local)?, side.raw_column(values), kind(values));
            if rows.end > column.len() { return None }
            for at in rows {
                if let Some(row) = self.convert(kind, layer, column.at(at)) { found.push(row as usize) }
            }
        }
        found.sort_unstable();
        found.dedup();
        Some(found)
    }

    /// The uses `offsets` gives entry, opening or deep import `row`, in file order: its own side's, and those the
    /// other side holds of the same entry or opening, but the rows' of a file the layer replaced.
    pub(super) fn uses_of(&self, base: &Rows, offsets: &str, row: usize) -> Option<Vec<usize>> {
        let table = match offsets { "pub.sitesOff" | "pub.tdOff" => Table::Entry, "open.wholeOff" => Table::Opening, "deep.namesOff" => Table::Deep, _ => return None };
        let (layer, local) = self.locate(base, table, row)?;
        let twin = if matches!(table, Table::Deep) { None } else { self.twin(base, table, layer, local)? };
        let id = |(layer, row): (bool, usize)| if layer { self.uses as usize + row } else { row };
        let Some((other, there)) = twin else { return Some(self.live(base, offsets, layer, local)?.map(|row| id((layer, row))).collect()) };
        let held = self.live(base, offsets, layer, local)?.map(|row| (layer, row)).chain(self.live(base, offsets, other, there)?.map(|row| (other, row)));
        let at = |&(layer, row): &(bool, usize)| text_of(self.side(base, layer), "use.at", row);
        let mut keyed: Vec<(&str, (bool, usize))> = held.map(|use_row| Some((at(&use_row)?, use_row))).collect::<Option<_>>()?;
        keyed.sort_by(|a, b| code_unit(a.0, b.0).then(a.1.0.cmp(&b.1.0)).then(a.1.1.cmp(&b.1.1)));
        Some(keyed.into_iter().map(|(_, use_row)| id(use_row)).collect())
    }

    /// The uses `offsets` gives row `local` of a side, but the rows' of a file the layer replaced.
    fn live<'a>(&'a self, base: &'a Rows, offsets: &str, layer: bool, local: usize) -> Option<impl Iterator<Item = usize> + 'a> {
        let side = self.side(base, layer);
        let rows = side.raw_range(offsets, local)?;
        let at = side.raw_column("use.at");
        let open = layer || self.masked.is_empty();
        if !open && rows.end > at.len() { return None }
        Some(rows.filter(move |&row| open || self.masked.binary_search(&at.at(row)).is_err()))
    }

    /// The same entry or opening on the other side: a stub over the rows' package, or the rows' package the layer
    /// replaced.
    fn twin(&self, base: &Rows, table: Table, layer: bool, local: usize) -> Option<Option<(bool, usize)>> {
        let twinned = &self.twinned[usize::from(matches!(table, Table::Entry))];
        if !layer && !twinned.iter().any(|rows| rows.contains(&local)) { return Some(None) }
        let side = self.side(base, layer);
        let (opening, package) = match table { Table::Entry => side.raw_opening_of(local)?, _ => (local, side.raw_package_of(local)?) };
        let name = self.convert(Kind::Text, layer, side.raw("pkg.name", package)?)?;
        let there = if layer { self.replaced.contains(&name).then(|| self.base_packages.get(&name)).flatten() } else { self.layer_packages.get(&name) };
        let Some(&there) = there else { return Some(None) };
        let other = self.side(base, !layer);
        let subpath = self.convert(Kind::Text, layer, side.raw("open.subpath", opening)?)?;
        let mut found = None;
        for at in other.raw_range("pkg.openOff", there as usize)? {
            if self.convert(Kind::Text, !layer, other.raw("open.subpath", at)?)? == subpath { found = Some(at) }
        }
        let Some(at) = found else { return Some(None) };
        if !matches!(table, Table::Entry) { return Some(Some((!layer, at))) }
        let name = entry_name(side, local)?;
        let rows = other.raw_range("open.entryOff", at)?;
        let first = rows.start + partition(rows.len(), |row| entry_name(other, rows.start + row).is_some_and(|held| code_unit(held, name).is_lt()));
        Some((first < rows.end && entry_name(other, first)? == name).then_some((!layer, first)))
    }

    /// Every row of `key`'s table in id order, each with its value read as [`Over::number`] reads it.
    pub(super) fn values<'a>(&'a self, base: &'a Rows, key: &'a str) -> Option<Box<dyn Iterator<Item = (usize, u32)> + 'a>> {
        let runs = self.runs(base, key)?;
        Some(Box::new(Values { over: self, base, key, kind: kind(key), runs: runs.into_iter(), id: 0, layer: false, converts: false, words: [].iter() }))
    }

    /// Every row of `key`'s table in id order with its value, as [`Over::values`] yields them, handed to `visit`
    /// until it refuses: each run is read in place, and only a run whose values move is converted.
    pub(super) fn each(&self, base: &Rows, key: &str, mut visit: impl FnMut(usize, u32) -> Option<()>) -> Option<()> {
        let kind = kind(key);
        for (start, layer, rows) in self.runs(base, key)? {
            let words = self.side(base, layer).raw_bytes(key).get(rows.start * 4..rows.end * 4)?.as_chunks::<4>().0;
            if !(matches!(kind, Kind::Name | Kind::Entry | Kind::Export) || layer && matches!(kind, Kind::Text)) {
                for (at, &word) in words.iter().enumerate() { visit(start + at, u32::from_le_bytes(word))? }
                continue;
            }
            for (at, &word) in words.iter().enumerate() {
                if let Some(value) = self.convert(kind, layer, u32::from_le_bytes(word)) { visit(start + at, value)? }
            }
        }
        Some(())
    }

    /// The runs of `key`'s table in id order, each its first id, its side and its rows there; none when a side's
    /// column is shorter than its run.
    fn runs(&self, base: &Rows, key: &str) -> Option<Vec<(usize, bool, Range<usize>)>> {
        let runs: Vec<(usize, bool, Range<usize>)> = match table(key)? {
            Table::Use => vec![(0, false, 0..self.uses as usize), (self.uses as usize, true, 0..self.count(base, key)? - self.uses as usize)],
            Table::Layer => vec![(0, true, 0..self.layer.raw_column(key).len())],
            table => self.ids(base, table)?.runs().collect(),
        };
        for (_, layer, rows) in &runs {
            if rows.end > self.side(base, *layer).raw_column(key).len() { return None }
        }
        Some(runs)
    }

    /// Each side's run of `blob` cut by `offsets`, and the id of each of its rows.
    pub(super) fn blobs<'a>(&'a self, base: &'a Rows, blob: &str, offsets: &str) -> Option<Vec<(&'a [u8], U32s<'a>, Box<dyn Fn(usize) -> Option<usize> + 'a>)>> {
        let ids = self.ids(base, table(offsets)?)?;
        let names = matches!(table(offsets)?, Table::Name);
        Some([false, true].into_iter().map(|layer| {
            let side = self.side(base, layer);
            let id: Box<dyn Fn(usize) -> Option<usize>> = if names { Box::new(move |row| self.names.global(layer, row)) } else { Box::new(move |row| ids.global(layer, row)) };
            (side.raw_bytes(blob), side.raw_column(offsets), id)
        }).collect())
    }

    /// The deep import use `row` is a name of.
    pub(super) fn deep_of(&self, base: &Rows, row: usize) -> Option<usize> {
        let (layer, local) = self.locate(base, Table::Use, row)?;
        let off = self.side(base, layer).raw_column("deep.namesOff");
        let deep = partition(off.len(), |at| off.at(at) as usize <= local).checked_sub(1)?;
        self.deep.global(layer, deep)
    }

    /// The pooled name of the package entry `row` is published from, read on the entry's own side.
    pub(super) fn owner_of(&self, base: &Rows, row: usize) -> Option<u32> {
        let (layer, local) = self.entries.local(row)?;
        let side = self.side(base, layer);
        let (_, package) = side.raw_opening_of(local)?;
        self.convert(Kind::Text, layer, side.raw("pkg.name", package)?)
    }

    /// The opening and the package of entry `row`.
    pub(super) fn opening_of(&self, base: &Rows, row: usize) -> Option<(usize, usize)> {
        let (layer, local) = self.entries.local(row)?;
        let (opening, package) = self.side(base, layer).raw_opening_of(local)?;
        Some((self.openings.global(layer, opening)?, self.packages.global(layer, package)?))
    }
}
